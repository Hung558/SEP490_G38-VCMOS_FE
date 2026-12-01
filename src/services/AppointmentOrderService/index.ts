import api from '../01_axios';
import {
  apiOnlineBooking,
  apiMyBookings,
  apiMyBookingDetail,
  apiStaffAppointments,
  apiCheckInAppointment,
  apiCancelAppointment,
  apiRescheduleAppointment,
} from './urls';
import {
  buildBookingPayload,
  buildCheckInRequest,
  buildBookingFilterQuery,
  buildStaffAppointmentFilterQuery,
} from './helpers';
import type {
  CancelAppointmentPayload,
  CancelAppointmentResponse,
  CheckInAppointmentPayload,
  CheckInAppointmentResponse,
  CreateOnlineBookingPayload,
  CreateOnlineBookingResponse,
  ListMyOnlineBookingsParams,
  ListMyOnlineBookingsResponse,
  ListStaffAppointmentsParams,
  ListStaffAppointmentsResponse,
  OnlineBookingDetailResponse,
  RescheduleAppointmentPayload,
  RescheduleAppointmentResponse,
} from '@/types';

/**
 * Tạo lịch hẹn online cho thú cưng của chủ nuôi đang đăng nhập
 * POST /api/appointment-orders/online
 */
const createOnlineBooking = (
  data: CreateOnlineBookingPayload
): Promise<CreateOnlineBookingResponse> => {
  const payload = buildBookingPayload(data);
  return api.post(apiOnlineBooking, payload);
};

/**
 * Lấy lịch hẹn đặt trực tuyến và tại quầy của chủ nuôi đang đăng nhập
 * GET /api/appointment-orders/me
 */
const listMyOnlineBookings = (
  params?: ListMyOnlineBookingsParams,
  options?: { signal?: AbortSignal }
): Promise<ListMyOnlineBookingsResponse> => {
  const query = buildBookingFilterQuery(params);
  return api.get(apiMyBookings, {
    params: query,
    signal: options?.signal,
  });
};

/**
 * Lấy chi tiết lịch hẹn đặt trực tuyến hoặc tại quầy của chủ nuôi
 * GET /api/appointment-orders/me/:id
 */
const getMyOnlineBookingById = (
  id: string,
  options?: { signal?: AbortSignal }
): Promise<OnlineBookingDetailResponse> => {
  return api.get(apiMyBookingDetail(id), {
    signal: options?.signal,
  });
};

/**
 * Lấy danh sách toàn bộ lịch hẹn (dành cho Admin / Receptionist)
 * GET /api/appointment-orders
 */
const listStaffAppointments = (
  params?: ListStaffAppointmentsParams,
  options?: { signal?: AbortSignal }
): Promise<ListStaffAppointmentsResponse> => {
  const query = buildStaffAppointmentFilterQuery(params);
  return api.get(apiStaffAppointments, {
    params: query,
    signal: options?.signal,
  });
};

/**
 * Tiếp nhận / check-in lịch hẹn (dành riêng cho Receptionist, Booked -> CheckedIn)
 * PATCH /api/appointment-orders/:id/check-in
 * Chuồng và người phụ trách từng dịch vụ (tùy chọn) được gửi trong cùng yêu cầu.
 */
const checkInAppointment = async (
  id: string,
  values?: CheckInAppointmentPayload
): Promise<CheckInAppointmentResponse> => {
  const url = apiCheckInAppointment(id);
  const payload = buildCheckInRequest(values);
  return payload ? api.patch(url, payload) : api.patch(url);
};

/**
 * Hủy toàn bộ đơn lịch hẹn (dành cho PetOwner trước check-in hoặc Receptionist)
 * PATCH /api/appointment-orders/:id/cancel
 */
const cancelAppointment = (
  id: string,
  payload: CancelAppointmentPayload
): Promise<CancelAppointmentResponse> => {
  return api.patch(apiCancelAppointment(id), {
    reason: (payload?.reason || '').trim(),
  });
};

/**
 * Lễ tân đổi ngày, giờ của lịch hẹn còn Booked (BE 30/11)
 * PATCH /api/appointment-orders/:id/reschedule
 */
const rescheduleAppointment = (
  id: string,
  payload: RescheduleAppointmentPayload
): Promise<RescheduleAppointmentResponse> =>
  api.patch(apiRescheduleAppointment(id), {
    date: payload.date,
    slotStart: payload.slotStart,
    slotEnd: payload.slotEnd,
  });

const AppointmentOrderService = {
  createOnlineBooking,
  listMyOnlineBookings,
  getMyOnlineBookingById,
  listStaffAppointments,
  checkInAppointment,
  rescheduleAppointment,
  cancelAppointment,
};

export * from './urls';
export * from './helpers';
export default AppointmentOrderService;
