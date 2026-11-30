import { OVERDUE_DESCRIPTION } from '@/services/AppointmentOrderService';
import { Alert, Button, Typography } from 'antd';
import dayjs from 'dayjs';
import styled from 'styled-components';
import { RECEPTION_TODAY_GROUPS } from './receptionToday';
import type {
  ReceptionTodayCounts,
  ReceptionTodayGroup,
  ReceptionTodayKey,
} from './receptionToday';

const { Title, Text } = Typography;

// Same look as the count strips of the other admin/clinic pages (24/11); each
// counter stays a button that filters the list
const Overview = styled.section`
  margin-bottom: 16px;

  header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px 16px;
    flex-wrap: wrap;
    margin-bottom: 12px;
  }
`;

// Keep the status filters together; narrow screens scroll this strip, not the page.
const MetricsViewport = styled.div`
  overflow-x: auto;
  padding: 3px;
  margin: -3px;
`;

const Metrics = styled.div`
  display: flex;
  align-items: stretch;
  gap: 12px;
  min-width: 1000px;
`;

const StatusMetrics = styled.div`
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 8px;
  flex: 1;
  min-width: 0;
`;

const CageMetric = styled.div`
  display: flex;
  flex: 0 0 136px;
  padding-left: 12px;
  border-left: 1px solid #dbe3eb;

  > button {
    width: 100%;
  }
`;

const MetricButton = styled(Button)`
  && {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: flex-start;
    gap: 2px;
    height: 100%;
    min-height: 112px;
    min-width: 0;
    padding: 12px 10px;
    white-space: normal;
    text-align: left;
    border: 1px solid #edf1f5;
    border-radius: 12px;
    box-shadow: none;
    color: #64748b;
    font-size: 13px;
  }

  &&:hover {
    border-color: #0d9488;
    color: #64748b;
  }

  &&[aria-pressed='true'] {
    border-color: #0d9488;
    background: #f0fdfa;
    box-shadow: inset 0 0 0 1px #0d9488;
  }

  &&:focus-visible {
    outline: 2px solid #0d9488;
    outline-offset: 2px;
  }

  && > span:first-child {
    min-height: 34px;
  }

  .ant-typography {
    font-size: 12.5px;
  }
`;

const Count = styled.span`
  font-size: 24px;
  font-weight: 700;
  line-height: 1.25;
  color: #0f172a;
`;

interface OverviewProps {
  date: string;
  from?: string;
  to?: string;
  counts?: ReceptionTodayCounts;
  error?: string;
  selected?: ReceptionTodayKey;
  onSelect: (status: ReceptionTodayGroup['status']) => void;
  onRetry: () => void;
  /** Available / total cages; null while unknown */
  cages?: { available: number; total: number } | null;
  /** SCR-16 quick action: the cage counter opens the cage board */
  onOpenCages?: () => void;
}

const ReceptionTodayOverview = ({
  date,
  from,
  to,
  counts,
  error,
  selected,
  onSelect,
  onRetry,
  cages,
  onOpenCages,
}: OverviewProps) => (
  <Overview
    aria-labelledby="reception-today-title"
    aria-busy={!counts && !error}
  >
    <header>
      <Title id="reception-today-title" level={4} style={{ margin: 0 }}>
        {from === date && to === date
          ? 'Lịch hẹn hôm nay'
          : 'Tổng quan lịch hẹn'}
      </Title>
      <Text type="secondary">
        {from && to
          ? from === to
            ? dayjs(from).format('DD/MM/YYYY')
            : `${dayjs(from).format('DD/MM/YYYY')} – ${dayjs(to).format('DD/MM/YYYY')}`
          : from
            ? `Từ ${dayjs(from).format('DD/MM/YYYY')}`
            : to
              ? `Đến ${dayjs(to).format('DD/MM/YYYY')}`
              : 'Mọi ngày hẹn'}{' '}
        · Giờ Việt Nam
      </Text>
    </header>
    {error && (
      <Alert
        type="warning"
        showIcon
        message="Không tải được số lượng lịch hẹn"
        description={error}
        style={{ marginBottom: 12 }}
        action={
          <Button size="small" onClick={onRetry}>
            Thử lại
          </Button>
        }
      />
    )}
    <MetricsViewport>
      <Metrics>
        <StatusMetrics role="group" aria-label="Lọc trạng thái lịch hẹn">
          {RECEPTION_TODAY_GROUPS.map(group => (
            <MetricButton
              key={group.key}
              aria-label={`${group.label}: ${counts ? counts[group.key] : error ? 'chưa tải được' : 'đang tải'}`}
              title={
                group.status === 'Overdue'
                  ? OVERDUE_DESCRIPTION
                  : `Lọc ${group.label.toLocaleLowerCase('vi')}`
              }
              aria-pressed={selected === group.key}
              onClick={() => onSelect(group.status)}
            >
              <span>{group.label}</span>
              <Count>{counts ? counts[group.key] : '—'}</Count>
              {group.key === 'total' && (
                <Text type="secondary">Bỏ lọc trạng thái</Text>
              )}
            </MetricButton>
          ))}
        </StatusMetrics>
        {onOpenCages && (
          <CageMetric>
            <MetricButton
              aria-label={
                cages
                  ? `Chuồng trống: ${cages.available} trên ${cages.total}`
                  : 'Chuồng trống: đang tải'
              }
              onClick={onOpenCages}
            >
              <span>Chuồng trống</span>
              <Count>
                {cages ? `${cages.available} / ${cages.total}` : '…'}
              </Count>
              <Text type="secondary">Mở sơ đồ chuồng</Text>
            </MetricButton>
          </CageMetric>
        )}
      </Metrics>
    </MetricsViewport>
  </Overview>
);

export default ReceptionTodayOverview;
