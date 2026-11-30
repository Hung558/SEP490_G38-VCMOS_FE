import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getReceptionNextAction,
  getReceptionTodayCountQuery,
  getSelectedReceptionGroup,
  getReceptionCountQuery,
  getServicesNotQueued,
  readReceptionTodayCount,
  RECEPTION_TODAY_GROUPS,
} from '../src/pages/AppointmentReception/components/receptionToday.ts';
import {
  buildStaffAppointmentFilterQuery,
  getVietnamTodayString,
} from '../src/services/AppointmentOrderService/helpers.ts';

const day = '2026-11-13';
const today = { from: day, to: day };

test('Vietnam date changes at 17:00 UTC independently of the host date', () => {
  assert.equal(
    getVietnamTodayString(new Date('2026-11-12T16:59:59Z')),
    '2026-11-12'
  );
  assert.equal(getVietnamTodayString(new Date('2026-11-12T17:00:00Z')), day);
});

test('today count requests use limit 1 and only appointments dated today', () => {
  // 24/11: the panel is "Lịch hẹn hôm nay", so every counter is limited to today.
  // Early/late check-ins (4.3) are still billed from Hóa đơn → Chờ đón (all dates)
  assert.deepEqual(
    RECEPTION_TODAY_GROUPS.map(({ status }) =>
      buildStaffAppointmentFilterQuery(getReceptionTodayCountQuery(day, status))
    ),
    [
      { ...today, page: 1, limit: 1 },
      { ...today, page: 1, limit: 1, status: 'Booked' },
      { ...today, page: 1, limit: 1, status: 'CheckedIn' },
      { ...today, page: 1, limit: 1, status: 'InProgress' },
      { ...today, page: 1, limit: 1, status: 'WaitOwner' },
      { ...today, page: 1, limit: 1, status: 'Done' },
      { ...today, page: 1, limit: 1, status: 'Cancelled' },
      { ...today, page: 1, limit: 1, status: 'Overdue' },
    ]
  );
});

test('reads the paginated total, never a page length or a fabricated zero', () => {
  assert.equal(
    readReceptionTodayCount({ data: [{}], pagination: { total: 37 } }),
    37
  );
  assert.equal(readReceptionTodayCount({ pagination: { total: 0 } }), 0);
  for (const total of [undefined, null, '0', NaN, -1, 3.5]) {
    assert.throws(
      () => readReceptionTodayCount({ pagination: { total } }),
      /tổng số/
    );
  }
  assert.throws(() => readReceptionTodayCount({ data: [] }), /tổng số/);
});

test('status tiles cover every order status and remain selected in any date/search scope', () => {
  const statuses = [
    'Booked',
    'CheckedIn',
    'InProgress',
    'WaitOwner',
    'Done',
    'Cancelled',
    'Overdue',
  ];
  assert.deepEqual(
    RECEPTION_TODAY_GROUPS.map(g => g.status),
    [undefined, ...statuses]
  );
  assert.equal(getSelectedReceptionGroup(), 'total');
  for (const status of statuses) {
    const selected = getSelectedReceptionGroup(status);
    assert.equal(
      RECEPTION_TODAY_GROUPS.find(g => g.key === selected).status,
      status
    );
  }
});

test('count tiles preserve date range, source and code while ignoring table pagination', () => {
  const scope = {
    from: '2026-11-01',
    to: '2026-11-30',
    code: 'APT-ABC123',
    isOnline: false,
  };
  for (const group of RECEPTION_TODAY_GROUPS) {
    assert.deepEqual(getReceptionCountQuery(scope, group.status), {
      ...scope,
      page: 1,
      limit: 1,
      ...(group.status ? { status: group.status } : {}),
    });
  }
  assert.deepEqual(getReceptionCountQuery({}, undefined), {
    page: 1,
    limit: 1,
  });
  assert.deepEqual(getReceptionCountQuery({}, 'Done'), {
    page: 1,
    limit: 1,
    status: 'Done',
  });
});

test('next action preserves Check-in and uses Detail with status-specific guidance', () => {
  assert.deepEqual(getReceptionNextAction('Booked'), { kind: 'checkIn' });
  assert.deepEqual(getReceptionNextAction('CheckedIn'), {
    kind: 'detail',
    hint: 'Kiểm tra dịch vụ và phân công',
  });
  assert.deepEqual(getReceptionNextAction('InProgress'), {
    kind: 'detail',
    hint: 'Theo dõi tiến độ dịch vụ',
  });
  // Nghiệp vụ 4.6 (17/11): Wait Owner now leads to billing, see invoice.test.mjs
  assert.deepEqual(getReceptionNextAction('WaitOwner'), {
    kind: 'checkout',
    hint: 'Lập hóa đơn và thu tiền khi chủ đến đón',
  });
  for (const status of ['Done', 'Cancelled', 'Overdue'])
    assert.equal(getReceptionNextAction(status), undefined);
});

test('not queued = Booked services of an order whose pet is at the clinic', () => {
  // 28/11: the receptionist adds services in Chi tiết; check-in already moved
  // every assigned service to Waiting, so a Booked one is in nobody's queue
  const svc = (status, assignedStaffId = null) => ({
    _id: status,
    serviceId: { _id: 's1', name: 'Tẩy giun' },
    status,
    assignedStaffId,
  });
  const added = svc('Booked');
  const legacy = { ...svc('Booked', 'vet1'), _id: 'legacy' };
  const all = [
    svc('Done', 'vet1'),
    svc('Cancelled'),
    svc('Waiting', 'vet1'),
    svc('InProgress', 'vet1'),
    added,
    legacy,
  ];
  for (const derivedStatus of ['CheckedIn', 'InProgress', 'WaitOwner'])
    assert.deepEqual(getServicesNotQueued({ derivedStatus, services: all }), [
      added,
      legacy,
    ]);
  // Before check-in every service is Booked on purpose; closed orders are done
  for (const derivedStatus of ['Booked', 'Done', 'Cancelled', 'Overdue'])
    assert.deepEqual(
      getServicesNotQueued({ derivedStatus, services: all }),
      []
    );
  assert.deepEqual(getServicesNotQueued({ derivedStatus: 'CheckedIn' }), []);
});
