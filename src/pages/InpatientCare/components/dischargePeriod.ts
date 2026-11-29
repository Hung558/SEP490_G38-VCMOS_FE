import dayjs from 'dayjs';
import { clinicDate } from '../../../services/InpatientRecordService/helpers.ts';

export type DischargePeriod = 'all' | 'day' | 'week' | 'month' | 'custom';
export const dischargePeriodOptions: {
  label: string;
  value: DischargePeriod;
}[] = [
  { label: 'Tất cả', value: 'all' },
  { label: 'Ngày', value: 'day' },
  { label: 'Tuần', value: 'week' },
  { label: 'Tháng', value: 'month' },
  { label: 'Tùy chọn', value: 'custom' },
];

export function dischargePeriodRange(
  period: DischargePeriod,
  today = clinicDate()
): [dayjs.Dayjs, dayjs.Dayjs] | null {
  const date = dayjs(today);
  if (period === 'all' || period === 'custom') return null;
  if (period === 'week') {
    const monday = date.subtract((date.day() + 6) % 7, 'day');
    return [monday, monday.add(6, 'day')];
  }
  if (period === 'month') return [date.startOf('month'), date.endOf('month')];
  return [date, date];
}
