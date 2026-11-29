import type { InpatientPage, InpatientRecord } from './types.ts';
import { clinicDate } from './helpers.ts';

/** Read every server page before filtering, never just the visible page. */
export async function collectInpatientPages(
  loadPage: (page: number) => Promise<InpatientPage<InpatientRecord>>,
  signal?: AbortSignal
): Promise<InpatientRecord[]> {
  const records = new Map<string, InpatientRecord>();
  let page = 1;
  let totalPages = 1;
  do {
    signal?.throwIfAborted();
    const data = await loadPage(page);
    signal?.throwIfAborted();
    data.items.forEach(record => records.set(record._id, record));
    totalPages = data.totalPages;
    page += 1;
  } while (page <= totalPages);
  return [...records.values()];
}

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();

export function filterDischargedRecords(
  records: InpatientRecord[],
  filters: { search?: string; from?: string; to?: string }
): InpatientRecord[] {
  const query = normalize(filters.search || '');
  return records.filter(record => {
    if (record.status !== 'Discharged') return false;
    const date = record.dischargedAt ? clinicDate(record.dischargedAt) : '';
    if ((filters.from || filters.to) && !date) return false;
    if (filters.from && date < filters.from) return false;
    if (filters.to && date > filters.to) return false;
    const pet = typeof record.petId === 'object' ? record.petId : null;
    const order = typeof record.orderId === 'object' ? record.orderId : null;
    const cage = typeof record.cageId === 'object' ? record.cageId : null;
    const vet =
      typeof record.attendingVetId === 'object' ? record.attendingVetId : null;
    return (
      !query ||
      normalize(
        [pet?.name, pet?.code, order?.code, cage?.label, vet?.fullName]
          .filter(Boolean)
          .join(' ')
      ).includes(query)
    );
  });
}
