import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Descriptions,
  Grid,
  Modal,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { toast } from 'sonner';
import { extractApiError } from '@/services/AppointmentOrderService';
import RoomService, {
  displayRoomName,
  hasDefaultRoomName,
  roomRoleLabels,
  roomRefId,
  type Room,
} from '@/services/RoomService';
import RoomEditor from './RoomEditor';

const roleLabel = (room: Room) =>
  room.allowedRole
    ? roomRoleLabels[room.allowedRole]
    : 'Bác sĩ thú y và nhân viên Spa';

const statusTag = (room: Room) => (
  <Tag color={room.status === 'Active' ? 'green' : 'default'}>
    {room.status === 'Active' ? 'Đang hoạt động' : 'Tạm ngưng'}
  </Tag>
);

const isDefaultRoom = (room: Room) =>
  hasDefaultRoomName(room.name, 'Groomer') ||
  hasDefaultRoomName(room.name, 'Veterinarian');

const RoomDetails = ({ id, onClose }: { id: string; onClose: () => void }) => {
  const [room, setRoom] = useState<Room>();
  const [error, setError] = useState<string>();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    RoomService.get(id, signal)
      .then(({ data }) => {
        if (!signal.aborted) setRoom(data);
      })
      .catch(failure => {
        if (signal.aborted) return;
        const fallback = 'Không tải được chi tiết phòng.';
        const { message, status } = extractApiError(failure, fallback);
        setError(status ? message : fallback);
      });
    return () => controller.abort();
  }, [id, revision]);

  return (
    <Modal
      open
      title="Chi tiết phòng chuyên dụng"
      footer={null}
      onCancel={onClose}
    >
      {error ? (
        <Alert
          type="error"
          showIcon
          message={error}
          action={
            <Button
              size="small"
              onClick={() => {
                setError(undefined);
                setRevision(value => value + 1);
              }}
            >
              Thử lại
            </Button>
          }
        />
      ) : room ? (
        <Descriptions column={1} style={{ overflowWrap: 'anywhere' }}>
          <Descriptions.Item label="Tên phòng">
            {displayRoomName(room.name)}
          </Descriptions.Item>
          <Descriptions.Item label="Mã phòng">{room.code}</Descriptions.Item>
          <Descriptions.Item label="Trạng thái">
            {statusTag(room)}
          </Descriptions.Item>
          <Descriptions.Item label="Vai trò được phép">
            {roleLabel(room)}
          </Descriptions.Item>
          <Descriptions.Item label="Nhân viên phụ trách">
            {room.staffIds.length ? (
              <Space direction="vertical" size={0}>
                {room.staffIds.map(member => (
                  <span key={roomRefId(member)}>
                    {typeof member === 'string'
                      ? member
                      : `${member.fullName} · ${roomRoleLabels[member.role]} · ${member.code}${member.status !== 'Active' ? ' · Ngừng hoạt động' : ''}`}
                  </span>
                ))}
              </Space>
            ) : (
              'Tất cả nhân viên đang hoạt động thuộc vai trò được phép'
            )}
          </Descriptions.Item>
          <Descriptions.Item label="Dịch vụ tiếp nhận">
            {room.serviceIds.length ? (
              <Space direction="vertical" size={0}>
                {room.serviceIds.map(service => (
                  <span key={roomRefId(service)}>
                    {typeof service === 'string'
                      ? service
                      : `${service.name} · ${service.code}${service.status !== 'Active' ? ' · Ngừng hoạt động' : ''}`}
                  </span>
                ))}
              </Space>
            ) : (
              'Chưa gán dịch vụ'
            )}
          </Descriptions.Item>
        </Descriptions>
      ) : (
        <Spin aria-label="Đang tải chi tiết phòng" />
      )}
    </Modal>
  );
};

const RoomManagement = () => {
  const desktop = Grid.useBreakpoint().lg;
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [editor, setEditor] = useState<{ room?: Room }>();
  const [detailId, setDetailId] = useState<string>();
  const [statusTarget, setStatusTarget] = useState<Room | null>(null);
  const [savingStatus, setSavingStatus] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(value => value + 1);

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

  const applySavedRoom = (saved: Room) => {
    setRooms(previous =>
      previous.some(room => room._id === saved._id)
        ? previous.map(room => (room._id === saved._id ? saved : room))
        : [...previous, saved]
    );
    refresh();
  };

  const changeStatus = async (room: Room) => {
    if (savingStatus) return;
    const next = room.status === 'Active' ? 'Inactive' : 'Active';
    setSavingStatus(true);
    try {
      const { data } = await RoomService.setStatus(room._id, next);
      applySavedRoom(data);
      toast.success(
        next === 'Active' ? 'Đã mở lại phòng' : 'Đã tạm ngưng phòng'
      );
    } catch (error) {
      const fallback = 'Không thể đổi trạng thái phòng. Vui lòng thử lại.';
      const { message, status } = extractApiError(error, fallback);
      toast.error(
        status === 409 && next === 'Inactive'
          ? 'Không thể tạm ngưng phòng vì vẫn còn phiếu đang chờ hoặc đang thực hiện.'
          : status
            ? message
            : fallback
      );
      if (status === 409 || status === 404) refresh();
    } finally {
      setSavingStatus(false);
      setStatusTarget(null);
    }
  };

  const actions = (room: Room) => (
    <Space wrap>
      <Button size="small" onClick={() => setDetailId(room._id)}>
        Chi tiết
      </Button>
      {!isDefaultRoom(room) && (
        <Button
          size="small"
          disabled={loading || loadFailed}
          onClick={() => setEditor({ room })}
        >
          Chỉnh sửa
        </Button>
      )}
      <Button
        size="small"
        danger={room.status === 'Active'}
        disabled={loading || loadFailed}
        onClick={() => setStatusTarget(room)}
      >
        {room.status === 'Active' ? 'Tạm ngưng' : 'Mở lại'}
      </Button>
    </Space>
  );

  const assignments = (room: Room) =>
    `${room.staffIds.length ? `${room.staffIds.length} nhân viên` : 'Nhân viên theo vai trò'} · ${room.serviceIds.length} dịch vụ`;

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space wrap>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => setEditor({})}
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
        pagination={{ pageSize: 10, showSizeChanger: false }}
        locale={{
          emptyText: loadFailed
            ? 'Chưa tải được dữ liệu'
            : 'Chưa có phòng chuyên dụng',
        }}
        columns={
          desktop
            ? [
                { title: 'Mã phòng', dataIndex: 'code', width: 115 },
                {
                  title: 'Tên phòng',
                  dataIndex: 'name',
                  render: displayRoomName,
                },
                {
                  title: 'Vai trò được phép',
                  render: (_, room) => roleLabel(room),
                },
                { title: 'Phân công', render: (_, room) => assignments(room) },
                { title: 'Trạng thái', render: (_, room) => statusTag(room) },
                { title: 'Thao tác', render: (_, room) => actions(room) },
              ]
            : [
                {
                  title: 'Phòng',
                  render: (_, room) => (
                    <Space
                      direction="vertical"
                      size="small"
                      style={{ overflowWrap: 'anywhere' }}
                    >
                      <Typography.Text strong>
                        {displayRoomName(room.name)}
                      </Typography.Text>
                      <Typography.Text type="secondary">
                        {room.code} · {roleLabel(room)}
                      </Typography.Text>
                      <Typography.Text>{assignments(room)}</Typography.Text>
                      {statusTag(room)}
                      {actions(room)}
                    </Space>
                  ),
                },
              ]
        }
      />
      {editor && (
        <RoomEditor
          room={editor.room}
          onClose={() => setEditor(undefined)}
          onSaved={saved => {
            applySavedRoom(saved);
            setEditor(undefined);
          }}
        />
      )}
      {detailId && (
        <RoomDetails id={detailId} onClose={() => setDetailId(undefined)} />
      )}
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
    </Space>
  );
};

export default RoomManagement;
