import type {
  AppointmentStatus,
  ListStaffAppointmentsParams,
  StaffAppointment,
} from '@/types';
import { isPetAtClinicOrder } from '../../../services/AppointmentServiceService/helpers.ts';

export const RECEPTION_TODAY_GROUPS = [
  { key: 'total', label: 'Tổng lịch hôm nay', status: undefined },
  { key: 'booked', label: 'Chờ tiếp nhận', status: 'Booked' },
  { key: 'checkedIn', label: 'Đã tiếp nhận', status: 'CheckedIn' },
  // SRS SCR-16 counters: Booked, Checked in, In Progress, Wait Owner
  { key: 'inProgress', label: 'Đang thực hiện', status: 'InProgress' },
  { key: 'waitOwner', label: 'Chờ chủ đón', status: 'WaitOwner' },
] as const;

export type ReceptionTodayGroup = (typeof RECEPTION_TODAY_GROUPS)[number];
export type ReceptionTodayKey = ReceptionTodayGroup['key'];
export type ReceptionTodayCounts = Record<ReceptionTodayKey, number>;

/**
 * 24/11: every counter covers appointments dated today only, so the panel
 * matches its title. A pet checked in early or late (nghiệp vụ 4.3) is not
 * counted here: the date filter of the table finds it, and billing at pick-up
 * (4.6) lists every appointment date in Hóa đơn → Chờ đón.
 */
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

export const getSelectedReceptionTodayGroup = (
  day: string,
  filters: Pick<
    ListStaffAppointmentsParams,
    'from' | 'to' | 'status' | 'code' | 'isOnline'
  >
): ReceptionTodayKey | undefined => {
  if (filters.code?.trim() || filters.isOnline !== undefined) return;
  if (filters.from !== day || filters.to !== day) return;
  return RECEPTION_TODAY_GROUPS.find(group => group.status === filters.status)
    ?.key;
};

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
