import type { AxiosResponse } from 'axios';
import api from '../01_axios';
import { readBlobError } from '../01_axios/readBlobError';
import {
  apiCompleteConsultation,
  apiMedicalRecordByService,
  apiMedicalRecordOrderPdf,
  apiMedicalRecordPdf,
  apiPetMedicalHistory,
  apiStartConsultation,
} from './urls';
import { MEDICAL_IMAGE_UPLOAD_TIMEOUT_MS } from './helpers';
import type {
  CompleteConsultationResponse,
  MedicalRecord,
  MedicalRecordRequestBody,
  PetMedicalHistoryResponse,
  StartConsultationResponse,
} from '@/types';

/** New exam photos travel as multipart and need longer than a JSON save */
const uploadConfig = (body: MedicalRecordRequestBody) =>
  body instanceof FormData
    ? { timeout: MEDICAL_IMAGE_UPLOAD_TIMEOUT_MS }
    : undefined;

/**
 * Bác sĩ bắt đầu khám: Waiting -> InProgress, BE tự nhả chuồng chờ (BR-10) và tạo bản nháp.
 * 409 khi khách chưa check-in hoặc dịch vụ đứng trước trong đơn chưa xong (BR-12)
 * POST /api/medical-records/service/:appointmentServiceId/start
 */
const startConsultation = (
  appointmentServiceId: string
): Promise<StartConsultationResponse> =>
  api.post(apiStartConsultation(appointmentServiceId));

/**
 * Bệnh án SOAP của một ca khám (nhân sự, hoặc đúng chủ nuôi của thú cưng - BR-23).
 * 404 khi ca khám chưa bắt đầu nên chưa có bệnh án
 * GET /api/medical-records/service/:appointmentServiceId
 */
const getByService = (
  appointmentServiceId: string,
  options?: { signal?: AbortSignal }
): Promise<MedicalRecord> =>
  api.get(apiMedicalRecordByService(appointmentServiceId), {
    signal: options?.signal,
  });

/**
 * Lưu nháp bệnh án, ảnh khám và đơn thuốc (BR-16: chỉ thuốc đang Active); 409 khi
 * đã Finalized. Body dựng bằng `buildMedicalRecordRequest` (JSON hoặc multipart)
 * PUT /api/medical-records/service/:appointmentServiceId
 */
const saveDraft = (
  appointmentServiceId: string,
  body: MedicalRecordRequestBody
): Promise<MedicalRecord> =>
  api.put(
    apiMedicalRecordByService(appointmentServiceId),
    body,
    uploadConfig(body)
  );

/**
 * Hoàn tất ca khám: cần đủ S-O-A-P (BR-13), dịch vụ sang Done, đơn sang WaitOwner khi
 * mọi dịch vụ đã xong (BR-09). Bệnh án vẫn là Draft tới khi thanh toán (BR-14).
 * Ảnh khám gửi kèm như khi lưu nháp
 * POST /api/medical-records/service/:appointmentServiceId/complete
 */
const completeConsultation = (
  appointmentServiceId: string,
  body: MedicalRecordRequestBody
): Promise<CompleteConsultationResponse> =>
  api.post(
    apiCompleteConsultation(appointmentServiceId),
    body,
    uploadConfig(body)
  );

/**
 * Tiền sử bệnh của một thú cưng, mới nhất trước (Medical History Drawer - UC-32)
 * GET /api/medical-records/pet/:petId
 */
const getPetHistory = (
  petId: string,
  options?: { signal?: AbortSignal }
): Promise<PetMedicalHistoryResponse> =>
  api.get(apiPetMedicalHistory(petId), { signal: options?.signal });

/**
 * Phiếu khám PDF của một ca khám (BE e537bbc): Bác sĩ, Lễ tân, Admin, đúng chủ
 * nuôi; nhân viên spa 403; 404 khi chưa có bệnh án. Cần token nên tải dạng blob
 * GET /api/medical-records/service/:appointmentServiceId/pdf
 */
const getPdf = async (appointmentServiceId: string): Promise<Blob> => {
  try {
    const response = (await api.get(apiMedicalRecordPdf(appointmentServiceId), {
      responseType: 'blob',
    })) as unknown as AxiosResponse<Blob>;
    return response.data;
  } catch (error) {
    throw await readBlobError(error);
  }
};

/**
 * Phiếu khám chung của cả lịch hẹn (22/12, BE PR #98): mọi dịch vụ (khám, cận
 * lâm sàng, spa), nội trú, lưu chuồng; xuất được cả đơn không có bệnh án. Cùng
 * quyền với phiếu theo ca; 404 khi không có lịch hẹn. Tải dạng blob như trên
 * GET /api/medical-records/order/:orderId/pdf
 */
const getOrderPdf = async (orderId: string): Promise<Blob> => {
  try {
    const response = (await api.get(apiMedicalRecordOrderPdf(orderId), {
      responseType: 'blob',
    })) as unknown as AxiosResponse<Blob>;
    return response.data;
  } catch (error) {
    throw await readBlobError(error);
  }
};

const MedicalRecordService = {
  startConsultation,
  getByService,
  saveDraft,
  completeConsultation,
  getPetHistory,
  getPdf,
  getOrderPdf,
};

export * from './urls';
export * from './helpers';
export default MedicalRecordService;
