import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectImageFiles } from '../src/components/common/ImagePicker/selection.ts';
import { isValidPetPhoto, MSG_INVALID_PHOTO } from '../src/constants/pet.ts';
import { validateAiPhoto } from '../src/services/AiAssessmentService/helpers.ts';
import { validatePostImage } from '../src/services/CommunityPostService/helpers.ts';
import { validateGroomingPhoto } from '../src/services/AppointmentServiceService/grooming.ts';
import { validateSubtaskImage } from '../src/services/SubtaskRequestService/helpers.ts';

const image = (
  name = 'bong.png',
  type = 'image/png',
  size = 3,
  lastModified = 1
) => new File([new Uint8Array(size)], name, { type, lastModified });
const petValidator = file =>
  isValidPetPhoto(file) ? undefined : MSG_INVALID_PHOTO;

test('single file replaces the previous draft and never mutates either array', () => {
  const old = image('old.png'),
    next = image();
  const current = [old],
    incoming = [next];
  assert.deepEqual(selectImageFiles(current, incoming, 1, validatePostImage), {
    files: [next],
  });
  assert.deepEqual(current, [old]);
  assert.deepEqual(incoming, [next]);
});
test('invalid, empty, or multiple files do not replace a valid single draft', () => {
  const old = image();
  for (const batch of [
    [image('notes.pdf', 'application/pdf')],
    [image('empty.png', 'image/png', 0)],
    [image('one.png'), image('two.png')],
  ]) {
    const result = selectImageFiles([old], batch, 1, validatePostImage);
    assert.deepEqual(result.files, [old]);
    assert.ok(result.error);
  }
  assert.deepEqual(selectImageFiles([old], [], 1, validatePostImage), {
    files: [old],
  });
});
test('AI multiple selection appends valid images in order, rejecting invalid files and overflow visibly', () => {
  const old = image('one.png'),
    second = image('two.png'),
    third = image('three.png');
  const result = selectImageFiles(
    [old],
    [image('bad.webp', 'image/webp'), second, third, image('four.png')],
    3,
    validateAiPhoto
  );
  assert.deepEqual(result.files, [old, second, third]);
  assert.match(result.error, /JPG hoặc PNG/);
  assert.match(result.error, /tối đa 3 ảnh/);
});
test('multiple selection skips the same local file but accepts different timestamps', () => {
  const old = image(),
    duplicate = image(),
    changed = image('bong.png', 'image/png', 3, 2);
  assert.deepEqual(
    selectImageFiles([old], [duplicate, changed], 3, validateAiPhoto).files,
    [old, changed]
  );
});
test('each surface retains its own MIME and size contract for both drop and file selection', () => {
  const boundary = image('large.png', 'image/png', 5 * 1024 * 1024);
  const webp = image('bong.webp', 'image/webp');
  for (const validator of [petValidator, validateAiPhoto, validatePostImage]) {
    assert.equal(
      selectImageFiles([], [boundary], 1, validator).error,
      undefined
    );
  }
  for (const validator of [validateGroomingPhoto, validateSubtaskImage]) {
    assert.ok(selectImageFiles([], [boundary], 1, validator).error);
    assert.equal(selectImageFiles([], [webp], 1, validator).error, undefined);
  }
  for (const validator of [petValidator, validateAiPhoto])
    assert.ok(selectImageFiles([], [webp], 1, validator).error);
  assert.equal(
    selectImageFiles([], [webp], 1, validatePostImage).error,
    undefined
  );
});
test('all image entry points reuse the same picker instead of native/AntD upload copies', () => {
  for (const path of [
    'Dashboard/components/PetFormModal.tsx',
    'Dashboard/components/AiAssessmentSection.tsx',
    'StaffQueue/components/GroomingNoteModal.tsx',
    'StaffQueue/components/AssignedSubtasks.tsx',
    'CommunityPosts/PostImageInput.tsx',
    'PetProfile/components/TimelineShareImageInput.tsx',
  ]) {
    const source = readFileSync(
      new URL('../src/pages/' + path, import.meta.url),
      'utf8'
    );
    assert.match(source, /<ImagePicker\b/, path);
    assert.doesNotMatch(source, /type=["']file["']|<Upload\b/, path);
  }
});
