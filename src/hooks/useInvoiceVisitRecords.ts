import { useEffect, useMemo, useState } from 'react';
import MedicalRecordService from '@/services/MedicalRecordService';
import {
  collectInvoiceVisits,
  collectPrescriptionNotes,
  getInvoicePetId,
  getInvoiceRecordOrderId,
} from '@/services/InvoiceService';
import type { InvoiceVisit, PrescriptionNote } from '@/services/InvoiceService';
import type { Invoice, MedicalRecord } from '@/types';

/**
 * 21/12: what an issued bill reads again from the pet's records, as the bill
 * keeps none of it (one GET /medical-records/pet/:petId, open to the
 * receptionist, the admin and the owner): the usage and note of each
 * prescribed medicine, and the exams of its order for their visit PDF. If that
 * fails the bill simply shows without them.
 */
export const useInvoiceVisitRecords = (
  invoice: Invoice
): {
  prescriptionNotes: Record<string, PrescriptionNote[]>;
  visits: InvoiceVisit[];
} => {
  const [records, setRecords] = useState<MedicalRecord[]>([]);
  const petId = getInvoicePetId(invoice);
  const orderId = getInvoiceRecordOrderId(invoice);

  useEffect(() => {
    setRecords([]);
    if (!petId || !orderId) return;
    const controller = new AbortController();
    MedicalRecordService.getPetHistory(petId, { signal: controller.signal })
      .then(res => {
        if (!controller.signal.aborted) setRecords(res.records || []);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [petId, orderId]);

  return useMemo(
    () => ({
      prescriptionNotes: collectPrescriptionNotes(records, orderId),
      visits: collectInvoiceVisits(records, orderId),
    }),
    [records, orderId]
  );
};
