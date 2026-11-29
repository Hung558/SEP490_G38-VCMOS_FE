import type { PetTimelinePage } from './types.ts';

/**
 * 29/11 (user's choice): an order is "Đang nội trú" while its pet has an Admitted
 * inpatient record for it. The BE keeps such an order at WaitOwner and only the
 * vet reads /inpatient-records, but every role reads the pet timeline, whose
 * `activeInpatient` is that record (a pet has at most one). After discharge it is
 * gone, so the order is "Chờ chủ đón" again and can be billed.
 */
export const INPATIENT_STAY_LABEL = 'Đang nội trú';

/** Orders whose pet is at the clinic may hold an inpatient stay */
export const INPATIENT_LOOKUP_STATUSES = [
  'CheckedIn',
  'InProgress',
  'WaitOwner',
] as const;

const refId = (ref: unknown): string | undefined => {
  if (typeof ref === 'string') return ref || undefined;
  if (ref && typeof ref === 'object' && '_id' in ref) {
    const id = (ref as { _id?: unknown })._id;
    return typeof id === 'string' && id ? id : undefined;
  }
  return undefined;
};

/** The pets to look up: those of orders at the clinic, each once, sorted */
export const getInpatientLookupPetIds = (
  orders: readonly { petId?: unknown; derivedStatus?: string }[]
): string[] =>
  [
    ...new Set(
      orders
        .filter(order =>
          (INPATIENT_LOOKUP_STATUSES as readonly string[]).includes(
            order.derivedStatus ?? ''
          )
        )
        .map(order => refId(order.petId))
        .filter((id): id is string => Boolean(id))
    ),
  ].sort();

/** The orders with an Admitted stay, from the pets' timelines */
export const getAdmittedOrderIds = (
  pages: readonly Pick<PetTimelinePage, 'activeInpatient'>[]
): Set<string> =>
  new Set(
    pages
      .map(page =>
        page.activeInpatient?.status === 'Admitted'
          ? refId(page.activeInpatient.orderId)
          : undefined
      )
      .filter((id): id is string => Boolean(id))
  );
