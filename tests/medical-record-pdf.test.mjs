import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as medical from '../src/services/MedicalRecordService/helpers.ts';
import * as invoice from '../src/services/InvoiceService/helpers.ts';
import { apiMedicalRecordPdf } from '../src/services/MedicalRecordService/urls.ts';
import { readBlobError } from '../src/services/01_axios/readBlobError.ts';

const read = file =>
  readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');

test('visit PDF: the BE route of one exam', () => {
  assert.equal(
    apiMedicalRecordPdf('6ae887e0730397f27ee389f2'),
    '/medical-records/service/6ae887e0730397f27ee389f2/pdf'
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
  assert.match(service, /throw await readBlobError\(error\)/);
  assert.match(service, /getPetHistory,\s*getPdf,\s*\}/);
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
  assert.match(button, /MedicalRecordService\.getPdf\(appointmentServiceId\)/);
  assert.match(
    button,
    /link\.download = getMedicalRecordPdfName\(orderCode, appointmentServiceId\)/
  );
  assert.match(
    button,
    /extractApiError\(error, 'Không tải được phiếu khám PDF'\)/
  );
  assert.match(button, /label = MEDICAL_RECORD_PDF_LABEL,/);
  assert.equal(medical.MEDICAL_RECORD_PDF_LABEL, 'Tải phiếu khám PDF');
  assert.match(button, /disabled=\{Boolean\(disabledReason\)\}/);
});

test('issued bill: one visit per exam of its order with a record, oldest first', () => {
  const ORDER = '6b28e16f73eb2b1e2e62c701';
  const visit = (id, status, orderId, name, createdAt) => ({
    createdAt,
    appointmentServiceId: {
      _id: id,
      status,
      orderId: { _id: orderId, code: 'APT-XWBLAE' },
      serviceId: name ? { _id: `cat-${id}`, name } : 'cat-id-only',
    },
  });
  const visits = invoice.collectInvoiceVisits(
    [
      visit('s2', 'Done', ORDER, 'QA Tiêm phòng dại', '2026-12-21T03:00:00Z'),
      visit('s1', 'Done', ORDER, 'QA Khám da liễu', '2026-12-21T02:00:00Z'),
      // Another visit of the pet, and a service of this order that was not done
      visit('s3', 'Done', '6b28e16f73eb2b1e2e62c702', 'Khám', '2026-12-01'),
      visit('s4', 'Cancelled', ORDER, 'Khám lại', '2026-12-21T04:00:00Z'),
      // The catalog service not populated: a plain name
      visit('s5', 'Done', ORDER, undefined, '2026-12-21T05:00:00Z'),
      { createdAt: '2026-12-21', appointmentServiceId: 's6' },
    ],
    ORDER
  );
  assert.deepEqual(visits, [
    {
      appointmentServiceId: 's1',
      serviceName: 'QA Khám da liễu',
      orderCode: 'APT-XWBLAE',
    },
    {
      appointmentServiceId: 's2',
      serviceName: 'QA Tiêm phòng dại',
      orderCode: 'APT-XWBLAE',
    },
    {
      appointmentServiceId: 's5',
      serviceName: 'Dịch vụ khám',
      orderCode: 'APT-XWBLAE',
    },
  ]);
  assert.deepEqual(invoice.collectInvoiceVisits(visits, undefined), []);
  // One exam: the plain label; several: each says its service
  assert.equal(medical.getMedicalRecordPdfLabel(), 'Tải phiếu khám PDF');
  assert.equal(
    medical.getMedicalRecordPdfLabel('QA Tiêm phòng dại'),
    'Tải phiếu khám PDF · QA Tiêm phòng dại'
  );
});

test('issued bill: the visit PDF buttons sit under the receipt PDF', () => {
  const view = read('components/invoice/InvoiceDetailView.tsx');
  const actionsAt = view.indexOf('{actions && <Space wrap>{actions}</Space>}');
  const visitsAt = view.indexOf('{visits.length > 0 && (');
  assert.ok(actionsAt > 0 && visitsAt > actionsAt, 'visits after the actions');
  assert.match(
    view.slice(visitsAt),
    /visits\.map\(visit => \(\s*<MedicalRecordPdfButton\s+key=\{visit\.appointmentServiceId\}\s+appointmentServiceId=\{visit\.appointmentServiceId\}\s+orderCode=\{visit\.orderCode\}\s+label=\{getMedicalRecordPdfLabel\(\s*visits\.length > 1 \? visit\.serviceName : undefined\s*\)\}/
  );
  const hook = read('hooks/useInvoiceVisitRecords.ts');
  assert.match(hook, /visits: collectInvoiceVisits\(records, orderId\)/);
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
