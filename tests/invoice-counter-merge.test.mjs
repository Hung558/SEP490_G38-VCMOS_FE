import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as invoice from '../src/services/InvoiceService/helpers.ts';

const read = file =>
  readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');

const PRESCRIBED = [{ productId: 'rx-metro' }, { productId: 'rx-amox' }];

test('counter sale (22/12): a prescribed medicine adds to its prescription quantity', () => {
  // Nothing typed on the prescription line yet: it starts from 0
  assert.deepEqual(
    invoice.addToPrescribedQuantity({}, PRESCRIBED, 'rx-metro', 2),
    { quantities: { 'rx-metro': 2 }, quantity: 2, capped: false }
  );
  // 4 already typed: 4 + 2, the other medicine untouched
  const before = { 'rx-metro': 4, 'rx-amox': 1 };
  assert.deepEqual(
    invoice.addToPrescribedQuantity(before, PRESCRIBED, 'rx-metro', 2),
    { quantities: { 'rx-metro': 6, 'rx-amox': 1 }, quantity: 6, capped: false }
  );
  // The input is not changed in place
  assert.deepEqual(before, { 'rx-metro': 4, 'rx-amox': 1 });
});

test('counter sale: capped at the BE limit of 999, and says so', () => {
  assert.equal(invoice.PRESCRIPTION_QUANTITY_MAX, 999);
  assert.deepEqual(
    invoice.addToPrescribedQuantity(
      { 'rx-amox': 990 },
      PRESCRIBED,
      'rx-amox',
      20
    ),
    { quantities: { 'rx-amox': 999 }, quantity: 999, capped: true }
  );
  // Exactly 999 is not over the limit
  assert.equal(
    invoice.addToPrescribedQuantity(
      { 'rx-amox': 990 },
      PRESCRIBED,
      'rx-amox',
      9
    )?.capped,
    false
  );
});

test('counter sale: a medicine not prescribed here stays a counter line', () => {
  assert.equal(
    invoice.addToPrescribedQuantity({}, PRESCRIBED, 'shampoo', 1),
    undefined
  );
  assert.equal(
    invoice.addToPrescribedQuantity({}, [], 'rx-metro', 1),
    undefined
  );
  assert.equal(
    invoice.addToPrescribedQuantity({}, PRESCRIBED, '', 1),
    undefined
  );
  // A prescribed one with no usable quantity changes nothing
  assert.deepEqual(
    invoice.addToPrescribedQuantity(
      { 'rx-metro': 3 },
      PRESCRIBED,
      'rx-metro',
      0
    ),
    { quantities: { 'rx-metro': 3 }, quantity: 3, capped: false }
  );
});

test('issue screen: the counter picker merges prescribed medicines before adding a line', () => {
  const panel = read('components/invoice/CreateInvoicePanel.tsx');
  const addAt = panel.indexOf('const addRetail = ');
  const body = panel.slice(addAt, panel.indexOf('const setRetailQuantity'));
  assert.ok(addAt > 0);
  assert.match(
    body,
    /const merged = addToPrescribedQuantity\(\s*rxQuantities,\s*prescribed,\s*product\._id,\s*quantity\s*\);/
  );
  // Merged: the prescription quantity changes, a toast says so, no counter line
  assert.match(
    body,
    /if \(merged\) \{\s*setRxQuantities\(merged\.quantities\);[\s\S]*?toast\.success\([\s\S]*?return;\s*\}/
  );
  assert.match(body, /toast\.warning\(/);
  const mergeAt = body.indexOf('if (merged)');
  const retailAt = body.indexOf('setRetail(current => addProductLine(');
  assert.ok(mergeAt > 0 && retailAt > mergeAt, 'a counter line only after');
  assert.match(panel, /<ProductPicker onAdd=\{addRetail\}/);
  assert.match(
    panel,
    /Thêm thuốc bác sĩ đã kê thì số lượng được cộng vào dòng kê đơn,\s*không thêm dòng mới\./
  );
});
