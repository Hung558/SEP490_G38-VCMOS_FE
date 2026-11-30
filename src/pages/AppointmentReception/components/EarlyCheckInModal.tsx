import { Alert, Modal, Space, Typography } from 'antd';
import dayjs from 'dayjs';
import type { StaffAppointment } from '@/types';
import {
  getAppointmentPetName,
  getVietnamTodayString,
} from '@/services/AppointmentOrderService';

interface Props {
  appointment: StaffAppointment | null;
  onContinue: () => void;
  onClose: () => void;
}

/** Confirmation only: the existing check-in form still validates and submits check-in. */
const EarlyCheckInModal = ({ appointment, onContinue, onClose }: Props) => {
  if (!appointment) return null;
  return (
    <Modal
      open
      title="Xác nhận check-in sớm"
      okText="Tiếp tục check-in"
      cancelText="Quay lại"
      onOk={onContinue}
      onCancel={onClose}
      width={520}
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Text>
          Lịch hẹn <strong>{appointment.code}</strong> của{' '}
          <strong>{getAppointmentPetName(appointment.petId)}</strong> được đặt
          vào <strong>{dayjs(appointment.date).format('DD/MM/YYYY')}</strong>.
          Hôm nay là{' '}
          <strong>{dayjs(getVietnamTodayString()).format('DD/MM/YYYY')}</strong>
          .
        </Typography.Text>
        <Alert
          type="warning"
          showIcon
          message="Bạn có muốn check-in lịch hẹn này ngay không?"
          description="Bạn sẽ tiếp tục chọn chuồng và người phụ trách. Ngày hẹn ban đầu được giữ nguyên."
        />
      </Space>
    </Modal>
  );
};

export default EarlyCheckInModal;
