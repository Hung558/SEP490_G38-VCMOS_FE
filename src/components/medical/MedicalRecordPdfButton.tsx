import { useState } from 'react';
import { Button, Tooltip } from 'antd';
import type { ButtonProps } from 'antd';
import { FilePdfOutlined, PrinterOutlined } from '@ant-design/icons';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/routerProvider/authContext';
import { normalizeRole } from '@/constants/roles';
import MedicalRecordService, {
  MEDICAL_RECORD_PDF_LABEL,
  MEDICAL_RECORD_PRINT_LABEL,
  canDownloadMedicalRecordPdf,
  getMedicalRecordPdfName,
  getOrderVisitPdfName,
} from '@/services/MedicalRecordService';
import { extractApiError } from '@/services/AppointmentServiceService';

/**
 * What the PDF covers: one exam (its record, with that exam's paraclinical
 * results) or, since 22/12, the whole booking (the issued bill's button)
 */
type PdfTarget =
  | { appointmentServiceId: string; orderId?: never }
  | { orderId: string; appointmentServiceId?: never };

type MedicalRecordPdfButtonProps = PdfTarget & {
  /** Order code, for the file name the BE gives: phieu-kham-<code>.pdf, or phieu-kham-tong-<code>.pdf for a booking */
  orderCode?: string | null;
  /** "print" opens the PDF in a new tab to read and print (like "In biên lai"), "download" saves the file */
  mode?: 'download' | 'print';
  size?: ButtonProps['size'];
  type?: ButtonProps['type'];
  /** Why it cannot download yet (unsaved changes): the button is disabled and says so */
  disabledReason?: string;
  /** Defaults to "Tải phiếu khám PDF", or "In phiếu khám" to print */
  label?: string;
};

/**
 * Phiếu khám PDF (21/12, BE e537bbc) của một ca khám, hoặc của cả lịch hẹn
 * (22/12, BE PR #98). Chỉ bác sĩ, lễ tân, Admin và chủ nuôi thấy nút: nhân viên
 * spa bị BE trả 403. PDF cần token nên tải dạng blob; "In phiếu khám" (22/12)
 * mở blob đó ở tab mới thay vì lưu file
 */
const MedicalRecordPdfButton = ({
  appointmentServiceId,
  orderId,
  orderCode,
  mode = 'download',
  size,
  type,
  disabledReason,
  label,
}: MedicalRecordPdfButtonProps) => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const role = normalizeRole(user?.role || user?.systemRole);
  if (!canDownloadMedicalRecordPdf(role)) return null;
  const isPrint = mode === 'print';

  const handleClick = async () => {
    // Open the tab before the request so the browser does not block it
    const tab = isPrint ? window.open('', '_blank') : null;
    setLoading(true);
    try {
      const blob = orderId
        ? await MedicalRecordService.getOrderPdf(orderId)
        : await MedicalRecordService.getPdf(appointmentServiceId as string);
      const url = URL.createObjectURL(
        new Blob([blob], { type: 'application/pdf' })
      );
      if (tab) {
        tab.location.href = url;
      } else {
        const link = document.createElement('a');
        link.href = url;
        link.download = orderId
          ? getOrderVisitPdfName(orderCode, orderId)
          : getMedicalRecordPdfName(orderCode, appointmentServiceId);
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
      // The new tab or the download keeps its own copy
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) {
      tab?.close();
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
      icon={isPrint ? <PrinterOutlined /> : <FilePdfOutlined />}
      onClick={handleClick}
      // A disabled button gets no mouse events: the wrapper shows the reason
      style={disabledReason ? { pointerEvents: 'none' } : undefined}
    >
      {label ??
        (isPrint ? MEDICAL_RECORD_PRINT_LABEL : MEDICAL_RECORD_PDF_LABEL)}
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
