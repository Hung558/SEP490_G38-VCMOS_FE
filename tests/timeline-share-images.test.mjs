import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTimelineShareRequest } from '../src/services/CommunityService/shareImages.ts';

const payload = {
  petId: 'pet-bong',
  orderIds: ['visit-1', 'visit-2'],
  content: ' Hành trình của Bông ',
};
const image = (name = 'bong.png', type = 'image/png', size = 3) =>
  new File([new Uint8Array(size)], name, { type });

test('no images keeps the existing JSON request with an allowlist of public fields', () => {
  assert.deepEqual(
    buildTimelineShareRequest({
      ...payload,
      timelineItems: [{ title: 'private notes' }],
      status: 'Published',
      imageUrl: 'https://other/image.png',
    }),
    payloadClean()
  );
});
const payloadClean = () => ({ ...payload, content: 'Hành trình của Bông' });

test('cover uses image and leaves milestones server-generated', () => {
  const form = buildTimelineShareRequest(payload, { cover: image() });
  assert.ok(form instanceof FormData);
  assert.deepEqual([...form.keys()], ['petId', 'orderIds', 'content', 'image']);
  assert.deepEqual(JSON.parse(form.get('orderIds')), payload.orderIds);
  assert.equal(form.get('image').name, 'bong.png');
  assert.equal(form.get('content'), 'Hành trình của Bông');
});

test('milestone mappings match ordered uploaded files, not object insertion order', () => {
  const form = buildTimelineShareRequest(payload, {
    milestones: {
      'visit-2': image('after.webp', 'image/webp'),
      unselected: image('ignored.pdf', 'application/pdf'),
      'visit-1': image('before.jpg', 'image/jpeg'),
    },
  });
  assert.deepEqual(JSON.parse(form.get('milestoneImages')), [
    { orderId: 'visit-1', imageIndex: 0 },
    { orderId: 'visit-2', imageIndex: 1 },
  ]);
  assert.deepEqual(
    form.getAll('timelineImages').map(file => file.name),
    ['before.jpg', 'after.webp']
  );
  assert.equal(form.has('timelineItems'), false);
  assert.equal(form.has('imageUrl'), false);
});

test('deselected images are not uploaded; empty caption is omitted', () => {
  assert.deepEqual(
    buildTimelineShareRequest(
      { petId: 'pet-bong', orderIds: ['visit-1'], content: '  ' },
      { milestones: { 'visit-2': image() } }
    ),
    { petId: 'pet-bong', orderIds: ['visit-1'] }
  );
});

test('one cover plus ten milestone uploads is allowed; eleven milestones are refused', () => {
  const orderIds = Array.from({ length: 11 }, (_, i) => `visit-${i}`);
  const milestones = Object.fromEntries(orderIds.map(id => [id, image()]));
  const form = buildTimelineShareRequest(
    { petId: 'pet-bong', orderIds: orderIds.slice(0, 10) },
    { cover: image('cover.png'), milestones }
  );
  assert.equal(form.getAll('timelineImages').length, 10);
  assert.equal(form.getAll('image').length, 1);
  assert.throws(
    () =>
      buildTimelineShareRequest(
        { petId: 'pet-bong', orderIds },
        { milestones }
      ),
    /tối đa 10 ảnh/
  );
});

test('MIME and 5 MB limits apply to the cover and every selected milestone', () => {
  for (const file of [
    image('bad.gif', 'image/gif'),
    image('large.png', 'image/png', 5 * 1024 * 1024 + 1),
  ]) {
    assert.throws(() => buildTimelineShareRequest(payload, { cover: file }));
    assert.throws(() =>
      buildTimelineShareRequest(payload, { milestones: { 'visit-1': file } })
    );
  }
  assert.ok(
    buildTimelineShareRequest(payload, {
      cover: image('exact.png', 'image/png', 5 * 1024 * 1024),
    }) instanceof FormData
  );
});

test('repeat selection is deduplicated and one file can be reused by different milestones', () => {
  const file = image();
  const form = buildTimelineShareRequest(
    { ...payload, orderIds: ['visit-1', 'visit-1', 'visit-2'] },
    { milestones: { 'visit-1': file, 'visit-2': file } }
  );
  assert.deepEqual(JSON.parse(form.get('orderIds')), ['visit-1', 'visit-2']);
  assert.equal(form.getAll('timelineImages').length, 2);
});
