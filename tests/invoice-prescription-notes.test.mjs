import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildInvoiceDraft,
  collectPrescriptionNotes,
  getInvoiceRecordOrderId,
} from '../src/services/InvoiceService/helpers.ts';

const ORDER = '6b28e16f73eb2b1e2e62c701';
const OTHER = '6b28e16f73eb2b1e2e62c702';
const record = (
  orderId,
  status,
  prescriptions,
  createdAt = '2026-12-21T02:00:00.000Z'
) => ({
  createdAt,
  appointmentServiceId: {
    _id: `svc-${createdAt}`,
    status,
    orderId: { _id: orderId, code: 'APT-1' },
  },
  prescriptions,
});

test('issued bill: usage and note of each prescribed medicine, by product id', () => {
  const notes = collectPrescriptionNotes(
    [
      record(ORDER, 'Done', [
        {
          productId: 'm1',
          dosage: ' 1 viên ',
          frequency: '2 lần/ngày sau ăn',
          durationDays: 3,
          instructions: '  Nghiền nhỏ trộn thức ăn mềm ',
        },
        {
          productId: { _id: 'm2' },
          dosage: '2 viên',
          frequency: '1 lần/ngày',
          durationDays: 0,
          instructions: '   ',
        },
      ]),
    ],
    ORDER
  );
  assert.deepEqual(notes, {
    m1: [
      {
        usage:
          'Liều dùng: 1 viên · Tần suất: 2 lần/ngày sau ăn · Thời gian: 3 ngày',
        note: 'Nghiền nhỏ trộn thức ăn mềm',
      },
    ],
    m2: [{ usage: 'Liều dùng: 2 viên · Tần suất: 1 lần/ngày' }],
  });
});

test('issued bill: only the Done services of this order count, like the BE when it bills', () => {
  const rx = [{ productId: 'm1', dosage: '1 viên', frequency: '2 lần/ngày' }];
  const notes = collectPrescriptionNotes(
    [
      record(OTHER, 'Done', rx),
      record(ORDER, 'InProgress', rx),
      record(ORDER, 'Cancelled', rx),
      { appointmentServiceId: 'svc-not-populated', prescriptions: rx },
      {},
    ],
    ORDER
  );
  assert.deepEqual(notes, {});
  assert.deepEqual(
    collectPrescriptionNotes([record(ORDER, 'Done', rx)], undefined),
    {}
  );
});

test('issued bill: a medicine in two records keeps both, oldest first; empty usage says so', () => {
  const notes = collectPrescriptionNotes(
    [
      record(
        ORDER,
        'Done',
        [{ productId: 'm1', dosage: '2 viên', frequency: 'tối' }],
        '2026-12-21T05:00:00.000Z'
      ),
      record(
        ORDER,
        'Done',
        [
          { productId: 'm1', dosage: '1 viên', frequency: 'sáng' },
          { productId: 'm3', instructions: 'Lắc đều' },
        ],
        '2026-12-21T02:00:00.000Z'
      ),
    ],
    ORDER
  );
  assert.deepEqual(
    notes.m1.map(n => n.usage),
    ['Liều dùng: 1 viên · Tần suất: sáng', 'Liều dùng: 2 viên · Tần suất: tối']
  );
  assert.deepEqual(notes.m3, [
    { usage: 'Chưa có hướng dẫn sử dụng trong đơn thuốc.', note: 'Lắc đều' },
  ]);
});

test('issued bill: the order comes from the bill, or from its inpatient stay', () => {
  assert.equal(
    getInvoiceRecordOrderId({ orderId: { _id: ORDER, code: 'APT-1' } }),
    ORDER
  );
  assert.equal(getInvoiceRecordOrderId({ orderId: ORDER }), ORDER);
  assert.equal(
    getInvoiceRecordOrderId({
      orderId: null,
      inpatientRecordId: { _id: 'stay', orderId: OTHER },
    }),
    OTHER
  );
  assert.equal(
    getInvoiceRecordOrderId({ orderId: null, inpatientRecordId: 'stay' }),
    undefined
  );
});

test('issued bill: the detail view reads the notes and the lines table shows them under medicines only', () => {
  const view = readFileSync(
    new URL('../src/components/invoice/InvoiceDetailView.tsx', import.meta.url),
    'utf8'
  );
  const table = readFileSync(
    new URL('../src/components/invoice/InvoiceLinesTable.tsx', import.meta.url),
    'utf8'
  );
  const hook = readFileSync(
    new URL('../src/hooks/useInvoiceVisitRecords.ts', import.meta.url),
    'utf8'
  );
  const parts = readFileSync(
    new URL('../src/components/invoice/InvoiceLineParts.tsx', import.meta.url),
    'utf8'
  );
  // 21/12: one read of the records gives the notes (22/12: the visit PDF is
  // one for the whole booking, so it no longer needs the records)
  assert.match(
    view,
    /const \{ prescriptionNotes \} = useInvoiceVisitRecords\(invoice\)/
  );
  assert.match(view, /prescriptionNotes=\{prescriptionNotes\}/);
  assert.match(hook, /collectPrescriptionNotes\(records, orderId\)/);
  assert.match(
    table,
    /item\.type === 'Product' && item\.refId\s*\?\s*prescriptionNotes\?\.\[item\.refId\]/
  );
  assert.match(table, /<InvoiceLineName/);
  assert.match(parts, /Hướng dẫn sử dụng\{which\}:/);
  assert.match(parts, /Ghi chú\{which\}:/);
  assert.match(hook, /MedicalRecordService\.getPetHistory\(petId/);
});

const draftInput = (over = {}) => ({
  services: [
    { id: 's1', name: 'Khám bệnh', price: 150000, category: 'Examination' },
    {
      id: 's2',
      name: 'Lưu chuồng nội trú',
      price: 200000,
      category: 'Inpatient',
    },
  ],
  prescribed: [
    { productId: 'm1', name: 'Denamarin (viên)', lines: 1, directions: [] },
    { productId: 'm2', name: 'NexGard (viên)', lines: 2, directions: [] },
    {
      productId: 'm3',
      name: 'Thuốc ngừng bán (viên)',
      lines: 1,
      directions: [],
    },
  ],
  prescriptionQuantities: { m1: 2, m2: 3 },
  prescriptionPrices: { m1: 50000, m2: 10000 },
  subtasks: [
    { id: 't1', serviceId: 'x', name: 'Xét nghiệm máu', price: 80000 },
    { id: 't2', serviceId: 'y', name: 'Siêu âm' },
  ],
  retail: [
    { productId: 'r1', quantity: 2, name: 'Sữa tắm (chai)', unitPrice: 90000 },
  ],
  ...over,
});

test('issue screen: lines in the BE order with price, quantity and subtotal', () => {
  const { lines } = buildInvoiceDraft(draftInput());
  assert.deepEqual(
    lines.map(l => [
      l.source,
      l.type,
      l.name,
      l.unitPrice,
      l.quantity,
      l.subtotal,
    ]),
    [
      ['service', 'Service', 'Khám bệnh', 150000, 1, 150000],
      ['service', 'Service', 'Lưu chuồng nội trú', undefined, 1, null],
      ['prescription', 'Product', 'Denamarin (viên)', 50000, 2, 100000],
      ['prescription', 'Product', 'NexGard (viên)', 10000, 3, 60000],
      ['prescription', 'Product', 'Thuốc ngừng bán (viên)', undefined, 0, null],
      ['subtask', 'Service', 'Xét nghiệm máu', 80000, 1, 80000],
      ['subtask', 'Service', 'Siêu âm', undefined, 1, null],
      ['retail', 'Product', 'Sữa tắm (chai)', 90000, 2, 180000],
    ]
  );
  assert.equal(lines[1].priceLabel, 'Tính theo ngày nội trú');
  assert.equal(lines[3].rows, 2);
  assert.equal(lines[6].priceLabel, 'Theo danh mục');
  assert.deepEqual(
    lines.filter(l => l.productId).map(l => l.productId),
    ['m1', 'm2', 'm3', 'r1']
  );
});

test('issue screen: the total counts only priced lines; quantity 0 adds nothing', () => {
  assert.equal(buildInvoiceDraft(draftInput()).total, 570000);
  assert.equal(
    buildInvoiceDraft(
      draftInput({ prescriptionQuantities: {}, retail: [], subtasks: [] })
    ).total,
    150000
  );
});

test('issued bill is read only: no line editing, only payment; issue screen is a table', () => {
  const read = file =>
    readFileSync(
      new URL(`../src/components/invoice/${file}`, import.meta.url),
      'utf8'
    );
  const checkout = read('CheckoutModal.tsx');
  const view = read('InvoiceDetailView.tsx');
  const table = read('InvoiceLinesTable.tsx');
  const create = read('CreateInvoicePanel.tsx');
  assert.doesNotMatch(
    checkout,
    /ProductPicker|updateItems|onRemoveLine|Thêm sản phẩm bán tại quầy/
  );
  assert.match(
    checkout,
    /const canCollect = canPay && isInvoiceUnpaid\(invoice\)/
  );
  assert.match(checkout, /<CashPaymentPanel/);
  assert.match(checkout, /<PayosPaymentPanel/);
  assert.doesNotMatch(view, /onRemoveLine|removingId/);
  assert.doesNotMatch(table, /Popconfirm|onRemove|DeleteOutlined/);
  assert.match(create, /buildInvoiceDraft\(/);
  assert.match(create, /<Table/);
  assert.match(create, /<ProductPicker onAdd=\{addRetail\}/);
  assert.match(create, /Tạm tính/);
  assert.match(create, /collectPrescriptionNotes\(found, orderId\)/);
});

test('issue screen: visit, pet, owner and phone at the top, from the order row it was opened with', () => {
  const read = file =>
    readFileSync(
      new URL(`../src/components/invoice/${file}`, import.meta.url),
      'utf8'
    );
  const create = read('CreateInvoicePanel.tsx');
  const checkout = read('CheckoutModal.tsx');
  assert.match(create, /\{order && <OrderSummary order=\{order\} \/>\}/);
  for (const label of [
    'Lịch hẹn',
    'Trạng thái',
    'Ngày hẹn',
    'Thú cưng',
    'Chủ nuôi',
    'Tiếp nhận lúc',
  ])
    assert.match(create, new RegExp(`label: '${label}'`));
  assert.match(create, /getAppointmentOwnerPhone\(order\.ownerId\)/);
  assert.match(checkout, /order\?: CheckoutOrder \| null/);
  assert.match(checkout, /order=\{order\}/);
});
