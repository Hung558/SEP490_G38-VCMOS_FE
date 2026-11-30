import { Alert, Button, Empty, Segmented, Skeleton, Tooltip } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import styled from 'styled-components';
import { APP_FONT_FAMILY } from '@/theme/ThemeConfigAntd';
import {
  CAGE_MAX_WEIGHT_BY_SIZE,
  cageStatusLabels,
  cageZoneLabels,
  getCageZone,
  hasCageCoordinates,
  type Cage,
  type CageGridZone,
  type CageLayout,
  type CageLayoutCage,
  type CagePosition,
  type CageStatus,
  type CageSubGrid,
} from '@/services/CageService';
import CageSpatialGrid, { type GridDimensions } from './CageSpatialGrid';
import type { CageAssignment } from '@/types';
import {
  CAGE_BOARD_REFRESH_MS,
  getAssignmentOrder,
  getOrderPetId,
  summarizeCages,
} from './cageBoardHelpers';
import CageTile, { type CageTilePet } from './CageTile';
import type { CageOccupant } from './useCageBoard';

const AREAS = [
  { key: 'holding', zone: 'Holding', label: cageZoneLabels.Holding },
  {
    key: 'inpatient',
    zone: 'InpatientWard',
    label: cageZoneLabels.InpatientWard,
  },
] as const;

const CAGE_TYPES = [
  { key: 'normal', label: 'Chuồng thường', isolated: false },
  { key: 'isolated', label: 'Khu cách ly', isolated: true },
] as const;

const STATUS_FILTERS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'Available', label: cageStatusLabels.Available },
  { value: 'Occupied', label: cageStatusLabels.Occupied },
] as const;

// BR-11: the weight each cage size takes, as the BE checks it
const SIZE_GUIDE = [
  ['S', `≤${CAGE_MAX_WEIGHT_BY_SIZE.S}kg`],
  ['M', `≤${CAGE_MAX_WEIGHT_BY_SIZE.M}kg`],
  ['L', `≤${CAGE_MAX_WEIGHT_BY_SIZE.L}kg`],
  ['XL', `>${CAGE_MAX_WEIGHT_BY_SIZE.L}kg`],
];

type GridKey = `${CageGridZone}:${CageSubGrid}`;

const LOCK_MESSAGE = 'Không thể chỉnh sửa vị trí khi chuồng đang có thú cưng';

// The layout follows the user's mock-up; fonts, sizes and controls are the app's
const BoardBody = styled.div`
  min-width: 0;
  max-width: 100%;
  font-family: ${APP_FONT_FAMILY};
  font-size: 14px;
  line-height: 1.5;
`;

const Toolbar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid #e2e8f0;

  .toolbar-end {
    display: flex;
    gap: 8px;
    margin-inline-start: auto;
  }

  .edit-dot {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #94a3b8;
  }

  .ant-btn-primary .edit-dot {
    background: #ffffff;
  }
`;

const LegendRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 24px;
  margin-top: 12px;
  color: #475569;

  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 20px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  strong {
    color: #0f172a;
    font-weight: 600;
  }

  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }

  .free {
    background: #10b981;
  }

  .busy {
    background: #ef4444;
  }

  p {
    margin: 0;
  }
`;

const Unplaced = styled.section`
  margin-top: 16px;
  padding: 12px 16px 16px;
  border: 1px dashed #cbd5e1;
  border-radius: 12px;

  h3 {
    margin: 0 0 12px;
    font-size: 15px;
    font-weight: 600;
    color: #334155;
  }

  .unplaced-cages {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: 8px;
  }
`;

interface CageBoardProps {
  layout: CageLayout | null;
  assignmentsByCage: Map<string, CageAssignment>;
  occupants: Map<string, CageOccupant>;
  loaded: boolean;
  error: string | null;
  lastUpdated: Date | null;
  isAdmin: boolean;
  onCreate: (position: CagePosition) => void;
  onEdit: (cage: Cage) => void;
  /** A click on a cage; its pet actions live in the detail (01/12) */
  onDetail: (id: string) => void;
  onRefresh: () => void;
  /** "Xóa hàng" / "Xóa cột" with empty cages in it (Admin, edit mode) */
  onDeleteCages: (cages: Cage[]) => Promise<boolean>;
  deleting: boolean;
}

const CageBoard = ({
  layout,
  assignmentsByCage,
  occupants,
  loaded,
  error,
  lastUpdated,
  isAdmin,
  onCreate,
  onEdit,
  onDetail,
  onRefresh,
  onDeleteCages,
  deleting,
}: CageBoardProps) => {
  const [status, setStatus] = useState<CageStatus | 'all'>('all');
  const [editMode, setEditMode] = useState(false);
  const [expansions, setExpansions] = useState<
    Partial<Record<GridKey, GridDimensions>>
  >({});
  const editing = isAdmin && editMode;
  // The page of the board, kept in the URL (?zone=) so a reload stays on it
  const [searchParams, setSearchParams] = useSearchParams();
  const page: CageGridZone =
    searchParams.get('zone') === 'inpatient' ? 'inpatient' : 'holding';
  const openPage = (zone: string) =>
    setSearchParams(
      current => {
        const next = new URLSearchParams(current);
        next.set('zone', zone);
        return next;
      },
      { replace: true }
    );
  const area = AREAS.find(item => item.key === page) ?? AREAS[0];
  const zoneCages =
    layout?.cages.filter(cage => getCageZone(cage.zone) === area.zone) ?? [];
  const summary = summarizeCages(zoneCages);
  const matches = (cage: Cage) => status === 'all' || cage.status === status;
  const unplaced = zoneCages.filter(
    cage => (!cage.zone || !hasCageCoordinates(cage)) && matches(cage)
  );

  // The pet of an occupied cage: from the layout, else its open assignment
  const getPet = (
    cage: CageLayoutCage,
    assignment?: CageAssignment
  ): CageTilePet | undefined => {
    const active = cage.activeAssignment;
    if (!active && !assignment) return undefined;
    const fallback = assignment ? getAssignmentOrder(assignment) : undefined;
    const id =
      active?.orderId ??
      active?.pet?._id ??
      getOrderPetId(fallback?.order) ??
      fallback?.id;
    const occupant = id ? occupants.get(id) : undefined;
    return {
      name: active?.pet?.name || occupant?.petName || 'Chưa rõ tên',
      code: active?.pet?.code || occupant?.petCode,
    };
  };

  // A click opens the detail; in edit mode an empty cage opens its form
  const renderTile = (cage: CageLayoutCage, showIsolation = false) => {
    const occupied = cage.status === 'Occupied';
    const editable = editing && !occupied;
    return (
      <CageTile
        key={cage._id}
        label={cage.label}
        size={cage.size}
        occupied={occupied}
        isolated={cage.isIsolated}
        pet={
          occupied ? getPet(cage, assignmentsByCage.get(cage._id)) : undefined
        }
        showIsolation={showIsolation && cage.isIsolated}
        locked={editing && occupied}
        actionLabel={
          editable
            ? 'Bấm để chỉnh sửa'
            : editing
              ? `${LOCK_MESSAGE}. Bấm để xem chi tiết`
              : 'Bấm để xem chi tiết'
        }
        onClick={() => (editable ? onEdit(cage) : onDetail(cage._id))}
      />
    );
  };

  return (
    <BoardBody>
      {error && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="Không tải được sơ đồ chuồng mới nhất"
          description={error}
          action={
            <Button size="small" onClick={onRefresh}>
              Thử lại
            </Button>
          }
        />
      )}

      <Toolbar>
        <Segmented
          aria-label="Khu chuồng"
          value={page}
          onChange={value => openPage(String(value))}
          options={AREAS.map(item => ({ value: item.key, label: item.label }))}
        />
        <Segmented<CageStatus | 'all'>
          aria-label="Trạng thái chuồng"
          value={status}
          onChange={setStatus}
          options={[...STATUS_FILTERS]}
        />
        <div className="toolbar-end">
          <Tooltip
            title={`Làm mới. Tự làm mới mỗi ${CAGE_BOARD_REFRESH_MS / 1000} giây${
              lastUpdated
                ? `, cập nhật lúc ${dayjs(lastUpdated).format('HH:mm:ss')}`
                : ''
            }`}
          >
            <Button
              aria-label="Làm mới"
              icon={<ReloadOutlined />}
              onClick={onRefresh}
            />
          </Tooltip>
          {isAdmin && (
            <Button
              type={editing ? 'primary' : 'default'}
              icon={<span className="edit-dot" aria-hidden />}
              aria-pressed={editing}
              disabled={!layout}
              onClick={() => setEditMode(value => !value)}
            >
              Chỉnh sửa sơ đồ (Admin)
            </Button>
          )}
        </div>
      </Toolbar>

      <LegendRow>
        <ul aria-label="Chú thích màu chuồng">
          <li>
            <span className="dot free" aria-hidden />
            {cageStatusLabels.Available}
            <strong>{summary.available}</strong>
          </li>
          <li>
            <span className="dot busy" aria-hidden />
            {cageStatusLabels.Occupied}
            <strong>{summary.occupied}</strong>
          </li>
        </ul>
        <p aria-label="Cỡ chuồng theo cân nặng">
          {SIZE_GUIDE.map(([size, weight], index) => (
            <span key={size}>
              {index > 0 && ' · '}
              <strong>{size}</strong> {weight}
            </span>
          ))}
        </p>
      </LegendRow>

      {!loaded ? (
        <Skeleton active paragraph={{ rows: 4 }} />
      ) : layout ? (
        <section aria-label={area.label} data-zone={area.key}>
          {CAGE_TYPES.map(({ key, label, isolated }) => {
            const grid = layout.zones[area.key]?.[key];
            if (!grid) return null;
            const gridKey: GridKey = `${area.key}:${key}`;
            return (
              <CageSpatialGrid
                key={gridKey}
                grid={grid}
                expansion={expansions[gridKey]}
                title={label}
                zone={area.zone}
                isIsolated={isolated}
                status={status}
                editing={editing}
                renderCage={cage => renderTile(cage)}
                onExpand={dimensions =>
                  setExpansions(previous => ({
                    ...previous,
                    [gridKey]: dimensions,
                  }))
                }
                onCreate={onCreate}
                onDeleteCages={onDeleteCages}
                deleting={deleting}
              />
            );
          })}
          {!editing && status !== 'all' && !zoneCages.some(matches) && (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Không có chuồng phù hợp"
            />
          )}
          {unplaced.length > 0 && (
            <Unplaced aria-label="Chuồng chưa có vị trí">
              <h3>Chuồng chưa có vị trí trên sơ đồ</h3>
              <div className="unplaced-cages">
                {unplaced.map(cage => renderTile(cage, true))}
              </div>
            </Unplaced>
          )}
        </section>
      ) : null}
    </BoardBody>
  );
};

export default CageBoard;
