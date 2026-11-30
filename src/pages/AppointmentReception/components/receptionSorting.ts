import type {
  AppointmentStatus,
  ListStaffAppointmentsParams,
  ListStaffAppointmentsResponse,
  StaffAppointment,
} from '../../../types/api/appointment.api.ts';

type SortField = 'checkedInAt' | 'updatedAt' | 'cancelledAt' | 'endedAt';

export const getReceptionSortField = (
  status?: AppointmentStatus
): SortField | undefined => {
  switch (status) {
    case 'CheckedIn':
      return 'checkedInAt';
    case 'Done':
      // BE 30/11 stamps the moment an order becomes Done
      return 'endedAt';
    case 'InProgress':
    case 'Overdue':
      return 'updatedAt';
    case 'Cancelled':
      return 'cancelledAt';
    default:
      // All, Booked and WaitOwner retain the API's existing order.
      return undefined;
  }
};

const timestamp = (value: string | null | undefined): number => {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : -Infinity;
};

const sortTime = (item: StaffAppointment, field: SortField): number => {
  const value = timestamp(item[field]);
  // Orders finished before the BE added endedAt have none: keep the old updatedAt
  return value === -Infinity && field === 'endedAt'
    ? timestamp(item.updatedAt)
    : value;
};

export const sortReceptionAppointments = (
  items: readonly StaffAppointment[],
  status?: AppointmentStatus
): StaffAppointment[] => {
  const field = getReceptionSortField(status);
  if (!field) return [...items];
  // Stable ties preserve API order. Missing/invalid timestamps go last, never "now".
  return [...items].sort((a, b) => {
    const left = sortTime(a, field);
    const right = sortTime(b, field);
    return left === right ? 0 : left > right ? -1 : 1;
  });
};

type FetchPage = (
  params: ListStaffAppointmentsParams,
  options?: { signal?: AbortSignal }
) => Promise<ListStaffAppointmentsResponse>;

/**
 * The existing API has no sort parameter and caps each request at 100 records.
 * Sort the entire filtered result BEFORE slicing the UI page, never just a page.
 * Cache one complete result per filter/revision so UI pagination makes no new reads.
 */
export const createReceptionAppointmentLoader = (fetchPage: FetchPage) => {
  let cached: { key: string; items: StaffAppointment[] } | undefined;
  return async (
    params: ListStaffAppointmentsParams,
    { signal, revision = 0 }: { signal?: AbortSignal; revision?: number } = {}
  ): Promise<ListStaffAppointmentsResponse> => {
    signal?.throwIfAborted();
    if (!getReceptionSortField(params.status)) {
      cached = undefined;
      return fetchPage(params, { signal });
    }
    const { page = 1, limit = 10, ...filters } = params;
    const key = JSON.stringify([filters, revision]);
    if (cached?.key !== key) {
      const items: StaffAppointment[] = [];
      const seen = new Set<string>();
      let total = 0;
      let batchSize = 100;
      for (let current = 1; ; current++) {
        signal?.throwIfAborted();
        const response = await fetchPage(
          { ...filters, page: current, limit: batchSize },
          { signal }
        );
        signal?.throwIfAborted();
        const pagination = response.pagination;
        if (current === 1) {
          total = pagination?.total;
          batchSize = pagination?.limit;
        }
        if (
          !Number.isSafeInteger(total) ||
          total < 0 ||
          !Number.isSafeInteger(batchSize) ||
          batchSize < 1 ||
          batchSize > 100 ||
          pagination?.total !== total ||
          pagination?.limit !== batchSize ||
          pagination?.page !== current ||
          !Array.isArray(response.data) ||
          response.data.length !== Math.min(batchSize, total - items.length)
        ) {
          throw new Error(
            'Danh sách lịch hẹn đã thay đổi hoặc chưa tải đủ. Vui lòng làm mới.'
          );
        }
        for (const item of response.data) {
          if (!item._id || seen.has(item._id)) {
            throw new Error(
              'Danh sách lịch hẹn đã thay đổi. Vui lòng làm mới.'
            );
          }
          seen.add(item._id);
          items.push(item);
        }
        if (items.length >= total) break;
      }
      cached = { key, items: sortReceptionAppointments(items, params.status) };
    }
    return {
      data: cached.items.slice((page - 1) * limit, page * limit),
      pagination: {
        page,
        limit,
        total: cached.items.length,
        totalPages: Math.ceil(cached.items.length / limit),
      },
    };
  };
};
