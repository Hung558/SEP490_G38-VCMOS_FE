import test from 'node:test';
import assert from 'node:assert/strict';
import { isEarlyAppointmentCheckIn } from '../src/services/AppointmentOrderService/helpers.ts';

const today = new Date('2026-11-29T15:00:00Z');

test('future appointments require early check-in confirmation; today and past do not', () => {
  assert.equal(isEarlyAppointmentCheckIn('2026-11-30', today), true);
  assert.equal(isEarlyAppointmentCheckIn('2026-11-29', today), false);
  assert.equal(isEarlyAppointmentCheckIn('2026-11-28', today), false);
});

test('uses Vietnam midnight regardless of browser timezone', () => {
  assert.equal(
    isEarlyAppointmentCheckIn('2026-11-30', new Date('2026-11-29T16:59:59Z')),
    true
  );
  assert.equal(
    isEarlyAppointmentCheckIn('2026-11-30', new Date('2026-11-29T17:00:00Z')),
    false
  );
});

test('compares full dates across month and year boundaries', () => {
  assert.equal(isEarlyAppointmentCheckIn('2026-12-01', today), true);
  assert.equal(
    isEarlyAppointmentCheckIn('2027-01-01', new Date('2026-12-31T08:00:00Z')),
    true
  );
  assert.equal(isEarlyAppointmentCheckIn('2026-01-01', today), false);
});

test('does not label malformed or impossible dates as future appointments', () => {
  for (const date of [
    '',
    '2026-2-01',
    '2027-02-30',
    '2026-13-01',
    '2026-11-30T00:00:00Z',
    'not-a-date',
  ]) {
    assert.equal(isEarlyAppointmentCheckIn(date, today), false, date);
  }
  assert.equal(isEarlyAppointmentCheckIn('2028-02-29', today), true);
});
