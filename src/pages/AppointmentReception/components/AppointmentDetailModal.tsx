import { Button, Descriptions, Modal, Space, Tag, Typography } from 'antd';
import { CalendarOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { StaffAppointment } from '@/types';
import AppointmentProgress from '@/components/appointment/AppointmentProgress';
import {
  getAppointmentOwnerName,
  getAppointmentOwnerPhone,
  getAppointmentStatusColor,
  OVERDUE_DESCRIPTION,
  getOrderStatusText,
} from '@/services/AppointmentOrderService';
import AppointmentServicesPanel from './AppointmentServicesPanel';
import AppointmentPetIdentity from './AppointmentPetIdentity';
import { INPATIENT_STAY_LABEL } from '@/services/PetTimelineService';

const { Text } = Typography;

interface AppointmentDetailModalProps {
  open: boolean;
  appointment: StaffAppointment | null;
  petCodes: ReadonlyMap<string, string>;
  /** Lễ tân được phân công nhân sự cho dịch vụ; Admin chỉ xem */
  canAssignStaff: boolean;
  onClose: () => void;
  onUpdated?: () => void;
  onCancelAppointment?: (appointment: StaffAppointment) => void;
  /** DL1: move a Booked order to another day or time (Receptionist) */
  onReschedule?: (appointment: StaffAppointment) => void;
  serviceRefreshTrigger?: number;
  /** The vet admitted the pet for this order and has not discharged it yet */
  admitted?: boolean;
}

const AppointmentDetailModal = ({
  open,
  appointment,
  petCodes,
  canAssignStaff,
  onClose,
  onUpdated,
  onCancelAppointment,
  onReschedule,
  serviceRefreshTrigger,
  admitted = false,
}: AppointmentDetailModalProps) => {
  if (!appointment) return null;
  const canReschedule =
    canAssignStaff &&
    Boolean(onReschedule) &&
    appointment.derivedStatus === 'Booked';

  return (
    <Modal
      title={
        <span>
          Chi tiết lịch hẹn{' '}
          <Text strong style={{ color: '#0958d9' }}>
            {appointment.code}
          </Text>
        </span>
      }
      open={open}
      onCancel={onClose}
      footer={null}
      destroyOnHidden
      width={760}
    >
      <AppointmentProgress appointment={appointment} />
      <Descriptions bordered column={2} size="small" style={{ marginTop: 16 }}>
        <Descriptions.Item label="Mã lịch hẹn">
          <Text strong>{appointment.code}</Text>
        </Descriptions.Item>

        <Descriptions.Item label="Ngày hẹn">
          <Space size={8} wrap>
            <span>
              {appointment.date
                ? dayjs(appointment.date).format('DD/MM/YYYY')
                : '-'}
            </span>
            {canReschedule && (
              <Button
                type="link"
                size="small"
                icon={<CalendarOutlined />}
                style={{ padding: 0 }}
                onClick={() => onReschedule?.(appointment)}
              >
                Đổi lịch
              </Button>
            )}
          </Space>
        </Descriptions.Item>

        {(appointment.slotStart || appointment.slotEnd) && (
          <Descriptions.Item label="Khung giờ hẹn">
            <strong style={{ color: '#0958d9' }}>
              {appointment.slotStart || '--:--'}
              {appointment.slotEnd ? ` - ${appointment.slotEnd}` : ''}
            </strong>
          </Descriptions.Item>
        )}

        <Descriptions.Item label="Trạng thái">
          {/* 29/11: a pet in a Nội trú cage; WaitOwner would read "Chờ chủ đón" */}
          {!(admitted && appointment.derivedStatus === 'WaitOwner') && (
            <Tag
              color={getAppointmentStatusColor(appointment.derivedStatus)}
              title={
                appointment.derivedStatus === 'Overdue'
                  ? OVERDUE_DESCRIPTION
                  : undefined
              }
            >
              {getOrderStatusText(appointment)}
            </Tag>
          )}
          {admitted && <Tag color="geekblue">{INPATIENT_STAY_LABEL}</Tag>}
        </Descriptions.Item>

        <Descriptions.Item label="Hình thức">
          {appointment.isOnline ? (
            <Tag color="blue">Online</Tag>
          ) : (
            <Tag color="purple">Tại chỗ</Tag>
          )}
        </Descriptions.Item>

        <Descriptions.Item label="Thú cưng">
          <AppointmentPetIdentity pet={appointment.petId} codes={petCodes} />
        </Descriptions.Item>

        <Descriptions.Item label="Chủ nuôi">
          {getAppointmentOwnerName(appointment.ownerId)}
        </Descriptions.Item>

        <Descriptions.Item label="Số điện thoại">
          {getAppointmentOwnerPhone(appointment.ownerId)}
        </Descriptions.Item>

        {/* With the slot item the rows above hold an odd number of cells, so this
            one fills the whole row (antd warns about a half-filled row) */}
        <Descriptions.Item
          label="Thời gian check-in"
          span={appointment.slotStart || appointment.slotEnd ? 2 : 1}
        >
          {appointment.checkedInAt ? (
            <Text style={{ color: '#52c41a' }}>
              {dayjs(appointment.checkedInAt).format('HH:mm:ss DD/MM/YYYY')}
            </Text>
          ) : (
            <Text type="secondary">Chưa check-in</Text>
          )}
        </Descriptions.Item>

        {appointment.derivedStatus === 'Done' && appointment.endedAt && (
          <Descriptions.Item label="Thời gian hoàn tất" span={2}>
            <Text style={{ color: '#52c41a' }}>
              {dayjs(appointment.endedAt).format('HH:mm:ss DD/MM/YYYY')}
            </Text>
          </Descriptions.Item>
        )}

        {appointment.derivedStatus === 'Cancelled' && (
          <Descriptions.Item label="Thông tin hủy lịch" span={2}>
            <div>
              <span style={{ color: '#ff4d4f', fontWeight: 600 }}>Lý do: </span>
              <span>{appointment.cancelReason || 'Không có lý do'}</span>
            </div>
            {appointment.cancelledAt && (
              <div style={{ fontSize: 12, color: '#8c8c8c', marginTop: 2 }}>
                Thời gian hủy:{' '}
                {dayjs(appointment.cancelledAt).format('HH:mm DD/MM/YYYY')}
              </div>
            )}
          </Descriptions.Item>
        )}

        <Descriptions.Item label="Ghi chú" span={2}>
          {appointment.note || <Text type="secondary">Không có ghi chú</Text>}
        </Descriptions.Item>

        <Descriptions.Item label="Thời gian tạo">
          {appointment.createdAt
            ? dayjs(appointment.createdAt).format('HH:mm DD/MM/YYYY')
            : '-'}
        </Descriptions.Item>

        <Descriptions.Item label="Cập nhật lần cuối">
          {appointment.updatedAt
            ? dayjs(appointment.updatedAt).format('HH:mm DD/MM/YYYY')
            : '-'}
        </Descriptions.Item>
      </Descriptions>

      <AppointmentServicesPanel
        key={appointment._id}
        appointment={appointment}
        canAssign={canAssignStaff}
        onUpdated={onUpdated}
        onCancelAppointment={onCancelAppointment}
        refreshTrigger={serviceRefreshTrigger}
      />
    </Modal>
  );
};

export default AppointmentDetailModal;
