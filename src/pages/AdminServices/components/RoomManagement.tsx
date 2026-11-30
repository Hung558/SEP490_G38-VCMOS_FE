import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
} from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { toast } from 'sonner';
import { extractApiError } from '@/services/AppointmentOrderService';
import RoomService, {
  displayRoomName,
  roomRoleLabels,
  roomTypeLabels,
  type Room,
  type RoomType,
} from '@/services/RoomService';

type RoomDraft = Pick<Room, 'name' | 'roomType' | 'allowedRole'>;

const defaultRole = (roomType: RoomType) =>
  roomType === 'Grooming' ? 'Groomer' : 'Veterinarian';

const RoomManagement = () => {
  const [form] = Form.useForm<RoomDraft>();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [editing, setEditing] = useState<Room | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusTarget, setStatusTarget] = useState<Room | null>(null);
  const [savingStatus, setSavingStatus] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadFailed(false);
    RoomService.list(undefined, controller.signal)
      .then(response => {
        if (!controller.signal.aborted) setRooms(response.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [revision]);

  const openForm = (room: Room | null) => {
    setEditing(room);
    setFormOpen(true);
  };

  useEffect(() => {
    if (!formOpen) return;
    form.resetFields();
    form.setFieldsValue(
      editing ?? { roomType: 'Grooming', allowedRole: 'Groomer' }
    );
  }, [editing, form, formOpen]);

  const saveRoom = async (draft: RoomDraft) => {
    if (saving) return;
    setSaving(true);
    const values = {
      name: draft.name.trim(),
      roomType: draft.roomType,
      allowedRole: draft.allowedRole,
    };
    try {
      if (editing) await RoomService.update(editing._id, values);
      else await RoomService.create(values);
      setFormOpen(false);
      setRevision(value => value + 1);
      toast.success(
        editing ? 'Đã cập nhật phòng chuyên dụng' : 'Đã thêm phòng chuyên dụng'
      );
    } catch (error) {
      const { message, status } = extractApiError(
        error,
        'Không thể lưu phòng chuyên dụng. Vui lòng thử lại.'
      );
      toast.error(
        status ? message : 'Không thể kết nối để lưu phòng. Vui lòng thử lại.'
      );
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (room: Room) => {
    if (savingStatus) return;
    const next = room.status === 'Active' ? 'Inactive' : 'Active';
    setSavingStatus(true);
    try {
      await RoomService.setStatus(room._id, next);
      setRevision(value => value + 1);
      toast.success(
        next === 'Active' ? 'Đã mở lại phòng' : 'Đã tạm ngưng phòng'
      );
    } catch (error) {
      const { message, status } = extractApiError(
        error,
        'Không thể đổi trạng thái phòng. Vui lòng thử lại.'
      );
      toast.error(
        status === 409 && next === 'Inactive'
          ? 'Không thể tạm ngưng phòng vì vẫn còn phiếu đang chờ hoặc đang thực hiện.'
          : status
            ? message
            : 'Không thể kết nối để đổi trạng thái phòng. Vui lòng thử lại.'
      );
      if (status === 409 || status === 404) setRevision(value => value + 1);
    } finally {
      setSavingStatus(false);
      setStatusTarget(null);
    }
  };

  const refresh = useCallback(() => setRevision(value => value + 1), []);

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space wrap>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => openForm(null)}
        >
          Thêm phòng
        </Button>
        <Button icon={<ReloadOutlined />} loading={loading} onClick={refresh}>
          Làm mới
        </Button>
      </Space>
      {loadFailed && (
        <Alert
          type="error"
          showIcon
          message="Không tải được danh sách phòng chuyên dụng. Vui lòng thử lại."
        />
      )}
      <Table<Room>
        rowKey="_id"
        dataSource={rooms}
        loading={loading}
        size="middle"
        scroll={{ x: 780 }}
        pagination={{ pageSize: 10, showSizeChanger: false }}
        locale={{
          emptyText: loadFailed
            ? 'Chưa tải được dữ liệu'
            : 'Chưa có phòng chuyên dụng',
        }}
        columns={[
          { title: 'Mã phòng', dataIndex: 'code', width: 115 },
          { title: 'Tên phòng', dataIndex: 'name', render: displayRoomName },
          {
            title: 'Loại phòng',
            dataIndex: 'roomType',
            render: (type: RoomType) => roomTypeLabels[type],
          },
          {
            title: 'Bộ phận phụ trách',
            render: (_, room) => roomRoleLabels[room.allowedRole],
          },
          {
            title: 'Trạng thái',
            render: (_, room) => (
              <Tag color={room.status === 'Active' ? 'green' : 'default'}>
                {room.status === 'Active' ? 'Đang hoạt động' : 'Tạm ngưng'}
              </Tag>
            ),
          },
          {
            title: 'Thao tác',
            render: (_, room) => (
              <Space wrap>
                <Button
                  size="small"
                  disabled={loadFailed}
                  onClick={() => openForm(room)}
                >
                  Chỉnh sửa
                </Button>
                <Button
                  size="small"
                  danger={room.status === 'Active'}
                  disabled={loading || loadFailed}
                  onClick={() => setStatusTarget(room)}
                >
                  {room.status === 'Active' ? 'Tạm ngưng' : 'Mở lại'}
                </Button>
              </Space>
            ),
          },
        ]}
      />
      <Modal
        title={
          statusTarget?.status === 'Active' ? 'Tạm ngưng phòng' : 'Mở lại phòng'
        }
        open={Boolean(statusTarget)}
        okText="Xác nhận"
        cancelText="Hủy"
        confirmLoading={savingStatus}
        maskClosable={false}
        onCancel={() => {
          if (!savingStatus) setStatusTarget(null);
        }}
        onOk={() => {
          if (statusTarget) void changeStatus(statusTarget);
        }}
      >
        {statusTarget && (
          <p>
            Bạn có muốn{' '}
            {statusTarget.status === 'Active' ? 'tạm ngưng' : 'mở lại'} phòng{' '}
            <strong>{displayRoomName(statusTarget.name)}</strong>?
          </p>
        )}
      </Modal>
      <Modal
        open={formOpen}
        forceRender
        title={
          editing ? 'Chỉnh sửa phòng chuyên dụng' : 'Thêm phòng chuyên dụng'
        }
        okText={editing ? 'Lưu thay đổi' : 'Thêm phòng'}
        cancelText="Hủy"
        confirmLoading={saving}
        maskClosable={false}
        onCancel={() => {
          if (!saving) setFormOpen(false);
        }}
        onOk={() => form.submit()}
      >
        <Form
          form={form}
          layout="vertical"
          disabled={saving}
          onFinish={saveRoom}
          onValuesChange={changed => {
            if (changed.roomType)
              form.setFieldValue('allowedRole', defaultRole(changed.roomType));
          }}
        >
          <Form.Item
            name="name"
            label="Tên phòng"
            rules={[
              { required: true, whitespace: true, message: 'Nhập tên phòng.' },
              {
                min: 2,
                transform: (value: string) => value?.trim(),
                message: 'Tên phòng phải có ít nhất 2 ký tự.',
              },
            ]}
          >
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item
            name="roomType"
            label="Loại phòng"
            rules={[{ required: true, message: 'Chọn loại phòng.' }]}
          >
            <Select
              options={Object.entries(roomTypeLabels).map(([value, label]) => ({
                value,
                label,
              }))}
            />
          </Form.Item>
          <Form.Item
            name="allowedRole"
            label="Bộ phận phụ trách"
            rules={[{ required: true, message: 'Chọn bộ phận phụ trách.' }]}
          >
            <Select
              options={Object.entries(roomRoleLabels).map(([value, label]) => ({
                value,
                label,
              }))}
            />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
};

export default RoomManagement;
