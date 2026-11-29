import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectInpatientPages,
  filterDischargedRecords,
} from '../src/services/InpatientRecordService/dischargeFilters.ts';
import { dischargePeriodRange } from '../src/pages/InpatientCare/components/dischargePeriod.ts';

const record = (id, at = '2026-11-28T17:00:00Z') => ({
  _id: id,
  status: 'Discharged',
  admittedAt: '2026-11-20T00:00:00Z',
  dischargedAt: at,
  petId: { _id: 'pet', name: 'Bông', code: 'PET-BONG' },
  orderId: { _id: 'order', code: 'APT-123' },
  cageId: { _id: 'cage', label: 'A-08' },
  attendingVetId: { _id: 'vet', fullName: 'Trịnh Đăng Quang' },
});

test('discharge dates include both Vietnam calendar boundaries, not admission dates', () => {
  const records = [
    record('before', '2026-11-28T16:59:59Z'),
    record('start'),
    record('end', '2026-11-29T16:59:59Z'),
    record('after', '2026-11-29T17:00:00Z'),
    record('invalid', 'invalid'),
    record('missing', null),
  ];
  assert.deepEqual(
    filterDischargedRecords(records, {
      from: '2026-11-29',
      to: '2026-11-29',
    }).map(r => r._id),
    ['start', 'end']
  );
  assert.equal(filterDischargedRecords(records, {}).length, 6);
  assert.equal(
    filterDischargedRecords([{ ...record('active'), status: 'Admitted' }], {})
      .length,
    0
  );
});

test('search supports unaccented names and each visible identifier, combined with date', () => {
  for (const search of [
    ' bong ',
    'pet-bong',
    'apt-123',
    'A-08',
    'trinh dang quang',
  ]) {
    assert.equal(
      filterDischargedRecords([record('yes')], { search }).length,
      1
    );
  }
  assert.equal(
    filterDischargedRecords([record('yes')], { search: 'Milo' }).length,
    0
  );
  assert.equal(
    filterDischargedRecords([record('yes')], {
      search: 'bong',
      from: '2026-11-30',
    }).length,
    0
  );
  assert.doesNotThrow(() =>
    filterDischargedRecords(
      [
        {
          ...record('null'),
          petId: null,
          orderId: 'id',
          cageId: null,
          attendingVetId: null,
        },
      ],
      { search: 'bong' }
    )
  );
});

test('all server pages are searched, with duplicate IDs deduplicated', async () => {
  const pages = [];
  const result = await collectInpatientPages(async page => {
    pages.push(page);
    return {
      items:
        page === 1
          ? [record('one')]
          : [
              record('one'),
              { ...record('two'), petId: { _id: 'pet2', name: 'Milo' } },
            ],
      totalPages: 2,
    };
  });
  assert.deepEqual(pages, [1, 2]);
  assert.equal(result.length, 2);
  assert.equal(
    filterDischargedRecords(result, { search: 'milo' })[0]._id,
    'two'
  );
});

test('page loading errors never return partial results and cancellation stops traversal', async () => {
  await assert.rejects(
    collectInpatientPages(async page => {
      if (page === 2) throw Error('Mất kết nối');
      return { items: [record('one')], totalPages: 2 };
    }),
    /Mất kết nối/
  );
  const abort = new AbortController();
  const calls = [];
  await assert.rejects(
    collectInpatientPages(async page => {
      calls.push(page);
      abort.abort();
      return { items: [record('one')], totalPages: 2 };
    }, abort.signal),
    { name: 'AbortError' }
  );
  assert.deepEqual(calls, [1]);
  assert.deepEqual(
    await collectInpatientPages(async () => ({ items: [], totalPages: 0 })),
    []
  );
});

test('quick discharge periods use Monday to Sunday and correct month boundaries', () => {
  const range = (period, today) =>
    dischargePeriodRange(period, today)?.map(d => d.format('YYYY-MM-DD'));
  assert.deepEqual(range('day', '2026-11-29'), ['2026-11-29', '2026-11-29']);
  assert.deepEqual(range('week', '2026-11-29'), ['2026-11-23', '2026-11-29']);
  assert.deepEqual(range('week', '2026-11-30'), ['2026-11-30', '2026-12-06']);
  assert.deepEqual(range('month', '2028-02-14'), ['2028-02-01', '2028-02-29']);
  assert.equal(dischargePeriodRange('all'), null);
  assert.equal(dischargePeriodRange('custom'), null);
});
