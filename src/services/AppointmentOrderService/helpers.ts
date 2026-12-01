import type {
  AppointmentStatus,
  CheckInAppointmentPayload,
  CheckInServiceAssignment,
  CreateOnlineBookingPayload,
  ListMyOnlineBookingsParams,
  ListStaffAppointmentsParams,
  OrderCageRef,
  PopulatedOwnerRef,
  PopulatedPetRef,
  ReceptionCageSelection,
} from '@/types';

/** Isolation only affects the selected cage; it is not saved on the order. */
export const buildReceptionCageSelection = (
  selection?: ReceptionCageSelection
): ReceptionCageSelection => {
  const cageId = selection?.cageId?.trim();
  if (!cageId) return {};
  return selection?.requiresIsolation === true
    ? { cageId, requiresIsolation: true }
    : { cageId };
};

/** Keep one assignment per service, both ids present; the BE rejects an empty list */
export const buildCheckInServiceAssignments = (
  items?: readonly CheckInServiceAssignment[]
): CheckInServiceAssignment[] => {
  const seen = new Set<string>();
  const result: CheckInServiceAssignment[] = [];
  for (const item of items || []) {
    const appointmentServiceId = item?.appointmentServiceId?.trim();
    const assignedStaffId = item?.assignedStaffId?.trim();
    if (!appointmentServiceId || !assignedStaffId) continue;
    if (seen.has(appointmentServiceId)) continue;
    seen.add(appointmentServiceId);
    result.push({ appointmentServiceId, assignedStaffId });
  }
  return result;
};

export const APPOINTMENT_NOTE_MAX_LENGTH = 500;

/** The BE stores booking and reception notes in the same order field. */
export const appendReceptionNote = (
  bookingNote?: string | null,
  receptionNote?: string
): string | undefined => {
  const addition = receptionNote?.trim();
  if (!addition) return undefined;
  return bookingNote?.trim()
    ? `${bookingNote}\n\nGhi chú tiếp nhận: ${addition}`
    : addition;
};

/** Body of PATCH /appointment-orders/:id/check-in. */
export const buildCheckInRequest = (
  values?: CheckInAppointmentPayload
): CheckInAppointmentPayload | undefined => {
  const body: CheckInAppointmentPayload = buildReceptionCageSelection(values);
  const note = values?.note?.trim();
  if (note) body.note = note;
  const serviceAssignments = buildCheckInServiceAssignments(
    values?.serviceAssignments
  );
  if (serviceAssignments.length > 0)
    body.serviceAssignments = serviceAssignments;
  return Object.keys(body).length > 0 ? body : undefined;
};

const isCageRef = (value: unknown): value is OrderCageRef =>
  Boolean(value && typeof value === 'object' && 'label' in value);

/** Cage reserved for the visit day at booking, when the BE populated it */
export const getReservedCage = (order?: {
  reservedCageId?: unknown;
}): OrderCageRef | undefined =>
  isCageRef(order?.reservedCageId) ? order.reservedCageId : undefined;

/** "khám tổng quát" after "Đang"; acronyms such as "SPA" keep their case */
const lowerFirst = (text: string): string =>
  text.length > 1 && text[1] === text[1].toLocaleLowerCase('vi')
    ? text[0].toLocaleLowerCase('vi') + text.slice(1)
    : text;

/**
 * Order status as people read it: an order In progress shows "Đang + tên dịch
 * vụ" (nghiệp vụ 8.2), using the service the BE marks as current.
 */
export const getOrderStatusText = (order?: {
  derivedStatus?: string;
  currentService?: { status?: string; serviceId?: unknown } | null;
}): string => {
  const label = getAppointmentStatusLabel(order?.derivedStatus);
  const current = order?.currentService;
  if (order?.derivedStatus !== 'InProgress' || current?.status !== 'InProgress')
    return label;
  const ref = current.serviceId;
  const name =
    ref && typeof ref === 'object' && 'name' in ref
      ? String((ref as { name?: unknown }).name || '').trim()
      : '';
  return name ? `Đang ${lowerFirst(name)}` : label;
};

/** The BE uses plain messages for cage conflicts, not a machine-readable code. */
export const isReceptionCageError = (
  status: number | undefined,
  message: string,
  fields?: Record<string, string>
): boolean =>
  (status === 400 || status === 404 || status === 409) &&
  Boolean(
    fields?.cageId ||
      fields?.requiresIsolation ||
      /chuồng|\bcage\b/iu.test(message)
  );

export const APPOINTMENT_STATUSES: readonly AppointmentStatus[] = [
  'Booked',
  'CheckedIn',
  'InProgress',
  'WaitOwner',
  'Done',
  'Cancelled',
  'Overdue',
] as const;

export const OVERDUE_LABEL = 'Chưa đến - quá thời gian';
export const OVERDUE_DESCRIPTION =
  'Quá 30 phút sau giờ hẹn nhưng chưa tiếp đón (Check-in)';

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  Booked: 'Đã đặt',
  CheckedIn: 'Đã tiếp nhận',
  InProgress: 'Đang thực hiện',
  WaitOwner: 'Chờ chủ đón',
  Done: 'Hoàn tất',
  Cancelled: 'Đã hủy',
  Overdue: OVERDUE_LABEL,
};

export const APPOINTMENT_STATUS_COLORS: Record<AppointmentStatus, string> = {
  Booked: 'blue',
  CheckedIn: 'cyan',
  InProgress: 'orange',
  WaitOwner: 'purple',
  Done: 'green',
  Cancelled: 'red',
  Overdue: 'default',
};

export const getAppointmentStatusLabel = (status?: string): string => {
  if (!status) return 'Không xác định';
  return APPOINTMENT_STATUS_LABELS[status as AppointmentStatus] || status;
};

export const getAppointmentStatusColor = (status?: string): string => {
  if (!status) return 'default';
  return APPOINTMENT_STATUS_COLORS[status as AppointmentStatus] || 'default';
};

/** Lấy ngày hiện tại theo giờ Việt Nam (Asia/Ho_Chi_Minh) dạng YYYY-MM-DD */
export const getVietnamTodayString = (now = new Date()): string => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    const d = now;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
};

/** Booking dates and slots are local to the clinic in Vietnam (UTC+07:00). */
export const isEarlyAppointmentCheckIn = (
  date: string,
  slotStart?: string | null,
  now = new Date()
): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  )
    return false;
  const today = getVietnamTodayString(now);
  if (date !== today) return date > today;
  if (!slotStart || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slotStart)) return false;
  return now.getTime() < Date.parse(`${date}T${slotStart}:00+07:00`);
};

const OWNER_CANCELLATION_WINDOW_MS = 2 * 60 * 60 * 1000;

// MSG20 (SRS): one text for both cases, less than 2 hours before the visit or
// already checked in (BR-07)
export const OWNER_CANCEL_DEADLINE_MESSAGE =
  'Lịch hẹn này không thể hủy trực tuyến nữa. Vui lòng gọi phòng khám.';

type CancellableOrder = {
  derivedStatus: AppointmentStatus;
  date: string;
  slotStart?: string | null;
};
type CancellableService = { status: string; scheduledStart?: string | null };

export const canOwnerCancelAppointment = (
  order: CancellableOrder,
  service?: CancellableService,
  now = new Date()
): boolean => {
  if (
    order.derivedStatus !== 'Booked' ||
    (service && service.status !== 'Booked')
  )
    return false;
  // The API uses a clinic-local calendar date. Keep the same date if a legacy response includes an ISO suffix.
  const date = order.date.slice(0, 10);
  const start = service?.scheduledStart || order.slotStart;
  return start
    ? new Date(`${date}T${start}:00+07:00`).getTime() - now.getTime() >=
        OWNER_CANCELLATION_WINDOW_MS
    : date >= getVietnamTodayString(now);
};

/** SRS SCR-13 stepper: Booked → Checked In → In Progress → Wait Owner → Done */
export const APPOINTMENT_PROGRESS_STEPS: readonly AppointmentStatus[] = [
  'Booked',
  'CheckedIn',
  'InProgress',
  'WaitOwner',
  'Done',
];

const WALK_IN_PROGRESS_STEPS = APPOINTMENT_PROGRESS_STEPS.slice(1);

export const getAppointmentProgressSteps = (
  isOnline?: boolean
): readonly AppointmentStatus[] =>
  isOnline === false ? WALK_IN_PROGRESS_STEPS : APPOINTMENT_PROGRESS_STEPS;

/**
 * Where an order stands on the stepper. A cancelled order stops where it was
 * cancelled (after check-in only if it was checked in); an overdue one never arrived.
 */
export const getAppointmentProgress = (order: {
  derivedStatus: AppointmentStatus;
  checkedInAt?: string | null;
  isOnline?: boolean;
}): { current: number; status: 'process' | 'finish' | 'error' } => {
  const steps = getAppointmentProgressSteps(order.isOnline);
  if (order.derivedStatus === 'Cancelled') {
    return {
      current: order.checkedInAt ? steps.indexOf('CheckedIn') : 0,
      status: 'error',
    };
  }
  if (order.derivedStatus === 'Overdue') return { current: 0, status: 'error' };
  const current = Math.max(0, steps.indexOf(order.derivedStatus));
  return {
    current,
    status: order.derivedStatus === 'Done' ? 'finish' : 'process',
  };
};

/**
 * The owner's cancel control (BR-07): usable inside the window, shown disabled with
 * MSG20 once it passed or after check-in, hidden when there is nothing to cancel.
 */
export const getOwnerCancelState = (
  order: CancellableOrder,
  service?: CancellableService,
  now = new Date()
): 'enabled' | 'disabled' | 'hidden' => {
  if (canOwnerCancelAppointment(order, service, now)) return 'enabled';
  const open = service
    ? ['Booked', 'Waiting'].includes(service.status)
    : ['Booked', 'CheckedIn'].includes(order.derivedStatus);
  return open && ['Booked', 'CheckedIn'].includes(order.derivedStatus)
    ? 'disabled'
    : 'hidden';
};

export const canReceptionCancelAppointment = (
  orderStatus: AppointmentStatus,
  services?: readonly CancellableService[]
): boolean =>
  orderStatus === 'Booked' ||
  (orderStatus === 'CheckedIn' &&
    services !== undefined &&
    !services.some(
      service => service.status === 'InProgress' || service.status === 'Done'
    ));

export const canReceptionCancelService = (
  orderStatus: AppointmentStatus,
  service: CancellableService
): boolean =>
  !['Done', 'Cancelled', 'Overdue'].includes(orderStatus) &&
  ['Booked', 'Waiting'].includes(service.status);

/** Validate ngày đặt lịch: đúng định dạng YYYY-MM-DD, là ngày thật và không ở quá khứ */
export const validateBookingDate = (date?: string): string | undefined => {
  if (!date || typeof date !== 'string' || !date.trim()) {
    return 'Ngày hẹn là bắt buộc';
  }
  const trimmed = date.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return 'Ngày phải đúng định dạng YYYY-MM-DD và hợp lệ';
  }

  const [year, month, day] = trimmed.split('-').map(Number);
  const dateObj = new Date(Date.UTC(year, month - 1, day));
  if (
    dateObj.getUTCFullYear() !== year ||
    dateObj.getUTCMonth() !== month - 1 ||
    dateObj.getUTCDate() !== day
  ) {
    return 'Ngày phải đúng định dạng YYYY-MM-DD và hợp lệ';
  }

  const todayStr = getVietnamTodayString();
  if (trimmed < todayStr) {
    return 'Ngày hẹn không được ở trong quá khứ';
  }

  return undefined;
};

/** Validate ghi chú đặt lịch: chuỗi, tối đa 500 ký tự */
export const validateBookingNote = (note?: unknown): string | undefined => {
  if (note === undefined || note === null || note === '') {
    return undefined;
  }
  if (typeof note !== 'string') {
    return 'Ghi chú phải là chuỗi';
  }
  if (note.trim().length > 500) {
    return 'Ghi chú tối đa 500 ký tự';
  }
  return undefined;
};

/** Validate petId: bắt buộc là chuỗi hex MongoId 24 ký tự */
export const validateBookingPetId = (petId?: string): string | undefined => {
  if (!petId || typeof petId !== 'string' || !petId.trim()) {
    return 'Vui lòng chọn thú cưng';
  }
  const trimmed = petId.trim();
  if (!/^[0-9a-fA-F]{24}$/.test(trimmed)) {
    return 'petId không hợp lệ';
  }
  return undefined;
};

/** Build payload gửi lên POST /api/appointment-orders/online */
export const buildBookingPayload = (
  raw: CreateOnlineBookingPayload
): CreateOnlineBookingPayload => {
  const payload: CreateOnlineBookingPayload = {
    petId: (raw.petId || '').trim(),
    date: (raw.date || '').trim(),
  };

  if (typeof raw.slotStart === 'string' && raw.slotStart.trim()) {
    payload.slotStart = raw.slotStart.trim();
  }

  const trimmedNote = (raw.note || '').trim();
  if (trimmedNote) {
    payload.note = trimmedNote;
  }

  return payload;
};

/** Build query params cho GET /api/appointment-orders/me */
export const buildBookingFilterQuery = (
  params?: ListMyOnlineBookingsParams
): Record<string, string | number> => {
  if (!params) return {};
  const query: Record<string, string | number> = {};

  if (params.status && APPOINTMENT_STATUSES.includes(params.status)) {
    query.status = params.status;
  }
  if (params.from && typeof params.from === 'string' && params.from.trim()) {
    query.from = params.from.trim();
  }
  if (params.to && typeof params.to === 'string' && params.to.trim()) {
    query.to = params.to.trim();
  }
  if (typeof params.page === 'number' && params.page >= 1) {
    query.page = Math.floor(params.page);
  }
  if (
    typeof params.limit === 'number' &&
    params.limit >= 1 &&
    params.limit <= 100
  ) {
    query.limit = Math.floor(params.limit);
  }

  return query;
};

/** Build query params cho GET /api/appointment-orders (dành cho Admin / Receptionist) */
export const buildStaffAppointmentFilterQuery = (
  params?: ListStaffAppointmentsParams
): Record<string, string | number | boolean> => {
  if (!params) return {};
  const query: Record<string, string | number | boolean> = {};

  if (params.status && APPOINTMENT_STATUSES.includes(params.status)) {
    query.status = params.status;
  }
  if (typeof params.isOnline === 'boolean') {
    query.isOnline = params.isOnline;
  }
  if (
    params.ownerId &&
    typeof params.ownerId === 'string' &&
    /^[0-9a-fA-F]{24}$/.test(params.ownerId.trim())
  ) {
    query.ownerId = params.ownerId.trim();
  }
  if (
    params.petId &&
    typeof params.petId === 'string' &&
    /^[0-9a-fA-F]{24}$/.test(params.petId.trim())
  ) {
    query.petId = params.petId.trim();
  }
  if (params.code && typeof params.code === 'string') {
    const trimmedCode = params.code.trim().toUpperCase();
    if (/^APT-[A-Z0-9]{6}$/.test(trimmedCode)) {
      query.code = trimmedCode;
    }
  }
  if (params.from && typeof params.from === 'string' && params.from.trim()) {
    query.from = params.from.trim();
  }
  if (params.to && typeof params.to === 'string' && params.to.trim()) {
    query.to = params.to.trim();
  }
  if (typeof params.page === 'number' && params.page >= 1) {
    query.page = Math.floor(params.page);
  }
  if (
    typeof params.limit === 'number' &&
    params.limit >= 1 &&
    params.limit <= 100
  ) {
    query.limit = Math.floor(params.limit);
  }

  return query;
};

/** Lấy tên thú cưng an toàn từ petId (dạng object hoặc string) */
export const getAppointmentPetName = (
  pet?: PopulatedPetRef | string | null
): string => {
  if (!pet) return 'Chưa rõ';
  if (typeof pet === 'object' && pet !== null && 'name' in pet) {
    return pet.name || 'Chưa rõ';
  }
  if (typeof pet === 'string') {
    return pet;
  }
  return 'Chưa rõ';
};

/** Lấy tên chủ nuôi an toàn từ ownerId (dạng object hoặc string) */
export const getAppointmentOwnerName = (
  owner?: PopulatedOwnerRef | string | null
): string => {
  if (!owner) return 'Chưa rõ';
  if (typeof owner === 'object' && owner !== null && 'fullName' in owner) {
    return owner.fullName || 'Chưa rõ';
  }
  if (typeof owner === 'string') {
    return owner;
  }
  return 'Chưa rõ';
};

/** Lấy số điện thoại chủ nuôi an toàn từ ownerId (dạng object hoặc string) */
export const getAppointmentOwnerPhone = (
  owner?: PopulatedOwnerRef | string | null
): string => {
  if (!owner) return '-';
  if (typeof owner === 'object' && owner !== null && 'phone' in owner) {
    return owner.phone || '-';
  }
  return '-';
};

interface ApiErrorShape {
  response?: {
    status?: number;
    data?: {
      message?: string;
      errors?: Array<string | { field?: string; message?: string }>;
    };
  };
  message?: string;
}

export interface ExtractedApiError {
  message: string;
  fieldErrors: Record<string, string>;
  status?: number;
  statusCode?: number;
}

export type CheckInFieldName = 'cageId' | 'requiresIsolation' | 'note';

/**
 * Chuyển đổi key lỗi từ BE thành Form NamePath cho CheckInConfirmModal
 */
export const toCheckInFieldPath = (key: string): CheckInFieldName | null => {
  if (key === 'cageId') return 'cageId';
  if (key === 'requiresIsolation') return 'requiresIsolation';
  if (key === 'note') return 'note';
  return null;
};

/** Trích xuất message và fieldErrors từ backend error response */
export const extractApiError = (
  error: unknown,
  fallbackMessage = 'Đã có lỗi xảy ra'
): ExtractedApiError => {
  const candidate = error as ApiErrorShape | undefined;
  const status = candidate?.response?.status;
  const data = candidate?.response?.data;
  const message = data?.message || candidate?.message || fallbackMessage;
  const fieldErrors: Record<string, string> = {};

  if (Array.isArray(data?.errors)) {
    for (const item of data.errors) {
      if (typeof item === 'string') {
        fieldErrors.general = item;
      } else if (item && typeof item === 'object') {
        if (item.field && item.message) {
          fieldErrors[item.field] = item.message;
        } else if (item.message) {
          fieldErrors.general = item.message;
        }
      }
    }
  }

  return { message, fieldErrors, status, statusCode: status };
};

/**
 * 30/11: the BE allows another booking once the old one is Done or Cancelled
 * (only active orders block the day) and its 409 names neither the pet nor the booking. After "Đặt thêm lịch
 * khác" the form may be on another pet than the owner thinks, so say both.
 */
export const isSameDayBookingConflict = (
  statusCode?: number,
  message?: string
): boolean =>
  statusCode === 409 && (message || '').includes('đã có lịch hẹn trong ngày');

/** The owner's appointment that blocks this pet on this day */
export const findSameDayBooking = <
  T extends { petId?: unknown; date?: string; derivedStatus?: string },
>(
  orders: readonly T[],
  petId: string,
  date: string
): T | undefined =>
  orders.find(order => {
    const ref = order.petId;
    const id =
      typeof ref === 'string'
        ? ref
        : ref && typeof ref === 'object' && '_id' in ref
          ? String((ref as { _id?: unknown })._id)
          : undefined;
    return (
      id === petId &&
      order.date === date &&
      !['Cancelled', 'Done'].includes(order.derivedStatus || '')
    );
  });

export const buildSameDayBookingMessage = ({
  petName,
  date,
  existing,
}: {
  petName?: string;
  date: string;
  existing?: { code?: string; derivedStatus?: string };
}): string => {
  const [y, m, d] = date.split('-');
  const day = y && m && d ? `${d}/${m}/${y}` : date;
  const who = petName?.trim() ? `Bé ${petName.trim()}` : 'Thú cưng này';
  // 29/11 (user): short, the pet + the day + the booking, then what to do
  const code = existing?.code ? ` (${existing.code})` : '';
  return `Trùng lịch: ${who} đã có lịch hẹn ngày ${day}${code}. Vui lòng chọn ngày khác.`;
};
