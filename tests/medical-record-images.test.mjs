import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import * as medical from '../src/services/MedicalRecordService/helpers.ts';
import { selectImageFiles } from '../src/components/common/ImagePicker/selection.ts';

const read = path =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const PRODUCT = '6ae887e0730397f27ee389f2';
const SAVED_1 =
  'https://res.cloudinary.com/demo/image/upload/v1/medical-records/a/skin_1.jpg';
const SAVED_2 =
  'https://res.cloudinary.com/demo/image/upload/v1/medical-records/a/skin_2.png';
const SAVED_3 =
  'https://res.cloudinary.com/demo/image/upload/v1/medical-records/a/skin_3.webp';

const photo = (name = 'tai.jpg', type = 'image/jpeg', size = 4, modified = 1) =>
  new File([new Uint8Array(size)], name, { type, lastModified: modified });

const payload = () =>
  medical.buildMedicalRecordPayload({
    subjectiveNote: 'Hệ thống tự điền',
    objectiveNote: ' Tai đỏ ',
    assessment: '',
    plan: ' Vệ sinh tai ',
    notes: '',
    weight: 8.8,
    prescriptions: [
      {
        productId: PRODUCT,
        dosage: '1 viên',
        frequency: '2 lần/ngày',
        durationDays: 5,
      },
    ],
  });

test('no photo change keeps the JSON body without imageUrls, so the BE keeps every saved photo', () => {
  const body = payload();
  for (const changes of [
    undefined,
    { savedUrls: [SAVED_1, SAVED_2], removedUrls: [], newFiles: [] },
    // A link that is no longer on the record changes nothing
    { savedUrls: [SAVED_1], removedUrls: [SAVED_3], newFiles: [] },
    { savedUrls: undefined, removedUrls: [SAVED_1], newFiles: [] },
  ]) {
    const request = medical.buildMedicalRecordRequest(body, changes);
    assert.ok(!(request instanceof FormData));
    assert.deepEqual(request, body);
    assert.equal('imageUrls' in request, false);
  }
});

test('removing saved photos sends JSON with the kept links in their saved order', () => {
  const request = medical.buildMedicalRecordRequest(payload(), {
    savedUrls: [SAVED_1, SAVED_2, SAVED_3],
    removedUrls: [SAVED_2],
    newFiles: [],
  });
  assert.ok(!(request instanceof FormData));
  assert.deepEqual(request.imageUrls, [SAVED_1, SAVED_3]);
  assert.equal(request.plan, 'Vệ sinh tai');

  const allRemoved = medical.buildMedicalRecordRequest(payload(), {
    savedUrls: [SAVED_1, SAVED_2],
    removedUrls: [SAVED_2, SAVED_1],
    newFiles: [],
  });
  assert.deepEqual(allRemoved.imageUrls, []);
});

test('new photos switch to multipart: text as strings, arrays as JSON strings, files in images', () => {
  const first = photo('tai-trai.jpg');
  const second = photo('tai-phai.webp', 'image/webp');
  const form = medical.buildMedicalRecordRequest(payload(), {
    savedUrls: [SAVED_1],
    removedUrls: [],
    newFiles: [first, second],
  });
  assert.ok(form instanceof FormData);
  assert.equal(form.get('objectiveNote'), 'Tai đỏ');
  // Empty text is still sent, so a cleared section is cleared on the BE too
  assert.equal(form.get('assessment'), '');
  assert.equal(form.get('notes'), '');
  assert.equal(form.get('plan'), 'Vệ sinh tai');
  assert.equal(form.get('weight'), '8.8');
  assert.deepEqual(JSON.parse(form.get('prescriptions')), [
    {
      productId: PRODUCT,
      dosage: '1 viên',
      frequency: '2 lần/ngày',
      durationDays: 5,
    },
  ]);
  // Nothing removed: no imageUrls, so the BE keeps the saved photo and appends
  assert.equal(form.has('imageUrls'), false);
  assert.equal(form.has('subjectiveNote'), false);
  assert.equal(form.has('waitingCageId'), false);
  assert.deepEqual(
    form.getAll('images').map(file => [file.name, file.type]),
    [
      ['tai-trai.jpg', 'image/jpeg'],
      ['tai-phai.webp', 'image/webp'],
    ]
  );
});

test('removing and adding together sends the kept links as a JSON string, "[]" when none is kept', () => {
  const form = medical.buildMedicalRecordRequest(payload(), {
    savedUrls: [SAVED_1, SAVED_2],
    removedUrls: [SAVED_1],
    newFiles: [photo()],
  });
  assert.equal(form.get('imageUrls'), JSON.stringify([SAVED_2]));

  const cleared = medical.buildMedicalRecordRequest(payload(), {
    savedUrls: [SAVED_1],
    removedUrls: [SAVED_1],
    newFiles: [photo()],
  });
  assert.equal(cleared.get('imageUrls'), '[]');

  // No weight typed: the pet's weight is left alone in multipart too
  const noWeight = medical.buildMedicalRecordRequest(
    medical.buildMedicalRecordPayload({ weight: null }),
    { savedUrls: [], removedUrls: [], newFiles: [photo()] }
  );
  assert.equal(noWeight.has('weight'), false);
  assert.equal(noWeight.get('prescriptions'), '[]');
});

test('a photo is checked like the BE: JPG/PNG/WebP and under 5 MB, since 5 MB itself is refused', () => {
  const max = medical.MEDICAL_IMAGE_MAX_BYTES;
  assert.equal(max, 5 * 1024 * 1024);
  assert.equal(medical.MEDICAL_IMAGE_MAX_COUNT, 10);
  for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
    assert.equal(
      medical.validateMedicalRecordImage({ type, size: 10 }),
      undefined
    );
  }
  assert.equal(
    medical.validateMedicalRecordImage({ type: 'image/jpeg', size: max - 1 }),
    undefined
  );
  assert.match(
    medical.validateMedicalRecordImage({ type: 'image/jpeg', size: max }),
    /nhỏ hơn 5 MB/
  );
  assert.match(
    medical.validateMedicalRecordImage({ type: 'image/gif', size: 10 }),
    /JPG, PNG hoặc WebP/
  );
  assert.match(
    medical.validateMedicalRecordImage({ type: 'application/pdf', size: 10 }),
    /JPG, PNG hoặc WebP/
  );
  assert.match(
    medical.validateMedicalRecordImage({ type: 'image/png', size: 0 }),
    /rỗng/
  );
});

test('the picker takes only as many new photos as the record has room for', () => {
  const result = selectImageFiles(
    [],
    [photo('1.jpg'), photo('2.jpg'), photo('3.jpg')],
    2,
    medical.validateMedicalRecordImage
  );
  assert.deepEqual(
    result.files.map(file => file.name),
    ['1.jpg', '2.jpg']
  );
  assert.match(result.error, /tối đa 2 ảnh/);
});

test('only plain http(s) photo links are shown, each once', () => {
  assert.deepEqual(medical.getMedicalRecordImageUrls(null), []);
  assert.deepEqual(medical.getMedicalRecordImageUrls({}), []);
  assert.deepEqual(
    medical.getMedicalRecordImageUrls({
      imageUrls: [
        SAVED_1,
        'javascript:alert(1)',
        'data:image/png;base64,AAAA',
        'https://user:secret@res.cloudinary.com/x.jpg',
        'not a link',
        SAVED_1,
        SAVED_2,
      ],
    }),
    [SAVED_1, SAVED_2]
  );
});

test('the pet timeline label counts medicines and shown photos', () => {
  assert.equal(medical.describeRecordAttachments(null), '');
  assert.equal(
    medical.describeRecordAttachments({ prescriptions: [], imageUrls: [] }),
    ''
  );
  assert.equal(
    medical.describeRecordAttachments({ prescriptions: [{}, {}] }),
    '2 thuốc'
  );
  assert.equal(
    medical.describeRecordAttachments({
      prescriptions: [],
      imageUrls: [SAVED_1, SAVED_2, 'javascript:alert(1)'],
    }),
    '2 ảnh'
  );
  assert.equal(
    medical.describeRecordAttachments({
      prescriptions: [{}],
      imageUrls: [SAVED_3],
    }),
    '1 thuốc · 1 ảnh'
  );
  assert.match(
    read('src/pages/PetProfile/components/PetTimeline.tsx'),
    /'Hồ sơ chi tiết',\s*describeRecordAttachments\(service\.medicalRecord\)/
  );
});

const renderView = record => {
  const require = createRequire(import.meta.url);
  const compiled = ts.transpileModule(
    read('src/components/medical/MedicalRecordView.tsx'),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    }
  ).outputText;
  const module = { exports: {} };
  runInNewContext(compiled, {
    module,
    exports: module.exports,
    require: name =>
      name === '@/services/MedicalRecordService' ? medical : require(name),
  });
  return renderToStaticMarkup(
    createElement(module.exports.default, { record, showHeader: false })
  );
};

test('the read-only record shows the saved photos and drops unsafe links', () => {
  const base = {
    subjectiveNote: 'Bé gãi tai',
    objectiveNote: 'Tai đỏ',
    assessment: 'Viêm tai',
    plan: 'Vệ sinh tai',
    prescriptions: [],
    status: 'Draft',
  };
  const html = renderView({
    ...base,
    imageUrls: [SAVED_1, 'javascript:alert(1)', SAVED_2],
  });
  assert.ok(html.includes('Ảnh khám lâm sàng'));
  const sources = [...html.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)].map(
    match => match[1]
  );
  assert.deepEqual(sources, [SAVED_1, SAVED_2]);
  assert.match(html, /alt="Ảnh khám lâm sàng 1"/);
  assert.doesNotMatch(html, /javascript:/);

  for (const record of [base, { ...base, imageUrls: [] }]) {
    const plain = renderView(record);
    assert.ok(!plain.includes('Ảnh khám lâm sàng'));
    assert.doesNotMatch(plain, /<img/);
  }
});

test('the exam form picks photos with the shared picker and sends them on save and on completion', () => {
  const field = read('src/pages/ExamRecord/components/ExamImagesField.tsx');
  assert.match(field, /<ImagePicker\b/);
  assert.doesNotMatch(field, /type=["']file["']|<Upload\b/);
  assert.match(field, /validateFile=\{validateMedicalRecordImage\}/);
  const form = read('src/pages/ExamRecord/components/SoapForm.tsx');
  assert.match(form, /<ExamImagesField\b/);
  assert.equal(
    form.match(/buildMedicalRecordRequest\(/g)?.length,
    2,
    'Lưu nháp and Hoàn tất both send the photo changes'
  );
  // The picker keeps its own error of the last selection: each save starts a
  // new picker, so an old "tối đa N ảnh" never stays after the photos are saved
  assert.match(field, /<ImagePicker\s+key=\{pickerKey\}/);
  assert.equal(
    form.match(/resetImageErrors\(\);/g)?.length,
    2,
    'Lưu nháp and Hoàn tất both start with a new picker'
  );
});
