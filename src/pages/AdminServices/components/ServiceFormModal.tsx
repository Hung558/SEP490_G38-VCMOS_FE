import { Alert, Form, Input, InputNumber, Modal, Select, Spin } from 'antd';
import { useEffect, useState } from 'react';
import RoomService, {
  displayRoomName,
  type Room,
} from '@/services/RoomService';
import {
  SERVICE_CATEGORIES,
  SERVICE_DESCRIPTION_MAX,
  SERVICE_DURATION_MAX,
  SERVICE_DURATION_MIN,
  SERVICE_NAME_MAX,
  serviceCategoryLabels,
  serviceStatusLabels,
  validateServiceCategory,
  validateServiceDescription,
  validateServiceDuration,
  validateServiceName,
  validateServicePrice,
  type Service,
  type ServiceFormValues,
} from '@/services/ServiceService';
import {
  getRequiredStaffRole,
  getServiceStaffRole,
} from '@/services/StaffService';

interface Props {
  open: boolean;
  editingService: Service | null;
  loading: boolean;
  saving: boolean;
  fieldErrors: Record<string, string>;
  onCancel: () => void;
  onSubmit: (values: ServiceFormValues) => Promise<void>;
}

const ServiceFormModal = ({
  open,
  editingService,
  loading,
  saving,
  fieldErrors,
  onCancel,
  onSubmit,
}: Props) => {
  const [form] = Form.useForm<ServiceFormValues>();
  const isEditing = Boolean(editingService);
  const role = Form.useWatch('requiredRole', form);
  const selectedRoom = Form.useWatch('defaultRoomId', form);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomLoading, setRoomLoading] = useState(false);
  const [roomFailed, setRoomFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setRoomLoading(true);
    setRoomFailed(false);
    RoomService.list(undefined, controller.signal)
      .then(response => {
        if (!controller.signal.aborted) setRooms(response.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRooms([]);
          setRoomFailed(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setRoomLoading(false);
      });
    return () => controller.abort();
  }, [open]);

  const roomOptions = rooms
    .filter(
      room =>
        role &&
        (!room.allowedRole || room.allowedRole === role) &&
        room.status === 'Active'
    )
    .map(room => ({
      value: room._id,
      label: displayRoomName(room.name) + ' · ' + room.code,
      disabled: false,
    }));
  if (selectedRoom && !roomOptions.some(room => room.value === selectedRoom)) {
    const currentRoom = rooms.find(room => room._id === selectedRoom);
    roomOptions.push({
      value: selectedRoom,
      label: currentRoom
        ? displayRoomName(currentRoom.name) + ' · Không thể chọn'
        : 'Phòng đã lưu',
      disabled: true,
    });
  }

  const submit = (values: ServiceFormValues) => {
    const savedRoom = editingService?.defaultRoomId;
    const roomChanged = (values.defaultRoomId ?? null) !== (savedRoom ?? null);
    const roleChanged =
      editingService &&
      values.requiredRole !== getServiceStaffRole(editingService);
    const selected = rooms.find(room => room._id === values.defaultRoomId);
    if (
      values.defaultRoomId &&
      (roomChanged || roleChanged) &&
      (!selected ||
        (selected.allowedRole &&
          selected.allowedRole !== values.requiredRole) ||
        selected.status !== 'Active')
    ) {
      form.setFields([
        {
          name: 'defaultRoomId',
          errors: [
            'Chọn phòng đang hoạt động phù hợp với vai trò hoặc bỏ chọn phòng.',
          ],
        },
      ]);
      return;
    }
    return onSubmit({
      ...values,
      defaultRoomId:
        isEditing && !roomChanged ? undefined : values.defaultRoomId,
    });
  };

  useEffect(() => {
    if (!open) return;
    if (editingService) {
      form.setFieldsValue({
        name: editingService.name,
        category: editingService.category,
        // Older services have no role saved: show the one the BE applies
        requiredRole: getServiceStaffRole(editingService),
        defaultDuration: editingService.defaultDuration ?? null,
        basePrice: editingService.basePrice ?? null,
        defaultRoomId: editingService.defaultRoomId ?? undefined,
        description: editingService.description ?? '',
      });
    } else {
      form.resetFields();
    }
  }, [editingService, form, open]);

  useEffect(() => {
    if (!open || !Object.keys(fieldErrors).length) return;
    form.setFields(
      Object.entries(fieldErrors).map(([name, error]) => ({
        name: name as keyof ServiceFormValues,
        errors: [error],
      }))
    );
  }, [fieldErrors, form, open]);

  return (
    <Modal
      open={open}
      title={isEditing ? 'Cập nhật dịch vụ' : 'Thêm dịch vụ'}
      okText={isEditing ? 'Lưu thay đổi' : 'Tạo dịch vụ'}
      cancelText="Hủy"
      confirmLoading={saving}
      okButtonProps={{ disabled: loading }}
      maskClosable={false}
      onCancel={onCancel}
      onOk={() => form.submit()}
      destroyOnHidden
      width={640}
    >
      <Spin spinning={loading} tip="Đang tải thông tin dịch vụ...">
        {isEditing && editingService ? (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            message={`Mã dịch vụ: ${editingService.code}`}
            description={`Trạng thái hiện tại: ${serviceStatusLabels[editingService.status]}. Đổi trạng thái tại danh sách dịch vụ.`}
          />
        ) : null}
        <Form
          form={form}
          layout="vertical"
          disabled={loading}
          onFinish={submit}
          onValuesChange={changed => {
            // Follow the category until the Admin picks a role by hand
            if (changed.category && !form.isFieldTouched('requiredRole'))
              form.setFieldValue(
                'requiredRole',
                getRequiredStaffRole(changed.category)
              );
          }}
        >
          <Form.Item
            name="name"
            label="Tên dịch vụ"
            validateTrigger={['onBlur', 'onSubmit']}
            rules={[
              {
                validator: async (_, value) => {
                  const message = validateServiceName(value);
                  if (message) throw new Error(message);
                },
              },
            ]}
          >
            <Input
              maxLength={SERVICE_NAME_MAX}
              showCount
              placeholder="VD: Khám tổng quát"
            />
          </Form.Item>
          <Form.Item
            name="category"
            label="Danh mục"
            rules={[
              {
                validator: async (_, value) => {
                  const message = validateServiceCategory(value);
                  if (message) throw new Error(message);
                },
              },
            ]}
          >
            <Select
              placeholder="Chọn danh mục"
              options={SERVICE_CATEGORIES.map(item => ({
                value: item,
                label: serviceCategoryLabels[item],
              }))}
            />
          </Form.Item>
          <Form.Item
            name="requiredRole"
            label="Vai trò thực hiện"
            extra="Người được phân công làm dịch vụ này. Mặc định theo danh mục: Chăm sóc / làm đẹp cho Nhân viên spa, còn lại cho Bác sĩ thú y."
            rules={[{ required: true, message: 'Chọn vai trò thực hiện.' }]}
          >
            <Select
              placeholder="Chọn vai trò"
              options={[
                { value: 'Veterinarian', label: 'Bác sĩ thú y' },
                { value: 'Groomer', label: 'Nhân viên spa' },
              ]}
            />
          </Form.Item>
          <Form.Item
            name="defaultRoomId"
            label="Phòng thực hiện mặc định"
            extra={
              roomFailed
                ? 'Không tải được danh sách phòng. Đóng và mở lại biểu mẫu để thử lại.'
                : 'Phòng đang hoạt động có gán dịch vụ được ưu tiên khi bác sĩ tạo phiếu chỉ định. Phòng mặc định dùng khi chưa có phòng như vậy.'
            }
            getValueFromEvent={value => value ?? null}
          >
            <Select
              allowClear
              loading={roomLoading}
              disabled={!role || roomLoading || roomFailed}
              placeholder={
                role
                  ? 'Chọn phòng (không bắt buộc)'
                  : 'Chọn vai trò thực hiện trước'
              }
              options={roomOptions}
              notFoundContent="Không có phòng đang hoạt động phù hợp"
            />
          </Form.Item>
          <Form.Item
            name="defaultDuration"
            label="Thời lượng thực hiện (phút)"
            rules={[
              {
                validator: async (_, value) => {
                  const message = validateServiceDuration(value);
                  if (message) throw new Error(message);
                },
              },
            ]}
          >
            <InputNumber
              style={{ width: '100%' }}
              min={SERVICE_DURATION_MIN}
              max={SERVICE_DURATION_MAX}
              precision={0}
              placeholder={`${SERVICE_DURATION_MIN} - ${SERVICE_DURATION_MAX}`}
            />
          </Form.Item>
          <Form.Item
            name="basePrice"
            label="Giá niêm yết (đ)"
            rules={[
              {
                validator: async (_, value) => {
                  const message = validateServicePrice(value);
                  if (message) throw new Error(message);
                },
              },
            ]}
          >
            <InputNumber
              style={{ width: '100%' }}
              min={0}
              step={1000}
              placeholder="VD: 150000"
            />
          </Form.Item>
          <Form.Item
            name="description"
            label="Mô tả"
            rules={[
              {
                validator: async (_, value) => {
                  const message = validateServiceDescription(value);
                  if (message) throw new Error(message);
                },
              },
            ]}
          >
            <Input.TextArea
              rows={4}
              maxLength={SERVICE_DESCRIPTION_MAX}
              showCount
              placeholder="Mô tả ngắn về dịch vụ (không bắt buộc)"
            />
          </Form.Item>
        </Form>
      </Spin>
    </Modal>
  );
};

export default ServiceFormModal;
