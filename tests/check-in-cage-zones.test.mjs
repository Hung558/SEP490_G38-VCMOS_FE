import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getCheckInCageChoices,
  getDefaultCheckInCageId,
  groupCheckInCageChoices,
} from '../src/pages/AppointmentReception/components/checkInHelpers.ts';
import {
  getAdmittedOrderIds,
  getInpatientLookupPetIds,
} from '../src/services/PetTimelineService/inpatientStays.ts';

// 29/11 nghiệp vụ: the receptionist places pets only in Bán trú (check-in and
// "Phân chuồng"); Nội trú comes with the vet's admission, whose record says
// "Đang nội trú" on the reception and owner pages alike
const cage = (label, extra = {}) => ({
  _id: `c-${label}`,
  label,
  size: 'M',
  isIsolated: false,
  status: 'Available',
  ...extra,
});
const cages = [
  cage('B-2', { zone: 'Holding' }),
  cage('N-1', { zone: 'InpatientWard' }),
  cage('OLD'), // created before zones: Bán trú
  cage('B-ISO', { zone: 'Holding', isIsolated: true }),
];

test('receptionist cages: only the holding area, the reserved cage is pre-selected', () => {
  const choices = getCheckInCageChoices(cages, {
    reservedCageId: 'c-OLD',
    petWeight: 4,
    requiresIsolation: false,
  });
  assert.deepEqual(
    choices.map(c => [c.cage.label, c.zone]),
    [
      ['B-2', 'Holding'],
      ['OLD', 'Holding'],
    ]
  );
  assert.equal(getDefaultCheckInCageId(choices), 'c-OLD');
  assert.deepEqual(
    groupCheckInCageChoices(choices).map(g => [g.title, g.choices.length]),
    [['Khu Chuồng chờ · 2 chuồng trống', 2]]
  );
  assert.deepEqual(
    getCheckInCageChoices(cages, { petWeight: 4, requiresIsolation: true }).map(
      c => c.cage.label
    ),
    ['B-ISO']
  );
  assert.deepEqual(groupCheckInCageChoices([]), []);
});

test('pets to look up: those of orders at the clinic, once each', () => {
  assert.deepEqual(
    getInpatientLookupPetIds([
      { petId: 'p2', derivedStatus: 'WaitOwner' },
      { petId: { _id: 'p1' }, derivedStatus: 'InProgress' },
      { petId: 'p2', derivedStatus: 'CheckedIn' },
      { petId: 'p3', derivedStatus: 'Booked' },
      { petId: 'p4', derivedStatus: 'Done' },
      { petId: 'p5', derivedStatus: 'Cancelled' },
    ]),
    ['p1', 'p2']
  );
});

test('"Đang nội trú" = the pet\'s open (Admitted) stay; discharged or none is not', () => {
  const ids = getAdmittedOrderIds([
    { activeInpatient: { status: 'Admitted', orderId: 'o1' } },
    { activeInpatient: { status: 'Discharged', orderId: 'o2' } },
    { activeInpatient: null },
    { activeInpatient: { status: 'Admitted', orderId: { _id: 'o3' } } },
  ]);
  assert.deepEqual([...ids].sort(), ['o1', 'o3']);
});
