import { useEffect, useMemo, useState } from 'react';
import PetTimelineService, {
  getAdmittedOrderIds,
  getInpatientLookupPetIds,
} from '@/services/PetTimelineService';
import type { PetTimelinePage } from '@/services/PetTimelineService';

/**
 * 29/11: ids of the orders whose pet is admitted (see inpatientStays.ts). One
 * timeline request per pet at the clinic; reloads whenever `orders` changes
 * (a list refresh), so a discharge shows after the next refresh.
 */
export const useActiveInpatientOrders = (
  orders: readonly { petId?: unknown; derivedStatus?: string }[],
  enabled = true
): Set<string> => {
  const [admitted, setAdmitted] = useState<Set<string>>(() => new Set());
  const petIds = useMemo(() => getInpatientLookupPetIds(orders), [orders]);

  useEffect(() => {
    if (!enabled || petIds.length === 0) {
      setAdmitted(new Set());
      return;
    }
    const controller = new AbortController();
    Promise.allSettled(
      petIds.map(petId =>
        PetTimelineService.listPetTimeline(
          petId,
          { limit: 1 },
          controller.signal
        )
      )
    ).then(results => {
      if (controller.signal.aborted) return;
      const pages = results.flatMap(result =>
        result.status === 'fulfilled' ? [result.value as PetTimelinePage] : []
      );
      setAdmitted(getAdmittedOrderIds(pages));
    });
    return () => controller.abort();
  }, [enabled, petIds, orders]);

  return admitted;
};
