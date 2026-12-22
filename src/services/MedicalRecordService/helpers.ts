import type {
  CompleteMedicalRecordPayload,
  MedicalRecord,
  MedicalRecordRequestBody,
  MedicalRecordServiceRef,
  Prescription,
  PrescriptionInput,
  SaveMedicalRecordPayload,
} from '../../types/api/medical-record.api';
import { getSafeTimelineHttpUrl } from '../PetTimelineService/helpers.ts';

// Giới hạn theo BE (medicalRecord.validator.js)
export const SOAP_TEXT_MAX = 3000;
export const PRESCRIPTION_TEXT_MAX = 300;
export const DURATION_DAYS_MIN = 1;
export const DURATION_DAYS_MAX = 365;

// Ảnh khám lâm sàng (BE 20cd0a0: upload.middleware.js, medicalRecord.validator.js)
export const MEDICAL_IMAGE_MAX_COUNT = 10;
export const MEDICAL_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const MEDICAL_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
];
/**
 * Up to 10 photos of 5 MB go to the BE and on to Cloudinary before it answers,
 * longer than the 60 s axios default; a retry after a timeout would upload twice
 */
export const MEDICAL_IMAGE_UPLOAD_TIMEOUT_MS = 180_000;

/** Why a chosen photo cannot be sent, or undefined when it can */
export const validateMedicalRecordImage = ({
  type,
  size,
}: Pick<File, 'type' | 'size'>): string | undefined => {
  if (!MEDICAL_IMAGE_MIME_TYPES.includes(type))
    return 'Ảnh phải có định dạng JPG, PNG hoặc WebP.';
  if (size <= 0) return 'Tệp ảnh rỗng hoặc không hợp lệ.';
  // Busboy reports LIMIT_FILE_SIZE once a file reaches the limit, not only past it
  if (size >= MEDICAL_IMAGE_MAX_BYTES) return 'Mỗi ảnh phải nhỏ hơn 5 MB.';
  return undefined;
};

/** Saved exam photos that can be shown: plain http(s) links, each once */
export const getMedicalRecordImageUrls = (
  record?: { imageUrls?: readonly string[] | null } | null
): string[] => {
  const urls: string[] = [];
  for (const value of record?.imageUrls || []) {
    if (
      typeof value === 'string' &&
      getSafeTimelineHttpUrl(value) &&
      !urls.includes(value)
    )
      urls.push(value);
  }
  return urls;
};

export interface MedicalRecordImageChanges {
  /** `imageUrls` of the record as the BE last returned it */
  savedUrls?: readonly string[] | null;
  /** Saved photos the vet removed on screen */
  removedUrls: readonly string[];
  /** Photos chosen on screen, not uploaded yet */
  newFiles: readonly File[];
}

/**
 * Body of PUT and POST /complete with the photo changes (BE 20cd0a0):
 * - nothing removed and no new photo: the JSON payload as before; without
 *   `imageUrls` the BE keeps every saved photo
 * - a saved photo removed: `imageUrls` lists the saved photos still kept, and
 *   the BE deletes the others once the record is saved
 * - new photos: multipart, files in `images`, arrays as JSON strings
 */
export const buildMedicalRecordRequest = (
  payload: SaveMedicalRecordPayload,
  images?: MedicalRecordImageChanges
): MedicalRecordRequestBody => {
  const saved = images?.savedUrls || [];
  const removed = new Set(images?.removedUrls || []);
  const body: SaveMedicalRecordPayload = saved.some(url => removed.has(url))
    ? { ...payload, imageUrls: saved.filter(url => !removed.has(url)) }
    : payload;
  const files = images?.newFiles || [];
  if (files.length === 0) return body;

  const form = new FormData();
  for (const key of ['objectiveNote', 'assessment', 'plan', 'notes'] as const) {
    const value = body[key];
    if (value !== undefined) form.append(key, value);
  }
  if (body.weight !== undefined) form.append('weight', String(body.weight));
  if (body.prescriptions)
    form.append('prescriptions', JSON.stringify(body.prescriptions));
  if (body.imageUrls) form.append('imageUrls', JSON.stringify(body.imageUrls));
  for (const file of files) form.append('images', file, file.name);
  return form;
};

export type SoapFieldKey =
  | 'subjectiveNote'
  | 'objectiveNote'
  | 'assessment'
  | 'plan';

/** Bốn phần của bệnh án SOAP theo đúng thứ tự; BR-13 bắt buộc đủ cả bốn khi hoàn tất */
export const SOAP_FIELDS: readonly {
  key: SoapFieldKey;
  letter: string;
  label: string;
  placeholder: string;
}[] = [
  {
    key: 'subjectiveNote',
    letter: 'S',
    label: 'Triệu chứng chủ quan',
    placeholder: 'Chủ nuôi kể lại: bé ngứa, gãi tai liên tục 2 ngày nay...',
  },
  {
    key: 'objectiveNote',
    letter: 'O',
    label: 'Kết quả khám lâm sàng',
    placeholder: 'Nhiệt độ, nhịp tim, biểu hiện quan sát được...',
  },
  {
    key: 'assessment',
    letter: 'A',
    label: 'Chẩn đoán',
    placeholder: 'Ví dụ: Viêm tai ngoài do nấm nhẹ',
  },
  {
    key: 'plan',
    letter: 'P',
    label: 'Phác đồ điều trị',
    placeholder: 'Ví dụ: Uống kháng sinh 5 ngày, vệ sinh tai hằng ngày',
  },
];

export const MSG_SOAP_REQUIRED =
  'Vui lòng nhập đủ 3 phần O - A - P trước khi hoàn tất ca khám.';

/**
 * Chữ S do BE tự điền từ ghi chú của lịch hẹn (khách ghi khi đặt lịch, hoặc lễ
 * tân ghi khi tiếp nhận vãng lai), rồi khóa lại (BE 04d3d72). Bác sĩ chỉ đọc.
 */
export const SOAP_LOCKED_FIELD: SoapFieldKey = 'subjectiveNote';

export interface PrescriptionRow {
  productId?: string;
  dosage?: string;
  frequency?: string;
  instructions?: string;
  durationDays?: number | null;
}

export interface MedicalRecordFormValues {
  subjectiveNote?: string;
  objectiveNote?: string;
  assessment?: string;
  plan?: string;
  notes?: string;
  weight?: number | null;
  prescriptions?: PrescriptionRow[];
}

const trimmed = (value?: string | null): string =>
  typeof value === 'string' ? value.trim() : '';

/**
 * Build payload cho lưu nháp và hoàn tất bệnh án:
 * - gửi O, A, P và ghi chú (chuỗi rỗng để xóa nội dung đã lưu); không gửi S vì BE
 *   tự điền và khóa chữ S
 
 * - luôn gửi danh sách thuốc (mảng rỗng = bỏ hết thuốc đã kê)
 * - chỉ gửi cân nặng khi bác sĩ nhập số (BE ghi đè luôn Pet.weight)
 */
export const buildMedicalRecordPayload = (
  values: MedicalRecordFormValues
): SaveMedicalRecordPayload => {
  const payload: SaveMedicalRecordPayload = {
    objectiveNote: trimmed(values.objectiveNote),
    assessment: trimmed(values.assessment),
    plan: trimmed(values.plan),
    notes: trimmed(values.notes),
    prescriptions: (values.prescriptions || [])
      .filter(row => trimmed(row?.productId))
      .map(row => {
        const item: PrescriptionInput = {
          productId: trimmed(row.productId),
          dosage: trimmed(row.dosage),
          frequency: trimmed(row.frequency),
          durationDays: Number(row.durationDays),
        };
        const instructions = trimmed(row.instructions);
        if (instructions) item.instructions = instructions;
        return item;
      }),
  };
  if (typeof values.weight === 'number' && Number.isFinite(values.weight)) {
    payload.weight = values.weight;
  }
  return payload;
};

/**
 * Hoàn tất ca khám gửi đúng các giá trị SOAP đang có. Không gửi `waitingCageId`:
 * nghiệp vụ 4.5 để lễ tân xếp bé vào chuồng chờ chủ đón, không phải bác sĩ.
 */
export const buildCompleteMedicalRecordPayload = (
  values: MedicalRecordFormValues
): CompleteMedicalRecordPayload => buildMedicalRecordPayload(values);

/**
 * Dòng thuốc phía trên đã kê cùng thuốc với dòng `index`; -1 khi không trùng.
 * Chỉ dòng sau bị báo, để dòng kê trước vẫn hợp lệ. BE nhận cả 2 dòng trùng,
 * nên FE chặn trước khi lưu.
 */
export const findDuplicatePrescriptionIndex = (
  rows: (PrescriptionRow | null | undefined)[] | undefined,
  index: number
): number => {
  const productId = trimmed(rows?.[index]?.productId);
  if (!productId || !rows) return -1;
  for (let i = 0; i < index; i++) {
    if (trimmed(rows[i]?.productId) === productId) return i;
  }
  return -1;
};

export const getDuplicatePrescriptionMessage = (firstIndex: number): string =>
  `Thuốc này đã kê ở Thuốc ${firstIndex + 1}. Hãy sửa liều ở dòng đó hoặc chọn thuốc khác.`;

/** Chuỗi thuốc đã chọn theo thứ tự dòng, để biết khi nào cần kiểm trùng lại */
export const getPrescriptionProductKey = (
  rows: (PrescriptionRow | null | undefined)[] | undefined
): string => (rows || []).map(row => trimmed(row?.productId)).join('|');

/** Các phần SOAP bác sĩ còn để trống (BR-13); chữ S do hệ thống điền nên không tính */
export const findMissingSoapFields = (
  values: MedicalRecordFormValues
): SoapFieldKey[] =>
  SOAP_FIELDS.filter(
    field => field.key !== SOAP_LOCKED_FIELD && !trimmed(values[field.key])
  ).map(f => f.key);

/**
 * Đổi key lỗi 400 của BE ("plan", "prescriptions[1].dosage"...) sang name path của
 * antd Form; null với lỗi không gắn được vào một ô
 */
export const toMedicalRecordFieldPath = (
  key: string
): (string | number)[] | null => {
  const prescription =
    /^prescriptions\[(\d+)\]\.(productId|dosage|frequency|instructions|durationDays)$/.exec(
      key
    );
  if (prescription) {
    return ['prescriptions', Number(prescription[1]), prescription[2]];
  }
  if (
    [
      'subjectiveNote',
      'objectiveNote',
      'assessment',
      'plan',
      'notes',
      'weight',
    ].includes(key)
  ) {
    return [key];
  }
  return null;
};

/** BE giữ bệnh án ở Draft tới khi hóa đơn được thanh toán; chỉ Finalized mới khóa (BR-14) */
export const isMedicalRecordLocked = (
  record?: { status?: string } | null
): boolean => record?.status === 'Finalized';

const RECORD_STATUS: Record<string, { label: string; color: string }> = {
  Draft: { label: 'Bản nháp', color: 'gold' },
  Finalized: { label: 'Đã khóa', color: 'green' },
};

export const getMedicalRecordStatus = (status?: string) =>
  RECORD_STATUS[status || ''] || { label: status || '—', color: 'default' };

/** Giá trị ban đầu của form từ bệnh án đã lưu và cân nặng hiện tại của thú cưng */
export const recordToFormValues = (
  record: Pick<
    MedicalRecord,
    | 'subjectiveNote'
    | 'objectiveNote'
    | 'assessment'
    | 'plan'
    | 'notes'
    | 'prescriptions'
  > | null,
  petWeight?: number | null
): MedicalRecordFormValues => ({
  subjectiveNote: record?.subjectiveNote || '',
  objectiveNote: record?.objectiveNote || '',
  assessment: record?.assessment || '',
  plan: record?.plan || '',
  notes: record?.notes || '',
  weight: typeof petWeight === 'number' ? petWeight : null,
  prescriptions: (record?.prescriptions || []).map(p => ({
    productId: String(p.productId),
    dosage: p.dosage || '',
    frequency: p.frequency || '',
    instructions: p.instructions || '',
    durationDays: typeof p.durationDays === 'number' ? p.durationDays : null,
  })),
});

/** "Amoxicillin 500mg (viên) · 1 viên · 2 lần/ngày sau ăn · 5 ngày" */
export const formatPrescription = (p: Prescription): string => {
  const name = p.productNameSnapshot
    ? `${p.productNameSnapshot}${p.unitSnapshot ? ` (${p.unitSnapshot})` : ''}`
    : 'Thuốc';
  return [
    name,
    p.dosage,
    p.frequency,
    typeof p.durationDays === 'number' ? `${p.durationDays} ngày` : '',
  ]
    .filter(Boolean)
    .join(' · ');
};

/** "2 thuốc · 3 ảnh", shown after "Hồ sơ chi tiết" on the pet timeline; '' when neither */
export const describeRecordAttachments = (
  record?: {
    prescriptions?: readonly unknown[] | null;
    imageUrls?: readonly string[] | null;
  } | null
): string => {
  const medicines = record?.prescriptions?.length || 0;
  const photos = getMedicalRecordImageUrls(record).length;
  return [medicines ? `${medicines} thuốc` : '', photos ? `${photos} ảnh` : '']
    .filter(Boolean)
    .join(' · ');
};

/** Bệnh án SOAP dùng cho các dịch vụ y tế; Grooming không có bệnh án */
export const isMedicalServiceCategory = (category?: string): boolean =>
  Boolean(category) && category !== 'Grooming';

/** Dịch vụ, bác sĩ và lịch hẹn của bệnh án khi BE đã populate */
export const getRecordServiceRef = (
  record: Pick<MedicalRecord, 'appointmentServiceId'>
): MedicalRecordServiceRef | null =>
  record.appointmentServiceId && typeof record.appointmentServiceId === 'object'
    ? record.appointmentServiceId
    : null;

export const getRecordServiceName = (
  record: Pick<MedicalRecord, 'appointmentServiceId'>
): string => {
  const ref = getRecordServiceRef(record)?.serviceId;
  return ref && typeof ref === 'object' ? ref.name : 'Dịch vụ khám';
};

export const getRecordDoctorName = (
  record: Pick<MedicalRecord, 'appointmentServiceId'>
): string => {
  const ref = getRecordServiceRef(record)?.assignedStaffId;
  return ref && typeof ref === 'object' ? ref.fullName : '—';
};

/** Ngày khám: ngày của lịch hẹn, nếu không có thì ngày tạo bệnh án (YYYY-MM-DD) */
export const getRecordVisitDate = (
  record: Pick<MedicalRecord, 'appointmentServiceId' | 'createdAt'>
): string => {
  const order = getRecordServiceRef(record)?.orderId;
  if (order && typeof order === 'object' && order.date) return order.date;
  return (record.createdAt || '').slice(0, 10);
};

export const getRecordOrderCode = (
  record: Pick<MedicalRecord, 'appointmentServiceId'>
): string => {
  const order = getRecordServiceRef(record)?.orderId;
  return order && typeof order === 'object' ? order.code : '';
};

/** Roles the BE lets download the visit PDF (route authorize); groomers get 403 */
export const MEDICAL_RECORD_PDF_ROLES: readonly string[] = [
  'Veterinarian',
  'Receptionist',
  'Admin',
  'PetOwner',
];

export const canDownloadMedicalRecordPdf = (role?: string | null): boolean =>
  Boolean(role) && MEDICAL_RECORD_PDF_ROLES.includes(role as string);

export const MEDICAL_RECORD_PDF_LABEL = 'Tải phiếu khám PDF';
/** 22/12: opens the same PDF in a new tab to read and print, like "In biên lai" */
export const MEDICAL_RECORD_PRINT_LABEL = 'In phiếu khám';

/** The code (or id) the BE puts in the file name, odd characters dropped */
const pdfNameSuffix = (code?: string | null, id?: string | null) =>
  String(code || id || '').replace(/[^A-Za-z0-9_-]/g, '');

/** The name the BE gives it: phieu-kham-<order code>.pdf, odd characters dropped */
export const getMedicalRecordPdfName = (
  orderCode?: string | null,
  appointmentServiceId?: string | null
): string =>
  `phieu-kham-${pdfNameSuffix(orderCode, appointmentServiceId) || 'medical-record'}.pdf`;

/** The whole booking's visit PDF (22/12, BE PR #98): phieu-kham-tong-<order code>.pdf */
export const getOrderVisitPdfName = (
  orderCode?: string | null,
  orderId?: string | null
): string =>
  `phieu-kham-tong-${pdfNameSuffix(orderCode, orderId) || 'appointment-order'}.pdf`;

/** Exam page states that show the record as saved, with no exam running */
const EXAM_PDF_STATUSES: readonly string[] = ['Done', 'Cancelled', 'Overdue'];

/**
 * Exam page (21/12): the vet gets the visit PDF once the exam is done or the
 * record is read only, not while examining: the PDF prints only what is saved
 */
export const canExportExamRecordPdf = (
  serviceStatus?: string | null,
  record?: { status?: string } | null
): boolean =>
  Boolean(record) &&
  (isMedicalRecordLocked(record) ||
    EXAM_PDF_STATUSES.includes(serviceStatus || ''));

/** Shown on the exam page PDF button while the form has unsaved changes */
export const EXAM_PDF_UNSAVED_HINT =
  'Lưu nháp trước: phiếu khám chỉ in phần đã lưu.';
