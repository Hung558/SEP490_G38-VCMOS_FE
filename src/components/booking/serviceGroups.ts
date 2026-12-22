import type { ServiceCategory } from '../../services/ServiceService/types';

export type BookingServiceGroup = 'medical' | 'other';

export const BOOKING_SERVICE_GROUP_OPTIONS = [
  { value: 'medical', label: 'Khám chữa bệnh' },
  { value: 'other', label: 'Dịch vụ khác' },
] satisfies { value: BookingServiceGroup; label: string }[];

/**
 * Booking groups follow the catalog category, NOT requiredRole (which can be
 * overridden for staff assignment). Preventive care, diagnostics and inpatient
 * treatment are medical; only Grooming is non-medical in the current taxonomy.
 * Keep this exhaustive so adding a category requires an explicit decision.
 */
const CATEGORY_GROUP: Record<ServiceCategory, BookingServiceGroup> = {
  Examination: 'medical',
  Vaccination: 'medical',
  Grooming: 'other',
  Paraclinical: 'medical',
  Inpatient: 'medical',
};

export const getBookingServiceGroup = (
  category?: string
): BookingServiceGroup | undefined =>
  category && Object.hasOwn(CATEGORY_GROUP, category)
    ? CATEGORY_GROUP[category as ServiceCategory]
    : undefined;

/** BE 22/12 (`2ac489e`): Inpatient services are prescribed by the vet after an
 * exam (/inpatient-records). Online booking, walk-in and the reception "Thêm
 * dịch vụ" reject them, so they are never offered for booking.
 */
export const isDirectlyBookableCategory = (category?: string | null): boolean =>
  category !== 'Inpatient';

/** Active and allowed in online booking / walk-in. */
export const isBookableService = (
  service: { category?: string | null; status?: string } | null | undefined
): boolean =>
  service?.status === 'Active' && isDirectlyBookableCategory(service.category);

/** Filter options only. Never use this view to prune selected services/payloads.
 * Unknown categories fail closed until the mapping is explicitly extended.
 */
export const filterBookingServices = <
  T extends { category?: string; status?: string },
>(
  services: readonly T[] | null | undefined,
  group: BookingServiceGroup
): T[] =>
  (services ?? []).filter(
    service =>
      isBookableService(service) &&
      getBookingServiceGroup(service.category) === group
  );

export const BOOKING_SERVICE_GROUP_EMPTY_MESSAGE =
  'Không có dịch vụ đang hoạt động trong nhóm này.';

interface BookingServiceSelection {
  serviceId: string;
  isEmergency?: boolean;
  sequenceNo?: number;
}

/** The multi-select emits ALL selected IDs, including choices hidden by a tab.
 * Validate against the full active catalog, not the currently visible group.
 * Keep settings and ordering; only explicit select/remove actions change them.
 */
export const updateBookingServiceSelection = (
  selected: readonly BookingServiceSelection[],
  newIds: readonly string[],
  services: readonly { _id: string; status?: string; category?: string }[]
): BookingServiceSelection[] => {
  const activeIds = new Set(services.filter(isBookableService).map(s => s._id));
  return newIds
    .filter(id => activeIds.has(id))
    .map((id, index) => {
      const existing = selected.find(service => service.serviceId === id);
      return {
        ...existing,
        serviceId: id,
        sequenceNo: index + 1,
        isEmergency: existing?.isEmergency ?? false,
      };
    });
};
