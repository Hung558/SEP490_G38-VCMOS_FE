import { useEffect, useId, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { UploadOutlined } from '@ant-design/icons';
import { selectImageFiles } from './selection';
import './styles.css';

interface Props {
  label: string;
  files: File[];
  onChange: (files: File[]) => void;
  accept: string;
  hint: string;
  validateFile: (file: File) => string | null | undefined;
  maxFiles?: number;
  disabled?: boolean;
  error?: string;
  existingUrl?: string;
  removeLabel?: string;
  onValidationError?: (error?: string) => void;
}

function FilePreview({ file, label }: { file: File; label: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url ? <img src={url} alt={`Ảnh xem trước: ${label}`} /> : null;
}

/** Local draft only: selection never starts an upload or changes API payloads. */
export default function ImagePicker({
  label,
  files,
  onChange,
  accept,
  hint,
  validateFile,
  maxFiles = 1,
  disabled = false,
  error,
  existingUrl,
  removeLabel = 'Gỡ ảnh',
  onValidationError,
}: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string>();
  const validationError = localError || error;
  const feedback = (message?: string) => {
    setLocalError(message);
    onValidationError?.(message);
  };
  // A parent fieldset can disable native controls without setting our prop.
  const isDisabled = () =>
    disabled || Boolean(input.current?.matches(':disabled'));
  const select = (incoming: File[]) => {
    if (isDisabled() || !incoming.length) return;
    const result = selectImageFiles(files, incoming, maxFiles, validateFile);
    feedback(result.error);
    if (
      result.files.length !== files.length ||
      result.files.some((file, index) => file !== files[index])
    ) {
      onChange(result.files);
    }
  };
  const isFileDrag = (event: DragEvent) =>
    Array.from(event.dataTransfer.types).includes('Files');
  return (
    <div
      className={`image-picker${dragging && !disabled ? ' image-picker--dragging' : ''}`}
      data-disabled={disabled || undefined}
      onDragOver={event => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = isDisabled() ? 'none' : 'copy';
        if (!isDisabled()) setDragging(true);
      }}
      onDragLeave={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDrop={event => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        event.stopPropagation();
        setDragging(false);
        select(Array.from(event.dataTransfer.files));
      }}
    >
      <label className="image-picker__label" htmlFor={id}>
        {label}
      </label>
      <input
        ref={input}
        id={id}
        type="file"
        className="image-picker__input"
        accept={accept}
        multiple={maxFiles > 1}
        disabled={disabled}
        tabIndex={-1}
        aria-invalid={Boolean(validationError)}
        aria-describedby={`${id}-hint ${id}-error`}
        onChange={event => {
          const incoming = Array.from(event.target.files || []);
          event.target.value = '';
          select(incoming);
        }}
      />
      <button
        type="button"
        className="image-picker__dropzone"
        disabled={disabled}
        aria-label={`Chọn ảnh: ${label}`}
        aria-controls={id}
        aria-invalid={Boolean(validationError)}
        aria-describedby={`${id}-hint ${id}-error`}
        onClick={() => input.current?.click()}
      >
        <UploadOutlined aria-hidden />
        <span>
          Kéo thả ảnh vào đây hoặc <strong>bấm chọn ảnh</strong>
        </span>
      </button>
      <p className="image-picker__hint" id={`${id}-hint`}>
        {hint}
      </p>
      {(files.length > 0 || existingUrl) && (
        <ul
          className="image-picker__previews"
          aria-label={`Ảnh đã chọn: ${label}`}
        >
          {files.map((file, index) => (
            <li key={`${file.name}-${file.lastModified}-${file.size}-${index}`}>
              <FilePreview file={file} label={label} />
              <span className="image-picker__filename" title={file.name}>
                {file.name}
              </span>
              <button
                type="button"
                disabled={disabled}
                aria-label={
                  maxFiles > 1 ? `${removeLabel}: ${file.name}` : removeLabel
                }
                onClick={() => {
                  if (isDisabled()) return;
                  feedback();
                  onChange(files.filter((_, i) => i !== index));
                }}
              >
                {removeLabel}
              </button>
            </li>
          ))}
          {!files.length && existingUrl && (
            <li>
              <img src={existingUrl} alt={`Ảnh hiện tại: ${label}`} />
            </li>
          )}
        </ul>
      )}
      {localError && !files.length && (
        <button
          type="button"
          className="image-picker__clear"
          disabled={disabled}
          onClick={() => {
            if (!isDisabled()) feedback();
          }}
        >
          Bỏ lựa chọn ảnh
        </button>
      )}
      <div
        id={`${id}-error`}
        className="image-picker__error"
        role={validationError ? 'alert' : undefined}
      >
        {validationError}
      </div>
    </div>
  );
}
