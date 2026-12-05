import type { OnlineAppointmentService } from './appointment-service.api';
import type { CageAssignment } from './cage-assignment.api';
import type { Cage } from './cage.api';

export type AppointmentStatus =
  | 'Booked'
  | 'CheckedIn'
  | 'InProgress'
  | 'WaitOwner'
  | 'Done'
  | 'Cancelled'
  | 'Overdue';

/** Cage fields the BE populates on an order (label, size, limits, status) */
export type OrderCageRef = Pick<Cage, '_id' | 'label' | 'size'> &
  Partial<Pick<Cage, 'maxWeightKg' | 'zone' | 'isIsolated' | 'status'>>;

/** Fields the BE adds to every listed order (GET /appointment-orders, /me) */
export interface AppointmentOrderExtras {
  /** The cage the pet is in after check-in, else the cage reserved at booking */
  cage?: OrderCageRef | null;
  /** Cage held for the visit day at booking, populated on list responses */
  reservedCageId?: OrderCageRef | string | null;
  services?: OnlineAppointmentService[];
  /** InProgress, else Waiting, else Booked, else the last Done service */
  currentService?: OnlineAppointmentService | null;
}

export interface OnlineAppointment extends AppointmentOrderExtras {
  _id: string;
  code: string;
  petId: string;
  ownerId: string;
  date: string; // YYYY-MM-DD
  slotStart?: string | null;
  slotEnd?: string | null;
  note?: string | null;
  isOnline: boolean;
  checkedInAt?: string | null;
  /** Thời điểm đơn chuyển sang Done (BE 30/11); null với các đơn hoàn thành trước đó */
  endedAt?: string | null;
  derivedStatus: AppointmentStatus;
  cancelReason?: string | null;
  cancelledAt?: string | null;
  cancelledBy?:
    | string
    | { _id: string; fullName?: string; role?: string }
    | null;
  services?: OnlineAppointmentService[];
  createdAt: string;
  updatedAt: string;
  __v?: number;
}

export interface CreateOnlineBookingPayload {
  petId: string;
  date: string;
  slotStart?: string;
  note?: string;
}

export interface CreateOnlineBookingResponse {
  message: string;
  data: OnlineAppointment;
}

export interface ListMyOnlineBookingsParams {
  status?: AppointmentStatus;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface AppointmentPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ListMyOnlineBookingsResponse {
  data: OnlineAppointment[];
  pagination: AppointmentPagination;
}

export interface OnlineAppointmentDetail extends OnlineAppointment {
  services: OnlineAppointmentService[];
}

export interface OnlineBookingDetailResponse {
  data: OnlineAppointmentDetail;
}

export interface PopulatedPetRef {
  _id: string;
  name: string;
  code?: string | null;
  weight?: number | null;
}

export interface PopulatedOwnerRef {
  _id: string;
  fullName: string;
  phone: string;
}

export interface StaffAppointment extends AppointmentOrderExtras {
  _id: string;
  code: string;
  petId: PopulatedPetRef | string;
  ownerId: PopulatedOwnerRef | string;
  date: string; // YYYY-MM-DD
  slotStart?: string | null;
  slotEnd?: string | null;
  note?: string | null;
  isOnline: boolean;
  derivedStatus: AppointmentStatus;
  checkedInAt?: string | null;
  /** When the order became Done (BE 30/11); null for orders finished before */
  endedAt?: string | null;
  cancelReason?: string | null;
  cancelledAt?: string | null;
  cancelledBy?:
    | string
    | { _id: string; fullName?: string; role?: string }
    | null;
  createdAt: string;
  updatedAt: string;
  __v?: number;
}

export interface ListStaffAppointmentsParams {
  status?: AppointmentStatus;
  isOnline?: boolean;
  ownerId?: string;
  petId?: string;
  code?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface ListStaffAppointmentsResponse {
  data: StaffAppointment[];
  pagination: AppointmentPagination;
}

export interface ReceptionCageSelection {
  cageId?: string;
  requiresIsolation?: boolean;
}

/** One service and the vet or groomer it goes to at check-in */
export interface CheckInServiceAssignment {
  appointmentServiceId: string;
  assignedStaffId: string;
}

export interface CheckInAppointmentPayload extends ReceptionCageSelection {
  /** Replaces the appointment order note when supplied. */
  note?: string;
  serviceAssignments?: CheckInServiceAssignment[];
}

export interface CheckInAppointmentResponse {
  message: string;
  data: StaffAppointment & { cageAssignment?: CageAssignment | null };
}

/**
 * PATCH /appointment-orders/:id/reschedule (Receptionist, Booked orders, BE
 * 30/11). The body replaces the whole time of the order; the BE moves every
 * Booked service to the same window and re-picks the reserved cage on a new day.
 */
export interface RescheduleAppointmentPayload {
  date: string; // YYYY-MM-DD
  slotStart: string; // HH:mm
  slotEnd: string; // HH:mm
}

export interface RescheduleAppointmentResponse {
  message: string;
  /** Pet and owner come back as ids; cage and services are filled in */
  data: StaffAppointment;
}

export interface CancelAppointmentPayload {
  reason: string;
}

export interface CancelAppointmentResponse {
  message: string;
  data: OnlineAppointment | StaffAppointment;
}
