import { useCallback, useEffect, useState } from 'react';
import AppointmentOrderService, {
  extractApiError,
  getVietnamTodayString,
} from '@/services/AppointmentOrderService';
import {
  getReceptionCountQuery,
  readReceptionTodayCount,
  RECEPTION_TODAY_GROUPS,
} from './receptionToday';
import type { ReceptionTodayCounts } from './receptionToday';
import type { ListStaffAppointmentsParams } from '@/types';

type SummaryResult = {
  date: string;
  revision: number;
  scopeKey: string;
} & (
  | { counts: ReceptionTodayCounts; error?: never }
  | { counts?: never; error: string }
);

export const useReceptionToday = (
  isReceptionist: boolean,
  isListVisible: boolean,
  scope?: {
    dateFilter?: Pick<ListStaffAppointmentsParams, 'from' | 'to'>;
    defaultToday: boolean;
    code?: string;
    isOnline?: boolean;
  }
) => {
  const [date, setDate] = useState(getVietnamTodayString);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<SummaryResult>();
  const from = scope?.dateFilter
    ? scope.dateFilter.from
    : scope?.defaultToday === false
      ? undefined
      : date;
  const to = scope?.dateFilter
    ? scope.dateFilter.to
    : scope?.defaultToday === false
      ? undefined
      : date;
  const code = scope?.code?.trim() || undefined;
  const isOnline = scope?.isOnline;
  const scopeKey = JSON.stringify([from, to, code, isOnline]);

  const refresh = useCallback(() => {
    if (!isReceptionist) return;
    setDate(getVietnamTodayString());
    setRevision(current => current + 1);
  }, [isReceptionist]);

  useEffect(() => {
    if (!isReceptionist) return;
    // Vietnam is UTC+07:00 year-round. Update the date even if this screen stays open overnight.
    const midnight = Date.parse(`${date}T00:00:00+07:00`) + 86_400_000;
    const timer = window.setTimeout(
      refresh,
      Math.max(0, midnight - Date.now())
    );
    return () => window.clearTimeout(timer);
  }, [date, isReceptionist, refresh]);

  useEffect(() => {
    if (!isReceptionist || !isListVisible) return;
    const refreshIfVisible = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () =>
      document.removeEventListener('visibilitychange', refreshIfVisible);
  }, [isReceptionist, isListVisible, refresh]);

  useEffect(() => {
    if (!isListVisible) setResult(undefined);
  }, [isListVisible]);

  useEffect(() => {
    if (!isReceptionist || !isListVisible) return;
    const controller = new AbortController();
    const { signal } = controller;
    const queries = RECEPTION_TODAY_GROUPS.map(async ({ key, status }) => {
      const response = await AppointmentOrderService.listStaffAppointments(
        getReceptionCountQuery({ from, to, code, isOnline }, status),
        { signal }
      );
      return [key, readReceptionTodayCount(response)] as const;
    });

    void Promise.all(queries).then(
      entries => {
        if (signal.aborted) return;
        setResult({
          date,
          revision,
          scopeKey,
          counts: Object.fromEntries(entries) as ReceptionTodayCounts,
        });
      },
      (error: unknown) => {
        if (signal.aborted) return;
        controller.abort();
        setResult({
          date,
          revision,
          scopeKey,
          error: extractApiError(error, 'Không thể tải tổng quan lịch hẹn')
            .message,
        });
      }
    );
    return () => controller.abort();
  }, [
    date,
    revision,
    isReceptionist,
    isListVisible,
    from,
    to,
    code,
    isOnline,
    scopeKey,
  ]);

  const current =
    result?.date === date &&
    result.revision === revision &&
    result.scopeKey === scopeKey
      ? result
      : undefined;
  return {
    date,
    from,
    to,
    counts: current?.counts,
    error: current?.error,
    refresh,
  };
};
