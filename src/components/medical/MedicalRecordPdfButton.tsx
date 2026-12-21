import { useState } from 'react';
import { Button, Tooltip } from 'antd';
import type { ButtonProps } from 'antd';
import { FilePdfOutlined } from '@ant-design/icons';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/routerProvider/authContext';
import { normalizeRole } from '@/constants/roles';
import MedicalRecordService, {
  MEDICAL_RECORD_PDF_LABEL,
  canDownloadMedicalRecordPdf,
  getMedicalRecordPdfName,
} from '@/services/MedicalRecordService';
import { extractApiError } from '@/services/AppointmentServiceService';

interface MedicalRecordPdfButtonProps {
  appointmentServiceId: string;
  /** Order code, for the file name the BE gives: phieu-kham-<code>.pdf */
  orderCode?: string | null;
  size?: ButtonProps['size'];
  type?: ButtonProps['type'];
  /** Why it cannot download yet (unsaved changes): the button is disabled and says so */
  disabledReason?: string;
  /** Defaults to "Tải phiếu khám PDF" */
  label?: string;
}

/**
 * Phiếu khám PDF của một ca khám (21/12, BE e537bbc). Chỉ bác sĩ, lễ tân, Admin
 * và chủ nuôi thấy nút: nhân viên spa bị BE trả 403. PDF cần token nên tải dạng blob
 */
const MedicalRecordPdfButton = ({
  appointmentServiceId,
  orderCode,
  size,
  type,
  disabledReason,
  label = MEDICAL_RECORD_PDF_LABEL,
}: MedicalRecordPdfButtonProps) => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const role = normalizeRole(user?.role || user?.systemRole);
  if (!canDownloadMedicalRecordPdf(role)) return null;

  const handleClick = async () => {
    setLoading(true);
    try {
      const blob = await MedicalRecordService.getPdf(appointmentServiceId);
      const url = URL.createObjectURL(
        new Blob([blob], { type: 'application/pdf' })
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = getMedicalRecordPdfName(orderCode, appointmentServiceId);
      document.body.appendChild(link);
      link.click();
      link.remove();
      // The download keeps its own copy
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) {
      toast.error(
        extractApiError(error, 'Không tải được phiếu khám PDF').message
      );
    } finally {
      setLoading(false);
    }
  };

  const button = (
    <Button
      size={size}
      type={type}
      loading={loading}
      disabled={Boolean(disabledReason)}
      icon={<FilePdfOutlined />}
      onClick={handleClick}
      // A disabled button gets no mouse events: the wrapper shows the reason
      style={disabledReason ? { pointerEvents: 'none' } : undefined}
    >
      {label}
    </Button>
  );
  return disabledReason ? (
    <Tooltip title={disabledReason}>
      <span style={{ display: 'inline-block', cursor: 'not-allowed' }}>
        {button}
      </span>
    </Tooltip>
  ) : (
    button
  );
};

export default MedicalRecordPdfButton;
