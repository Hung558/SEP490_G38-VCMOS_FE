import {
  Alert,
  Avatar,
  Button,
  Empty,
  Popconfirm,
  Select,
  Tooltip,
  Skeleton,
  Space,
  Tag,
  Typography,
} from 'antd';
import {
  ReloadOutlined,
  EditOutlined,
  EyeOutlined,
  LockOutlined,
  LogoutOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import { useState } from 'react';
import dayjs from 'dayjs';
import styled from 'styled-components';
import {
  cageStatusLabels,
  cageZoneLabels,
  formatCageCoordinates,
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
import type { CageOccupant } from './useCageBoard';

const { Text } = Typography;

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
  { key: 'isolated', label: 'Chuồng cách ly', isolated: true },
] as const;

type GridKey = `${CageGridZone}:${CageSubGrid}`;

const LOCK_MESSAGE = 'Không thể chỉnh sửa vị trí khi chuồng đang có thú cưng';

const BoardBody = styled.div`
  min-width: 0;
  max-width: 100%;

  .unplaced-cages {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(210px, 100%), 1fr));
    gap: 8px;
  }

  h3 {
    font-size: 15px;
    color: #334155;
    margin: 16px 0 8px;
  }
`;

const AreaColumns = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;

  @media (max-width: 767px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const Area = styled.section`
  min-width: 0;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 12px;

  h2 {
    color: #0f172a;
    font-size: 17px;
    margin: 0;
  }

  .area-header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
  }
`;

const Toolbar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
`;

const Card = styled.section<{ $occupied: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: 10px;
  border: 1px solid ${p => (p.$occupied ? '#fecaca' : '#bbf7d0')};
  border-top: 3px solid ${p => (p.$occupied ? '#dc2626' : '#16a34a')};
  background: ${p => (p.$occupied ? '#fff5f5' : '#f0fdf4')};
  min-height: 116px;
  overflow-wrap: anywhere;

  .cage-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
  }

  .cage-label {
    font-size: 17px;
    font-weight: 700;
    color: #0f172a;
  }

  .occupant {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    min-width: 0;
  }

  .occupant-lines {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    font-size: 13px;
  }

  .cage-actions {
    margin-top: auto;
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
`;

interface CageBoardProps {
  layout: CageLayout | null;
  assignmentsByCage: Map<string, CageAssignment>;
  occupants: Map<string, CageOccupant>;
  loaded: boolean;
  error: string | null;
  lastUpdated: Date | null;
  mutating: boolean;
  isAdmin: boolean;
  onCreate: (position: CagePosition) => void;
  onEdit: (cage: Cage) => void;
  onDetail: (id: string) => void;
  canAssign: boolean;
  canRelease: (cage: Cage) => boolean;
  onRefresh: () => void;
  onAssign: (cage: Cage) => void;
  onRelease: (cage: Cage, assignment: CageAssignment) => void;
}

const CageBoard = ({
  layout,
  assignmentsByCage,
  occupants,
  loaded,
  error,
  lastUpdated,
  mutating,
  isAdmin,
  onCreate,
  onEdit,
  onDetail,
  canAssign,
  canRelease,
  onRefresh,
  onAssign,
  onRelease,
}: CageBoardProps) => {
  const [type, setType] = useState<CageSubGrid | 'all'>('all');
  const [status, setStatus] = useState<CageStatus | 'all'>('all');
  const [editMode, setEditMode] = useState(false);
  const [expansions, setExpansions] = useState<
    Partial<Record<GridKey, GridDimensions>>
  >({});
  const editing = isAdmin && editMode;

  const renderOccupant = (
    cage: CageLayoutCage,
    assignment?: CageAssignment
  ) => {
    const active = cage.activeAssignment;
    if (!active && !assignment) {
      return (
        <Text type="secondary">Chưa có thông tin thú cưng trong chuồng</Text>
      );
    }
    const fallback = assignment ? getAssignmentOrder(assignment) : undefined;
    const id =
      active?.orderId ??
      active?.pet?._id ??
      getOrderPetId(fallback?.order) ??
      fallback?.id;
    const occupant = id ? occupants.get(id) : undefined;
    const petName =
      active?.pet?.name || occupant?.petName || 'Chưa rõ tên thú cưng';
    return (
      <div className="occupant">
        <Avatar
          src={occupant?.photoUrl || undefined}
          alt={occupant?.photoUrl ? `Ảnh của ${petName}` : undefined}
          size={40}
          style={{
            backgroundColor: '#ccfbf1',
            color: '#0f766e',
            flexShrink: 0,
          }}
        >
          {petName.charAt(0).toUpperCase()}
        </Avatar>
        <div className="occupant-lines">
          <Text strong>{petName}</Text>
          {occupant?.ownerName && (
            <Text type="secondary">Chủ: {occupant.ownerName}</Text>
          )}
        </div>
      </div>
    );
  };

  const renderActions = (cage: Cage, assignment?: CageAssignment) => {
    const inpatientWard = cage.zone === 'InpatientWard';
    if (cage.status === 'Available') {
      if (!canAssign) return null;
      if (inpatientWard)
        return <Text type="secondary">Bác sĩ xếp chuồng khi nhập viện.</Text>;
      return (
        <Button
          size="small"
          type="primary"
          ghost
          icon={<PlusOutlined />}
          disabled={mutating}
          onClick={() => onAssign(cage)}
        >
          Xếp thú cưng
        </Button>
      );
    }
    if (!canRelease(cage) || !assignment) return null;
    // The BE has no move API (UC-30): to move, release here and place the pet again
    return (
      <>
        <Popconfirm
          title={`Giải phóng chuồng ${cage.label}?`}
          description={
            inpatientWard
              ? 'Chỉ giải phóng khi bác sĩ đã xác nhận xuất viện và chủ đã đến đón.'
              : 'Thú cưng được đưa ra khỏi chuồng, chuồng trở lại trạng thái Trống.'
          }
          okText="Giải phóng"
          cancelText="Không"
          okButtonProps={{ danger: true }}
          onConfirm={() => onRelease(cage, assignment)}
        >
          <Button
            size="small"
            danger
            icon={<LogoutOutlined />}
            disabled={mutating}
          >
            Giải phóng
          </Button>
        </Popconfirm>
      </>
    );
  };

  const renderCard = (cage: CageLayoutCage) => {
    const occupied = cage.status === 'Occupied';
    const assignment = assignmentsByCage.get(cage._id);
    return (
      <Card
        key={cage._id}
        $occupied={occupied}
        aria-label={`Chuồng ${cage.label}, ${occupied ? 'đang có thú cưng' : 'trống'}`}
      >
        <div className="cage-head">
          <div>
            <div className="cage-label">{cage.label}</div>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Cỡ {cage.size}
            </Text>
            {editing && hasCageCoordinates(cage) && (
              <div>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  {formatCageCoordinates(cage.gridRow, cage.gridCol)}
                </Text>
              </div>
            )}
          </div>
          <Space size={4} wrap style={{ justifyContent: 'flex-end' }}>
            {cage.isIsolated && <Tag color="error">Cách ly</Tag>}
            <Tag
              color={occupied ? 'error' : 'success'}
              style={{ marginInlineEnd: 0 }}
            >
              {cageStatusLabels[cage.status]}
            </Tag>
            {occupied && editing && (
              <Tooltip title={LOCK_MESSAGE} trigger={['hover', 'focus']}>
                <span tabIndex={0} aria-label={LOCK_MESSAGE}>
                  <LockOutlined />
                </span>
              </Tooltip>
            )}
          </Space>
        </div>

        {occupied && renderOccupant(cage, assignment)}

        <div className="cage-actions">
          <Button
            size="small"
            icon={<EyeOutlined />}
            onClick={() => onDetail(cage._id)}
          >
            Xem chi tiết
          </Button>
          {editing && !occupied ? (
            <Button
              size="small"
              icon={<EditOutlined />}
              onClick={() => onEdit(cage)}
            >
              Chỉnh sửa
            </Button>
          ) : (
            renderActions(cage, assignment)
          )}
        </div>
      </Card>
    );
  };

  const renderArea = ({ key: area, zone, label }: (typeof AREAS)[number]) => {
    const zoneLayout = layout?.zones[area];
    if (!zoneLayout) return null;
    const cages =
      layout?.cages.filter(cage => getCageZone(cage.zone) === zone) ?? [];
    const summary = summarizeCages(cages);
    const matches = (cage: Cage) =>
      (status === 'all' || cage.status === status) &&
      (type === 'all' || Boolean(cage.isIsolated) === (type === 'isolated'));
    const unplaced = cages.filter(
      cage => (!cage.zone || !hasCageCoordinates(cage)) && matches(cage)
    );

    return (
      <Area key={area} aria-labelledby={`cage-area-${area}`}>
        <div className="area-header">
          <h2 id={`cage-area-${area}`}>{label}</h2>
          <Text>
            Trống <Text strong>{summary.available}</Text> / {summary.total}{' '}
            chuồng
          </Text>
        </div>
        {CAGE_TYPES.filter(({ key }) => type === 'all' || key === type).map(
          ({ key, label, isolated }) => {
            const grid = zoneLayout[key];
            const gridKey: GridKey = `${area}:${key}`;
            if (!editing && (!grid.maxRow || !grid.maxCol)) {
              return (
                <section key={gridKey} aria-label={label}>
                  <h3>{label}</h3>
                  <Text type="secondary">Chưa có chuồng trên sơ đồ</Text>
                </section>
              );
            }
            return (
              <CageSpatialGrid
                key={gridKey}
                grid={grid}
                expansion={expansions[gridKey]}
                title={label}
                zone={zone}
                isIsolated={isolated}
                status={status}
                editing={editing}
                renderCage={renderCard}
                onExpand={dimensions =>
                  setExpansions(previous => ({
                    ...previous,
                    [gridKey]: dimensions,
                  }))
                }
                onCreate={onCreate}
              />
            );
          }
        )}
        {!editing && status !== 'all' && !cages.some(matches) && (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Không có chuồng phù hợp"
          />
        )}
        {unplaced.length > 0 && (
          <section aria-label="Chuồng chưa có vị trí">
            <h3>Chuồng chưa có vị trí trên sơ đồ</h3>
            <div className="unplaced-cages">{unplaced.map(renderCard)}</div>
          </section>
        )}
      </Area>
    );
  };

  return (
    <BoardBody>
      <Toolbar>
        {isAdmin && (
          <Button
            icon={<EditOutlined />}
            type={editing ? 'primary' : 'default'}
            aria-pressed={editing}
            disabled={!layout}
            onClick={() => setEditMode(value => !value)}
          >
            Chỉnh sửa sơ đồ
          </Button>
        )}
        <Space wrap size="small">
          <Text type="secondary" role="status">
            Tự làm mới mỗi {CAGE_BOARD_REFRESH_MS / 1000} giây
            {lastUpdated
              ? ` · cập nhật ${dayjs(lastUpdated).format('HH:mm:ss')}`
              : ''}
          </Text>
          <Button icon={<ReloadOutlined />} onClick={onRefresh}>
            Làm mới
          </Button>
        </Space>
      </Toolbar>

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
        <Space wrap>
          <Select<CageSubGrid | 'all'>
            aria-label="Loại chuồng"
            value={type}
            onChange={setType}
            options={[
              { value: 'all', label: 'Tất cả loại chuồng' },
              ...CAGE_TYPES.map(({ key, label }) => ({ value: key, label })),
            ]}
            style={{ minWidth: 158 }}
          />
          <Select<CageStatus | 'all'>
            aria-label="Trạng thái chuồng"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'all', label: 'Tất cả trạng thái' },
              { value: 'Available', label: cageStatusLabels.Available },
              { value: 'Occupied', label: cageStatusLabels.Occupied },
            ]}
            style={{ minWidth: 158 }}
          />
        </Space>
      </Toolbar>
      {!loaded ? (
        <Skeleton active paragraph={{ rows: 4 }} />
      ) : layout ? (
        <AreaColumns>{AREAS.map(renderArea)}</AreaColumns>
      ) : null}
    </BoardBody>
  );
};

export default CageBoard;
