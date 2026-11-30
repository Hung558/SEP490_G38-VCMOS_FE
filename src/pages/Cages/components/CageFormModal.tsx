import {
  Alert,
  Button,
  Checkbox,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
} from 'antd';
import { useEffect } from 'react';
import {
  CAGE_SIZES,
  CAGE_STATUSES,
  cageZoneLabels,
  formatCageCoordinates,
  getCageZone,
  cageSizeLabels,
  cageStatusLabels,
  validateCageLabel,
  validateCageSize,
  type Cage,
  type CageFormValues,
  type CagePosition,
} from '@/services/CageService';

interface CageFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  editingCage: Cage | null;
  creatingAt: CagePosition | null;
  onBoard: boolean;
  onDelete: () => Promise<boolean>;
  saving: boolean;
  fieldErrors: Record<string, string>;
  generalError: string | null;
  onCancel: () => void;
  onSubmit: (values: CageFormValues) => Promise<boolean>;
}

const CageFormModal = ({
  open,
  mode,
  editingCage,
  creatingAt,
  onBoard,
  onDelete,
  saving,
  fieldErrors,
  generalError,
  onCancel,
  onSubmit,
}: CageFormModalProps) => {
  const [form] = Form.useForm<CageFormValues>();
  const isEditing = mode === 'edit';
  const locked = editingCage?.status === 'Occupied';

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue(
      editingCage
        ? {
            label: editingCage.label,
            size: editingCage.size,
            zone: getCageZone(editingCage.zone),
            gridRow: editingCage.gridRow,
            gridCol: editingCage.gridCol,
            maxWeightKg: editingCage.maxWeightKg ?? null,
            isIsolated: Boolean(editingCage.isIsolated),
            status: editingCage.status,
          }
        : {
            zone: 'Holding',
            isIsolated: false,
            status: 'Available',
            ...creatingAt,
          }
    );
  }, [creatingAt, editingCage, form, open]);

  useEffect(() => {
    if (!open || !Object.keys(fieldErrors).length) return;
    form.setFields(
      Object.entries(fieldErrors).map(([name, error]) => ({
        name: name as keyof CageFormValues,
        errors: [error],
      }))
    );
  }, [fieldErrors, form, open]);

  return (
    <Modal
      open={open}
      title={
        isEditing
          ? onBoard
            ? `Chỉnh sửa chuồng ${editingCage?.label ?? ''}`
            : 'Cập nhật thông tin chuồng'
          : creatingAt
            ? `Thêm chuồng vào ô (${formatCageCoordinates(creatingAt.gridRow, creatingAt.gridCol)})`
            : 'Thêm chuồng mới'
      }
      okText={isEditing ? 'Lưu thay đổi' : 'Tạo chuồng'}
      cancelText="Hủy"
      confirmLoading={saving}
      okButtonProps={{ disabled: saving }}
      cancelButtonProps={{ disabled: saving }}
      maskClosable={false}
      closable={!saving}
      keyboard={!saving}
      onCancel={onCancel}
      onOk={() => form.submit()}
      destroyOnHidden
      width={520}
      footer={(_, { CancelBtn, OkBtn }) => (
        <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
          <span>
            {isEditing && !locked && (
              <Popconfirm
                title={`Xóa chuồng ${editingCage?.label} khỏi sơ đồ?`}
                description="Chuồng sẽ bị ẩn khỏi sơ đồ; lịch sử cũ vẫn được giữ và có thể tái sử dụng nhãn hoặc vị trí."
                okText="Xóa chuồng"
                cancelText="Hủy"
                okButtonProps={{ danger: true }}
                onConfirm={async () => {
                  await onDelete();
                }}
              >
                <Button danger disabled={saving}>
                  Xóa chuồng
                </Button>
              </Popconfirm>
            )}
          </span>
          <Space>
            <CancelBtn />
            <OkBtn />
          </Space>
        </Space>
      )}
    >
      {generalError && (
        <Alert
          type="error"
          showIcon
          message={generalError}
          style={{ marginBottom: 16 }}
        />
      )}

      <Form
        form={form}
        layout="vertical"
        disabled={saving}
        onFinish={values =>
          onSubmit({
            ...values,
            ...(!locked && { maxWeightKg: values.maxWeightKg ?? null }),
          })
        }
      >
        <Form.Item
          name="label"
          label="Nhãn chuồng"
          required
          rules={[
            {
              validator: async (_, value) => {
                const message = validateCageLabel(value);
                if (message) throw new Error(message);
              },
            },
          ]}
        >
          <Input placeholder="VD: A-01, B-02, VIP-01" disabled={saving} />
        </Form.Item>

        {!locked && (
          <>
            <Form.Item
              name="size"
              label="Kích thước"
              required
              rules={[
                {
                  validator: async (_, value) => {
                    const message = validateCageSize(value);
                    if (message) throw new Error(message);
                  },
                },
              ]}
            >
              <Select
                placeholder="Chọn kích thước"
                options={CAGE_SIZES.map(s => ({
                  label: cageSizeLabels[s],
                  value: s,
                }))}
                disabled={saving}
              />
            </Form.Item>

            <Form.Item
              name="zone"
              label="Khu vực"
              rules={[{ required: true, message: 'Chọn khu vực' }]}
            >
              <Select
                disabled={saving || onBoard}
                options={Object.entries(cageZoneLabels).map(
                  ([value, label]) => ({ value, label })
                )}
              />
            </Form.Item>

            <Space wrap align="start">
              <Form.Item
                name="gridRow"
                label="Hàng"
                rules={[{ required: true, message: 'Nhập số hàng' }]}
              >
                <InputNumber
                  min={1}
                  step={1}
                  disabled={saving || Boolean(creatingAt)}
                />
              </Form.Item>
              <Form.Item
                name="gridCol"
                label="Cột"
                rules={[{ required: true, message: 'Nhập số cột' }]}
              >
                <InputNumber
                  min={1}
                  step={1}
                  disabled={saving || Boolean(creatingAt)}
                />
              </Form.Item>
            </Space>

            <Form.Item
              name="maxWeightKg"
              label="Tải trọng tối đa (kg)"
              extra="Để trống để áp dụng tải trọng theo cỡ chuồng."
            >
              <InputNumber
                min={0}
                step={0.1}
                placeholder="Theo cỡ chuồng"
                style={{ width: '100%' }}
              />
            </Form.Item>

            <Form.Item name="isIsolated" valuePropName="checked">
              <Checkbox>Chuồng cách ly</Checkbox>
            </Form.Item>
          </>
        )}

        {!onBoard && (
          <Form.Item name="status" label="Trạng thái chuồng" required>
            <Select
              options={CAGE_STATUSES.map(s => ({
                label: cageStatusLabels[s],
                value: s,
              }))}
              disabled={saving}
            />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
};

export default CageFormModal;
