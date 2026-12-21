import {
  MEDICAL_IMAGE_MIME_TYPES,
  MEDICAL_IMAGE_UPLOAD_TIMEOUT_MS,
  getMedicalRecordImageUrls,
  validateMedicalRecordImage,
} from '../MedicalRecordService/helpers.ts';
import type { InpatientLogPayload } from './types';

/**
 * Ảnh nhật ký nội trú (21/12, BE 8ed5bba: upload.middleware.js,
 * inpatientRecord.validator.js). Cùng luật với ảnh khám lâm sàng: JPG, PNG hoặc
 * WebP, dưới 5 MB mỗi ảnh, tối đa 10 ảnh mỗi lần ghi; BE kiểm cả nội dung tệp
 */
export const INPATIENT_LOG_IMAGE_MAX_COUNT = 10;
export const INPATIENT_LOG_IMAGE_MIME_TYPES = MEDICAL_IMAGE_MIME_TYPES;
export const validateInpatientLogImage = validateMedicalRecordImage;
/** Up to 10 photos go on to Cloudinary before the BE answers, as for exam photos */
export const INPATIENT_LOG_UPLOAD_TIMEOUT_MS = MEDICAL_IMAGE_UPLOAD_TIMEOUT_MS;

/** Photos of a saved log that can be shown: plain http(s) links, each once */
export const getInpatientLogImageUrls = (
  log?: { imageUrls?: readonly string[] | null } | null
): string[] => getMedicalRecordImageUrls(log);

/**
 * Body of POST /inpatient-records/:id/daily-logs: the JSON payload as before
 * when no photo is chosen, otherwise multipart with the photos in `images`.
 * A log with photos only is valid (BE 8ed5bba)
 */
export const buildInpatientLogRequest = (
  payload: InpatientLogPayload,
  images: readonly File[] = []
): InpatientLogPayload | FormData => {
  if (images.length === 0) return payload;
  const form = new FormData();
  for (const key of ['date', 'observations', 'notes'] as const) {
    const value = payload[key];
    if (value !== undefined) form.append(key, value);
  }
  for (const file of images) form.append('images', file, file.name);
  return form;
};
