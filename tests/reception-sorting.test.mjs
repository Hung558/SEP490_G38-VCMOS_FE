import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getReceptionSortField,
  sortReceptionAppointments,
  createReceptionAppointmentLoader,
} from '../src/pages/AppointmentReception/components/receptionSorting.ts';

const time = hour => `2026-11-30T${hour}:00:00+07:00`;
const record = (id, fields = {}) => ({ _id: id, ...fields });
const response = (items, page, limit) => ({
  data: items.slice((page - 1) * limit, page * limit),
  pagination: {
    page,
    limit,
    total: items.length,
    totalPages: Math.ceil(items.length / limit),
  },
});

test('only requested statuses select the real API timestamp fields', () => {
  assert.equal(getReceptionSortField('CheckedIn'), 'checkedInAt');
  for (const status of ['InProgress', 'Overdue'])
    assert.equal(getReceptionSortField(status), 'updatedAt');
  assert.equal(getReceptionSortField('Done'), 'endedAt');
  assert.equal(getReceptionSortField('Cancelled'), 'cancelledAt');
  for (const status of [undefined, 'Booked', 'WaitOwner'])
    assert.equal(getReceptionSortField(status), undefined);
});

test('newest relevant timestamp first; ties are stable, invalid dates last, input unchanged', () => {
  for (const status of [
    'CheckedIn',
    'InProgress',
    'Done',
    'Cancelled',
    'Overdue',
  ]) {
    const field = getReceptionSortField(status);
    const items = [
      record('old', { [field]: time('08'), createdAt: time('20') }),
      record('missing'),
      record('invalid', { [field]: 'invalid' }),
      record('new', { [field]: time('17') }),
      record('tie', { [field]: '2026-11-30T10:00:00Z' }),
      record('null', { [field]: null }),
    ];
    const original = structuredClone(items);
    assert.deepEqual(
      sortReceptionAppointments(items, status).map(x => x._id),
      ['new', 'tie', 'old', 'missing', 'invalid', 'null']
    );
    assert.deepEqual(items, original);
  }
});

test('Done sorts by endedAt and falls back to updatedAt for orders finished before it existed', () => {
  const items = [
    record('legacy-old', { endedAt: null, updatedAt: time('09') }),
    record('ended-late', { endedAt: time('18'), updatedAt: time('08') }),
    record('legacy-new', { updatedAt: time('16') }),
    record('ended-early', { endedAt: time('10'), updatedAt: time('19') }),
    record('nothing'),
  ];
  assert.deepEqual(
    sortReceptionAppointments(items, 'Done').map(x => x._id),
    ['ended-late', 'legacy-new', 'ended-early', 'legacy-old', 'nothing']
  );
});

test('default order is not changed even if appointment times and status dates differ', () => {
  const items = [
    record('first', { updatedAt: time('08') }),
    record('second', { updatedAt: time('20') }),
  ];
  for (const status of [undefined, 'Booked', 'WaitOwner']) {
    assert.deepEqual(sortReceptionAppointments(items, status), items);
    assert.notEqual(sortReceptionAppointments(items, status), items);
  }
});

test('default statuses pass pagination, filters and signal to the API unchanged', async () => {
  for (const status of [undefined, 'Booked', 'WaitOwner']) {
    const query = {
      status,
      page: 3,
      limit: 20,
      from: '2026-11-30',
      isOnline: false,
      code: 'APT-ABC123',
    };
    const signal = new AbortController().signal;
    const expected = response([], 3, 20);
    const loader = createReceptionAppointmentLoader(async (actual, opts) => {
      assert.deepEqual(actual, query);
      assert.equal(opts.signal, signal);
      return expected;
    });
    assert.equal(await loader(query, { signal, revision: 2 }), expected);
  }
});

test('sort ALL filtered records across API pages before slicing any UI page; cache pagination', async () => {
  const items = Array.from({ length: 205 }, (_, i) =>
    record(String(i), { checkedInAt: new Date(i * 1000).toISOString() })
  );
  const queries = [];
  const filters = {
    status: 'CheckedIn',
    from: '2026-11-30',
    to: '2026-11-30',
    isOnline: false,
    code: 'APT-ABC123',
  };
  const loader = createReceptionAppointmentLoader(async query => {
    queries.push(query);
    return response(items, query.page, query.limit);
  });
  const first = await loader({ ...filters, page: 1, limit: 10 });
  assert.deepEqual(
    first.data.map(x => x._id),
    Array.from({ length: 10 }, (_, i) => String(204 - i))
  );
  assert.deepEqual(first.pagination, {
    page: 1,
    limit: 10,
    total: 205,
    totalPages: 21,
  });
  assert.deepEqual(
    queries,
    [1, 2, 3].map(page => ({ ...filters, page, limit: 100 }))
  );
  const second = await loader({ ...filters, page: 2, limit: 20 });
  assert.equal(second.data[0]._id, '184');
  assert.equal(second.data.at(-1)._id, '165');
  assert.equal(queries.length, 3);
  const last = await loader({ ...filters, page: 21, limit: 10 });
  assert.equal(last.data.length, 5);
  assert.equal(last.data.at(-1)._id, '0');
});

test('refresh revision, different scope/status or returning from default ordering invalidate cache', async () => {
  let calls = 0;
  const loader = createReceptionAppointmentLoader(async query => {
    calls++;
    return response([], query.page, query.limit);
  });
  const query = { status: 'Done', from: '2026-11-30', page: 1, limit: 10 };
  await loader(query);
  await loader(query);
  assert.equal(calls, 1);
  await loader(query, { revision: 1 });
  assert.equal(calls, 2);
  await loader({ ...query, from: '2026-11-29' }, { revision: 1 });
  assert.equal(calls, 3);
  await loader({ ...query, status: 'Overdue' });
  assert.equal(calls, 4);
  await loader(query);
  assert.equal(calls, 5);
  await loader({ ...query, status: undefined });
  assert.equal(calls, 6);
  await loader(query);
  assert.equal(calls, 7);
});

test('honors smaller server page sizes; an empty result is complete', async () => {
  const items = [record('a'), record('b'), record('c')];
  let calls = 0;
  const loader = createReceptionAppointmentLoader(async query => {
    calls++;
    return response(items, query.page, 2);
  });
  assert.equal((await loader({ status: 'Done' })).pagination.total, 3);
  assert.equal(calls, 2);
  const empty = createReceptionAppointmentLoader(async query =>
    response([], query.page, query.limit)
  );
  assert.deepEqual((await empty({ status: 'Done' })).data, []);
});

test('incomplete pages, duplicates, changed totals and invalid pagination never become sorted results', async () => {
  const items = Array.from({ length: 101 }, (_, i) => record(String(i)));
  for (const defect of ['partial', 'duplicate', 'total', 'page', 'limit']) {
    const loader = createReceptionAppointmentLoader(async query => {
      const res = response(items, query.page, query.limit);
      if (query.page === 2) {
        if (defect === 'partial') res.data = [];
        if (defect === 'duplicate') res.data = [items[0]];
        if (defect === 'total') res.pagination.total++;
        if (defect === 'page') res.pagination.page = 1;
        if (defect === 'limit') res.pagination.limit = 0;
      }
      return res;
    });
    await assert.rejects(loader({ status: 'Done' }), /Vui lòng làm mới/);
  }
});

test('network failures do not cache partial data, and retry refetches from the first page', async () => {
  const items = Array.from({ length: 101 }, (_, i) => record(String(i)));
  let fail = true;
  const pages = [];
  const loader = createReceptionAppointmentLoader(async query => {
    pages.push(query.page);
    if (query.page === 2 && fail) throw new Error('Mất kết nối');
    return response(items, query.page, query.limit);
  });
  await assert.rejects(loader({ status: 'Cancelled' }), /Mất kết nối/);
  fail = false;
  assert.equal((await loader({ status: 'Cancelled' })).pagination.total, 101);
  assert.deepEqual(pages, [1, 2, 1, 2]);
});

test('aborted loads stop pagination and cannot populate cache, including already aborted cached reads', async () => {
  const controller = new AbortController();
  let calls = 0;
  const items = Array.from({ length: 101 }, (_, i) => record(String(i)));
  const loader = createReceptionAppointmentLoader(async query => {
    calls++;
    if (!controller.signal.aborted) controller.abort();
    return response(items, query.page, query.limit);
  });
  await assert.rejects(
    loader({ status: 'Done' }, { signal: controller.signal }),
    { name: 'AbortError' }
  );
  assert.equal(calls, 1);
  await loader({ status: 'Done' });
  assert.equal(calls, 3);
  await assert.rejects(
    loader({ status: 'Done' }, { signal: controller.signal }),
    { name: 'AbortError' }
  );
});
