import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildRescheduleRequest,
  checkReschedule,
  describeRescheduleResult,
  formatRescheduleWindow,
  getRescheduleBlockReason,
  getRescheduleDuration,
  getRescheduledServices,
} from '../src/pages/AppointmentReception/components/rescheduleHelpers.ts';
import { apiRescheduleAppointment } from '../src/services/AppointmentOrderService/urls.ts';

const read = path =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// 01/12/2026 10:00 in Vietnam
const NOW = new Date('2026-12-01T03:00:00Z');
const service = (id, sequenceNo, status, defaultDuration) => ({
  _id: id,
  sequenceNo,
  status,
  serviceId:
    defaultDuration === undefined
      ? `svc-${id}`
      : { _id: `svc-${id}`, name: id, defaultDuration },
});

test('the BE moves only the Booked services, in visit order', () => {
  assert.deepEqual(getRescheduledServices(null), []);
  const list = [
    service('bath', 2, 'Booked', 60),
    service('nails', 3, 'Cancelled', 15),
    service('exam', 1, 'Booked', 30),
  ];
  assert.deepEqual(
    getRescheduledServices(list).map(s => s._id),
    ['exam', 'bath']
  );
});

test('the visit lasts the sum of the service durations, 30 minutes when unknown', () => {
  assert.equal(
    getRescheduleDuration([
      service('exam', 1, 'Booked', 30),
      service('bath', 2, 'Booked', 60),
      service('raw', 3, 'Booked'),
      service('bad', 4, 'Booked', 0),
    ]),
    150
  );
  assert.equal(getRescheduleDuration([]), 0);
});

test('only a Booked order with a service left can be moved', () => {
  assert.equal(getRescheduleBlockReason('Booked', 2), undefined);
  assert.equal(getRescheduleBlockReason('Booked', undefined), undefined);
  assert.match(getRescheduleBlockReason('CheckedIn', 2), /chưa check-in/);
  assert.match(getRescheduleBlockReason('Booked', 0), /không còn dịch vụ/);
});

test('the new day and time are checked like the online booking form', () => {
  const order = { date: '2026-12-02', slotStart: '09:00', slotEnd: '10:30' };
  const same = checkReschedule(
    order,
    { date: '2026-12-02', slotStart: '09:00' },
    90,
    NOW
  );
  assert.deepEqual(same, {
    dateError: undefined,
    slotError: undefined,
    slotEnd: '10:30',
    unchanged: true,
  });

  const moved = checkReschedule(
    order,
    { date: '2026-12-05', slotStart: '14:00' },
    90,
    NOW
  );
  assert.equal(moved.slotEnd, '15:30');
  assert.equal(moved.unchanged, false);

  // Same day and start, but the stored end is wrong: sending fixes it
  assert.equal(
    checkReschedule(
      { ...order, slotEnd: '10:00' },
      { date: '2026-12-02', slotStart: '09:00' },
      90,
      NOW
    ).unchanged,
    false
  );

  assert.equal(
    checkReschedule(order, { slotStart: '09:00' }, 90, NOW).dateError,
    'Ngày hẹn là bắt buộc'
  );
  assert.equal(
    checkReschedule(order, { date: '2026-11-30', slotStart: '09:00' }, 90, NOW)
      .dateError,
    'Ngày hẹn không được ở trong quá khứ'
  );
  assert.equal(
    checkReschedule(order, { date: '2026-12-03' }, 90, NOW).slotError,
    'Vui lòng chọn giờ hẹn mới'
  );
  assert.equal(
    checkReschedule(order, { date: '2026-12-01', slotStart: '09:30' }, 90, NOW)
      .slotError,
    'Giờ hẹn không được ở trong quá khứ'
  );
  assert.match(
    checkReschedule(order, { date: '2026-12-03', slotStart: '20:00' }, 90, NOW)
      .slotError,
    /21:00/
  );
  assert.equal(
    checkReschedule(order, { date: '2026-12-01', slotStart: '10:30' }, 90, NOW)
      .slotEnd,
    '12:00'
  );
});

test('the request carries the day, the start and the computed end, or nothing', () => {
  const order = { date: '2026-12-02', slotStart: '09:00', slotEnd: '10:30' };
  const values = { date: ' 2026-12-05 ', slotStart: ' 14:00 ' };
  assert.deepEqual(
    buildRescheduleRequest(values, checkReschedule(order, values, 90, NOW)),
    { date: '2026-12-05', slotStart: '14:00', slotEnd: '15:30' }
  );
  for (const bad of [
    { date: '2026-12-02', slotStart: '09:00' },
    { date: '2026-11-30', slotStart: '09:00' },
    { date: '2026-12-05' },
    { date: '2026-12-05', slotStart: '20:30' },
  ]) {
    assert.equal(
      buildRescheduleRequest(bad, checkReschedule(order, bad, 90, NOW)),
      undefined,
      JSON.stringify(bad)
    );
  }
  // No Booked service left: no end can be computed, nothing is sent
  const empty = { date: '2026-12-05', slotStart: '14:00' };
  assert.equal(
    buildRescheduleRequest(empty, checkReschedule(order, empty, 0, NOW)),
    undefined
  );
});

test('the result says the new window and the cage held on a new day', () => {
  assert.equal(
    formatRescheduleWindow('2026-12-05', '09:00', '10:30'),
    '05/12/2026 · 09:00 – 10:30'
  );
  assert.equal(formatRescheduleWindow('2026-12-05'), '05/12/2026');

  const before = { code: 'APT-1', date: '2026-12-02' };
  const window = { slotStart: '14:00', slotEnd: '15:30' };
  assert.deepEqual(
    describeRescheduleResult(before, {
      ...window,
      date: '2026-12-02',
      reservedCageId: null,
    }),
    { text: 'APT-1: 02/12/2026 · 14:00 – 15:30.' }
  );
  assert.deepEqual(
    describeRescheduleResult(before, {
      ...window,
      date: '2026-12-05',
      reservedCageId: { _id: 'c1', label: 'B-02', size: 'M' },
    }),
    {
      text: 'APT-1: 05/12/2026 · 14:00 – 15:30. Chuồng giữ chỗ ngày mới: B-02.',
    }
  );
  const noCage = describeRescheduleResult(before, {
    ...window,
    date: '2026-12-05',
    reservedCageId: null,
  });
  assert.equal(noCage.text, 'APT-1: 05/12/2026 · 14:00 – 15:30.');
  assert.match(noCage.cageWarning, /chưa giữ được chuồng/);
});

test('reschedule is wired for the receptionist on Booked rows and in the detail', () => {
  assert.equal(
    apiRescheduleAppointment('abc'),
    '/appointment-orders/abc/reschedule'
  );
  const table = read(
    'src/pages/AppointmentReception/components/AppointmentTable.tsx'
  );
  // isBooked is only set for the receptionist (getReceptionNextAction)
  assert.match(table, /canReschedule = isBooked && Boolean\(onReschedule\)/);
  const detail = read(
    'src/pages/AppointmentReception/components/AppointmentDetailModal.tsx'
  );
  assert.match(
    detail,
    /canAssignStaff &&\s+Boolean\(onReschedule\) &&\s+appointment\.derivedStatus === 'Booked'/
  );
  const page = read('src/pages/AppointmentReception/index.tsx');
  assert.equal(
    page.match(/onReschedule=\{state\.openReschedule\}/g)?.length,
    2
  );
  const hook = read(
    'src/pages/AppointmentReception/components/useAppointmentReception.ts'
  );
  assert.match(
    hook,
    /!isReceptionist \|\| appointment\.derivedStatus !== 'Booked'\) return;\s+setRescheduleTarget/
  );
});
