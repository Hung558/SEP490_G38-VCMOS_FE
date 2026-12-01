import { useEffect, useRef, useState } from 'react';
import { ArrowLeftOutlined, DownOutlined } from '@ant-design/icons';
import {
  Alert,
  Button,
  Empty,
  Input,
  Modal,
  Spin,
  Tag,
  Typography,
} from 'antd';
import type { InputRef, SelectProps } from 'antd';
import styled from 'styled-components';
import StaffService from '@/services/StaffService';
import type {
  ClinicalStaffRole,
  StaffMember,
  StaffQueueItem,
  StaffWorkload,
} from '@/types';

const { Text } = Typography;

const activeServiceLabel = (role: ClinicalStaffRole) =>
  role === 'Groomer' ? 'Đang phục vụ' : 'Đang khám';

const queueStaffName = (staff: StaffMember) =>
  staff.role === 'Veterinarian' ? `BS. ${staff.fullName}` : staff.fullName;

const workloadLabels: Record<
  StaffWorkload['workloadStatus'],
  { label?: string; color: string }
> = {
  Free: { label: 'Đang rảnh', color: 'green' },
  InExam: { color: 'gold' },
  Busy: { label: 'Đông khách', color: 'red' },
};

const PickerTrigger = styled(Button)`
  width: 100%;
  min-width: 0;
  justify-content: space-between;

  .assign-row & {
    flex: 1 1 200px;
  }

  > span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
  }
`;

const Rows = styled.ul`
  display: grid;
  gap: 8px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;

  > li {
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .staff-row,
  .staff-name {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 8px;
  }

  .staff-select {
    flex: 1 1 15rem;
    display: block;
    height: auto;
    padding: 8px;
    white-space: normal;
    text-align: left;
    border: 0;
  }

  .queue-link {
    margin: 0 8px;
  }

  .queue-item {
    padding: 10px 12px;
  }
`;

const StaffQueue = ({ staff }: { staff: StaffMember }) => {
  const staffId = staff._id;
  const [items, setItems] = useState<StaffQueueItem[]>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    StaffService.getStaffQueue(staffId, { signal })
      .then(({ data }) => {
        if (!signal.aborted) setItems(data.items);
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [staffId]);

  if (failed) {
    return (
      <Alert
        type="error"
        showIcon
        message="Không tải được hàng đợi. Vui lòng thử lại."
      />
    );
  }
  if (!items) {
    return (
      <div role="status">
        <Spin size="small" /> Đang tải hàng đợi…
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description="Hiện chưa có thú cưng nào trong hàng đợi"
      />
    );
  }
  return (
    <Rows aria-label="Thứ tự hàng đợi">
      {items.map(item => (
        <li key={item.appointmentServiceId} className="queue-item">
          <Tag color={item.status === 'InProgress' ? 'gold' : 'blue'}>
            {item.status === 'InProgress'
              ? activeServiceLabel(staff.role)
              : 'Đang chờ'}
          </Tag>
          {item.isEmergency && <Tag color="red">Cấp cứu</Tag>}
          <div>
            <Text strong>{item.pet?.name || 'Thú cưng chưa rõ tên'}</Text>
            <Text type="secondary">
              {' '}
              · {item.orderCode || 'Chưa có mã đơn'}
            </Text>
          </div>
          <div>
            {item.service?.name || 'Dịch vụ chưa rõ tên'} ·{' '}
            {item.service?.defaultDuration ?? 30} phút
          </div>
          <Text type="secondary">Đã chờ {item.waitingMinutes} phút</Text>
        </li>
      ))}
    </Rows>
  );
};

type ReceptionStaffPickerProps = Pick<
  SelectProps<string>,
  | 'allowClear'
  | 'autoFocus'
  | 'disabled'
  | 'id'
  | 'loading'
  | 'notFoundContent'
  | 'placeholder'
  | 'value'
> & {
  staff: StaffMember[];
  onChange?: (staffId: string | undefined) => void;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
};

const ReceptionStaffPicker = ({
  staff,
  value,
  onChange,
  placeholder,
  allowClear,
  notFoundContent,
  ...triggerProps
}: ReceptionStaffPickerProps) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [queueStaff, setQueueStaff] = useState<StaffMember>();
  const searchRef = useRef<InputRef>(null);
  const selected = staff.find(person => person._id === value);
  const keyword = search.trim().toLocaleLowerCase('vi');
  const matches = staff.filter(person =>
    person.fullName.toLocaleLowerCase('vi').includes(keyword)
  );
  const label = triggerProps['aria-label'] || 'Người phụ trách';

  const choose = (staffId?: string) => {
    onChange?.(staffId);
    setOpen(false);
  };

  return (
    <>
      <PickerTrigger
        autoFocus={triggerProps.autoFocus}
        disabled={triggerProps.disabled}
        id={triggerProps.id}
        loading={triggerProps.loading}
        aria-label={selected ? `${label}: ${selected.fullName}` : label}
        aria-describedby={triggerProps['aria-describedby']}
        aria-invalid={triggerProps['aria-invalid']}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setSearch('');
          setQueueStaff(undefined);
          setOpen(true);
        }}
      >
        <span>{selected?.fullName || placeholder}</span>
        <DownOutlined aria-hidden style={{ fontSize: 11 }} />
      </PickerTrigger>
      <Modal
        title={
          queueStaff ? `Hàng đợi của ${queueStaffName(queueStaff)}` : label
        }
        open={open}
        onCancel={() => setOpen(false)}
        closable={{ 'aria-label': 'Đóng' }}
        afterOpenChange={visible => {
          if (visible) searchRef.current?.focus();
        }}
        footer={null}
        width={540}
        destroyOnHidden
        styles={{ body: { maxHeight: '65vh', overflowY: 'auto' } }}
      >
        {queueStaff ? (
          <>
            <Button
              autoFocus
              type="text"
              icon={<ArrowLeftOutlined />}
              onClick={() => setQueueStaff(undefined)}
              style={{ marginBottom: 8 }}
            >
              Quay lại danh sách
            </Button>
            {open && <StaffQueue key={queueStaff._id} staff={queueStaff} />}
          </>
        ) : (
          <>
            <Input
              ref={searchRef}
              autoFocus
              allowClear
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Tìm theo tên"
              aria-label="Tìm nhân sự theo tên"
            />
            {allowClear && value && (
              <Button type="link" onClick={() => choose()}>
                Bỏ chọn người phụ trách
              </Button>
            )}
            {matches.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  staff.length === 0
                    ? (notFoundContent ?? 'Không tìm thấy nhân sự phù hợp')
                    : 'Không tìm thấy nhân sự phù hợp'
                }
              />
            ) : (
              <Rows>
                {matches.map(person => {
                  const workload = person.workload;
                  const status =
                    workload && workloadLabels[workload.workloadStatus];
                  return (
                    <li key={person._id} className="staff-row">
                      <Button
                        type="text"
                        className="staff-select"
                        aria-pressed={person._id === value}
                        onClick={() => choose(person._id)}
                      >
                        <span className="staff-name">
                          <Text strong>{person.fullName}</Text>
                          {status && (
                            <Tag color={status.color}>
                              {status.label ?? activeServiceLabel(person.role)}
                            </Tag>
                          )}
                          {person._id === value && (
                            <Tag color="blue">Đã chọn</Tag>
                          )}
                        </span>
                        <Text type="secondary">
                          {workload
                            ? workload.workloadStatus === 'Free'
                              ? 'Sẵn sàng tiếp nhận ngay'
                              : `${workload.inProgressCount} ${activeServiceLabel(person.role).toLocaleLowerCase('vi')} · ${workload.waitingCount} đang chờ · Ước tính chờ: ~${workload.estimatedWaitMinutes} phút`
                            : 'Chưa có thông tin hàng đợi'}
                        </Text>
                      </Button>
                      <Button
                        type="link"
                        size="small"
                        className="queue-link"
                        aria-label={`Xem hàng đợi của ${queueStaffName(person)}`}
                        onClick={() => setQueueStaff(person)}
                      >
                        Xem hàng đợi
                      </Button>
                    </li>
                  );
                })}
              </Rows>
            )}
          </>
        )}
      </Modal>
    </>
  );
};

export default ReceptionStaffPicker;
