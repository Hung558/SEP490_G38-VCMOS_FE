import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AutoComplete,
  Button,
  ConfigProvider,
  Form,
  Input,
  List,
  Modal,
  Popconfirm,
  Space,
  Tag,
  Typography,
} from 'antd';
import viVN from 'antd/locale/vi_VN';
import { toast } from 'sonner';
import RoomService, {
  displayRoomName,
  roomTypeLabels,
} from '@/services/RoomService';
import SubtaskRequestService, {
  getSubtaskError,
  getSubtaskActions,
  populated,
  resolveSubtaskTarget,
  SUBTASK_LIMIT,
  SUBTASK_STATUSES,
  SUBTASK_TASK_TYPES,
  suggestSubtaskRoom,
  type CreateSubtask,
  type SubtaskRoom,
} from '@/services/SubtaskRequestService';
import ServiceService, {
  serviceCategoryLabels,
  type Service,
} from '@/services/ServiceService';
import { SubtaskDetailLoader } from './SubtaskDetails';
import { useSubtaskList } from './useSubtaskList';

interface Props {
  serviceId: string;
  requesterId?: string;
  canCreate?: boolean;
  createHint?: string;
  onRetryCreate?: () => void;
  onClose: () => void;
}
type Fields = Pick<CreateSubtask, 'taskType' | 'instructions'>;

const describeCatalogueService = (service: Service) =>
  [serviceCategoryLabels[service.category], service.code]
    .filter(Boolean)
    .join(' · ');

const CreateSubtaskForm = ({
  form,
  disabled,
  onFinish,
}: {
  form: ReturnType<typeof Form.useForm<Fields>>[0];
  disabled: boolean;
  onFinish: (fields: Omit<CreateSubtask, 'appointmentServiceId'>) => void;
}) => {
  const [metadata, setMetadata] = useState<{
    services: Service[];
    rooms: SubtaskRoom[];
  }>();
  const [error, setError] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [selectedServiceId, setSelectedServiceId] = useState<string>();
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      ServiceService.listServices(
        { status: 'Active' },
        { signal: controller.signal }
      ),
      RoomService.list({ status: 'Active' }, controller.signal),
    ])
      .then(([catalogue, rooms]) => {
        if (!controller.signal.aborted)
          setMetadata({ services: catalogue.services, rooms: rooms.data });
      })
      .catch(err => {
        if (!controller.signal.aborted)
          setError(
            getSubtaskError(
              err,
              'Không tải được danh mục dịch vụ và phòng tiếp nhận.'
            ).message
          );
      });
    return () => controller.abort();
  }, [revision]);

  const services = metadata?.services ?? [];
  const taskType = Form.useWatch('taskType', form);
  const resolveRoom = (name?: string) => {
    const target = resolveSubtaskTarget(name, services, selectedServiceId);
    const service = services.find(item => item._id === target.serviceId);
    return {
      ...target,
      service,
      ...suggestSubtaskRoom(target, service, metadata?.rooms ?? []),
    };
  };
  const target = resolveRoom(taskType);
  const noRoom = target.needsRoom && !target.room;
  const commonTypes = SUBTASK_TASK_TYPES.filter(
    type =>
      !services.some(
        s =>
          s.name.trim().toLocaleLowerCase('vi') === type.toLocaleLowerCase('vi')
      )
  );

  return (
    <>
      {error && (
        <Alert
          type="error"
          showIcon
          message={error}
          action={
            <Button
              size="small"
              onClick={() => {
                setError(undefined);
                setRevision(n => n + 1);
              }}
            >
              Tải lại danh mục
            </Button>
          }
        />
      )}
      <Form
        form={form}
        layout="vertical"
        disabled={disabled || !metadata}
        onFinish={fields => {
          if (!metadata) return;
          const selection = resolveRoom(fields.taskType);
          if (selection.ambiguous || (selection.needsRoom && !selection.room))
            return;
          onFinish({
            ...fields,
            serviceId: selection.serviceId,
            roomId: selection.needsRoom ? selection.room?._id : undefined,
          });
        }}
      >
        <Form.Item
          name="taskType"
          label="Dịch vụ hoặc loại yêu cầu"
          extra={target.service && describeCatalogueService(target.service)}
          rules={[
            { required: true, whitespace: true, message: 'Nhập tên chỉ định.' },
            {
              max: SUBTASK_LIMIT.taskType,
              message: 'Tên chỉ định tối đa 200 ký tự.',
            },
          ]}
        >
          <AutoComplete
            maxLength={SUBTASK_LIMIT.taskType}
            onChange={() => setSelectedServiceId(undefined)}
            onSelect={(_, option) => {
              if (
                !('serviceId' in option) ||
                typeof option.serviceId !== 'string' ||
                !('serviceName' in option) ||
                typeof option.serviceName !== 'string'
              )
                return;
              form.setFieldValue('taskType', option.serviceName);
              setSelectedServiceId(option.serviceId);
            }}
            placeholder="Chọn dịch vụ, chỉ định hoặc nhập tên khác, ví dụ: Siêu âm ổ bụng"
            options={[
              ...(services.length
                ? [
                    {
                      label: 'Dịch vụ của phòng khám',
                      options: services.map(s => ({
                        value: s._id,
                        label: `${s.name} · ${describeCatalogueService(s)}`,
                        serviceName: s.name,
                        serviceId: s._id,
                      })),
                    },
                  ]
                : []),
              {
                label: 'Chỉ định thường dùng',
                options: commonTypes.map(value => ({ value, label: value })),
              },
            ]}
            filterOption={(input, option) =>
              // The searchable label is independent of the option's ID.
              (option?.label ?? '')
                .toLocaleLowerCase('vi')
                .includes(input.trim().toLocaleLowerCase('vi'))
            }
          />
        </Form.Item>
        <Form.Item>
          <div
            aria-live="polite"
            style={{
              display: 'grid',
              gap: 4,
              padding: '10px 12px',
              border: '1px solid #99f6e4',
              borderRadius: 8,
              background: '#f0fdfa',
              overflowWrap: 'anywhere',
            }}
          >
            <Typography.Text strong style={{ color: '#115e59' }}>
              Phòng tiếp nhận
            </Typography.Text>
            {metadata && taskType?.trim() && !target.ambiguous && !noRoom ? (
              <Space wrap size={6}>
                <Typography.Text
                  strong
                  style={{ fontSize: 16, color: '#134e4a' }}
                >
                  {target.room
                    ? displayRoomName(target.room.name)
                    : roomTypeLabels[target.roomType]}
                </Typography.Text>
                {target.room?.code && (
                  <Tag color="cyan">{target.room.code}</Tag>
                )}
              </Space>
            ) : (
              <Typography.Text
                type={target.ambiguous || noRoom ? 'warning' : undefined}
              >
                {!metadata
                  ? error
                    ? 'Chưa tải được phòng tiếp nhận'
                    : 'Đang tải phòng tiếp nhận…'
                  : !taskType?.trim()
                    ? 'Chọn dịch vụ hoặc nhập loại yêu cầu để xem phòng gợi ý.'
                    : target.ambiguous
                      ? 'Có nhiều dịch vụ cùng tên. Hãy chọn dịch vụ theo danh mục hoặc mã.'
                      : 'Chưa có phòng chăm sóc và làm đẹp đang hoạt động.'}
              </Typography.Text>
            )}
          </div>
        </Form.Item>
        <Form.Item
          name="instructions"
          label="Hướng dẫn (không bắt buộc)"
          rules={[
            {
              max: SUBTASK_LIMIT.instructions,
              message: 'Hướng dẫn tối đa 2.000 ký tự.',
            },
          ]}
        >
          <Input.TextArea rows={2} maxLength={SUBTASK_LIMIT.instructions} />
        </Form.Item>
        <Button
          type="primary"
          htmlType="submit"
          disabled={
            !metadata ||
            !taskType?.trim() ||
            target.ambiguous ||
            noRoom ||
            disabled
          }
        >
          Tạo phiếu chỉ định
        </Button>
      </Form>
    </>
  );
};

const ServiceSubtasksModal = ({
  serviceId,
  requesterId,
  canCreate = false,
  createHint,
  onRetryCreate,
  onClose,
}: Props) => {
  const load = useCallback(
    (signal: AbortSignal) =>
      SubtaskRequestService.listForService(serviceId, signal),
    [serviceId]
  );
  const { items, loading, error, refresh } = useSubtaskList(load, 30000);
  const [form] = Form.useForm<Fields>();
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [actionError, setActionError] = useState<string>();
  const [detail, setDetail] = useState<string>();

  const mutate = async (
    operation: () => Promise<unknown>,
    success: string,
    after?: () => void
  ) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setActionError(undefined);
    try {
      await operation();
      after?.();
      toast.success(success);
      await refresh();
    } catch (err) {
      const parsed = getSubtaskError(err, 'Không thể lưu thay đổi.');
      setActionError(parsed.message);
      if ([403, 404, 409].includes(parsed.statusCode ?? 0)) await refresh();
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  return (
    <ConfigProvider locale={viVN}>
      <Modal
        open
        title="Cận lâm sàng và dịch vụ phụ"
        width={730}
        footer={null}
        closable={{ 'aria-label': 'Đóng' }}
        onCancel={() => {
          if (!locked.current) onClose();
        }}
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          {actionError && <Alert type="error" showIcon message={actionError} />}
          {createHint && (
            <Alert
              type={onRetryCreate ? 'warning' : 'info'}
              showIcon
              message={createHint}
              action={
                onRetryCreate && (
                  <Button size="small" onClick={onRetryCreate}>
                    Kiểm tra lại bệnh án
                  </Button>
                )
              }
            />
          )}
          {canCreate && (
            <CreateSubtaskForm
              form={form}
              disabled={busy}
              onFinish={fields =>
                mutate(
                  async () => {
                    const { data } = await SubtaskRequestService.create({
                      ...fields,
                      appointmentServiceId: serviceId,
                    });
                    if (!data?._id || data.status !== 'Pending')
                      throw new Error('Máy chủ chưa xác nhận chỉ định mới.');
                  },
                  'Đã tạo phiếu chỉ định.',
                  () => form.resetFields()
                )
              }
            />
          )}
          {canCreate && (
            <Typography.Text type="secondary">
              Hoàn thành hoặc hủy các yêu cầu còn mở trước khi hoàn tất ca khám.
            </Typography.Text>
          )}
          <Button onClick={refresh} loading={loading} disabled={busy}>
            Làm mới chỉ định
          </Button>
          {error ? (
            <Alert
              type="error"
              showIcon
              message={error}
              action={
                <Button size="small" onClick={refresh}>
                  Thử lại
                </Button>
              }
            />
          ) : (
            <List
              loading={loading}
              dataSource={items}
              locale={{ emptyText: 'Ca này chưa có chỉ định.' }}
              renderItem={task => (
                <List.Item
                  actions={[
                    <Button
                      key="view"
                      size="small"
                      onClick={() => setDetail(task._id)}
                    >
                      Xem chi tiết
                    </Button>,
                    ...(getSubtaskActions(task, requesterId).remove
                      ? [
                          <Popconfirm
                            key="remove"
                            title="Hủy chỉ định đang chờ?"
                            okText="Hủy chỉ định"
                            cancelText="Giữ lại"
                            onConfirm={() =>
                              mutate(
                                () => SubtaskRequestService.remove(task._id),
                                'Đã hủy chỉ định.'
                              )
                            }
                          >
                            <Button
                              size="small"
                              danger
                              disabled={busy || loading}
                            >
                              Hủy chỉ định
                            </Button>
                          </Popconfirm>,
                        ]
                      : []),
                  ]}
                >
                  <List.Item.Meta
                    title={
                      <Space wrap>
                        {task.code && <Tag color="blue">{task.code}</Tag>}
                        {task.taskType}
                        <Tag color={SUBTASK_STATUSES[task.status]?.color}>
                          {task.status === 'Pending' && task.assignedStaffId
                            ? 'Chờ bắt đầu'
                            : SUBTASK_STATUSES[task.status].label}
                        </Tag>
                      </Space>
                    }
                    description={[
                      displayRoomName(populated(task.roomId)?.name ?? ''),
                      populated(task.assignedStaffId)?.fullName &&
                        `Người thực hiện · ${populated(task.assignedStaffId)?.fullName}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                </List.Item>
              )}
            />
          )}
        </Space>
        {detail && (
          <Modal
            open
            title="Chi tiết chỉ định"
            footer={null}
            closable={{ 'aria-label': 'Đóng' }}
            onCancel={() => setDetail(undefined)}
          >
            <SubtaskDetailLoader key={detail} id={detail} />
          </Modal>
        )}
      </Modal>
    </ConfigProvider>
  );
};

export default ServiceSubtasksModal;
