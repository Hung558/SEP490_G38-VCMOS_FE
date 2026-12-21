import { useEffect, useState } from 'react';
import MedicalRecordService from '@/services/MedicalRecordService';
import {
  collectPrescriptionNotes,
  getInvoicePetId,
  getInvoiceRecordOrderId,
} from '@/services/InvoiceService';
import type { PrescriptionNote } from '@/services/InvoiceService';
import type { Invoice } from '@/types';

/**
 * 21/12: usage and note of the medicines on an issued bill, by product id. The
 * bill keeps no usage, so it is read again from the pet's records (one GET
 * /medical-records/pet/:petId, open to the receptionist, the admin and the
 * owner). If that fails the bill simply shows without it.
 */
export const useInvoicePrescriptionNotes = (
  invoice: Invoice
): Record<string, PrescriptionNote[]> => {
  const [notes, setNotes] = useState<Record<string, PrescriptionNote[]>>({});
  const petId = getInvoicePetId(invoice);
  const orderId = getInvoiceRecordOrderId(invoice);
  const hasProductLines = (invoice.items || []).some(
    item => item.type === 'Product'
  );

  useEffect(() => {
    setNotes({});
    if (!petId || !orderId || !hasProductLines) return;
    const controller = new AbortController();
    MedicalRecordService.getPetHistory(petId, { signal: controller.signal })
      .then(res => {
        if (controller.signal.aborted) return;
        setNotes(collectPrescriptionNotes(res.records || [], orderId));
      })
      .catch(() => {});
    return () => controller.abort();
  }, [petId, orderId, hasProductLines]);

  return notes;
};
