import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as medical from '../src/services/MedicalRecordService/helpers.ts';
import * as invoice from '../src/services/InvoiceService/helpers.ts';
import {
  apiMedicalRecordOrderPdf,
  apiMedicalRecordPdf,
} from '../src/services/MedicalRecordService/urls.ts';
import { readBlobError } from '../src/services/01_axios/readBlobError.ts';

const read = file =>
  readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');

test('visit PDF: the BE route of one exam', () => {
  assert.equal(
    apiMedicalRecordPdf('6ae887e0730397f27ee389f2'),
    '/medical-records/service/6ae887e0730397f27ee389f2/pdf'
  );
});

test('visit PDF: the BE route of a whole booking (22/12, BE PR #98)', () => {
  assert.equal(
    apiMedicalRecordOrderPdf('6b29302281769b9e2132c65b'),
    '/medical-records/order/6b29302281769b9e2132c65b/pdf'
  );
});

test('booking visit PDF: named like the BE names it, phieu-kham-tong-<order code>', () => {
  assert.equal(
    medical.getOrderVisitPdfName('APT-DM2201'),
    'phieu-kham-tong-APT-DM2201.pdf'
  );
  // No order code (an inpatient bill carries only the stay's order id): the id
  assert.equal(
    medical.getOrderVisitPdfName(undefined, '6b29302281769b9e2132c65b'),
    'phieu-kham-tong-6b29302281769b9e2132c65b.pdf'
  );
  assert.equal(
    medical.getOrderVisitPdfName('APT/1 2"x'),
    'phieu-kham-tong-APT12x.pdf'
  );
  assert.equal(
    medical.getOrderVisitPdfName(null, null),
    'phieu-kham-tong-appointment-order.pdf'
  );
  // The one-exam PDF keeps its own name
  assert.equal(
    medical.getMedicalRecordPdfName('APT-DM2201'),
    'phieu-kham-APT-DM2201.pdf'
  );
});

test('visit PDF: named like the BE names it, by order code', () => {
  assert.equal(
    medical.getMedicalRecordPdfName('APT-BKWL5C'),
    'phieu-kham-APT-BKWL5C.pdf'
  );
  // No order code: the exam id, as the BE does; odd characters are dropped
  assert.equal(
    medical.getMedicalRecordPdfName('', '6ae887e0730397f27ee389f2'),
    'phieu-kham-6ae887e0730397f27ee389f2.pdf'
  );
  assert.equal(
    medical.getMedicalRecordPdfName('APT/1 2"x'),
    'phieu-kham-APT12x.pdf'
  );
  assert.equal(
    medical.getMedicalRecordPdfName(undefined, null),
    'phieu-kham-medical-record.pdf'
  );
});

test('visit PDF: only the roles the BE lets download it; groomers get 403', () => {
  for (const role of ['Veterinarian', 'Receptionist', 'Admin', 'PetOwner']) {
    assert.equal(medical.canDownloadMedicalRecordPdf(role), true, role);
  }
  for (const role of ['Groomer', '', undefined, null, 'petowner']) {
    assert.equal(medical.canDownloadMedicalRecordPdf(role), false, role);
  }
});

test('exam page: PDF once the exam is done or read only, never while examining', () => {
  const draft = { status: 'Draft' };
  const locked = { status: 'Finalized' };
  for (const status of ['Done', 'Cancelled', 'Overdue']) {
    assert.equal(medical.canExportExamRecordPdf(status, draft), true, status);
  }
  for (const status of ['InProgress', 'Waiting', 'Booked', undefined]) {
    assert.equal(medical.canExportExamRecordPdf(status, draft), false, status);
  }
  // Locked after payment: read only whatever the service says
  assert.equal(medical.canExportExamRecordPdf('Done', locked), true);
  // No record yet: nothing to print
  for (const status of ['Done', 'Cancelled', 'Overdue']) {
    assert.equal(medical.canExportExamRecordPdf(status, null), false, status);
  }
});

test('blob errors: the JSON the BE sends inside the blob is read back', async () => {
  const jsonError = {
    response: {
      status: 404,
      data: new Blob([
        JSON.stringify({
          message: 'Chưa có hồ sơ bệnh án cho dịch vụ khám này',
        }),
      ]),
    },
  };
  assert.equal(await readBlobError(jsonError), jsonError);
  assert.deepEqual(jsonError.response.data, {
    message: 'Chưa có hồ sơ bệnh án cho dịch vụ khám này',
  });

  const htmlError = { response: { data: new Blob(['<html>502</html>']) } };
  await readBlobError(htmlError);
  assert.equal(htmlError.response.data, null);

  const plainError = { response: { data: { message: 'x' } } };
  await readBlobError(plainError);
  assert.deepEqual(plainError.response.data, { message: 'x' });

  const networkError = new Error('Network Error');
  assert.equal(await readBlobError(networkError), networkError);
});

test('visit PDF: fetched as a blob with the token, errors read like the receipt', () => {
  const service = read('services/MedicalRecordService/index.ts');
  const invoice = read('services/InvoiceService/index.ts');
  assert.match(
    service,
    /api\.get\(apiMedicalRecordPdf\(appointmentServiceId\), \{\s*responseType: 'blob',/
  );
  assert.match(
    service,
    /api\.get\(apiMedicalRecordOrderPdf\(orderId\), \{\s*responseType: 'blob',/
  );
  assert.equal(service.match(/throw await readBlobError\(error\)/g)?.length, 2);
  assert.match(service, /getPetHistory,\s*getPdf,\s*getOrderPdf,\s*\}/);
  // One shared reader for both PDFs
  assert.match(
    invoice,
    /import \{ readBlobError \} from '\.\.\/01_axios\/readBlobError'/
  );
  assert.doesNotMatch(invoice, /const readBlobError/);
});

test('visit PDF button: hidden for roles the BE refuses, names the file, toasts the BE message', () => {
  const button = read('components/medical/MedicalRecordPdfButton.tsx');
  assert.match(
    button,
    /if \(!canDownloadMedicalRecordPdf\(role\)\) return null;/
  );
  // One exam, or (22/12) the whole booking when given an order id
  assert.match(
    button,
    /const blob = orderId\s*\?\s*await MedicalRecordService\.getOrderPdf\(orderId\)\s*:\s*await MedicalRecordService\.getPdf\(appointmentServiceId as string\);/
  );
  assert.match(
    button,
    /link\.download = orderId\s*\?\s*getOrderVisitPdfName\(orderCode, orderId\)\s*:\s*getMedicalRecordPdfName\(orderCode, appointmentServiceId\);/
  );
  // 22/12 "In phiếu khám": the tab opens before the request (no popup block),
  // gets the blob instead of a download, and closes again on an error
  assert.match(button, /mode = 'download',/);
  assert.match(
    button,
    /const tab = isPrint \? window\.open\('', '_blank'\) : null;\s*setLoading\(true\);/
  );
  assert.match(
    button,
    /if \(tab\) \{\s*tab\.location\.href = url;\s*\} else \{\s*const link = document\.createElement\('a'\);/
  );
  assert.match(button, /\} catch \(error\) \{\s*tab\?\.close\(\);/);
  assert.match(
    button,
    /icon=\{isPrint \? <PrinterOutlined \/> : <FilePdfOutlined \/>\}/
  );
  assert.equal(medical.MEDICAL_RECORD_PRINT_LABEL, 'In phiếu khám');
  // Exactly one of the two ids
  assert.match(
    button,
    /\| \{ appointmentServiceId: string; orderId\?: never \}\s*\| \{ orderId: string; appointmentServiceId\?: never \};/
  );
  assert.match(
    button,
    /extractApiError\(error, 'Không tải được phiếu khám PDF'\)/
  );
  assert.match(
    button,
    /\{label \?\?\s*\(isPrint \? MEDICAL_RECORD_PRINT_LABEL : MEDICAL_RECORD_PDF_LABEL\)\}/
  );
  assert.equal(medical.MEDICAL_RECORD_PDF_LABEL, 'Tải phiếu khám PDF');
  assert.match(button, /disabled=\{Boolean\(disabledReason\)\}/);
});

test('issued bill (22/12): its booking is the order, or the stay order of an inpatient bill; none without either', () => {
  assert.equal(invoice.getInvoiceRecordOrderId({ orderId: 'o1' }), 'o1');
  assert.equal(
    invoice.getInvoiceRecordOrderId({
      orderId: { _id: 'o2', code: 'APT-DM2201' },
    }),
    'o2'
  );
  // The BE populates the stay without its order: the order id comes as a string
  assert.equal(
    invoice.getInvoiceRecordOrderId({
      orderId: null,
      inpatientRecordId: { _id: 'ip1', orderId: 'o3' },
    }),
    'o3'
  );
  assert.equal(
    invoice.getInvoiceRecordOrderId({ orderId: null, inpatientRecordId: null }),
    undefined
  );
  // The bill no longer lists one PDF per exam
  assert.equal(invoice.collectInvoiceVisits, undefined);
  assert.equal(medical.getMedicalRecordPdfLabel, undefined);
});

test('issued bill: one visit PDF for the whole booking (print, then download), under the receipt PDF', () => {
  const view = read('components/invoice/InvoiceDetailView.tsx');
  assert.match(
    view,
    /const recordOrderId = getInvoiceRecordOrderId\(invoice\);/
  );
  const actionsAt = view.indexOf('{actions && <Space wrap>{actions}</Space>}');
  const pdfAt = view.indexOf('{recordOrderId && (');
  assert.ok(actionsAt > 0 && pdfAt > actionsAt, 'the PDF after the actions');
  assert.match(
    view.slice(pdfAt),
    /^\{recordOrderId && \(\s*<Space wrap>\s*<MedicalRecordPdfButton\s+mode="print"\s+orderId=\{recordOrderId\}\s+orderCode=\{orderCode\}\s*\/>\s*<MedicalRecordPdfButton\s+orderId=\{recordOrderId\}\s+orderCode=\{orderCode\}\s*\/>\s*<\/Space>\s*\)\}/
  );
  // The booking's print and download only: no per-exam list any more
  assert.equal(view.match(/<MedicalRecordPdfButton/g)?.length, 2);
  assert.doesNotMatch(view, /visits/);
  const hook = read('hooks/useInvoiceVisitRecords.ts');
  assert.doesNotMatch(hook, /visits/);
  // Every bill with a pet and an order reads the records, medicines or not
  assert.match(hook, /if \(!petId \|\| !orderId\) return;/);
});

test('visit PDF button: in the record modal, the history list, the exam page and the timeline', () => {
  const modal = read('components/medical/MedicalRecordModal.tsx');
  assert.match(
    modal,
    /<MedicalRecordPdfButton\s+appointmentServiceId=\{appointmentServiceId\}\s+orderCode=\{getRecordOrderCode\(record\)\}/
  );

  const history = read('components/medical/PetMedicalHistory.tsx');
  assert.match(
    history,
    /const serviceId = getRecordServiceRef\(record\)\?\._id;/
  );
  assert.match(
    history,
    /<MedicalRecordPdfButton\s+appointmentServiceId=\{serviceId\}\s+orderCode=\{getRecordOrderCode\(record\)\}/
  );

  const exam = read('pages/ExamRecord/index.tsx');
  assert.match(exam, /\{canExportExamRecordPdf\(status, record\) && \(/);
  assert.match(
    exam,
    /disabledReason=\{formDirty \? EXAM_PDF_UNSAVED_HINT : undefined\}/
  );
  assert.match(exam, /onDirtyChange=\{setFormDirty\}/);
  const form = read('pages/ExamRecord/components/SoapForm.tsx');
  assert.match(
    form,
    /onDirtyChange\?\.\(dirty\);\s*return \(\) => onDirtyChange\?\.\(false\);/
  );

  const timeline = read('pages/PetProfile/components/PetTimeline.tsx');
  assert.match(
    timeline,
    /<MedicalRecordPdfButton\s+size="small"\s+appointmentServiceId=\{appointmentServiceId\}\s+orderCode=\{orderCode\}/
  );
  assert.match(timeline, /appointmentServiceId=\{service\._id\}/);
  assert.match(timeline, /orderCode=\{item\.code\}/);
});
