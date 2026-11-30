import { useCallback, useRef, useState } from 'react';
import {
  Alert,
  Button,
  ConfigProvider,
  Input,
  List,
  Modal,
  Space,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import viVN from 'antd/locale/vi_VN';
import dayjs from 'dayjs';
import { generatePath, Link } from 'react-router-dom';
import { toast } from 'sonner';
import ImagePicker from '@/components/common/ImagePicker';
import ROUTER from '@/routerMap/ROUTER';
import CageService, {
  formatCageCoordinates,
  getCageZoneLabel,
  hasCageCoordinates,
  type CageLayoutCage,
} from '@/services/CageService';
import { displayRoomName } from '@/services/RoomService';
import SubtaskRequestService, {
  getSubtaskActions,
  getSubtaskError,
  populated,
  refId,
  SUBTASK_IMAGE_TYPES,
  SUBTASK_LIMIT,
  SUBTASK_STATUSES,
  validateSubtaskImage,
  type SubtaskRequest,
  type SubtaskResult,
} from '@/services/SubtaskRequestService';
import { SubtaskDetailLoader } from '@/components/clinicalSubtasks/SubtaskDetails';
import { useSubtaskList } from '@/components/clinicalSubtasks/useSubtaskList';

const ResultModal = ({
  task,
  busy,
  error,
  onClose,
  onSave,
}: {
  task: SubtaskRequest;
  busy: boolean;
  error?: string;
  onClose: () => void;
  onSave: (result: SubtaskResult) => void;
}) => {
  const [text, setText] = useState('');
  const [file, setFile] = useState<File>();
  const [fileError, setFileError] = useState<string>();
  return (
    <Modal
      open
      title={`Gửi kết quả · ${task.code ?? task.taskType}`}
      okText="Hoàn tất yêu cầu"
      cancelText="Quay lại"
      closable={{ 'aria-label': 'Đóng', disabled: busy }}
      confirmLoading={busy}
      style={{ top: 16, margin: '0 auto', paddingBottom: 16 }}
      styles={{
        content: {
          display: 'flex',
          flexDirection: 'column',
          maxHeight: 'calc(100dvh - 32px)',
          overflow: 'hidden',
        },
        header: { flexShrink: 0, overflowWrap: 'anywhere', paddingRight: 24 },
        body: { minHeight: 0, overflowY: 'auto' },
        footer: { flexShrink: 0 },
      }}
      okButtonProps={{
        disabled: Boolean(fileError) || (!text.trim() && !file),
      }}
      onCancel={onClose}
      onOk={() => {
        if (busy || fileError || (!text.trim() && !file)) return;
        onSave({ resultText: text, resultImage: file });
      }}
    >
      <Space direction="vertical" style={{ width: '100%' }}>
        <Typography.Text>
          Nhập kết quả hoặc chọn một ảnh (JPEG, PNG, WebP, nhỏ hơn 5 MB).
        </Typography.Text>
        {error && <Alert type="error" showIcon message={error} />}
        <label htmlFor="subtask-result-text">Kết quả thực hiện</label>
        <Input.TextArea
          id="subtask-result-text"
          rows={4}
          disabled={busy}
          value={text}
          maxLength={SUBTASK_LIMIT.resultText}
          onChange={event => setText(event.target.value)}
        />
        <ImagePicker
          label="Ảnh kết quả"
          files={file ? [file] : []}
          onChange={files => {
            if (!busy) setFile(files[0]);
          }}
          disabled={busy}
          accept={SUBTASK_IMAGE_TYPES.join(',')}
          hint="JPEG, PNG hoặc WebP, nhỏ hơn 5 MB."
          validateFile={validateSubtaskImage}
          error={fileError}
          removeLabel="Bỏ ảnh kết quả"
          onValidationError={error => {
            if (!busy) setFileError(error);
          }}
        />
      </Space>
    </Modal>
  );
};

const POLL_MS = 30000;
const getTaskOrder = (task: SubtaskRequest) =>
  populated(task.appointmentServiceId)?.orderId;

const normalizeSearch = (value: string) =>
  value
    .trim()
    .toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd');

const cageLocation = (cage: CageLayoutCage) =>
  [
    cage.zone ? getCageZoneLabel(cage.zone) : undefined,
    cage.label,
    hasCageCoordinates(cage)
      ? formatCageCoordinates(cage.gridRow, cage.gridCol)
      : undefined,
    cage.isIsolated ? 'Cách ly' : undefined,
  ]
    .filter(Boolean)
    .join(' · ');

const QueueTabLabel = ({
  label,
  count,
  loading,
  error,
  color,
}: {
  label: string;
  count: number;
  loading: boolean;
  error?: string;
  color: 'gold' | 'cyan';
}) => (
  <Space size={6}>
    {label}
    <Tag
      color={color}
      style={{ marginInlineEnd: 0 }}
      aria-live="polite"
      aria-label={
        error
          ? 'Chưa tải được số phiếu'
          : loading
            ? 'Đang tải số phiếu'
            : `${count} phiếu`
      }
    >
      {loading || error ? '—' : count}
    </Tag>
  </Space>
);

const AssignedSubtasks = ({ userId }: { userId?: string }) => {
  const [tab, setTab] = useState('room');
  const [search, setSearch] = useState('');
  const [cages, setCages] = useState<CageLayoutCage[]>([]);
  const [cageError, setCageError] = useState(false);
  const [busyId, setBusyId] = useState<string>();
  const [actionError, setActionError] = useState<string>();
  const [resultError, setResultError] = useState<string>();
  const [resultTarget, setResultTarget] = useState<SubtaskRequest>();
  const [detail, setDetail] = useState<SubtaskRequest>();
  const locked = useRef(false);

  const loadRoom = useCallback(async (signal: AbortSignal) => {
    const response = await SubtaskRequestService.listRoomQueue(signal);
    if (!signal.aborted && response.data?.length) {
      void CageService.getLayout()
        .then(({ data }) => {
          if (signal.aborted) return;
          setCages(
            data.cages
              .filter(cage => cage.activeAssignment)
              .sort((a, b) =>
                (b.activeAssignment?.assignedAt ?? '').localeCompare(
                  a.activeAssignment?.assignedAt ?? ''
                )
              )
          );
          setCageError(false);
        })
        .catch(() => {
          if (signal.aborted) return;
          setCages([]);
          setCageError(true);
        });
    } else if (!signal.aborted) {
      setCages([]);
      setCageError(false);
    }
    return response;
  }, []);

  const loadMine = useCallback(
    (signal: AbortSignal) => SubtaskRequestService.listMine(undefined, signal),
    []
  );
  const room = useSubtaskList(loadRoom, POLL_MS);
  const mine = useSubtaskList(loadMine, POLL_MS);

  const mutate = async (task: SubtaskRequest, result?: SubtaskResult) => {
    if (locked.current) return;
    const actions = getSubtaskActions(task, userId);
    const claim = !result && task.status === 'Pending' && !task.assignedStaffId;
    if (!(result ? actions.complete : claim || actions.start)) return;

    locked.current = true;
    setBusyId(task._id);
    setActionError(undefined);
    setResultError(undefined);
    try {
      const { data } = await (result
        ? SubtaskRequestService.complete(task._id, result)
        : claim
          ? SubtaskRequestService.claim(task._id)
          : SubtaskRequestService.start(task._id));
      if (
        data?._id !== task._id ||
        data.status !== (result ? 'Completed' : 'InProgress')
      )
        throw new Error();
      if (result) setResultTarget(undefined);
      toast.success(
        result
          ? 'Đã gửi kết quả.'
          : claim
            ? 'Đã nhận việc.'
            : 'Đã bắt đầu thực hiện.'
      );
      await Promise.all([room.refresh(), mine.refresh()]);
    } catch (err) {
      const { statusCode, message } = getSubtaskError(
        err,
        'Không thể cập nhật phiếu chỉ định. Vui lòng thử lại.'
      );
      if ([403, 404, 409].includes(statusCode ?? 0)) {
        setResultTarget(undefined);
        setActionError(
          claim && statusCode === 409
            ? 'Phiếu công việc này đã được nhân viên khác nhận trước đó'
            : message
        );
        await Promise.all([room.refresh(), mine.refresh()]);
      } else if (result) {
        setResultError(message);
      } else {
        setActionError(message);
      }
    } finally {
      locked.current = false;
      setBusyId(undefined);
    }
  };

  const waiting = tab === 'room';
  const list = waiting ? room : mine;
  const keyword = normalizeSearch(search);
  const workingTickets = mine.items.filter(task => task.status !== 'Completed');
  const tickets = waiting
    ? room.items.filter(task => {
        const pet = populated(populated(getTaskOrder(task))?.petId);
        return [task.code ?? '', pet?.name ?? ''].some(value =>
          normalizeSearch(value).includes(keyword)
        );
      })
    : workingTickets;

  const tabContent = (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space wrap>
        {waiting && (
          <Input
            allowClear
            aria-label="Tìm theo mã phiếu hoặc tên thú cưng"
            placeholder="Tìm mã SUB hoặc tên thú cưng"
            value={search}
            onChange={event => setSearch(event.target.value)}
            style={{ width: 265, maxWidth: '100%' }}
          />
        )}
        <Button
          loading={list.loading}
          disabled={Boolean(busyId)}
          onClick={() => void list.refresh()}
        >
          Làm mới
        </Button>
      </Space>
      {actionError && (
        <Alert
          type="warning"
          showIcon
          closable
          onClose={() => setActionError(undefined)}
          message={actionError}
        />
      )}
      {waiting && cageError && !list.error && (
        <Alert
          type="warning"
          showIcon
          message="Chưa tải được vị trí chuồng. Bạn vẫn có thể nhận việc."
        />
      )}
      {list.error ? (
        <Alert type="error" showIcon message={list.error} />
      ) : (
        <List
          loading={list.loading}
          dataSource={tickets}
          rowKey="_id"
          pagination={
            tickets.length > 10 ? { pageSize: 10, simple: true } : undefined
          }
          locale={{
            emptyText: waiting
              ? keyword
                ? 'Không tìm thấy phiếu phù hợp.'
                : 'Hiện chưa có phiếu chờ nhận.'
              : 'Bạn chưa có phiếu đang thực hiện.',
          }}
          renderItem={task => {
            const orderRef = getTaskOrder(task);
            const orderId = refId(orderRef);
            const pet = populated(populated(orderRef)?.petId);
            const author = populated(task.requestedById);
            const receivingRoom = populated(task.roomId);
            const cage = waiting
              ? cages.find(
                  ({ activeAssignment }) =>
                    (pet?._id && activeAssignment?.pet?._id === pet._id) ||
                    (orderId && activeAssignment?.orderId === orderId)
                )
              : undefined;
            const created = dayjs(task.createdAt);
            const minutes = Math.max(0, dayjs().diff(created, 'minute'));
            const actions = getSubtaskActions(task, userId);
            const serviceName = populated(task.serviceId)?.name;
            return (
              <List.Item>
                <Space
                  direction="vertical"
                  size={6}
                  style={{
                    minWidth: 0,
                    width: '100%',
                    overflowWrap: 'anywhere',
                  }}
                >
                  <Space wrap size={4}>
                    {task.code && <Tag color="blue">{task.code}</Tag>}
                    <Typography.Text strong>{task.taskType}</Typography.Text>
                    {!waiting && (
                      <Tag color={SUBTASK_STATUSES[task.status].color}>
                        {actions.start
                          ? 'Chờ bắt đầu'
                          : SUBTASK_STATUSES[task.status].label}
                      </Tag>
                    )}
                  </Space>
                  {serviceName && serviceName !== task.taskType && (
                    <Typography.Text type="secondary">
                      Dịch vụ · {serviceName}
                    </Typography.Text>
                  )}
                  <Space wrap split={<span aria-hidden>·</span>}>
                    {pet?.name && (
                      <Link
                        to={generatePath(ROUTER.PET_PROFILE, {
                          petId: pet._id,
                        })}
                      >
                        {pet.name}
                      </Link>
                    )}
                    {author?.fullName && (
                      <Typography.Text>
                        Bác sĩ chỉ định · {author.fullName}
                      </Typography.Text>
                    )}
                    {receivingRoom && (
                      <Typography.Text>
                        {displayRoomName(receivingRoom.name)}
                      </Typography.Text>
                    )}
                    {cage && (
                      <Typography.Text>{cageLocation(cage)}</Typography.Text>
                    )}
                    {waiting && task.createdAt && created.isValid() && (
                      <Typography.Text type="secondary">
                        {minutes
                          ? `Đã chờ ${minutes} phút`
                          : 'Đã chờ dưới 1 phút'}
                      </Typography.Text>
                    )}
                  </Space>
                  <Space wrap size={6}>
                    <Button size="small" onClick={() => setDetail(task)}>
                      Xem chi tiết
                    </Button>
                    {(waiting || actions.start) && (
                      <Button
                        size="small"
                        type="primary"
                        loading={busyId === task._id}
                        disabled={Boolean(busyId) || list.loading}
                        onClick={() => void mutate(task)}
                      >
                        {waiting ? 'Nhận việc' : 'Bắt đầu'}
                      </Button>
                    )}
                    {!waiting && actions.complete && (
                      <Button
                        size="small"
                        type="primary"
                        disabled={Boolean(busyId) || list.loading}
                        onClick={() => {
                          setResultError(undefined);
                          setResultTarget(task);
                        }}
                      >
                        Gửi kết quả
                      </Button>
                    )}
                  </Space>
                </Space>
              </List.Item>
            );
          }}
        />
      )}
      {resultTarget && (
        <ResultModal
          key={resultTarget._id}
          task={resultTarget}
          busy={Boolean(busyId)}
          error={resultError}
          onClose={() => {
            if (!locked.current) setResultTarget(undefined);
          }}
          onSave={result => void mutate(resultTarget, result)}
        />
      )}
      {detail && (
        <Modal
          open
          title={`Chi tiết chỉ định · ${detail.code ?? detail.taskType}`}
          footer={null}
          closable={{ 'aria-label': 'Đóng' }}
          onCancel={() => setDetail(undefined)}
        >
          <SubtaskDetailLoader key={detail._id} id={detail._id} showOrderNote />
        </Modal>
      )}
    </Space>
  );

  return (
    <ConfigProvider locale={viVN}>
      <Tabs
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: 'room',
            label: (
              <QueueTabLabel
                label="Chờ nhận"
                count={room.items.length}
                loading={room.loading}
                error={room.error}
                color="gold"
              />
            ),
            children: waiting ? tabContent : undefined,
          },
          {
            key: 'mine',
            label: (
              <QueueTabLabel
                label="Đã nhận"
                count={workingTickets.length}
                loading={mine.loading}
                error={mine.error}
                color="cyan"
              />
            ),
            children: waiting ? undefined : tabContent,
          },
        ]}
      />
    </ConfigProvider>
  );
};

export default AssignedSubtasks;
