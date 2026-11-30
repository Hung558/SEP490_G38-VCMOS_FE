import type {
  Cage,
  CageCreatePayload,
  CageFieldErrors,
  CageFormValues,
  CageListParams,
  CagePosition,
  CageQueryStatus,
  CageSize,
  CageSort,
  CageStatus,
  CageUpdatePayload,
  CageZone,
} from '../../types/api/cage.api.ts';

// BR-11: tải trọng tối đa theo cỡ chuồng, giống canCageAccommodatePet của BE
export const CAGE_MAX_WEIGHT_BY_SIZE: Record<CageSize, number> = {
  S: 5,
  M: 15,
  L: 30,
  XL: Infinity,
};

/**
 * Chuồng có nhận được thú cưng này không (BR-11): cờ cách ly phải khớp nhu cầu cách ly,
 * và cân nặng (nếu biết) không vượt tải trọng của chuồng. Chuồng khu nội trú không dùng
 * để giữ thú cưng chờ khám.
 */
export const canCageHoldPet = (
  cage: Pick<Cage, 'size' | 'isIsolated' | 'maxWeightKg' | 'zone'>,
  petWeight?: number | null,
  requiresIsolation = false
): boolean => {
  if (cage.zone === 'InpatientWard') return false;
  if (Boolean(cage.isIsolated) !== Boolean(requiresIsolation)) return false;
  if (
    typeof petWeight === 'number' &&
    Number.isFinite(petWeight) &&
    petWeight > 0
  ) {
    const limit =
      typeof cage.maxWeightKg === 'number' && cage.maxWeightKg > 0
        ? cage.maxWeightKg
        : CAGE_MAX_WEIGHT_BY_SIZE[cage.size];
    if (limit !== undefined && petWeight > limit) return false;
  }
  return true;
};

export const CAGE_SIZES: CageSize[] = ['S', 'M', 'L', 'XL'];
export const CAGE_STATUSES: CageStatus[] = ['Available', 'Occupied'];
export const CAGE_QUERY_STATUSES: CageQueryStatus[] = [
  'Available',
  'Occupied',
  'Deleted',
];
export const CAGE_SORTS: CageSort[] = [
  'label',
  '-label',
  'size',
  '-size',
  'status',
  '-status',
  'createdAt',
  '-createdAt',
  'updatedAt',
  '-updatedAt',
];

export const cageStatusLabels: Record<CageStatus, string> = {
  Available: 'Trống',
  Occupied: 'Đang có thú',
};

export const cageStatusColors: Record<CageStatus, string> = {
  Available: 'green',
  Occupied: 'red',
};

export const cageSizeLabels: Record<CageSize, string> = {
  S: 'Nhỏ (S)',
  M: 'Vừa (M)',
  L: 'Lớn (L)',
  XL: 'Rất lớn (XL)',
};

export const CAGE_ZONES: CageZone[] = ['InpatientWard', 'Holding'];

export const cageZoneLabels: Record<CageZone, string> = {
  InpatientWard: 'Khu Nội trú',
  Holding: 'Khu Chuồng chờ',
};

/** Cages created before zones were introduced are shown in the holding area. */
export const getCageZone = (zone?: string | null): CageZone =>
  zone === 'InpatientWard' ? 'InpatientWard' : 'Holding';

export const getCageZoneLabel = (zone?: string | null): string =>
  cageZoneLabels[getCageZone(zone)];

export const isCageCoordinate = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

export const hasCageCoordinates = <T extends Pick<Cage, 'gridRow' | 'gridCol'>>(
  cage: T
): cage is T & Pick<CagePosition, 'gridRow' | 'gridCol'> =>
  isCageCoordinate(cage.gridRow) && isCageCoordinate(cage.gridCol);

export const formatCageCoordinates = (row: number, col: number) =>
  `Hàng ${row} - Cột ${col}`;

export const formatCageSizeAndWeight = (
  cage: Pick<Cage, 'size' | 'maxWeightKg'>
) => {
  const limit = cage.maxWeightKg ?? CAGE_MAX_WEIGHT_BY_SIZE[cage.size];
  return `Cỡ ${cage.size} · ${Number.isFinite(limit) ? `≤ ${limit} kg` : 'Không giới hạn tải trọng'}`;
};

export const formatCageChoice = (cage: Cage) =>
  [
    cage.label,
    getCageZoneLabel(cage.zone),
    hasCageCoordinates(cage)
      ? formatCageCoordinates(cage.gridRow, cage.gridCol)
      : 'Chưa có vị trí trên sơ đồ',
    formatCageSizeAndWeight(cage),
    cage.isIsolated && 'Cách ly',
  ]
    .filter(Boolean)
    .join(' · ');

export const cageIsolationLabels: Record<string, string> = {
  true: 'Có cách ly',
  false: 'Không cách ly',
};

/** Nhãn chuồng: chuỗi không rỗng sau khi trim */
export const validateCageLabel = (value: unknown): string | undefined => {
  if (value === undefined || value === null) {
    return 'Nhãn chuồng là bắt buộc và không được để trống';
  }
  const label = typeof value === 'string' ? value.trim() : '';
  if (!label) {
    return 'Nhãn chuồng là bắt buộc và không được để trống';
  }
  return undefined;
};

/** Kích thước chuồng: bắt buộc, một trong S, M, L, XL */
export const validateCageSize = (value: unknown): string | undefined => {
  if (!value) {
    return 'Kích thước chuồng là bắt buộc';
  }
  if (!CAGE_SIZES.includes(value as CageSize)) {
    return 'Kích thước chuồng phải là một trong: S, M, L, XL';
  }
  return undefined;
};

/** Trạng thái cách ly: boolean thật (true / false) nếu được cung cấp */
export const validateCageIsolation = (value: unknown): string | undefined => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'boolean') {
    return 'Trạng thái cách ly không hợp lệ';
  }
  return undefined;
};

/** Trạng thái chuồng: một trong Available, Occupied nếu được cung cấp */
export const validateCageStatus = (value: unknown): string | undefined => {
  if (!value) return undefined;
  if (!CAGE_STATUSES.includes(value as CageStatus)) {
    return 'Trạng thái chuồng không hợp lệ';
  }
  return undefined;
};

const validateCagePosition = (values: CageFormValues, required: boolean) => {
  const errors: CageFieldErrors = {};
  if (
    (required || values.gridRow !== undefined) &&
    !isCageCoordinate(values.gridRow)
  ) {
    errors.gridRow = 'Hàng phải là số nguyên dương';
  }
  if (
    (required || values.gridCol !== undefined) &&
    !isCageCoordinate(values.gridCol)
  ) {
    errors.gridCol = 'Cột phải là số nguyên dương';
  }
  if (
    values.maxWeightKg != null &&
    (!Number.isFinite(values.maxWeightKg) || values.maxWeightKg <= 0)
  ) {
    errors.maxWeightKg = 'Tải trọng tối đa phải lớn hơn 0 kg';
  }
  return errors;
};

/** Kiểm tra toàn bộ form tạo mới chuồng */
export const validateCageCreateForm = (
  values: CageFormValues
): CageFieldErrors => {
  const errors = validateCagePosition(values, true);

  const labelError = validateCageLabel(values.label);
  if (labelError) errors.label = labelError;

  const sizeError = validateCageSize(values.size);
  if (sizeError) errors.size = sizeError;

  const isolationError = validateCageIsolation(values.isIsolated);
  if (isolationError) errors.isIsolated = isolationError;

  const statusError = validateCageStatus(values.status);
  if (statusError) errors.status = statusError;

  return errors;
};

/** Kiểm tra toàn bộ form cập nhật chuồng */
export const validateCageUpdateForm = (
  values: CageFormValues
): CageFieldErrors => {
  const errors = validateCagePosition(values, false);

  const hasAnyField = Object.values(values).some(value => value !== undefined);

  if (!hasAnyField) {
    errors._form = 'Cần cung cấp ít nhất một trường để cập nhật';
    return errors;
  }

  if (values.label !== undefined) {
    const labelError = validateCageLabel(values.label);
    if (labelError) errors.label = labelError;
  }

  if (values.size !== undefined) {
    const sizeError = validateCageSize(values.size);
    if (sizeError) errors.size = sizeError;
  }

  if (values.isIsolated !== undefined) {
    const isolationError = validateCageIsolation(values.isIsolated);
    if (isolationError) errors.isIsolated = isolationError;
  }

  if (values.status !== undefined) {
    const statusError = validateCageStatus(values.status);
    if (statusError) errors.status = statusError;
  }

  return errors;
};

/** Tạo query parameters hợp lệ cho API GET /api/cages */
export const buildCageQuery = (
  filters?: CageListParams
): Record<string, string | number> => {
  if (!filters) return {};
  const query: Record<string, string | number> = {};

  if (filters.status && CAGE_QUERY_STATUSES.includes(filters.status)) {
    query.status = filters.status;
  }

  if (filters.size && CAGE_SIZES.includes(filters.size)) {
    query.size = filters.size;
  }

  if (typeof filters.isIsolated === 'boolean') {
    query.isIsolated = filters.isIsolated ? 'true' : 'false';
  }

  if (typeof filters.page === 'number' && filters.page > 0) {
    query.page = Math.floor(filters.page);
  }

  if (
    typeof filters.limit === 'number' &&
    filters.limit >= 1 &&
    filters.limit <= 100
  ) {
    query.limit = Math.floor(filters.limit);
  }

  if (filters.sort && CAGE_SORTS.includes(filters.sort)) {
    query.sort = filters.sort;
  }

  return query;
};

/** Tạo payload chuẩn cho POST /api/cages (whitelisted) */
export const buildCageCreatePayload = (
  values: CageFormValues
): CageCreatePayload => {
  const payload: CageCreatePayload = {
    label: (values.label || '').trim(),
    size: values.size as CageSize,
    zone:
      values.zone && CAGE_ZONES.includes(values.zone) ? values.zone : 'Holding',
    gridRow: values.gridRow as number,
    gridCol: values.gridCol as number,
    isIsolated: Boolean(values.isIsolated),
    status: values.status || 'Available',
  };
  if (values.maxWeightKg !== undefined)
    payload.maxWeightKg = values.maxWeightKg;
  return payload;
};

/** Tạo payload chuẩn cho PATCH /api/cages/:id (whitelisted) */
export const buildCageUpdatePayload = (
  values: CageFormValues
): CageUpdatePayload => {
  const payload: CageUpdatePayload = {};

  if (values.label !== undefined) {
    payload.label = values.label.trim();
  }

  if (values.size !== undefined && CAGE_SIZES.includes(values.size)) {
    payload.size = values.size;
  }

  if (values.zone !== undefined && CAGE_ZONES.includes(values.zone)) {
    payload.zone = values.zone;
  }

  if (isCageCoordinate(values.gridRow)) payload.gridRow = values.gridRow;
  if (isCageCoordinate(values.gridCol)) payload.gridCol = values.gridCol;
  if (values.maxWeightKg !== undefined)
    payload.maxWeightKg = values.maxWeightKg;

  if (typeof values.isIsolated === 'boolean') {
    payload.isIsolated = values.isIsolated;
  }

  if (values.status !== undefined && CAGE_STATUSES.includes(values.status)) {
    payload.status = values.status;
  }

  return payload;
};

/** Bóc tách thông tin lỗi từ response BE */
export const extractApiError = (
  error: unknown
): {
  status?: number;
  message: string;
  fieldErrors: Record<string, string>;
  errors: string[];
} => {
  const fieldErrors: Record<string, string> = {};
  const errors: string[] = [];

  const maybeAxios = error as
    | {
        response?: {
          status?: number;
          data?: {
            message?: string;
            error?: string;
            errors?: string[];
          };
        };
        message?: string;
      }
    | undefined;

  const status = maybeAxios?.response?.status;
  const resData = maybeAxios?.response?.data;

  const localize = (message: string) =>
    message
      .replace(
        /\s*\((?:gridRow, gridCol|gridRow|gridCol|zone|Occupied|BR-22)\)/g,
        ''
      )
      .replace('phải là một trong: Holding, InpatientWard', 'không hợp lệ')
      .replace(
        /phải là một trong: Available, Occupied(?:, Deleted)?/,
        'không hợp lệ'
      )
      .replace('phải là true hoặc false', 'không hợp lệ');
  let message = localize(
    resData?.message ||
      resData?.error ||
      'Không thể thực hiện thao tác. Vui lòng thử lại.'
  );

  if (Array.isArray(resData?.errors)) {
    for (const rawError of resData.errors) {
      if (typeof rawError === 'string') {
        const err = localize(rawError);
        errors.push(err);
        if (err.includes('Nhãn chuồng')) {
          fieldErrors.label = err;
        } else if (err.includes('Kích thước chuồng')) {
          fieldErrors.size = err;
        } else if (err.includes('Khu vực chuồng')) {
          fieldErrors.zone = err;
        } else if (err.startsWith('Hàng lưới')) {
          fieldErrors.gridRow = err;
        } else if (err.startsWith('Cột lưới')) {
          fieldErrors.gridCol = err;
        } else if (err.startsWith('Tải trọng')) {
          fieldErrors.maxWeightKg = err;
        } else if (err.includes('cách ly')) {
          fieldErrors.isIsolated = err;
        } else if (err.includes('Trạng thái chuồng')) {
          fieldErrors.status = err;
        }
      }
    }
  }

  if (status === 409 && message.startsWith('Nhãn chuồng')) {
    fieldErrors.label = message;
  } else if (status === 403) {
    message = 'Bạn không có quyền thực hiện chức năng này';
  } else if (status === 404) {
    message = 'Không tìm thấy chuồng';
  } else if (status && status >= 500) {
    message = 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.';
  }

  return {
    status,
    message,
    fieldErrors,
    errors,
  };
};
