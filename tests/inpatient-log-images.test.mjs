import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as logImages from '../src/services/InpatientRecordService/logImages.ts';

const read = file =>
  readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
const MB = 1024 * 1024;

test('inpatient log photos: the BE limits, the same rule as exam photos', () => {
  assert.equal(logImages.INPATIENT_LOG_IMAGE_MAX_COUNT, 10);
  assert.deepEqual(logImages.INPATIENT_LOG_IMAGE_MIME_TYPES, [
    'image/jpeg',
    'image/png',
    'image/webp',
  ]);
  for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
    assert.equal(
      logImages.validateInpatientLogImage({ type, size: 5 * MB - 1 }),
      undefined,
      type
    );
  }
  // Busboy refuses a file that reaches the limit, so 5 MB itself is too big
  assert.match(
    logImages.validateInpatientLogImage({ type: 'image/jpeg', size: 5 * MB }),
    /nhỏ hơn 5 MB/
  );
  assert.match(
    logImages.validateInpatientLogImage({ type: 'image/gif', size: 100 }),
    /JPG, PNG hoặc WebP/
  );
  assert.match(
    logImages.validateInpatientLogImage({ type: 'image/png', size: 0 }),
    /rỗng/
  );
  assert.equal(logImages.INPATIENT_LOG_UPLOAD_TIMEOUT_MS, 180_000);
});

test('inpatient log request: JSON without photos, multipart with them', () => {
  const payload = {
    date: '2026-12-21',
    observations: 'Ăn hết khẩu phần',
    notes: undefined,
  };
  assert.equal(logImages.buildInpatientLogRequest(payload), payload);
  assert.equal(logImages.buildInpatientLogRequest(payload, []), payload);

  const a = new File(['a'], 'vet-thuong.jpg', { type: 'image/jpeg' });
  const b = new File(['b'], 'bang-gac.png', { type: 'image/png' });
  const form = logImages.buildInpatientLogRequest(payload, [a, b]);
  assert.ok(form instanceof FormData);
  assert.deepEqual(
    [...form.keys()],
    ['date', 'observations', 'images', 'images']
  );
  assert.equal(form.get('observations'), 'Ăn hết khẩu phần');
  assert.deepEqual(
    form.getAll('images').map(file => file.name),
    ['vet-thuong.jpg', 'bang-gac.png']
  );

  // A log with photos only: no text field at all
  const photosOnly = logImages.buildInpatientLogRequest({}, [a]);
  assert.deepEqual([...photosOnly.keys()], ['images']);
});

test('inpatient log photos shown: http(s) links only, each once', () => {
  assert.deepEqual(
    logImages.getInpatientLogImageUrls({
      imageUrls: [
        'https://res.cloudinary.com/demo/image/upload/a.jpg',
        'javascript:alert(1)',
        'https://res.cloudinary.com/demo/image/upload/a.jpg',
        'http://127.0.0.1:9997/qa/image/upload/v1/b.png',
        42,
      ],
    }),
    [
      'https://res.cloudinary.com/demo/image/upload/a.jpg',
      'http://127.0.0.1:9997/qa/image/upload/v1/b.png',
    ]
  );
  // Logs written before the BE change have no imageUrls
  assert.deepEqual(logImages.getInpatientLogImageUrls({}), []);
  assert.deepEqual(logImages.getInpatientLogImageUrls(null), []);
});

test('vet log form: up to 10 photos sent with the log, photos alone are enough', () => {
  const page = read('pages/InpatientCare/InpatientDetail.tsx');
  assert.match(page, /maxFiles=\{INPATIENT_LOG_IMAGE_MAX_COUNT\}/);
  assert.match(page, /validateFile=\{validateInpatientLogImage\}/);
  assert.match(page, /await addInpatientLog\(recordId, payload, logImages\)/);
  assert.match(
    page,
    /!payload\.observations && !payload\.notes && logImages\.length === 0/
  );
  assert.match(page, /'Nhập tình trạng, ghi chú hoặc thêm ảnh'/);
  // A save error shows by the buttons while the form is open, at the top otherwise
  assert.match(page, /\{!formOpen && errorAlert\}/);
  assert.ok(
    page.indexOf('{errorAlert && (') > page.indexOf('<ImagePicker'),
    'the form error sits under the picker'
  );
  // Saved, cancelled or a new log: no photo is carried over
  assert.equal(page.match(/setLogImages\(\[\]\)/g)?.length, 3);

  const service = read('services/InpatientRecordService/index.ts');
  assert.match(service, /buildInpatientLogRequest\(payload, images\)/);
  assert.match(service, /timeout: INPATIENT_LOG_UPLOAD_TIMEOUT_MS/);
});

test('log photos shown wherever the logs are: vet drawer, owner logs, pet timeline', () => {
  for (const file of [
    'pages/InpatientCare/InpatientDetail.tsx',
    'pages/PetProfile/components/PetInpatientLogs.tsx',
    'pages/PetProfile/components/PetTimeline.tsx',
  ]) {
    assert.match(
      read(file),
      /<MedicalRecordImages\s+urls=\{(getInpatientLogImageUrls\(log\)|images)\}\s+altLabel="Ảnh nhật ký nội trú"/,
      file
    );
  }
  // A log with photos only is not "no content" for the owner
  assert.match(
    read('pages/PetProfile/components/PetInpatientLogs.tsx'),
    /!observations && !notes && images\.length === 0/
  );
  // Exam photos keep their own wording
  assert.match(
    read('components/medical/MedicalRecordView.tsx'),
    /altLabel = 'Ảnh khám lâm sàng'/
  );
});
