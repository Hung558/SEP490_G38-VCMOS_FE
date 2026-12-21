import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as medical from '../src/services/MedicalRecordService/helpers.ts';

const AMOX = '6ae887e0730397f27ee389f2';
const VITAMIN = '6ae887e0730397f27ee389f3';

const row = productId => ({
  productId,
  dosage: '1 viên',
  frequency: 'sau ăn',
  durationDays: 1,
});

test('the second line with the same medicine points to the first one', () => {
  const rows = [row(AMOX), row(AMOX)];
  assert.equal(medical.findDuplicatePrescriptionIndex(rows, 0), -1);
  assert.equal(medical.findDuplicatePrescriptionIndex(rows, 1), 0);
});

test('every later copy points to the first line, other medicines pass', () => {
  const rows = [row(AMOX), row(VITAMIN), row(AMOX), row(` ${VITAMIN} `)];
  assert.equal(medical.findDuplicatePrescriptionIndex(rows, 1), -1);
  assert.equal(medical.findDuplicatePrescriptionIndex(rows, 2), 0);
  // Ids are compared after trimming
  assert.equal(medical.findDuplicatePrescriptionIndex(rows, 3), 1);
});

test('empty, removed or missing lines are never duplicates', () => {
  const rows = [row(''), row(''), undefined, null, row(AMOX)];
  assert.equal(medical.findDuplicatePrescriptionIndex(rows, 1), -1);
  assert.equal(medical.findDuplicatePrescriptionIndex(rows, 2), -1);
  assert.equal(medical.findDuplicatePrescriptionIndex(rows, 4), -1);
  assert.equal(medical.findDuplicatePrescriptionIndex(undefined, 0), -1);
  assert.equal(medical.findDuplicatePrescriptionIndex([], 3), -1);
});

test('the message names the line that already has the medicine', () => {
  assert.equal(
    medical.getDuplicatePrescriptionMessage(0),
    'Thuốc này đã kê ở Thuốc 1. Hãy sửa liều ở dòng đó hoặc chọn thuốc khác.'
  );
  assert.match(medical.getDuplicatePrescriptionMessage(2), /Thuốc 3\./);
});

test('the product key changes only when the chosen medicines change', () => {
  const before = medical.getPrescriptionProductKey([row(AMOX), row(VITAMIN)]);
  const dosageEdited = medical.getPrescriptionProductKey([
    { ...row(AMOX), dosage: '2 viên' },
    row(VITAMIN),
  ]);
  assert.equal(before, dosageEdited);
  assert.notEqual(before, medical.getPrescriptionProductKey([row(AMOX)]));
  assert.notEqual(
    before,
    medical.getPrescriptionProductKey([row(AMOX), row(VITAMIN), row('')])
  );
  assert.notEqual(
    before,
    medical.getPrescriptionProductKey([row(VITAMIN), row(AMOX)])
  );
  assert.equal(medical.getPrescriptionProductKey(undefined), '');
});

test('SoapForm blocks a duplicate medicine and checks again when lines change', () => {
  const source = readFileSync(
    new URL('../src/pages/ExamRecord/components/SoapForm.tsx', import.meta.url),
    'utf8'
  );
  assert.match(
    source,
    /findDuplicatePrescriptionIndex\(\s*getFieldValue\('prescriptions'\),\s*field\.name\s*\)/
  );
  assert.match(source, /getDuplicatePrescriptionMessage\(first\)/);
  assert.match(source, /recheckDuplicateProducts\(all\.prescriptions\)/);
  assert.match(
    source,
    /remove\(field\.name\);[\s\S]{0,80}recheckDuplicateProducts\(/
  );
});
