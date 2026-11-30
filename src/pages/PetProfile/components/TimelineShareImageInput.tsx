import ImagePicker from '@/components/common/ImagePicker';
import {
  IMAGE_ACCEPT,
  safePostImageUrl,
  validatePostImage,
} from '@/services/CommunityPostService';

interface Props {
  label: string;
  file?: File;
  fallbackUrl?: string;
  disabled?: boolean;
  onChange: (file?: File) => void;
}

/** Image selection with a service-image fallback; never uploads before consent. */
export default function TimelineShareImageInput({
  label,
  file,
  fallbackUrl,
  disabled,
  onChange,
}: Props) {
  return (
    <div
      style={{ position: 'relative', minWidth: 0, overflowWrap: 'anywhere' }}
    >
      <ImagePicker
        label={label}
        files={file ? [file] : []}
        onChange={files => onChange(files[0])}
        accept={IMAGE_ACCEPT}
        hint="JPEG, PNG hoặc WebP, tối đa 5 MB."
        validateFile={validatePostImage}
        disabled={disabled}
        existingUrl={safePostImageUrl(fallbackUrl)}
        removeLabel={fallbackUrl ? 'Dùng ảnh dịch vụ' : 'Gỡ ảnh'}
      />
    </div>
  );
}
