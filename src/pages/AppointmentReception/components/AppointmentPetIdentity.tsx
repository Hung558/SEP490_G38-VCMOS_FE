import { Space, Typography } from 'antd';
import { getAppointmentPetName } from '@/services/AppointmentOrderService';
import type { StaffAppointment } from '@/types';
import { getReceptionPetCode } from './useAppointmentPetCodes';

const { Text } = Typography;

interface AppointmentPetIdentityProps {
  pet: StaffAppointment['petId'];
  codes: ReadonlyMap<string, string>;
}

const AppointmentPetIdentity = ({
  pet,
  codes,
}: AppointmentPetIdentityProps) => {
  const code = getReceptionPetCode(pet, codes);

  return (
    <Space direction="vertical" size={2}>
      <Text strong>{getAppointmentPetName(pet)}</Text>
      {code && (
        <Text type="secondary" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
          {code}
        </Text>
      )}
    </Space>
  );
};

export default AppointmentPetIdentity;
