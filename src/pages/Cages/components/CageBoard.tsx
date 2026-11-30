import {
  Alert,
  Avatar,
  Button,
  Empty,
  Popconfirm,
  Select,
  Tabs,
  Tooltip,
  Skeleton,
  Space,
  Tag,
  Typography,
} from 'antd';
import {
  ReloadOutlined,
  EditOutlined,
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
  formatCageSizeAndWeight,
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
import {
  getAppointmentStatusColor,
  getAppointmentStatusLabel,
} from '@/services/AppointmentOrderService';
import type { CageAssignment } from '@/types';
import {
  CAGE_BOARD_REFRESH_MS,
  formatTimeInCage,
  getAssignmentOrder,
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

  .no-pet {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 13px;
    color: #475569;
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
  /** Latest assignment of an Occupied cage without an open one (null = never) */
  cageHistory: Map<string, CageAssignment | null>;
  loaded: boolean;
  error: string | null;
  lastUpdated: Date | null;
  mutating: boolean;
  isAdmin: boolean;
  onCreate: (position: CagePosition) => void;
  onEdit: (cage: Cage) => void;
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
  cageHistory,
  loaded,
  error,
  lastUpdated,
  mutating,
  isAdmin,
  onCreate,
  onEdit,
  canAssign,
  canRelease,
  onRefresh,
  onAssign,
  onRelease,
}: CageBoardProps) => {
  const [area, setArea] = useState<CageGridZone>('holding');
  const [type, setType] = useState<CageSubGrid | 'all'>('all');
  const [status, setStatus] = useState<CageStatus | 'all'>('all');
  const [editMode, setEditMode] = useState(false);
  const [expansions, setExpansions] = useState<
    Partial<Record<GridKey, GridDimensions>>
  >({});
  const editing = isAdmin && editMode;

  const zone = area === 'holding' ? 'Holding' : 'InpatientWard';
  const zoneLayout = layout?.zones[area];
  const areaCages =
    layout?.cages.filter(cage => getCageZone(cage.zone) === zone) ?? [];
  const summary = summarizeCages(areaCages);
  const unplacedCages = areaCages.filter(
    cage =>
      (!cage.zone || !hasCageCoordinates(cage)) &&
      (type === 'all' || Boolean(cage.isIsolated) === (type === 'isolated')) &&
      (status === 'all' || cage.status === status)
  );
  const now = Date.now();

  const renderOccupant = (
    cage: CageLayoutCage,
    assignment?: CageAssignment
  ) => {
    const active = cage.activeAssignment;
    if (!active && !assignment) return renderNoPet(cage);
    const order = assignment ? getAssignmentOrder(assignment).order : undefined;
    const id =
      active?.orderId ??
      (assignment ? getAssignmentOrder(assignment).id : undefined);
    const occupant = id ? occupants.get(id) : undefined;
    const petName =
      active?.pet?.name || occupant?.petName || 'Chưa rõ tên thú cưng';
    const orderCode = active?.orderCode || order?.code;
    const assignedAt = active?.assignedAt || assignment?.assignedAt;
    const placed = formatTimeInCage(assignedAt, now);
    return (
      <div className="occupant">
        <Avatar
          src={occupant?.photoUrl || undefined}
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
          <Text strong ellipsis>
            {petName}
          </Text>
          {occupant?.ownerName && (
            <Text type="secondary" ellipsis>
              Chủ: {occupant.ownerName}
              {occupant.ownerPhone ? ` · ${occupant.ownerPhone}` : ''}
            </Text>
          )}
          {orderCode && (
            <Space size={4} wrap>
              <Text style={{ color: '#0f766e', fontWeight: 600 }}>
                {orderCode}
              </Text>
              {order && (
                <Tag
                  color={getAppointmentStatusColor(order.derivedStatus)}
                  style={{ marginInlineEnd: 0 }}
                >
                  {getAppointmentStatusLabel(order.derivedStatus)}
                </Tag>
              )}
            </Space>
          )}
          {assignedAt && (
            <Text type="secondary">
              Vào chuồng {dayjs(assignedAt).format('HH:mm DD/MM')}
              {placed ? ` · ${placed}` : ''}
            </Text>
          )}
        </div>
      </div>
    );
  };

  // Occupied in the cage record but no pet assigned: say what the data shows
  const renderNoPet = (cage: Cage) => {
    if (isAdmin)
      return (
        <Text type="secondary">Chưa có thông tin thú cưng trong chuồng.</Text>
      );
    if (!cageHistory.has(cage._id)) {
      return (
        <Text type="secondary" style={{ fontSize: 13 }}>
          Đang kiểm tra lịch sử chuồng…
        </Text>
      );
    }
    const last = cageHistory.get(cage._id);
    const lastOrder = last ? getAssignmentOrder(last).order : undefined;
    return (
      <div className="no-pet">
        <Text strong style={{ color: '#0f172a' }}>
          Không có thú cưng trong chuồng
        </Text>
        <span>
          {last
            ? `Lượt gần nhất ${lastOrder?.code || ''} đã ra chuồng lúc ${last.releasedAt ? dayjs(last.releasedAt).format('HH:mm DD/MM') : '-'}, nhưng chuồng chưa được trả về Trống.`
            : `Chuồng chưa từng được xếp thú cưng; trạng thái "Đang có thú" được đặt trực tiếp lúc ${cage.updatedAt ? dayjs(cage.updatedAt).format('HH:mm DD/MM') : '-'}.`}
        </span>
        <span>
          Quản trị viên cần chuyển chuồng về Trống trong danh sách chuồng.
        </span>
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
              {hasCageCoordinates(cage) &&
                formatCageCoordinates(cage.gridRow, cage.gridCol)}
            </Text>
            <br />
            <Text type="secondary" style={{ fontSize: 12 }}>
              {formatCageSizeAndWeight(cage)}
            </Text>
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

  const areaPanel = (
    <>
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
        {layout && (
          <Text>
            Trống <Text strong>{summary.available}</Text> / {summary.total}{' '}
            chuồng
          </Text>
        )}
      </Toolbar>

      {!loaded ? (
        <Skeleton active paragraph={{ rows: 4 }} />
      ) : (
        zoneLayout && (
          <>
            {CAGE_TYPES.filter(({ key }) => type === 'all' || key === type).map(
              ({ key, label, isolated }) => {
                const grid = zoneLayout[key];
                const gridKey: GridKey = `${area}:${key}`;
                if (!editing && (!grid.maxRow || !grid.maxCol)) return null;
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
            {!editing &&
              !areaCages.some(
                cage =>
                  (status === 'all' || cage.status === status) &&
                  (type === 'all' ||
                    Boolean(cage.isIsolated) === (type === 'isolated'))
              ) && (
                <Empty description="Không có chuồng phù hợp trong khu vực này" />
              )}
            {unplacedCages.length > 0 && (
              <section aria-label="Chuồng chưa có vị trí">
                <h3>Chuồng chưa có vị trí trên sơ đồ</h3>
                <div className="unplaced-cages">
                  {unplacedCages.map(renderCard)}
                </div>
              </section>
            )}
          </>
        )
      )}
    </>
  );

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

      <Tabs
        activeKey={area}
        items={AREAS.map(({ key, label }) => ({
          key,
          label,
          children: key === area ? areaPanel : null,
        }))}
        onChange={key => setArea(key as CageGridZone)}
      />
    </BoardBody>
  );
};

export default CageBoard;
