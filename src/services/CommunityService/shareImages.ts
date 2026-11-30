import {
  MAX_TIMELINE_IMAGES,
  validatePostImage,
} from '../CommunityPostService/helpers.ts';
import type { TimelineSharePayload } from './types.ts';

export interface TimelineShareImages {
  cover?: File;
  milestones?: Record<string, File>;
}

/** Only selected orders get files; indices follow the actual multipart order. */
export const buildTimelineShareRequest = (
  payload: TimelineSharePayload,
  images: TimelineShareImages = {}
): TimelineSharePayload | FormData => {
  const orderIds = [...new Set(payload.orderIds)];
  const clean: TimelineSharePayload = {
    petId: payload.petId,
    orderIds,
    ...(payload.content?.trim() ? { content: payload.content.trim() } : {}),
  };
  const attached = orderIds.flatMap(orderId => {
    const file = images.milestones?.[orderId];
    return file ? [{ orderId, file }] : [];
  });
  if (attached.length > MAX_TIMELINE_IMAGES)
    throw new RangeError('Mỗi bài chia sẻ tối đa 10 ảnh mốc thời gian.');
  for (const file of [images.cover, ...attached.map(item => item.file)]) {
    if (!file) continue;
    const error = validatePostImage(file);
    if (error) throw new RangeError(error);
  }
  if (!images.cover && !attached.length) return clean;
  const form = new FormData();
  form.append('petId', clean.petId);
  form.append('orderIds', JSON.stringify(orderIds));
  if (clean.content) form.append('content', clean.content);
  if (images.cover) form.append('image', images.cover);
  if (attached.length) {
    form.append(
      'milestoneImages',
      JSON.stringify(
        attached.map(({ orderId }, imageIndex) => ({ orderId, imageIndex }))
      )
    );
    attached.forEach(({ file }) => form.append('timelineImages', file));
  }
  return form;
};
