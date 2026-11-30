import { useState } from 'react';
import { Button, Space } from 'antd';
import ImagePicker from '@/components/common/ImagePicker';
import {
  IMAGE_ACCEPT,
  safePostImageUrl,
  validatePostImage,
} from '@/services/CommunityPostService';
import type { DraftImage } from '@/services/CommunityPostService';

interface Props {
  label: string;
  value: DraftImage;
  onChange: (value: DraftImage) => void;
  disabled?: boolean;
  error?: string;
}

export default function PostImageInput({
  label,
  value,
  onChange,
  disabled,
  error,
}: Props) {
  // Community-only actions must also clear the shared picker's validation state.
  const [pickerVersion, setPickerVersion] = useState(0);

  return (
    <div className="community-image-input">
      <ImagePicker
        key={pickerVersion}
        label={label}
        files={value.file ? [value.file] : []}
        onChange={files => {
          onChange(files[0] ? { ...value, file: files[0] } : {});
        }}
        accept={IMAGE_ACCEPT}
        hint="JPEG, PNG hoặc WebP, mỗi ảnh tối đa 5 MB."
        validateFile={validatePostImage}
        disabled={disabled}
        error={error}
        existingUrl={safePostImageUrl(value.existingUrl)}
        removeLabel="Gỡ ảnh"
      />
      {value.existingUrl && (
        <Space wrap>
          {!value.file && (
            <Button
              size="small"
              disabled={disabled}
              onClick={() => {
                setPickerVersion(version => version + 1);
                onChange({});
              }}
            >
              Gỡ ảnh
            </Button>
          )}
          {value.file && (
            <Button
              size="small"
              disabled={disabled}
              onClick={() => {
                setPickerVersion(version => version + 1);
                onChange({ existingUrl: value.existingUrl });
              }}
            >
              Giữ ảnh cũ
            </Button>
          )}
        </Space>
      )}
    </div>
  );
}
