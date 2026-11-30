import { useEffect, useId, useRef, useState } from 'react';
import { Button, Typography } from 'antd';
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

/** Native file input with a bounded preview; never uploads before consent. */
export default function TimelineShareImageInput({
  label,
  file,
  fallbackUrl,
  disabled,
  onChange,
}: Props) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!file) {
      setPreview(undefined);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const image = preview || safePostImageUrl(fallbackUrl);
  return (
    <div
      style={{ position: 'relative', minWidth: 0, overflowWrap: 'anywhere' }}
    >
      <label htmlFor={id} style={{ display: 'block', marginBottom: 6 }}>
        {label}
      </label>
      {image && (
        <img
          src={image}
          alt={`Ảnh xem trước: ${label}`}
          style={{
            display: 'block',
            width: 96,
            height: 72,
            objectFit: 'cover',
            borderRadius: 6,
            marginBottom: 8,
          }}
        />
      )}
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={IMAGE_ACCEPT}
        disabled={disabled}
        tabIndex={-1}
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          padding: 0,
          border: 0,
          overflow: 'hidden',
          clipPath: 'inset(50%)',
        }}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-hint ${id}-error`}
        onChange={event => {
          const next = event.target.files?.[0];
          event.target.value = '';
          if (!next) return;
          const failure = validatePostImage(next);
          setError(failure);
          if (!failure) onChange(next);
        }}
      />
      <Button
        size="small"
        disabled={disabled}
        aria-controls={id}
        aria-label={`${file ? 'Đổi ảnh' : 'Chọn ảnh'}: ${label}`}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-hint ${id}-error`}
        onClick={() => inputRef.current?.click()}
      >
        {file ? 'Đổi ảnh' : 'Chọn ảnh'}
      </Button>
      <Typography.Text
        id={`${id}-hint`}
        type="secondary"
        style={{ display: 'block', marginTop: 4 }}
      >
        JPEG, PNG hoặc WebP, tối đa 5 MB.
        {file ? ` Đã chọn: ${file.name}` : ' Chưa chọn ảnh mới.'}
      </Typography.Text>
      {file && (
        <Button
          size="small"
          disabled={disabled}
          style={{ marginTop: 6 }}
          onClick={() => {
            setError(undefined);
            onChange(undefined);
          }}
        >
          {fallbackUrl ? 'Dùng ảnh dịch vụ' : 'Gỡ ảnh'}
        </Button>
      )}
      <div
        id={`${id}-error`}
        role={error ? 'alert' : undefined}
        style={{ color: '#b42318' }}
      >
        {error}
      </div>
    </div>
  );
}
