import { useEffect, useMemo, useState } from 'react';
import MedicalRecordService from '@/services/MedicalRecordService';
import {
  collectPrescriptionNotes,
  getInvoicePetId,
  getInvoiceRecordOrderId,
} from '@/services/InvoiceService';
import type { PrescriptionNote } from '@/services/InvoiceService';
import type { Invoice, MedicalRecord } from '@/types';

/**
 * 21/12: what an issued bill reads again from the pet's records, as the bill
 * keeps none of it (one GET /medical-records/pet/:petId, open to the
 * receptionist, the admin and the owner): the usage and note of each
 * prescribed medicine. If that fails the bill simply shows without them.
 * 22/12: the bill's visit PDF is now one for the whole booking (BE PR #98), so
 * it no longer needs the exams listed here.
 */
export const useInvoiceVisitRecords = (
  invoice: Invoice
): {
  prescriptionNotes: Record<string, PrescriptionNote[]>;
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
    }),
    [records, orderId]
  );
};
