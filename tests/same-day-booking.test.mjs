import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSameDayBookingMessage,
  findSameDayBooking,
  isSameDayBookingConflict,
} from '../src/services/AppointmentOrderService/helpers.ts';

// 30/11: the BE refuses another active booking (Done / Cancelled do not
// count) without naming the pet; the form names the pet and the blocking booking
test('only the BE same-day conflict is rephrased', () => {
  const be = 'Thú cưng này đã có lịch hẹn trong ngày đã chọn';
  assert.equal(isSameDayBookingConflict(409, be), true);
  assert.equal(
    isSameDayBookingConflict(409, 'Số thứ tự dịch vụ đã tồn tại'),
    false
  );
  assert.equal(isSameDayBookingConflict(400, be), false);
  assert.equal(isSameDayBookingConflict(undefined, undefined), false);
});

test('the blocking booking is the same pet, same day and still active', () => {
  const orders = [
    {
      code: 'APT-9DUY93',
      petId: 'milo',
      date: '2026-11-29',
      derivedStatus: 'Cancelled',
    },
    {
      code: 'APT-SBED89',
      petId: 'hihi',
      date: '2026-11-29',
      derivedStatus: 'InProgress',
    },
    {
      code: 'APT-OTHER1',
      petId: { _id: 'milo' },
      date: '2026-11-30',
      derivedStatus: 'Booked',
    },
  ];
  assert.equal(findSameDayBooking(orders, 'milo', '2026-11-29'), undefined);
  assert.equal(
    findSameDayBooking(orders, 'hihi', '2026-11-29')?.code,
    'APT-SBED89'
  );
  assert.equal(
    findSameDayBooking(orders, 'milo', '2026-11-30')?.code,
    'APT-OTHER1'
  );
});

test('the message names the pet, the booking and the day', () => {
  assert.equal(
    buildSameDayBookingMessage({
      petName: 'Hihi',
      date: '2026-11-29',
      existing: { code: 'APT-SBED89', derivedStatus: 'InProgress' },
    }),
    'Trùng lịch: Bé Hihi đã có lịch hẹn ngày 29/11/2026 (APT-SBED89). Vui lòng chọn ngày khác.'
  );
  // A walk-in visit is not in the owner's online list: no code, still the pet
  assert.equal(
    buildSameDayBookingMessage({ petName: 'Milo', date: '2026-11-30' }),
    'Trùng lịch: Bé Milo đã có lịch hẹn ngày 30/11/2026. Vui lòng chọn ngày khác.'
  );
  assert.equal(
    buildSameDayBookingMessage({ date: '2026-11-30' }),
    'Trùng lịch: Thú cưng này đã có lịch hẹn ngày 30/11/2026. Vui lòng chọn ngày khác.'
  );
});

// BE PR68 permits rebooking after completion, even if another active order follows.
test('a completed visit does not block rebooking or mask an active order', () => {
  const completed = {
    petId: 'bong',
    date: '2026-11-30',
    derivedStatus: 'Done',
    code: 'APT-DONE',
  };
  assert.equal(
    findSameDayBooking([completed], 'bong', '2026-11-30'),
    undefined
  );
  const active = { ...completed, code: 'APT-ACTIVE', derivedStatus: 'Booked' };
  assert.equal(
    findSameDayBooking([completed, active], 'bong', '2026-11-30'),
    active
  );
});
