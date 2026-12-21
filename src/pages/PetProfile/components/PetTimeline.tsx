import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Collapse,
  DatePicker,
  Descriptions,
  Empty,
  List,
  Pagination,
  Select,
  Skeleton,
  Space,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import {
  FieldTimeOutlined,
  HeartOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import styled from 'styled-components';
import PetTimelineService, {
  PET_TIMELINE_PAGE_SIZE,
  PET_TIMELINE_STATUSES,
  PET_TIMELINE_TYPES,
  formatTimelineDate,
  getSafeTimelineHttpUrl,
  getPetTimelineStatusLabel,
  getPetTimelineCategoryLabel,
  PET_TIMELINE_TYPE_LABELS,
  getPetTimelineRefName,
  sanitizeTimelineInvoices,
  canViewTimelineInvoices,
  type PetTimelineInpatientLog,
  type PetTimelineInvoiceRole,
  type PetTimelineMilestone,
  type PetTimelinePage,
  type PetTimelineQuery,
  type PetTimelineRefValue,
  type PetTimelineServiceItem,
  type PetTimelineSoapRecord,
  type PetTimelineType,
  type PetTimelineStatus,
} from '@/services/PetTimelineService';

import { OVERDUE_DESCRIPTION } from '@/services/AppointmentOrderService';
import {
  describeRecordAttachments,
  getMedicalRecordImageUrls,
} from '@/services/MedicalRecordService';
import { MedicalRecordImages } from '@/components/medical/MedicalRecordView';
import MedicalRecordPdfButton from '@/components/medical/MedicalRecordPdfButton';
import InvoicePdfButton from '@/components/invoice/InvoicePdfButton';
import { INVOICE_METHOD_LABELS } from '@/services/InvoiceService';
import { formatInpatientLogTime } from '@/services/InpatientRecordService/helpers';
import { getInpatientLogImageUrls } from '@/services/InpatientRecordService/logImages';
import TimelineStats from './TimelineStats';
import PetAiAssessments from './PetAiAssessments';

const { Text, Paragraph } = Typography;

const TimelineWrapper = styled.section`
  color: #0f172a;
  .timeline-title {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 16px;
    font-weight: 700;
    line-height: 1.5;
    margin: 0 0 4px;
  }
  .timeline-milestone {
    border: 1px solid #cbd5e1;
    border-radius: 12px;
    background: #fff;
  }
  .timeline-milestone > .ant-collapse-item > .ant-collapse-header {
    align-items: center;
    padding: 16px;
  }
  .milestone-heading {
    display: grid;
    gap: 8px;
  }
  .milestone-date {
    font-size: 15px;
    font-weight: 700;
    color: #0f172a;
  }
  .milestone-title {
    font-size: 16px;
    font-weight: 600;
    color: #115e59;
  }
  .timeline-content .ant-card-head-title {
    font-size: 14px;
    font-weight: 600;
  }
  .timeline-content .ant-card,
  .timeline-content .ant-collapse {
    border-color: #cbd5e1;
  }
  .timeline-content .ant-typography-secondary,
  .timeline-ref {
    color: #475569;
  }
  .timeline-content {
    padding: 4px 0;
    font-size: 14px;
  }
  .timeline-filters {
    margin: 12px 0 16px;
  }
  .timeline-active-inpatient {
    margin-bottom: 16px;
    border-color: #fcd34d;
    background: #fffbeb;
  }
  .timeline-ref {
    color: #64748b;
    font-size: 13px;
  }
  .timeline-content {
    display: grid;
    gap: 8px;
    overflow-wrap: anywhere;
  }
  .timeline-card-title {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
  }
  .timeline-nested {
    border-left: 2px solid #e2e8f0;
    padding-left: 12px;
    margin: 4px 0;
  }
  .timeline-soap {
    display: grid;
    gap: 8px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    @media (max-width: 640px) {
      grid-template-columns: 1fr;
    }
  }
  .timeline-soap-field {
    min-width: 0;
    padding: 8px 10px;
    border-radius: 8px;
    background: #f8fafc;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .timeline-soap-images {
    margin: 10px 0 4px;
  }
  .timeline-post {
    margin-bottom: 12px;
    border-color: #e2e8f0;
  }
`;

const refName = (ref: PetTimelineRefValue | undefined): string =>
  getPetTimelineRefName(ref) ||
  (typeof ref === 'string' ? `Mã ${ref}` : 'Chưa có thông tin');

const StatusTag = ({ status, label }: { status: string; label?: string }) => {
  const color =
    status === 'Done' || status === 'Discharged' || status === 'Completed'
      ? 'green'
      : status === 'Cancelled' || status === 'Overdue' || status === 'Removed'
        ? 'default'
        : status === 'Admitted' || status === 'InProgress'
          ? 'blue'
          : 'gold';
  return (
    <Tag
      color={color}
      title={status === 'Overdue' ? OVERDUE_DESCRIPTION : undefined}
    >
      {label || getPetTimelineStatusLabel(status)}
    </Tag>
  );
};

const InvoiceSummary = ({
  invoice,
}: {
  invoice: NonNullable<PetTimelineMilestone['invoice']>;
}) => (
  <Card
    size="small"
    title={`Hóa đơn ${invoice.code}`}
    extra={<InvoicePdfButton invoice={invoice} size="small" />}
  >
    <Descriptions size="small" column={{ xs: 1, sm: 2 }}>
      <Descriptions.Item label="Tổng tiền">
        {invoice.totalAmount.toLocaleString('vi-VN')} ₫
      </Descriptions.Item>
      <Descriptions.Item label="Thanh toán">
        <StatusTag status={invoice.paymentStatus} />
      </Descriptions.Item>
      {invoice.paymentMethod && (
        <Descriptions.Item label="Phương thức">
          {INVOICE_METHOD_LABELS[
            invoice.paymentMethod as keyof typeof INVOICE_METHOD_LABELS
          ] || 'Khác'}
        </Descriptions.Item>
      )}
      {invoice.issuedAt && (
        <Descriptions.Item label="Ngày lập">
          {dayjs(invoice.issuedAt).format('DD/MM/YYYY HH:mm')}
        </Descriptions.Item>
      )}
    </Descriptions>
    <List
      size="small"
      dataSource={invoice.items || []}
      rowKey="_id"
      renderItem={item => (
        <List.Item>
          <Space wrap>
            <span>{item.itemNameSnapshot}</span>
            <Text type="secondary">
              {item.quantity} × {item.unitPriceSnapshot.toLocaleString('vi-VN')}{' '}
              ₫
            </Text>
            <Text strong>{item.subtotal.toLocaleString('vi-VN')} ₫</Text>
          </Space>
        </List.Item>
      )}
    />
  </Card>
);

const SoapRecord = ({
  record,
  appointmentServiceId,
  orderCode,
}: {
  record: PetTimelineSoapRecord;
  appointmentServiceId: string;
  orderCode?: string;
}) => {
  const fields = [
    ['Chủ quan', record.subjectiveNote],
    ['Khách quan', record.objectiveNote],
    ['Đánh giá', record.assessment],
    ['Kế hoạch', record.plan],
    ['Ghi chú', record.notes],
  ].filter((field): field is [string, string] => Boolean(field[1]?.trim()));
  const images = getMedicalRecordImageUrls(record);
  return (
    <Card
      size="small"
      title="Bệnh án"
      // Groomers open this page too; the button hides itself for them (BE 403)
      extra={
        <MedicalRecordPdfButton
          size="small"
          appointmentServiceId={appointmentServiceId}
          orderCode={orderCode}
        />
      }
    >
      <div className="timeline-soap">
        {fields.map(([title, value]) => (
          <div className="timeline-soap-field" key={title}>
            <Text strong>{title}: </Text>
            {value}
          </div>
        ))}
      </div>
      {images.length > 0 && (
        <div className="timeline-soap-images">
          <Text strong>Ảnh khám lâm sàng</Text>
          <MedicalRecordImages urls={images} />
        </div>
      )}
      {record.prescriptions.length > 0 && (
        <>
          <Text strong>Đơn thuốc</Text>
          <List
            size="small"
            dataSource={record.prescriptions}
            rowKey={item =>
              item._id || `${item.productId}-${item.productNameSnapshot || ''}`
            }
            renderItem={item => (
              <List.Item>
                <div>
                  <Text strong>{item.productNameSnapshot || 'Thuốc'}</Text>
                  {item.unitSnapshot ? ` · ${item.unitSnapshot}` : ''}
                  <div className="timeline-ref">
                    {[
                      item.dosage,
                      item.frequency,
                      item.durationDays
                        ? `${item.durationDays} ngày`
                        : undefined,
                      item.instructions,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
              </List.Item>
            )}
          />
        </>
      )}
    </Card>
  );
};

const ServiceDetails = ({
  service,
  orderCode,
}: {
  service: PetTimelineServiceItem;
  orderCode?: string;
}) => {
  const serviceRef = service.service;
  const serviceName =
    getPetTimelineRefName(serviceRef) ||
    (typeof serviceRef === 'object' && serviceRef
      ? serviceRef.code
      : undefined) ||
    'Dịch vụ';
  const details: React.ReactNode[] = [];
  if (service.medicalRecord)
    details.push(
      <SoapRecord
        key={`soap-${service.medicalRecord._id}`}
        record={service.medicalRecord}
        appointmentServiceId={service._id}
        orderCode={orderCode}
      />
    );
  if (service.groomingNote)
    details.push(
      <Card key="grooming" size="small" title="Ghi nhận chăm sóc">
        {service.groomingNote.beforeNote && (
          <Paragraph>
            <Text strong>Trước dịch vụ: </Text>
            {service.groomingNote.beforeNote}
          </Paragraph>
        )}
        {service.groomingNote.afterNote && (
          <Paragraph>
            <Text strong>Sau dịch vụ: </Text>
            {service.groomingNote.afterNote}
          </Paragraph>
        )}
        {service.groomingNote.recommendations && (
          <Paragraph>
            <Text strong>Khuyến nghị: </Text>
            {service.groomingNote.recommendations}
          </Paragraph>
        )}
        <Space wrap>
          {getSafeTimelineHttpUrl(service.groomingNote.beforePhotoUrl) && (
            <a
              href={getSafeTimelineHttpUrl(service.groomingNote.beforePhotoUrl)}
              target="_blank"
              rel="noreferrer"
            >
              Ảnh trước dịch vụ
            </a>
          )}
          {getSafeTimelineHttpUrl(service.groomingNote.afterPhotoUrl) && (
            <a
              href={getSafeTimelineHttpUrl(service.groomingNote.afterPhotoUrl)}
              target="_blank"
              rel="noreferrer"
            >
              Ảnh sau dịch vụ
            </a>
          )}
        </Space>
      </Card>
    );
  for (const task of service.subtasks)
    details.push(
      <Card
        key={`task-${task._id}`}
        size="small"
        title={task.taskType || refName(task.service)}
      >
        <Space wrap>
          <StatusTag status={task.status} />
          {task.assignedStaff && (
            <Text type="secondary">
              Phụ trách: {refName(task.assignedStaff)}
            </Text>
          )}
        </Space>
        {task.instructions && (
          <Paragraph>
            <Text strong>Yêu cầu: </Text>
            {task.instructions}
          </Paragraph>
        )}
        {task.resultText && (
          <Paragraph>
            <Text strong>Kết quả: </Text>
            {task.resultText}
          </Paragraph>
        )}
        {getSafeTimelineHttpUrl(task.resultImageUrl) && (
          <a
            href={getSafeTimelineHttpUrl(task.resultImageUrl)}
            target="_blank"
            rel="noreferrer"
          >
            Xem ảnh kết quả
          </a>
        )}
      </Card>
    );
  return (
    <div className="timeline-nested">
      <Space wrap>
        <Text strong>{serviceName}</Text>
        <StatusTag status={service.status} />
        {service.assignedStaff && (
          <Text type="secondary">{refName(service.assignedStaff)}</Text>
        )}
      </Space>
      {service.cancelReason && (
        <Text type="secondary">Lý do hủy: {service.cancelReason}</Text>
      )}
      {details.length > 0 && (
        <Collapse
          size="small"
          items={[
            {
              key: service._id,
              label: [
                'Hồ sơ chi tiết',
                describeRecordAttachments(service.medicalRecord),
              ]
                .filter(Boolean)
                .join(' · '),
              children: (
                <Space direction="vertical" style={{ width: '100%' }}>
                  {details}
                </Space>
              ),
            },
          ]}
        />
      )}
    </div>
  );
};

const InpatientLogs = ({ logs }: { logs: PetTimelineInpatientLog[] }) => (
  <>
    {logs.map(log => (
      <div className="timeline-nested" key={log._id}>
        <Text strong>{formatTimelineDate(log.date)}</Text>
        <Text type="secondary" style={{ display: 'block' }}>
          Ghi lúc: {formatInpatientLogTime(log.createdAt)}
        </Text>
        {log.recordedBy && (
          <Text type="secondary"> · {refName(log.recordedBy)}</Text>
        )}
        {log.observations && (
          <Paragraph style={{ margin: '4px 0 0' }}>
            <Text strong>Quan sát: </Text>
            {log.observations}
          </Paragraph>
        )}
        {log.notes && (
          <Paragraph style={{ margin: '4px 0 0' }}>
            <Text strong>Ghi chú: </Text>
            {log.notes}
          </Paragraph>
        )}
        <MedicalRecordImages
          urls={getInpatientLogImageUrls(log)}
          altLabel="Ảnh nhật ký nội trú"
        />
      </div>
    ))}
  </>
);

const Milestone = ({
  item,
  showInvoices,
  ownerView,
}: {
  item: PetTimelineMilestone;
  showInvoices: boolean;
  ownerView: boolean;
}) => (
  <div className="timeline-content">
    {ownerView &&
      item.derivedStatus === 'WaitOwner' &&
      item.inpatientRecord?.status !== 'Admitted' && (
        <Alert
          type="success"
          showIcon
          message="Bé đã xong dịch vụ, mời bạn tới phòng khám đón bé."
        />
      )}
    {item.note && (
      <Paragraph style={{ margin: 0 }}>
        <Text strong>Ghi chú: </Text>
        {item.note}
      </Paragraph>
    )}
    {item.cancelReason && (
      <Paragraph style={{ margin: 0 }}>
        <Text strong>Lý do hủy: </Text>
        {item.cancelReason}
      </Paragraph>
    )}
    {item.currentCage?.cage && (
      <Text type="secondary">
        Chuồng đang gán: {refName(item.currentCage.cage)}
      </Text>
    )}
    {item.services.map(service => (
      <ServiceDetails
        key={service._id}
        service={service}
        orderCode={item.code}
      />
    ))}
    {item.inpatientRecord && (
      <Card size="small" title="Đợt điều trị nội trú">
        <Space wrap>
          <StatusTag status={item.inpatientRecord.status} />
          {item.inpatientRecord.cage && (
            <Text>Chuồng: {refName(item.inpatientRecord.cage)}</Text>
          )}
          {item.inpatientRecord.attendingVet && (
            <Text>Bác sĩ: {refName(item.inpatientRecord.attendingVet)}</Text>
          )}
        </Space>
        {item.inpatientRecord.initialDiagnosis && (
          <Paragraph>
            <Text strong>Chẩn đoán ban đầu: </Text>
            {item.inpatientRecord.initialDiagnosis}
          </Paragraph>
        )}
        {item.inpatientRecord.treatmentPlan && (
          <Paragraph>
            <Text strong>Kế hoạch điều trị: </Text>
            {item.inpatientRecord.treatmentPlan}
          </Paragraph>
        )}
        <InpatientLogs logs={item.inpatientRecord.dailyLogs} />
      </Card>
    )}
    {showInvoices && item.invoice && <InvoiceSummary invoice={item.invoice} />}
    {showInvoices &&
      item.inpatientRecord?.invoice &&
      item.inpatientRecord.invoice._id !== item.invoice?._id && (
        <InvoiceSummary invoice={item.inpatientRecord.invoice} />
      )}
  </div>
);

interface PetTimelineProps {
  petId: string;
  invoiceRole?: PetTimelineInvoiceRole | string | null;
  sharedPostsVisible?: boolean;
  /** The owner's AI checks (the BE sends [] to every other role) */
  aiAssessmentsVisible?: boolean;
}

const PetTimeline = ({
  petId,
  invoiceRole,
  sharedPostsVisible = true,
  aiAssessmentsVisible = false,
}: PetTimelineProps) => {
  const [result, setResult] = useState<PetTimelinePage | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [type, setType] = useState<PetTimelineType>('All');
  const [status, setStatus] = useState<PetTimelineStatus | undefined>();
  const [dates, setDates] = useState<[Dayjs | null, Dayjs | null]>([
    null,
    null,
  ]);
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const query: PetTimelineQuery = {
      type,
      status,
      page,
      limit: PET_TIMELINE_PAGE_SIZE,
    };
    if (dates[0]) query.from = dates[0].format('YYYY-MM-DD');
    if (dates[1]) query.to = dates[1].format('YYYY-MM-DD');

    setRefreshing(true);
    void PetTimelineService.listPetTimeline(petId, query, controller.signal)
      .then(response => {
        if (controller.signal.aborted) return;
        // The BE echoes the requested page; it does not clamp after deletions
        // or status changes shrink a filtered result set.
        const lastPage = Math.max(1, response.pagination.totalPages);
        if (page > lastPage) {
          setResult(null);
          setPage(lastPage);
          return;
        }
        setResult(sanitizeTimelineInvoices(response, invoiceRole));
        setError(null);
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        if ([401, 403, 404].includes(error?.response?.status)) setResult(null);
        setError('Không tải được hành trình chăm sóc. Vui lòng thử lại.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      });
    return () => controller.abort();
  }, [petId, type, status, page, dates, attempt, invoiceRole]);

  const resetResults = () => {
    setLoading(true);
    setResult(null);
    setPage(1);
  };
  const updateType = (next: PetTimelineType) => {
    if (next === type) return;
    resetResults();
    setType(next);
  };
  const updateStatus = (next: PetTimelineStatus | undefined) => {
    if (next === status) return;
    resetResults();
    setStatus(next);
  };
  const updateDates = (next: [Dayjs | null, Dayjs | null]) => {
    resetResults();
    setDates(next);
  };
  const updatePage = (next: number) => {
    if (next === page) return;
    setLoading(true);
    setResult(null);
    setPage(next);
  };
  const refresh = () => {
    setAttempt(previous => previous + 1);
  };
  const showInvoices = canViewTimelineInvoices(invoiceRole);
  const hasActiveCare = Boolean(
    result &&
      (result.summary.activeVisits > 0 || result.summary.hasActiveInpatient)
  );

  // Preserve live status updates for open visits without overlapping requests
  // or requesting while the tab is hidden.
  useEffect(() => {
    if (!hasActiveCare || refreshing) return;
    const refreshVisible = () => {
      if (document.visibilityState === 'visible') {
        setAttempt(previous => previous + 1);
      }
    };
    const timer = window.setInterval(refreshVisible, 30000);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [hasActiveCare, refreshing]);

  return (
    <TimelineWrapper
      className="timeline-card"
      aria-labelledby={`pet-timeline-${petId}`}
    >
      <h2 className="timeline-title" id={`pet-timeline-${petId}`}>
        <FieldTimeOutlined style={{ color: '#115e59' }} /> Các mốc hành trình
      </h2>

      {result && (
        <>
          <TimelineStats summary={result.summary} />
          {result.summary.hasActiveInpatient && result.activeInpatient && (
            <Card className="timeline-active-inpatient" size="small">
              <Space wrap>
                <HeartOutlined />
                <Text strong>Đang điều trị nội trú</Text>
                <StatusTag status={result.activeInpatient.status} />
                <Text>{result.activeInpatient.daysAdmitted} ngày</Text>
                {result.activeInpatient.cage && (
                  <Text>Chuồng: {refName(result.activeInpatient.cage)}</Text>
                )}
                {result.activeInpatient.attendingVet && (
                  <Text>
                    Bác sĩ: {refName(result.activeInpatient.attendingVet)}
                  </Text>
                )}
              </Space>
              <Collapse
                size="small"
                style={{ marginTop: 12 }}
                items={[
                  {
                    key: 'active-care',
                    label: 'Xem điều trị nội trú hiện tại',
                    children: (
                      <>
                        {result.activeInpatient.initialDiagnosis && (
                          <Paragraph>
                            <Text strong>Chẩn đoán ban đầu: </Text>
                            {result.activeInpatient.initialDiagnosis}
                          </Paragraph>
                        )}
                        {result.activeInpatient.treatmentPlan && (
                          <Paragraph>
                            <Text strong>Kế hoạch điều trị: </Text>
                            {result.activeInpatient.treatmentPlan}
                          </Paragraph>
                        )}
                        <InpatientLogs
                          logs={result.activeInpatient.dailyLogs}
                        />
                        {showInvoices && result.activeInpatient.invoice && (
                          <InvoiceSummary
                            invoice={result.activeInpatient.invoice}
                          />
                        )}
                      </>
                    ),
                  },
                ]}
              />
            </Card>
          )}
        </>
      )}

      <Space className="timeline-filters" wrap>
        <Select
          aria-label="Lọc loại mốc"
          value={type}
          onChange={updateType}
          options={PET_TIMELINE_TYPES.map(value => ({
            value,
            label: PET_TIMELINE_TYPE_LABELS[value],
          }))}
          style={{ minWidth: 180 }}
        />
        <Select
          aria-label="Lọc trạng thái"
          allowClear
          placeholder="Tất cả trạng thái"
          value={status}
          onChange={value =>
            updateStatus(value as PetTimelineStatus | undefined)
          }
          options={PET_TIMELINE_STATUSES.map(value => ({
            value,
            label: getPetTimelineStatusLabel(value),
          }))}
          style={{ minWidth: 190 }}
        />
        <DatePicker.RangePicker
          aria-label="Lọc khoảng ngày"
          placeholder={['Từ ngày', 'Đến ngày']}
          value={dates}
          onChange={value =>
            updateDates((value || [null, null]) as [Dayjs | null, Dayjs | null])
          }
          format="DD/MM/YYYY"
        />
        <Button
          onClick={() => {
            resetResults();
            setType('All');
            setStatus(undefined);
            setDates([null, null]);
          }}
        >
          Xóa bộ lọc
        </Button>
        <Button
          icon={<ReloadOutlined spin={refreshing} />}
          disabled={refreshing}
          onClick={refresh}
        >
          Làm mới
        </Button>
      </Space>

      {error && result && (
        <Alert
          type="warning"
          showIcon
          message="Chưa cập nhật được dữ liệu mới. Đang hiển thị lần tải thành công gần nhất."
          action={
            <Button onClick={refresh} disabled={refreshing}>
              Thử lại
            </Button>
          }
          style={{ marginBottom: 16 }}
        />
      )}
      {loading ? (
        <Skeleton active paragraph={{ rows: 5 }} />
      ) : error && !result ? (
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
      ) : result && result.timeline.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="Không có mốc nào phù hợp bộ lọc."
        />
      ) : (
        result && (
          <>
            <Timeline
              items={result.timeline.map(item => ({
                key: item.id,
                color:
                  item.derivedStatus === 'Done'
                    ? 'green'
                    : ['Cancelled', 'Overdue'].includes(item.derivedStatus)
                      ? 'gray'
                      : 'blue',
                children: (
                  <Collapse
                    className="timeline-milestone"
                    expandIconPosition="end"
                    items={[
                      {
                        key: item.id,
                        label: (
                          <div className="milestone-heading">
                            <div className="timeline-card-title">
                              <time
                                className="milestone-date"
                                dateTime={item.date}
                              >
                                {formatTimelineDate(item.date)}
                              </time>
                              {item.slotStart && (
                                <Text style={{ color: '#475569' }}>
                                  {item.slotStart}
                                  {item.slotEnd ? `–${item.slotEnd}` : ''}
                                </Text>
                              )}
                              <StatusTag status={item.derivedStatus} />
                            </div>
                            <div className="milestone-title">
                              {item.categories
                                .map(getPetTimelineCategoryLabel)
                                .join(' · ') || 'Lịch hẹn'}
                            </div>
                            <Text className="timeline-ref">
                              {item.code}
                              {!item.isOnline ? ' · Khám tại chỗ' : ''}
                            </Text>
                          </div>
                        ),
                        children: (
                          <Milestone
                            item={item}
                            showInvoices={showInvoices}
                            ownerView={
                              invoiceRole === 'PetOwner' &&
                              result.activeInpatient?.status !== 'Admitted'
                            }
                          />
                        ),
                      },
                    ]}
                  />
                ),
              }))}
            />
            {result.pagination.total > 0 && (
              <Pagination
                current={result.pagination.page}
                pageSize={result.pagination.limit}
                total={result.pagination.total}
                showSizeChanger={false}
                onChange={updatePage}
                disabled={loading}
                style={{ marginTop: 12, textAlign: 'right' }}
              />
            )}
          </>
        )
      )}

      {aiAssessmentsVisible && result?.aiAssessments?.length ? (
        <PetAiAssessments items={result.aiAssessments} />
      ) : null}

      {sharedPostsVisible && result?.sharedPosts.length ? (
        <section
          aria-label="Bài chia sẻ hành trình đã đăng"
          style={{ marginTop: 20 }}
        >
          <Text strong>Bài chia sẻ hành trình đã đăng</Text>
          <List
            dataSource={result.sharedPosts}
            rowKey="_id"
            renderItem={post => (
              <List.Item>
                <Card
                  className="timeline-post"
                  size="small"
                  style={{ width: '100%' }}
                >
                  <Space wrap>
                    <StatusTag status={post.status} />
                    <Text type="secondary">
                      {dayjs(post.createdAt).format('DD/MM/YYYY HH:mm')}
                    </Text>
                    <Text type="secondary">
                      ♥ {post.likeCount} · Bình luận {post.commentCount}
                    </Text>
                  </Space>
                  <Paragraph
                    style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0' }}
                  >
                    {post.content}
                  </Paragraph>
                  {getSafeTimelineHttpUrl(post.imageUrl) && (
                    <a
                      href={getSafeTimelineHttpUrl(post.imageUrl)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Xem ảnh bài chia sẻ
                    </a>
                  )}
                  {post.timelineItems.map((sharedItem, index) => {
                    const safeImage = getSafeTimelineHttpUrl(
                      sharedItem.imageUrl
                    );
                    return (
                      <div
                        className="timeline-nested"
                        key={`${post._id}-item-${index}`}
                      >
                        {sharedItem.date && (
                          <Text type="secondary">
                            {formatTimelineDate(sharedItem.date)}
                          </Text>
                        )}
                        {sharedItem.title && (
                          <Paragraph style={{ margin: 0 }}>
                            {sharedItem.title}
                          </Paragraph>
                        )}
                        {safeImage && (
                          <a href={safeImage} target="_blank" rel="noreferrer">
                            Xem ảnh mốc chia sẻ
                          </a>
                        )}
                      </div>
                    );
                  })}
                </Card>
              </List.Item>
            )}
          />
        </section>
      ) : null}
    </TimelineWrapper>
  );
};

export default PetTimeline;
