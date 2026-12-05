import { Button, Space, Table, Tag, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  BellOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  EyeOutlined,
  BuildOutlined,
  HomeOutlined,
  DollarOutlined,
  FileTextOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import type { CageAssignment, StaffAppointment } from '@/types';
import {
  getAppointmentOwnerName,
  getAppointmentOwnerPhone,
  getAppointmentStatusColor,
  OVERDUE_DESCRIPTION,
  getOrderStatusText,
} from '@/services/AppointmentOrderService';
import { getAssignmentCageLabel } from '@/services/CageAssignmentService';
import { getAppointmentServiceName } from '@/services/AppointmentServiceService';
import { ActionsWrapper } from './styles';
import {
  getReceptionNextAction,
  getServicesNotQueued,
  INPATIENT_STAY_HINT,
} from './receptionToday';
import { INPATIENT_STAY_LABEL } from '@/services/PetTimelineService';
import AppointmentPetIdentity from './AppointmentPetIdentity';

const { Text } = Typography;

// A cage holds a pet that is at the clinic: from check-in until the owner picks it up.
const CAGE_ASSIGNABLE_STATUSES = new Set([
  'CheckedIn',
  'InProgress',
  'WaitOwner',
]);

interface AppointmentTableProps {
  appointments: StaffAppointment[];
  petCodes: ReadonlyMap<string, string>;
  activeCageByOrderId: ReadonlyMap<string, CageAssignment>;
  total: number;
  page: number;
  limit: number;
  loading: boolean;
  isReceptionist: boolean;
  onPageChange: (page: number, limit: number) => void;
  onViewDetail: (appointment: StaffAppointment) => void;
  onCheckIn: (appointment: StaffAppointment) => void;
  onAssignCage: (appointment: StaffAppointment) => void;
  onViewCage: (assignment: CageAssignment) => void;
  onCancelAppointment?: (appointment: StaffAppointment) => void;
  /** DL1: move a Booked order to another day or time (Receptionist) */
  onReschedule?: (appointment: StaffAppointment) => void;
  /** Bill a Wait Owner order (Receptionist) or open the bill of a Done one */
  onCheckout?: (appointment: StaffAppointment) => void;
  /** 29/11: orders whose pet the vet admitted and has not discharged yet */
  admittedOrderIds?: ReadonlySet<string>;
}

const AppointmentTable = ({
  appointments,
  petCodes,
  activeCageByOrderId,
  total,
  page,
  limit,
  loading,
  isReceptionist,
  onPageChange,
  onViewDetail,
  onCheckIn,
  onAssignCage,
  onViewCage,
  onCancelAppointment,
  onReschedule,
  onCheckout,
  admittedOrderIds = new Set<string>(),
}: AppointmentTableProps) => {
  const getActiveCage = (record: StaffAppointment) =>
    isReceptionist ? activeCageByOrderId.get(record._id) : undefined;

  // Widths add up to 960 so the table fits a 1366px screen without the fixed
  // actions column covering the status column
  const columns: ColumnsType<StaffAppointment> = [
    {
      title: 'Mã hẹn',
      dataIndex: 'code',
      key: 'code',
      width: 125,
      render: (code: string, record: StaffAppointment) => (
        <Space direction="vertical" size={4}>
          <Text strong style={{ color: '#0958d9', whiteSpace: 'nowrap' }}>
            {code}
          </Text>
          {record.isOnline ? (
            <Tag color="blue">Online</Tag>
          ) : (
            <Tag color="purple">Tại chỗ</Tag>
          )}
        </Space>
      ),
    },
    {
      title: 'Ngày hẹn',
      dataIndex: 'date',
      key: 'date',
      width: 110,
      render: (date: string, record: StaffAppointment) => (
        <div style={{ whiteSpace: 'nowrap' }}>
          <Text>{date ? dayjs(date).format('DD/MM/YYYY') : '-'}</Text>
          {record.slotStart && (
            <div style={{ fontSize: 12, color: '#0958d9', fontWeight: 500 }}>
              {record.slotStart}
              {record.slotEnd ? ` - ${record.slotEnd}` : ''}
            </div>
          )}
        </div>
      ),
    },
    {
      title: 'Thú cưng',
      key: 'pet',
      width: 120,
      render: (_, record) => (
        <AppointmentPetIdentity pet={record.petId} codes={petCodes} />
      ),
    },
    {
      title: 'Chủ nuôi',
      key: 'owner',
      width: 160,
      render: (_, record) => {
        const name = getAppointmentOwnerName(record.ownerId);
        const phone = getAppointmentOwnerPhone(record.ownerId);
        return (
          <Space direction="vertical" size={2}>
            <Text>{name}</Text>
            {phone !== '-' && (
              <Text type="secondary" style={{ fontSize: 12 }}>
                {phone}
              </Text>
            )}
          </Space>
        );
      },
    },
    {
      title: 'Trạng thái',
      dataIndex: 'derivedStatus',
      key: 'derivedStatus',
      width: 155,
      render: (status: string, record: StaffAppointment) => {
        const activeCage = getActiveCage(record);
        // 29/11: an admitted pet stays WaitOwner on the BE (inpatientStays.ts)
        const admitted = admittedOrderIds.has(record._id);
        const tag =
          admitted && status === 'WaitOwner' ? (
            <Tooltip title="Bác sĩ đã cho nhập viện. Lập hóa đơn sau khi bác sĩ cho xuất viện.">
              <Tag color="geekblue">{INPATIENT_STAY_LABEL}</Tag>
            </Tooltip>
          ) : (
            <Tag
              color={getAppointmentStatusColor(status)}
              title={status === 'Overdue' ? OVERDUE_DESCRIPTION : undefined}
            >
              {getOrderStatusText(record)}
            </Tag>
          );
        // Nghiệp vụ 4.5: the BE frees the cage when a service starts; between
        // services and after the last one the receptionist puts the pet back
        const needsCage =
          isReceptionist &&
          !activeCage &&
          CAGE_ASSIGNABLE_STATUSES.has(status) &&
          record.currentService?.status !== 'InProgress';
        return (
          <Space direction="vertical" size={4}>
            {status === 'Cancelled' && record.cancelReason ? (
              <Tooltip title={`Lý do hủy: ${record.cancelReason}`}>
                {tag}
              </Tooltip>
            ) : (
              tag
            )}
            {/* A service still running keeps its own label: say the stay too */}
            {admitted && status !== 'WaitOwner' && (
              <Tag color="geekblue" style={{ width: 'fit-content' }}>
                {INPATIENT_STAY_LABEL}
              </Tag>
            )}
            {activeCage && (
              <Tooltip
                title={`Chuồng ${getAssignmentCageLabel(activeCage.cageId)}`}
              >
                <Tag color="cyan" icon={<BuildOutlined />}>
                  Đã phân chuồng
                </Tag>
              </Tooltip>
            )}
            {needsCage && (
              <Tooltip title="Thú cưng đang ở phòng khám nhưng chưa có chuồng. Bấm Phân chuồng để xếp.">
                <Tag color="warning" icon={<BuildOutlined />}>
                  Chờ xếp chuồng
                </Tag>
              </Tooltip>
            )}
            {status === 'Done' ? (
              <Text type="secondary" style={{ fontSize: 12 }}>
                {record.endedAt && dayjs(record.endedAt).isValid()
                  ? `Check-out ${dayjs(record.endedAt).format('HH:mm DD/MM')}`
                  : 'Chưa ghi giờ check-out'}
              </Text>
            ) : record.checkedInAt ? (
              <Text type="secondary" style={{ fontSize: 12 }}>
                Check-in {dayjs(record.checkedInAt).format('HH:mm DD/MM')}
              </Text>
            ) : null}
          </Space>
        );
      },
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 290,
      fixed: 'right',
      render: (_, record) => {
        const status = record.derivedStatus;
        const nextAction = isReceptionist
          ? getReceptionNextAction(status)
          : undefined;
        const isBooked = nextAction?.kind === 'checkIn';
        const canCancel = isBooked && Boolean(onCancelAppointment);
        const canReschedule = isBooked && Boolean(onReschedule);
        const activeCage = getActiveCage(record);
        const canAssignCage =
          isReceptionist && !activeCage && CAGE_ASSIGNABLE_STATUSES.has(status);
        // The BE refuses the bill of an admitted pet until discharge
        const inpatientStay =
          status === 'WaitOwner' && admittedOrderIds.has(record._id);
        const canCheckout =
          Boolean(onCheckout) &&
          nextAction?.kind === 'checkout' &&
          !inpatientStay;
        // Admin reads the bills too (GET /invoices is Receptionist and Admin)
        const canViewInvoice = Boolean(onCheckout) && status === 'Done';
        const notQueued = isReceptionist ? getServicesNotQueued(record) : [];

        return (
          <Space direction="vertical" size={4}>
            <ActionsWrapper>
              <Button
                size="small"
                icon={<EyeOutlined />}
                onClick={() => onViewDetail(record)}
              >
                Chi tiết
              </Button>
              {isBooked && (
                <Button
                  size="small"
                  type="primary"
                  icon={<CheckCircleOutlined />}
                  onClick={() => onCheckIn(record)}
                >
                  Check-in
                </Button>
              )}
              {canReschedule && (
                <Button
                  size="small"
                  icon={<CalendarOutlined />}
                  onClick={() => onReschedule?.(record)}
                >
                  Đổi lịch
                </Button>
              )}
              {canCheckout && (
                <Button
                  size="small"
                  type="primary"
                  icon={<DollarOutlined />}
                  onClick={() => onCheckout?.(record)}
                >
                  Thanh toán
                </Button>
              )}
              {canViewInvoice && (
                <Button
                  size="small"
                  icon={<FileTextOutlined />}
                  onClick={() => onCheckout?.(record)}
                >
                  Hóa đơn
                </Button>
              )}
              {canAssignCage && (
                <Button
                  size="small"
                  type="primary"
                  ghost
                  icon={<BuildOutlined />}
                  onClick={() => onAssignCage(record)}
                >
                  Phân chuồng
                </Button>
              )}
              {activeCage && (
                <Button
                  size="small"
                  icon={<HomeOutlined />}
                  onClick={() => onViewCage(activeCage)}
                >
                  Chuồng {getAssignmentCageLabel(activeCage.cageId)}
                </Button>
              )}
              {canCancel && (
                <Button
                  size="small"
                  danger
                  onClick={() => onCancelAppointment?.(record)}
                >
                  Hủy hẹn
                </Button>
              )}
            </ActionsWrapper>
            {notQueued.length > 0 ? (
              <Text strong style={{ color: '#ad4e00' }} role="status">
                <BellOutlined /> Có {notQueued.length} dịch vụ chưa vào hàng
                đợi:{' '}
                {notQueued
                  .map(service => getAppointmentServiceName(service.serviceId))
                  .join(', ')}
                . Bấm Chi tiết để phân công.
              </Text>
            ) : (
              (nextAction?.kind === 'detail' ||
                nextAction?.kind === 'checkout') && (
                <Text type="secondary">
                  {inpatientStay ? INPATIENT_STAY_HINT : nextAction.hint}
                </Text>
              )
            )}
          </Space>
        );
      },
    },
  ];

  return (
    <Table
      columns={columns}
      dataSource={appointments}
      rowKey="_id"
      loading={loading}
      scroll={{ x: 960 }}
      pagination={{
        current: page,
        pageSize: limit,
        total,
        showSizeChanger: true,
        pageSizeOptions: ['10', '20', '50'],
        showTotal: t => `Tổng cộng ${t} lịch hẹn`,
        onChange: (p, l) => onPageChange(p, l),
      }}
    />
  );
};

export default AppointmentTable;
