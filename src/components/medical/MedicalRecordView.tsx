import { Image, Space, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import styled from 'styled-components';
import type { MedicalRecord } from '@/types';
import {
  SOAP_FIELDS,
  formatPrescription,
  getMedicalRecordImageUrls,
  getMedicalRecordStatus,
  getRecordDoctorName,
  getRecordOrderCode,
  getRecordServiceName,
  getRecordVisitDate,
} from '@/services/MedicalRecordService';

const { Text } = Typography;

const ImageStrip = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;

  .ant-image-img {
    object-fit: cover;
    border-radius: 6px;
    border: 1px solid #cbd5e1;
  }
`;

/**
 * Ảnh đã lưu (ảnh khám lâm sàng, ảnh nhật ký nội trú): ảnh nhỏ, bấm để phóng to
 * và lướt qua cả bộ
 */
export const MedicalRecordImages = ({
  urls,
  altLabel = 'Ảnh khám lâm sàng',
}: {
  urls: readonly string[];
  altLabel?: string;
}) =>
  urls.length > 0 ? (
    <Image.PreviewGroup>
      <ImageStrip>
        {urls.map((url, index) => (
          <Image
            key={url}
            src={url}
            width={96}
            height={72}
            alt={`${altLabel} ${index + 1}`}
          />
        ))}
      </ImageStrip>
    </Image.PreviewGroup>
  ) : null;

const RecordBox = styled.div`
  .record-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 12px;
  }

  .soap-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;

    @media (max-width: 640px) {
      grid-template-columns: 1fr;
    }
  }

  .soap-item {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 10px 12px;
  }

  .soap-label {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    font-weight: 600;
    color: #475569;
    margin-bottom: 4px;
  }

  .soap-text {
    white-space: pre-wrap;
    word-break: break-word;
  }

  .record-extra {
    margin-top: 12px;
  }

  ul {
    margin: 4px 0 0;
    padding-left: 18px;
  }
`;

interface MedicalRecordViewProps {
  record: MedicalRecord;
  /** Ngày, dịch vụ, bác sĩ và trạng thái; tắt khi nơi hiển thị đã có các thông tin đó */
  showHeader?: boolean;
  /** Nhãn thêm cạnh trạng thái, ví dụ "Ca đang khám" */
  highlight?: string;
}

/** Bệnh án SOAP chỉ đọc: S-O-A-P, ghi chú, ảnh khám và đơn thuốc */
const MedicalRecordView = ({
  record,
  showHeader = true,
  highlight,
}: MedicalRecordViewProps) => {
  const status = getMedicalRecordStatus(record.status);
  const visitDate = getRecordVisitDate(record);
  const orderCode = getRecordOrderCode(record);
  const images = getMedicalRecordImageUrls(record);

  return (
    <RecordBox>
      {showHeader && (
        <div className="record-head">
          <Space direction="vertical" size={0}>
            <Text strong>
              {visitDate ? dayjs(visitDate).format('DD/MM/YYYY') : '—'} ·{' '}
              {getRecordServiceName(record)}
            </Text>
            <Text type="secondary" style={{ fontSize: 13 }}>
              Bác sĩ: {getRecordDoctorName(record)}
              {orderCode ? ` · Lịch hẹn ${orderCode}` : ''}
            </Text>
          </Space>
          <Space size={4} wrap>
            {highlight && <Tag color="blue">{highlight}</Tag>}
            <Tag color={status.color}>{status.label}</Tag>
          </Space>
        </div>
      )}

      <div className="soap-grid">
        {SOAP_FIELDS.map(field => (
          <div className="soap-item" key={field.key}>
            <div className="soap-label">{field.label}</div>
            <div className="soap-text">
              {record[field.key] || <Text type="secondary">Chưa ghi</Text>}
            </div>
          </div>
        ))}
      </div>

      {record.notes && (
        <div className="record-extra">
          <Text type="secondary">Ghi chú: </Text>
          <span className="soap-text">{record.notes}</span>
        </div>
      )}

      {images.length > 0 && (
        <div className="record-extra">
          <Text strong>Ảnh khám lâm sàng</Text>
          <MedicalRecordImages urls={images} />
        </div>
      )}

      <div className="record-extra">
        <Text strong>Đơn thuốc</Text>
        {record.prescriptions?.length ? (
          <ul>
            {record.prescriptions.map((p, index) => (
              <li key={p._id || index}>
                {formatPrescription(p)}
                {p.instructions && (
                  <Text type="secondary"> · {p.instructions}</Text>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div>
            <Text type="secondary">Không kê thuốc</Text>
          </div>
        )}
      </div>
    </RecordBox>
  );
};

export default MedicalRecordView;
