import { OVERDUE_LABEL } from '../../../services/AppointmentOrderService/helpers.ts';
import type {
  AppointmentStatus,
  ListStaffAppointmentsParams,
  StaffAppointment,
} from '@/types';
import { isPetAtClinicOrder } from '../../../services/AppointmentServiceService/helpers.ts';

export const RECEPTION_TODAY_GROUPS = [
  { key: 'total', label: 'Tất cả trạng thái', status: undefined },
  { key: 'booked', label: 'Chờ tiếp nhận', status: 'Booked' },
  { key: 'checkedIn', label: 'Đã tiếp nhận', status: 'CheckedIn' },
  { key: 'inProgress', label: 'Đang thực hiện', status: 'InProgress' },
  { key: 'waitOwner', label: 'Chờ chủ đón', status: 'WaitOwner' },
  { key: 'done', label: 'Hoàn tất', status: 'Done' },
  { key: 'cancelled', label: 'Đã hủy', status: 'Cancelled' },
  { key: 'overdue', label: OVERDUE_LABEL, status: 'Overdue' },
] as const;

export type ReceptionTodayGroup = (typeof RECEPTION_TODAY_GROUPS)[number];
export type ReceptionTodayKey = ReceptionTodayGroup['key'];
export type ReceptionTodayCounts = Record<ReceptionTodayKey, number>;

/** Compatibility helper for callers that explicitly request today. */
export const getReceptionTodayCountQuery = (
  day: string,
  status: ReceptionTodayGroup['status']
): ListStaffAppointmentsParams => ({
  from: day,
  to: day,
  page: 1,
  limit: 1,
  ...(status ? { status } : {}),
});

export const readReceptionTodayCount = (response: {
  pagination?: { total?: unknown };
}) => {
  const total = response.pagination?.total;
  if (typeof total !== 'number' || !Number.isSafeInteger(total) || total < 0) {
    throw new Error('Máy chủ chưa trả về tổng số lịch hẹn hợp lệ.');
  }
  return total;
};

/** Status tiles keep date, booking source and search filters unchanged. */
export const getSelectedReceptionGroup = (
  status?: AppointmentStatus
): ReceptionTodayKey | undefined =>
  RECEPTION_TODAY_GROUPS.find(group => group.status === status)?.key;

/** Count every status in the same scope as the table, ignoring pagination/status. */
export const getReceptionCountQuery = (
  filters: Pick<
    ListStaffAppointmentsParams,
    'from' | 'to' | 'code' | 'isOnline'
  >,
  status: ReceptionTodayGroup['status']
): ListStaffAppointmentsParams => ({
  ...filters,
  page: 1,
  limit: 1,
  ...(status ? { status } : {}),
});

/**
 * 28/11: services of a checked-in order that sit in nobody's queue yet. Check-in
 * moves every assigned service to Waiting, so a Booked one was added later (the
 * receptionist adds it in Chi tiết, POST /appointment-services) or was left
 * without staff. assign-staff puts it in the staff member's queue (BE also does
 * so for a Chờ chủ đón order and moves the order back to Đang thực hiện).
 */
export const getServicesNotQueued = (
  appointment: Pick<StaffAppointment, 'derivedStatus' | 'services'>
) =>
  isPetAtClinicOrder(appointment.derivedStatus)
    ? (appointment.services ?? []).filter(
        service => service.status === 'Booked'
      )
    : [];

/** 29/11: the BE refuses the bill of an admitted pet until the vet discharges it */
export const INPATIENT_STAY_HINT = 'Thanh toán sau khi bác sĩ cho xuất viện';

export const getReceptionNextAction = (status: AppointmentStatus) => {
  switch (status) {
    case 'Booked':
      return { kind: 'checkIn' as const };
    case 'CheckedIn':
      return { kind: 'detail' as const, hint: 'Kiểm tra dịch vụ và phân công' };
    case 'InProgress':
      return { kind: 'detail' as const, hint: 'Theo dõi tiến độ dịch vụ' };
    // Nghiệp vụ 4.6: khách đến đón thì lễ tân lập hóa đơn và thu tiền
    case 'WaitOwner':
      return {
        kind: 'checkout' as const,
        hint: 'Lập hóa đơn và thu tiền khi chủ đến đón',
      };
  }
};
