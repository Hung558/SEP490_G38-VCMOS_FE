import { extractApiError } from '../AppointmentServiceService';

export const getSubtaskError = (error: unknown, fallback: string) => {
  const { statusCode, message } = extractApiError(error, fallback);
  if (!statusCode) return { statusCode, message: fallback };
  return {
    statusCode,
    message: message
      .replace(/ \((Active|Finalized|InProgress|Claim)\)/g, '')
      .replace(/\bVeterinarian\b/g, 'Bác sĩ thú y')
      .replace(/\bGroomer\b/g, 'Nhân viên chăm sóc thú cưng')
      .replace(/\bPending\b/g, 'chờ tiếp nhận')
      .replace(/\bInProgress\b/g, 'đang thực hiện')
      .replace(/\bCompleted\b/g, 'đã có kết quả'),
  };
};
