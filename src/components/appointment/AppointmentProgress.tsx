import { Steps } from 'antd';
import {
  getAppointmentProgress,
  getAppointmentProgressSteps,
  getAppointmentStatusLabel,
  getOrderStatusText,
} from '@/services/AppointmentOrderService';
import type { OnlineAppointment } from '@/types';

interface AppointmentProgressProps {
  appointment: Pick<
    OnlineAppointment,
    'derivedStatus' | 'isOnline' | 'checkedInAt' | 'currentService'
  >;
}

const AppointmentProgress = ({ appointment }: AppointmentProgressProps) => {
  const progress = getAppointmentProgress(appointment);
  const steps = getAppointmentProgressSteps(appointment.isOnline);

  return (
    <Steps
      size="small"
      aria-label="Tiến trình lịch hẹn"
      current={progress.current}
      status={progress.status}
      style={{ margin: '16px 0' }}
      items={steps.map((step, index) => ({
        title:
          index === progress.current &&
          (progress.status === 'error' || step === 'InProgress')
            ? getOrderStatusText(appointment)
            : getAppointmentStatusLabel(step),
      }))}
    />
  );
};

export default AppointmentProgress;
