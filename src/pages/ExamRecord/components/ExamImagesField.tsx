import { Button, Image, Popconfirm } from 'antd';
import { DeleteOutlined } from '@ant-design/icons';
import styled from 'styled-components';
import ImagePicker from '@/components/common/ImagePicker';
import {
  MEDICAL_IMAGE_MAX_COUNT,
  MEDICAL_IMAGE_MIME_TYPES,
  validateMedicalRecordImage,
} from '@/services/MedicalRecordService';

// Same thumbnail size as the picker's previews of new photos
const SavedImages = styled.ul`
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  list-style: none;
  margin: 0 0 12px;
  padding: 0;

  li {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 5px;
    width: 116px;
    max-width: 100%;
  }

  .ant-image-img {
    object-fit: cover;
    border-radius: 6px;
    border: 1px solid #cbd5e1;
  }
`;

interface ExamImagesFieldProps {
  /** Changes on each save, so the picker drops the error of an older selection */
  pickerKey: number;
  /** Saved photos still kept, as links that can be shown */
  savedUrls: readonly string[];
  /** Saved photos the BE still holds after the removals on screen */
  keptCount: number;
  /** New photos, uploaded only when the record is saved */
  newFiles: File[];
  disabled: boolean;
  error?: string;
  onRemoveSaved: (url: string) => void;
  onNewFilesChange: (files: File[]) => void;
  onError: (error?: string) => void;
}

/** Ảnh khám lâm sàng của bệnh án: ảnh đã lưu (gỡ được) và ảnh mới chọn */
const ExamImagesField = ({
  pickerKey,
  savedUrls,
  keptCount,
  newFiles,
  disabled,
  error,
  onRemoveSaved,
  onNewFilesChange,
  onError,
}: ExamImagesFieldProps) => {
  // The BE counts the kept photos and the new ones together (at most 10)
  const slots = Math.max(MEDICAL_IMAGE_MAX_COUNT - keptCount, 0);
  const left = Math.max(slots - newFiles.length, 0);
  const full = slots === 0 && newFiles.length === 0;

  return (
    <div>
      <div className="section-subtitle">Ảnh khám lâm sàng</div>
      {savedUrls.length > 0 && (
        <Image.PreviewGroup>
          <SavedImages aria-label="Ảnh khám đã lưu">
            {savedUrls.map((url, index) => (
              <li key={url}>
                <Image
                  src={url}
                  width={116}
                  height={84}
                  alt={`Ảnh khám đã lưu ${index + 1}`}
                />
                <Popconfirm
                  title="Gỡ ảnh này khỏi bệnh án?"
                  description="Ảnh sẽ bị xóa hẳn khi bạn lưu bệnh án."
                  okText="Gỡ ảnh"
                  cancelText="Giữ lại"
                  okButtonProps={{ danger: true }}
                  disabled={disabled}
                  onConfirm={() => onRemoveSaved(url)}
                >
                  <Button
                    size="small"
                    icon={<DeleteOutlined />}
                    disabled={disabled}
                    aria-label={`Gỡ ảnh khám đã lưu ${index + 1}`}
                  >
                    Gỡ ảnh
                  </Button>
                </Popconfirm>
              </li>
            ))}
          </SavedImages>
        </Image.PreviewGroup>
      )}
      <ImagePicker
        key={pickerKey}
        label="Thêm ảnh"
        files={newFiles}
        onChange={onNewFilesChange}
        accept={MEDICAL_IMAGE_MIME_TYPES.join(',')}
        hint={
          full
            ? `Đã đủ ${MEDICAL_IMAGE_MAX_COUNT} ảnh cho lần khám này. Gỡ bớt ảnh đã lưu để thêm ảnh khác.`
            : `JPG, PNG hoặc WebP, dưới 5 MB mỗi ảnh. Tối đa ${MEDICAL_IMAGE_MAX_COUNT} ảnh cho một lần khám, còn thêm được ${left} ảnh. Ảnh mới được tải lên khi bạn lưu bệnh án.`
        }
        validateFile={validateMedicalRecordImage}
        // The picker treats 1 as "replace the chosen photo"; 0 would read "tối đa 0 ảnh"
        maxFiles={Math.max(slots, 1)}
        disabled={disabled || full}
        error={error}
        removeLabel="Bỏ ảnh"
        onValidationError={onError}
      />
    </div>
  );
};

export default ExamImagesField;
