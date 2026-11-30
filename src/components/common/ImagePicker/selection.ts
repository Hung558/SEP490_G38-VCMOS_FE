/** Shared selection policy; callers retain their API-specific format/size limits. */
export function selectImageFiles<
  T extends { name: string; size: number; type: string; lastModified: number },
>(
  current: readonly T[],
  incoming: readonly T[],
  maxFiles: number,
  validateFile: (file: T) => string | null | undefined
): { files: T[]; error?: string } {
  if (!incoming.length) return { files: [...current] };
  if (maxFiles === 1 && incoming.length > 1) {
    return {
      files: [...current],
      error: 'Vui lòng chọn từng ảnh một cho mục này.',
    };
  }
  const files = maxFiles === 1 ? [] : [...current];
  const errors: string[] = [];
  for (const file of incoming) {
    const failure =
      file.size <= 0 ? 'Tệp ảnh rỗng hoặc không hợp lệ.' : validateFile(file);
    if (failure) {
      errors.push(`${file.name}: ${failure}`);
      continue;
    }
    if (
      files.some(
        item =>
          item.name === file.name &&
          item.size === file.size &&
          item.type === file.type &&
          item.lastModified === file.lastModified
      )
    )
      continue;
    if (files.length >= maxFiles) {
      errors.push(
        `Chỉ được chọn tối đa ${maxFiles} ảnh. Hãy gỡ ảnh trước khi thêm ảnh khác.`
      );
      break;
    }
    files.push(file);
  }
  return {
    files: files.length ? files : [...current],
    ...(errors.length ? { error: [...new Set(errors)].join(' ') } : {}),
  };
}
