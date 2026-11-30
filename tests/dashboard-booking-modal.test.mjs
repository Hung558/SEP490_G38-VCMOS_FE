import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const text = readFileSync(
  new URL('../src/pages/Dashboard/index.tsx', import.meta.url),
  'utf8'
);
const source = ts.createSourceFile(
  'dashboard.tsx',
  text,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX
);
const all = [];
const visit = node => {
  all.push(node);
  ts.forEachChild(node, visit);
};
visit(source);
const elements = name =>
  all.filter(
    node =>
      ts.isJsxElement(node) &&
      node.openingElement.tagName.getText(source) === name
  );
const prop = (node, name) =>
  node.openingElement.attributes.properties.find(
    p => ts.isJsxAttribute(p) && p.name.getText(source) === name
  );
const content = node => node.getText(source);

test('both primary owner actions precede pet visits and tabs, not hidden in card headers', () => {
  const header = elements('div').find(
    node => prop(node, 'className')?.initializer?.text === 'dashboard-header'
  );
  assert.ok(header);
  assert.match(content(header), /Thêm thú cưng/);
  assert.match(content(header), /Đặt lịch khám/);
  const overview = all.find(
    node =>
      ts.isJsxSelfClosingElement(node) &&
      node.tagName.getText(source) === 'PetVisitsOverview'
  );
  assert.ok(header.end < overview.pos);
  for (const card of elements('SectionCard')) {
    const extra = prop(card, 'extra');
    if (extra)
      assert.doesNotMatch(content(extra), /Thêm thú cưng|Đặt lịch khám/);
  }
});

test('the single booking form lives in a dismissible modal, independent of active tab', () => {
  const [modal] = elements('BookingModal');
  assert.ok(modal);
  assert.equal(elements('BookingModal').length, 1);
  assert.equal(prop(modal, 'title').initializer.text, 'Đặt lịch khám');
  assert.match(content(prop(modal, 'open')), /Boolean\(booking\)/);
  assert.match(content(prop(modal, 'onCancel')), /setBooking\(null\)/);
  assert.ok(prop(modal, 'destroyOnHidden'));
  const form = all.filter(
    node =>
      ts.isJsxSelfClosingElement(node) &&
      node.tagName.getText(source) === 'QuickBookingSection'
  );
  assert.equal(form.length, 1);
  assert.ok(form[0].pos > modal.pos && form[0].end < modal.end);
  assert.match(content(form[0]), /initialPetId=\{booking.petId\}/);
  assert.match(content(form[0]), /initialNote=\{booking.note\}/);
  assert.match(content(form[0]), /initialServiceIds=\{booking.serviceIds\}/);
});

test('row-level booking retains the selected pet and does not navigate away from its tab', () => {
  assert.match(text, /onClick=\{\(\) => openBooking\(record\._id\)\}/);
  const open = all.find(
    node =>
      ts.isVariableDeclaration(node) &&
      node.name.getText(source) === 'openBooking'
  );
  assert.match(content(open), /setBooking/);
  assert.doesNotMatch(content(open), /setTab|navigate/);
});

test('booking success refreshes data and explicitly viewing appointments closes the dialog', () => {
  const [modal] = elements('BookingModal');
  assert.match(content(modal), /onBooked=[\s\S]*refreshVisits\(\)/);
  assert.match(content(modal), /setAppointmentScope\('all'\)/);
  assert.match(content(modal), /fetchAppointments\(\)/);
  assert.match(
    content(modal),
    /onViewAppointments=\{\(\) => \{\s*setBooking\(null\);\s*setTab\('appointments'\)/
  );
  assert.match(
    content(modal),
    /onAddPet=\{\(\) => \{\s*setBooking\(null\);\s*setEditingPet\(null\);\s*setIsPetFormModalOpen\(true\)/
  );
});
