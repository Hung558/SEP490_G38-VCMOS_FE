import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import {
  BOOKING_SERVICE_GROUP_OPTIONS,
  filterBookingServices,
  getBookingServiceGroup,
  isBookableService,
  isDirectlyBookableCategory,
  updateBookingServiceSelection,
} from '../src/components/booking/serviceGroups.ts';
import { SERVICE_CATEGORIES } from '../src/services/ServiceService/helpers.ts';
import { isMedicalServiceCategory } from '../src/services/MedicalRecordService/helpers.ts';
import { buildCreateOnlineBookingPayload } from '../src/services/AppointmentServiceService/helpers.ts';
import { buildWalkInPayload } from '../src/services/WalkInService/helpers.ts';

const service = (id, category, status = 'Active', extra = {}) =>
  Object.freeze({ _id: id, name: id, category, status, ...extra });
const catalog = Object.freeze([
  service('exam', 'Examination'),
  service('vaccine', 'Vaccination'),
  service('spa', 'Grooming'),
  service('lab', 'Paraclinical'),
  service('ward', 'Inpatient'),
  service('inactive-exam', 'Examination', 'Inactive'),
  service('inactive-spa', 'Grooming', 'Inactive'),
]);
const ids = services => services.map(s => s._id);

// Loading just this presentation-only TSX component in memory avoids adding a
// browser/test-runner dependency. All imports below are the real implementations.
const require = createRequire(import.meta.url);
const source = readFileSync(
  new URL(
    '../src/components/booking/BookingServiceGroupFilter.tsx',
    import.meta.url
  ),
  'utf8'
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const module = { exports: {} };
const groups = await import('../src/components/booking/serviceGroups.ts');
new Function('require', 'exports', compiled)(
  name => (name === './serviceGroups' ? groups : require(name)),
  module.exports
);
const GroupFilter = module.exports.default;

// This contract also catches accidental reintroduction of an unfiltered catalog
// or wiring a filter switch to a service/form reset in any of the four flows.
const selectorPaths = [
  'Home/components/BookingServiceStep.tsx',
  'AppointmentReception/components/WalkInModal.tsx',
  'Dashboard/components/AddAppointmentServiceModal.tsx',
  'AppointmentReception/components/AppointmentServicesPanel.tsx',
];
const descendants = node => {
  const found = [];
  const visit = child => {
    found.push(child);
    ts.forEachChild(child, visit);
  };
  visit(node);
  return found;
};
const attribute = (node, name) =>
  node.attributes.properties.find(
    prop => ts.isJsxAttribute(prop) && prop.name.getText() === name
  )?.initializer?.expression;

test('exactly two groups use the requested Vietnamese labels', () => {
  assert.deepEqual(BOOKING_SERVICE_GROUP_OPTIONS, [
    { value: 'medical', label: 'Khám chữa bệnh' },
    { value: 'other', label: 'Dịch vụ khác' },
  ]);
});

test('every current catalog category has one explicit medical/non-medical mapping', () => {
  assert.deepEqual(
    Object.fromEntries(
      SERVICE_CATEGORIES.map(category => [
        category,
        getBookingServiceGroup(category),
      ])
    ),
    {
      Examination: 'medical',
      Vaccination: 'medical',
      Grooming: 'other',
      Paraclinical: 'medical',
      Inpatient: 'medical',
    }
  );
  for (const category of SERVICE_CATEGORIES) {
    assert.equal(
      getBookingServiceGroup(category) === 'medical',
      isMedicalServiceCategory(category)
    );
  }
});

test('unknown/missing categories fail closed, including object prototype keys', () => {
  for (const category of [
    undefined,
    null,
    '',
    'Boarding',
    'examination',
    'toString',
    '__proto__',
  ]) {
    assert.equal(getBookingServiceGroup(category), undefined);
    for (const group of ['medical', 'other']) {
      assert.deepEqual(
        filterBookingServices([service('unknown', category)], group),
        []
      );
    }
  }
});

test('medical contains exam, vaccination and diagnostics; other contains only grooming', () => {
  // BE 22/12: Inpatient is prescribed by the vet, never booked directly
  assert.deepEqual(ids(filterBookingServices(catalog, 'medical')), [
    'exam',
    'vaccine',
    'lab',
  ]);
  assert.deepEqual(ids(filterBookingServices(catalog, 'other')), ['spa']);
  // Filtering neither mutates nor reorders catalog objects.
  assert.equal(filterBookingServices(catalog, 'other')[0], catalog[2]);
  assert.equal(catalog.length, 7);
});

test('staff requiredRole overrides do not reclassify a catalog category', () => {
  const overridden = [
    service('vet-spa', 'Grooming', 'Active', { requiredRole: 'Veterinarian' }),
    service('groomer-exam', 'Examination', 'Active', {
      requiredRole: 'Groomer',
    }),
  ];
  assert.deepEqual(ids(filterBookingServices(overridden, 'medical')), [
    'groomer-exam',
  ]);
  assert.deepEqual(ids(filterBookingServices(overridden, 'other')), [
    'vet-spa',
  ]);
});

test('both filters strictly exclude inactive/malformed statuses and support empty catalogs/groups', () => {
  for (const group of ['medical', 'other']) {
    for (const services of [
      undefined,
      null,
      [],
      catalog.map(s => ({ ...s, status: 'Inactive' })),
    ]) {
      assert.deepEqual(filterBookingServices(services, group), []);
    }
    const category = group === 'medical' ? 'Examination' : 'Grooming';
    const invalid = [
      null,
      undefined,
      ...['Inactive', 'active', '', undefined, 'Deleted'].map(status => ({
        category,
        status,
      })),
    ];
    assert.deepEqual(filterBookingServices(invalid, group), []);
  }
  assert.deepEqual(filterBookingServices([catalog[2]], 'medical'), []);
  assert.deepEqual(filterBookingServices([catalog[0]], 'other'), []);
});

test('filter control changes only its group and never alters selected settings', () => {
  const selected = Object.freeze([
    Object.freeze({ serviceId: 'exam', isEmergency: true, sequenceNo: 1 }),
    Object.freeze({ serviceId: 'spa', isEmergency: false, sequenceNo: 2 }),
  ]);
  const events = [];
  let group = 'medical';
  for (const next of ['other', 'medical', 'other']) {
    const rendered = GroupFilter({
      value: group,
      onChange: value => events.push(value),
    });
    assert.equal(rendered.props.value, group);
    assert.equal(rendered.props['aria-label'], 'Nhóm dịch vụ');
    assert.deepEqual(rendered.props.options, BOOKING_SERVICE_GROUP_OPTIONS);
    rendered.props.onChange({ target: { value: next } });
    group = events.at(-1);
    filterBookingServices(catalog, group);
  }
  assert.deepEqual(events, ['other', 'medical', 'other']);
  assert.deepEqual(selected, [
    { serviceId: 'exam', isEmergency: true, sequenceNo: 1 },
    { serviceId: 'spa', isEmergency: false, sequenceNo: 2 },
  ]);
  assert.equal(
    GroupFilter({ value: group, onChange() {}, disabled: true }).props.disabled,
    true
  );
});

test('adding from the other group retains hidden choices, emergency and existing settings', () => {
  const selected = Object.freeze([
    Object.freeze({
      serviceId: 'exam',
      isEmergency: true,
      sequenceNo: 1,
      customSetting: 'kept',
    }),
  ]);
  assert.deepEqual(ids(filterBookingServices(catalog, 'other')), ['spa']);
  const mixed = updateBookingServiceSelection(
    selected,
    ['exam', 'spa'],
    catalog
  );
  assert.deepEqual(mixed, [
    {
      serviceId: 'exam',
      isEmergency: true,
      sequenceNo: 1,
      customSetting: 'kept',
    },
    { serviceId: 'spa', isEmergency: false, sequenceNo: 2 },
  ]);
  const withVaccine = updateBookingServiceSelection(
    mixed,
    ['exam', 'spa', 'vaccine'],
    catalog
  );
  assert.deepEqual(withVaccine.slice(0, 2), mixed);
  assert.equal(withVaccine[2].sequenceNo, 3);
  assert.equal(selected.length, 1);
});

test('explicit removal retains hidden selections and renumbers remaining services', () => {
  const selected = [
    { serviceId: 'exam', isEmergency: true, sequenceNo: 1 },
    { serviceId: 'spa', isEmergency: true, sequenceNo: 2 },
    { serviceId: 'lab', isEmergency: false, sequenceNo: 3 },
  ];
  assert.deepEqual(
    updateBookingServiceSelection(selected, ['spa', 'lab'], catalog),
    [
      { serviceId: 'spa', isEmergency: true, sequenceNo: 1 },
      { serviceId: 'lab', isEmergency: false, sequenceNo: 2 },
    ]
  );
  assert.deepEqual(updateBookingServiceSelection(selected, [], catalog), []);
});

test('selection changes reject inactive, removed or injected service IDs against the full catalog', () => {
  assert.deepEqual(
    updateBookingServiceSelection(
      [],
      ['inactive-exam', 'spa', 'injected', 'inactive-spa', 'exam'],
      catalog
    ),
    [
      { serviceId: 'spa', isEmergency: false, sequenceNo: 1 },
      { serviceId: 'exam', isEmergency: false, sequenceNo: 2 },
    ]
  );
});

test('inpatient services are never bookable: hidden from options and dropped from selections', () => {
  assert.equal(isBookableService(service('ward', 'Inpatient')), false);
  assert.equal(isBookableService(service('exam', 'Examination')), true);
  assert.equal(
    isBookableService(service('x', 'Examination', 'Inactive')),
    false
  );
  assert.equal(isDirectlyBookableCategory('Inpatient'), false);
  for (const category of [
    'Examination',
    'Vaccination',
    'Grooming',
    'Paraclinical',
    null,
    undefined,
  ]) {
    assert.equal(isDirectlyBookableCategory(category), true);
  }
  for (const group of ['medical', 'other']) {
    assert.equal(
      ids(filterBookingServices(catalog, group)).includes('ward'),
      false
    );
  }
  assert.deepEqual(
    updateBookingServiceSelection([], ['ward', 'exam'], catalog),
    [{ serviceId: 'exam', isEmergency: false, sequenceNo: 1 }]
  );
});

test('mixed-group online and walk-in payloads keep the existing API contract', () => {
  const exam = '6ad96d4a9664da6b2c0d8e01';
  const spa = '6ad96d4a9664da6b2c0d8e02';
  const pet = '6ad96d4a9664da6b2c0d8d70';
  const vet = '6ad96d4a9664da6b2c0d8d61';
  const cage = '6ad96d4a9664da6b2c0d9a01';
  const services = updateBookingServiceSelection(
    [{ serviceId: exam, isEmergency: true, sequenceNo: 1 }],
    [exam, spa],
    [service(exam, 'Examination'), service(spa, 'Grooming')]
  );
  const online = buildCreateOnlineBookingPayload({
    petId: pet,
    date: '2026-12-01',
    services,
  });
  assert.deepEqual(online.services, services);
  const walkIn = buildWalkInPayload({
    phone: '0988111222',
    isNewCustomer: false,
    petMode: 'existing',
    petId: pet,
    cageId: cage,
    services: services.map((s, index) => ({
      ...s,
      assignedStaffId: index === 0 ? vet : undefined,
    })),
  });
  assert.deepEqual(walkIn.services, [
    { serviceId: exam, isEmergency: true, assignedStaffId: vet },
    { serviceId: spa, isEmergency: false },
  ]);
  assert.equal(walkIn.cageId, cage);
  assert.equal('serviceGroup' in online, false);
  assert.equal('serviceGroup' in walkIn, false);
});

for (const path of selectorPaths) {
  test(`${path} filters options only and preserves full selected values/labels`, () => {
    const text = readFileSync(
      new URL(`../src/pages/${path}`, import.meta.url),
      'utf8'
    );
    const ast = ts.createSourceFile(
      path,
      text,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX
    );
    const nodes = descendants(ast);
    const openingTags = nodes.filter(
      n => ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)
    );
    const filter = openingTags.find(
      n => n.tagName.getText() === 'BookingServiceGroupFilter'
    );
    assert.ok(filter, 'shared filter is mounted');
    assert.equal(attribute(filter, 'value')?.getText(), 'serviceGroup');
    assert.equal(
      attribute(filter, 'onChange')?.getText(),
      'setServiceGroup',
      'tabs must not reset selections/form fields'
    );
    const binding = nodes.find(
      n => ts.isVariableDeclaration(n) && n.name.getText() === 'visibleServices'
    );
    assert.match(
      binding?.initializer?.getText() || '',
      /^filterBookingServices\((services|catalog), serviceGroup\)$/
    );
    const select = openingTags.find(
      n =>
        n.tagName.getText() === 'Select' &&
        attribute(n, 'options')?.getText().startsWith('visibleServices.map(')
    );
    assert.ok(select, 'service dropdown uses only the filtered options');
    assert.ok(
      attribute(select, 'labelRender'),
      'hidden selected services must retain readable catalog labels'
    );
    assert.match(
      attribute(select, 'notFoundContent')?.getText() || '',
      /BOOKING_SERVICE_GROUP_EMPTY_MESSAGE/
    );
    if (path.startsWith('Home/')) {
      assert.equal(
        attribute(select, 'value')?.getText(),
        'selectedServices.map(s => s.serviceId)'
      );
      assert.match(
        text,
        /updateBookingServiceSelection\(selectedServices, newIds, services\)/
      );
    }
    if (path.includes('WalkInModal')) {
      assert.match(text, /name=\{\[field.name, 'serviceId'\]\}/);
      assert.match(text, /serviceById.get\(value\)\?\.status === 'Active'/);
      assert.match(text, /name="cageId"/);
      assert.match(text, /required: !noCageLeft/);
    }
    if (path.includes('AddAppointmentServiceModal')) {
      assert.equal(attribute(select, 'value')?.getText(), 'selectedServiceId');
      assert.match(text, /selectedService\?\.status !== 'Active'/);
    }
    if (path.includes('AppointmentServicesPanel')) {
      assert.equal(attribute(select, 'value')?.getText(), 'newServiceId');
      assert.match(text, /newService\?\.status !== 'Active'/);
    }
  });
}
