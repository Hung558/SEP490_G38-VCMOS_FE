import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildCheckInRequest,
  isReceptionCageError,
  toCheckInFieldPath,
} from '../src/services/AppointmentOrderService/helpers.ts';

// Kept from tests/reception-intake.test.mjs (ThanhTD) after the BE dropped the
// reception intake on 30/11 (04d3d72): check-in only sends the cage and the staff.

test('check-in sends the cage and isolation in one request, and no body when there is nothing to send', () => {
  const cageId = '6ad96d4a9664da6b2c0d9a01';
  assert.equal(buildCheckInRequest(), undefined);
  assert.equal(buildCheckInRequest({ requiresIsolation: true }), undefined);
  assert.deepEqual(buildCheckInRequest({ cageId, requiresIsolation: false }), {
    cageId,
  });
  assert.deepEqual(
    buildCheckInRequest({
      cageId: ` ${cageId} `,
      requiresIsolation: true,
      staffId: 'ignored',
    }),
    { cageId, requiresIsolation: true }
  );
});

test('check-in never sends intake or a note, even when a caller passes them', () => {
  const serviceAssignments = [
    { appointmentServiceId: ' service-1 ', assignedStaffId: ' staff-1 ' },
  ];
  const expected = {
    cageId: 'cage-1',
    requiresIsolation: true,
    serviceAssignments: [
      { appointmentServiceId: 'service-1', assignedStaffId: 'staff-1' },
    ],
  };
  assert.deepEqual(
    buildCheckInRequest({
      cageId: ' cage-1 ',
      requiresIsolation: true,
      serviceAssignments,
      intake: { symptoms: ' Ho nhẹ ', initialCondition: ' Tỉnh táo ' },
      note: 'Do not overwrite owner notes',
    }),
    expected
  );
  assert.equal(
    buildCheckInRequest({
      intake: { symptoms: 'Ho nhẹ', initialCondition: 'Tỉnh táo' },
    }),
    undefined
  );
});

test('the check-in form has no intake fields and no warning about an unsaved intake', () => {
  const read = path =>
    readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const modal = read(
    'src/pages/AppointmentReception/components/CheckInConfirmModal.tsx'
  );
  assert.doesNotMatch(modal, /intake|Phiếu tiếp nhận|Triệu chứng ban đầu/);
  const hook = read(
    'src/pages/AppointmentReception/components/useAppointmentReception.ts'
  );
  assert.doesNotMatch(hook, /intake|phiếu tiếp nhận/i);
});

test('toCheckInFieldPath maps BE error keys onto form fields', () => {
  assert.equal(toCheckInFieldPath('cageId'), 'cageId');
  assert.equal(toCheckInFieldPath('requiresIsolation'), 'requiresIsolation');
  for (const key of [
    'intake.symptoms',
    'intake.initialCondition',
    'unknown.field',
  ]) {
    assert.equal(toCheckInFieldPath(key), null, key);
  }
});

test('cage errors are distinct from non-cage order conflicts and general failures', () => {
  assert.equal(
    isReceptionCageError(409, 'Chuồng không ở trạng thái trống (Available)'),
    true
  );
  assert.equal(
    isReceptionCageError(404, 'Không tìm thấy chuồng lưu giữ'),
    true
  );
  assert.equal(
    isReceptionCageError(400, 'Dữ liệu không hợp lệ', {
      requiresIsolation: 'Cờ không hợp lệ',
    }),
    true
  );
  assert.equal(
    isReceptionCageError(
      409,
      'Không thể check-in lịch hẹn đang ở trạng thái "CheckedIn"'
    ),
    false
  );
  assert.equal(
    isReceptionCageError(
      409,
      'Địa chỉ email này đã được sử dụng bởi tài khoản khác'
    ),
    false
  );
  assert.equal(isReceptionCageError(500, 'Lỗi hệ thống khi gán chuồng'), false);
});
