import type {
  OnlineAppointmentService,
  RescheduleAppointmentPayload,
  StaffAppointment,
} from '@/types';
import {
  getBookingServiceDuration,
  getEstimatedBookingEnd,
  validateBookingDate,
  validateSlotStart,
} from '../../../services/AppointmentServiceService/helpers.ts';
import { getReservedCage } from '../../../services/AppointmentOrderService/helpers.ts';

/**
 * DL1 (30/11): the receptionist moves a Booked order to another day or time
 * (PATCH /appointment-orders/:id/reschedule). The BE only checks the format,
 * the opening hours and the past, and takes slotEnd from the client, so the
 * window is worked out here the same way the online booking does it.
 */

/** The services the BE moves with the order: the ones not started (Booked) */
export const getRescheduledServices = (
  services?: readonly OnlineAppointmentService[] | null
): OnlineAppointmentService[] =>
  (services || [])
    .filter(service => service.status === 'Booked')
    .sort((a, b) => (a.sequenceNo ?? 0) - (b.sequenceNo ?? 0));

/** Minutes of the visit, as at booking: each service's duration, 30 if unknown */
export const getRescheduleDuration = (
  services: readonly OnlineAppointmentService[]
): number =>
  services.reduce(
    (sum, service) =>
      sum +
      getBookingServiceDuration(
        typeof service.serviceId === 'object'
          ? service.serviceId?.defaultDuration
          : undefined
      ),
    0
  );

/** Why the order cannot be moved; undefined when it can */
export const getRescheduleBlockReason = (
  status?: string,
  serviceCount?: number
): string | undefined => {
  if (status !== 'Booked') return 'Chỉ đổi được lịch hẹn chưa check-in.';
  if (serviceCount === 0)
    return 'Lịch hẹn không còn dịch vụ nào chưa bắt đầu để đổi lịch.';
  return undefined;
};

export interface RescheduleCheck {
  dateError?: string;
  slotError?: string;
  /** End of the visit, when the day and the time are valid */
  slotEnd?: string;
  /** Same day, start and end as the order has now: nothing to send */
  unchanged: boolean;
}

/** Check the new day and time like the online booking form does */
export const checkReschedule = (
  order: Pick<StaffAppointment, 'date' | 'slotStart' | 'slotEnd'>,
  values: { date?: string | null; slotStart?: string | null },
  totalDuration: number,
  now = new Date()
): RescheduleCheck => {
  const date = values.date?.trim() || '';
  const slotStart = values.slotStart?.trim() || '';
  const dateError = validateBookingDate(date, now);
  let slotError: string | undefined;
  if (!slotStart) slotError = 'Vui lòng chọn giờ hẹn mới';
  else if (!dateError)
    slotError = validateSlotStart(slotStart, date, { totalDuration, now });
  const slotEnd =
    !dateError && !slotError && totalDuration > 0
      ? getEstimatedBookingEnd(slotStart, totalDuration)
      : undefined;
  return {
    dateError,
    slotError,
    slotEnd,
    unchanged:
      date === order.date &&
      slotStart === (order.slotStart || '') &&
      (slotEnd || '') === (order.slotEnd || ''),
  };
};

/** Body for the BE, only when the check passed and something changed */
export const buildRescheduleRequest = (
  values: { date?: string | null; slotStart?: string | null },
  check: RescheduleCheck
): RescheduleAppointmentPayload | undefined => {
  const date = values.date?.trim();
  const slotStart = values.slotStart?.trim();
  if (check.dateError || check.slotError || check.unchanged) return undefined;
  if (!date || !slotStart || !check.slotEnd) return undefined;
  return { date, slotStart, slotEnd: check.slotEnd };
};

const formatDay = (date: string): string => {
  const [year, month, day] = date.split('-');
  return year && month && day ? `${day}/${month}/${year}` : date;
};

/** "05/12/2026 · 09:00 – 10:30" */
export const formatRescheduleWindow = (
  date: string,
  slotStart?: string | null,
  slotEnd?: string | null
): string =>
  [
    formatDay(date),
    slotStart ? `${slotStart}${slotEnd ? ` – ${slotEnd}` : ''}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

/**
 * What to tell the receptionist after the move. On a new day the BE re-picks
 * the reserved cage and keeps none, without saying so, when no fitting cage is
 * free that day.
 */
export const describeRescheduleResult = (
  before: Pick<StaffAppointment, 'code' | 'date'>,
  after: Pick<
    StaffAppointment,
    'date' | 'slotStart' | 'slotEnd' | 'reservedCageId'
  >
): { text: string; cageWarning?: string } => {
  const text = `${before.code}: ${formatRescheduleWindow(after.date, after.slotStart, after.slotEnd)}.`;
  if (after.date === before.date) return { text };
  const cage = getReservedCage(after);
  return cage
    ? { text: `${text} Chuồng giữ chỗ ngày mới: ${cage.label}.` }
    : {
        text,
        cageWarning:
          'Ngày mới chưa giữ được chuồng vừa với bé. Chọn chuồng khi check-in.',
      };
};
