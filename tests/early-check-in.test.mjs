import test from 'node:test';
import assert from 'node:assert/strict';
import { isEarlyAppointmentCheckIn } from '../src/services/AppointmentOrderService/helpers.ts';

const today = new Date('2026-11-29T15:00:00Z');

test('uses the clinic slot on the same date, with equality treated as on time', () => {
  const isEarly = now =>
    isEarlyAppointmentCheckIn('2026-11-30', '09:30', new Date(now));
  assert.equal(isEarly('2026-11-30T02:29:59.999Z'), true);
  assert.equal(isEarly('2026-11-30T02:30:00.000Z'), false);
  assert.equal(isEarly('2026-11-30T02:30:00.001Z'), false);
});

test('falls back to the appointment date when the slot is absent or invalid', () => {
  for (const slot of [null, '', '24:00', '09:60']) {
    assert.equal(isEarlyAppointmentCheckIn('2026-11-29', slot, today), false);
    assert.equal(isEarlyAppointmentCheckIn('2026-11-30', slot, today), true);
  }
});

test('appointments without a slot require confirmation only before their date', () => {
  assert.equal(isEarlyAppointmentCheckIn('2026-11-30', undefined, today), true);
  assert.equal(
    isEarlyAppointmentCheckIn('2026-11-29', undefined, today),
    false
  );
  assert.equal(
    isEarlyAppointmentCheckIn('2026-11-28', undefined, today),
    false
  );
});

test('uses Vietnam midnight regardless of browser timezone', () => {
  assert.equal(
    isEarlyAppointmentCheckIn(
      '2026-11-30',
      undefined,
      new Date('2026-11-29T16:59:59Z')
    ),
    true
  );
  assert.equal(
    isEarlyAppointmentCheckIn(
      '2026-11-30',
      undefined,
      new Date('2026-11-29T17:00:00Z')
    ),
    false
  );
});

test('compares full dates across month and year boundaries', () => {
  assert.equal(isEarlyAppointmentCheckIn('2026-12-01', undefined, today), true);
  assert.equal(
    isEarlyAppointmentCheckIn(
      '2027-01-01',
      undefined,
      new Date('2026-12-31T08:00:00Z')
    ),
    true
  );
  assert.equal(
    isEarlyAppointmentCheckIn('2026-01-01', undefined, today),
    false
  );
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
    assert.equal(
      isEarlyAppointmentCheckIn(date, undefined, today),
      false,
      date
    );
  }
  assert.equal(isEarlyAppointmentCheckIn('2028-02-29', undefined, today), true);
});
