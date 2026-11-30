import { useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Button,
  Descriptions,
  Modal,
  Skeleton,
  Space,
  Tag,
} from 'antd';
import dayjs from 'dayjs';
import {
  getCageZoneLabel,
  formatCageCoordinates,
  hasCageCoordinates,
  cageIsolationLabels,
  cageSizeLabels,
  cageStatusColors,
  cageStatusLabels,
  type Cage,
} from '@/services/CageService';

interface CageDetailAssignment {
  petName?: string;
  photoUrl?: string | null;
  ownerName?: string;
  ownerPhone?: string;
  orderCode?: string | null;
  assignedAt?: string | null;
}

interface CageDetailModalProps {
  open: boolean;
  loading: boolean;
  error: string | null;
  cage: Cage | null;
  assignment: CageDetailAssignment;
  deleting: boolean;
  deleteError: string | null;
  onDelete?: () => Promise<boolean>;
  onClose: () => void;
}

const CageDetailModal = ({
  open,
  loading,
  error,
  cage,
  assignment,
  deleting,
  deleteError,
  onDelete,
  onClose,
}: CageDetailModalProps) => {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (!open) setConfirmingDelete(false);
  }, [open]);

  const canDelete =
    !loading && !error && cage?.status === 'Available' && onDelete;
  return (
    <Modal
      title={cage ? `Chi tiết chuồng: ${cage.label}` : 'Chi tiết chuồng'}
      open={open}
      onCancel={onClose}
      closable={!deleting}
      keyboard={!deleting}
      maskClosable={!deleting}
      footer={
        <Space wrap>
          {confirmingDelete && canDelete ? (
            <>
              <Button onClick={() => setConfirmingDelete(false)}>
                Hủy xóa
              </Button>
              <Button
                danger
                type="primary"
                onClick={() => {
                  setConfirmingDelete(false);
                  void canDelete();
                }}
              >
                Xác nhận xóa
              </Button>
            </>
          ) : (
            <>
              {canDelete && (
                <Button
                  danger
                  loading={deleting}
                  aria-label="Xóa chuồng"
                  onClick={() => setConfirmingDelete(true)}
                >
                  Xóa chuồng
                </Button>
              )}
              <Button disabled={deleting} onClick={onClose}>
                Đóng
              </Button>
            </>
          )}
        </Space>
      }
      destroyOnHidden
      width={600}
    >
      {confirmingDelete && canDelete && (
        <Alert
          type="warning"
          showIcon
          message={`Xóa chuồng ${cage.label} khỏi sơ đồ?`}
          description="Lịch sử phân chuồng và nội trú vẫn được giữ."
        />
      )}
      {deleteError && <Alert type="error" showIcon message={deleteError} />}
      {loading ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : error ? (
        <Alert
          type="error"
          showIcon
          message="Không thể tải thông tin chuồng"
          description={error}
        />
      ) : cage ? (
        <Descriptions
          bordered
          column={1}
          size="middle"
          style={{ marginTop: 16 }}
        >
          <Descriptions.Item label="Mã chuồng (ID)">
            <code>{cage._id}</code>
          </Descriptions.Item>
          <Descriptions.Item label="Nhãn chuồng">
            <strong>{cage.label}</strong>
          </Descriptions.Item>
          <Descriptions.Item label="Khu vực">
            {getCageZoneLabel(cage.zone)}
          </Descriptions.Item>
          {hasCageCoordinates(cage) && (
            <Descriptions.Item label="Vị trí">
              {formatCageCoordinates(cage.gridRow, cage.gridCol)}
            </Descriptions.Item>
          )}
          <Descriptions.Item label="Giới hạn cân nặng riêng">
            {cage.maxWeightKg == null
              ? 'Chưa cấu hình'
              : `${cage.maxWeightKg} kg`}
          </Descriptions.Item>
          <Descriptions.Item label="Kích thước">
            <Tag color="blue">{cageSizeLabels[cage.size] || cage.size}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="Khu cách ly">
            {cage.isIsolated ? (
              <Tag color="error">{cageIsolationLabels.true}</Tag>
            ) : (
              <Tag color="default">{cageIsolationLabels.false}</Tag>
            )}
          </Descriptions.Item>
          <Descriptions.Item label="Trạng thái">
            <Tag
              color={cageStatusColors[cage.status] || 'default'}
              style={{ fontWeight: 500 }}
            >
              {cageStatusLabels[cage.status] || cage.status}
            </Tag>
          </Descriptions.Item>
          {cage.status === 'Occupied' && (
            <>
              <Descriptions.Item label="Thú cưng">
                <Space>
                  {assignment.photoUrl && (
                    <Avatar
                      src={assignment.photoUrl}
                      alt={assignment.petName}
                    />
                  )}
                  {assignment.petName || 'Chưa có thông tin'}
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label="Chủ nuôi">
                {assignment.ownerName || 'Chưa có thông tin'}
                {assignment.ownerPhone && ` · ${assignment.ownerPhone}`}
              </Descriptions.Item>
              <Descriptions.Item label="Mã lịch hẹn">
                {assignment.orderCode || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Giờ vào chuồng">
                {assignment.assignedAt && dayjs(assignment.assignedAt).isValid()
                  ? dayjs(assignment.assignedAt).format('HH:mm DD/MM/YYYY')
                  : '—'}
              </Descriptions.Item>
            </>
          )}
          <Descriptions.Item label="Thời gian tạo">
            {cage.createdAt
              ? dayjs(cage.createdAt).format('DD/MM/YYYY HH:mm:ss')
              : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="Cập nhật lần cuối">
            {cage.updatedAt
              ? dayjs(cage.updatedAt).format('DD/MM/YYYY HH:mm:ss')
              : '—'}
          </Descriptions.Item>
        </Descriptions>
      ) : null}
    </Modal>
  );
};

export default CageDetailModal;
