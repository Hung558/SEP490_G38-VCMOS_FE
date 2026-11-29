import type {
  AppointmentStatus,
  OnlineAppointment,
  RecordedReceptionIntake,
} from './appointment.api';

export type AppointmentServiceStatus =
  | 'Booked'
  | 'Waiting'
  | 'InProgress'
  | 'Done'
  | 'Cancelled'
  | 'Overdue';

export interface PopulatedServiceRef {
  _id: string;
  name: string;
  code?: string;
  category?: string;
  defaultDuration?: number;
  basePrice?: number;
  description?: string;
  status?: string;
}

export interface PopulatedStaffRef {
  _id: string;
  fullName: string;
  // The staff endpoints (list by order, assign-staff) also populate these
  code?: string;
  role?: string;
  status?: string;
}

export type ServiceRef = string | PopulatedServiceRef;
export type StaffRef = string | PopulatedStaffRef | null;

export interface GroomingNoteText {
  beforeNote?: string;
  afterNote?: string;
  recommendations?: string;
}

export interface GroomingNote extends GroomingNoteText {
  beforePhotoUrl?: string;
  afterPhotoUrl?: string;
  createdAt?: string;
}

export interface GroomingNoteDraft extends GroomingNoteText {
  beforePhoto?: File;
  afterPhoto?: File;
}

export interface OnlineAppointmentService {
  _id: string;
  orderId: string;
  serviceId: ServiceRef;
  sequenceNo: number;
  scheduledStart?: string | null;
  scheduledEnd?: string | null;
  preferredStaffId?: StaffRef;
  assignedStaffId?: StaffRef;
  status: AppointmentServiceStatus;
  isEmergency: boolean;
  queueNo?: number | null;
  enqueueAt?: string | null;
  dequeueAt?: string | null;
  cancelReason?: string | null;
  cancelledAt?: string | null;
  cancelledBy?:
    | string
    | { _id: string; fullName?: string; role?: string }
    | null;
  groomingNote?: GroomingNote | null;
  createdAt: string;
  updatedAt: string;
  __v?: number;
}

export interface CreateOnlineAppointmentServicePayload {
  orderId: string;
  serviceId: string;
  sequenceNo?: number;
  isEmergency?: boolean;
}

export interface CreateOnlineAppointmentServiceResponse {
  message: string;
  data: OnlineAppointmentService;
}

export interface CreateOnlineBookingServiceItem {
  serviceId: string;
  sequenceNo?: number;
  isEmergency?: boolean;
}

export interface CreateCombinedOnlineBookingPayload {
  petId: string;
  date: string; // YYYY-MM-DD
  slotStart?: string; // HH:mm
  note?: string;
  services: CreateOnlineBookingServiceItem[];
}

export interface CreateCombinedOnlineBookingResponse {
  message: string;
  data: {
    appointment: OnlineAppointment;
    services: OnlineAppointmentService[];
  };
}

/** GET /api/appointment-services?orderId= (Receptionist, Admin), sorted by sequenceNo */
export interface ListOrderServicesResponse {
  message: string;
  data: OnlineAppointmentService[];
}

/**
 * POST /api/appointment-services (Receptionist, 28/11): add a service to an
 * order whose pet is at the clinic (CheckedIn, InProgress, WaitOwner, no invoice)
 */
export interface AddOrderServicePayload {
  orderId: string;
  serviceId: string;
  isEmergency?: boolean;
}

export interface AddOrderServiceResponse {
  message: string;
  data: {
    /** Booked, no staff yet: assign-staff puts it in the staff member's queue */
    appointmentService: OnlineAppointmentService;
    /** The order status after the call: a WaitOwner order is InProgress again */
    orderStatus: AppointmentStatus;
  };
}

/** PATCH /api/appointment-services/:id/assign-staff (Receptionist) */
export interface AssignStaffResponse {
  message: string;
  data: OnlineAppointmentService;
}

/** The whole appointment order, populated in my-queue; its petId and ownerId are not */
export interface QueueOrderRef {
  _id: string;
  code: string;
  petId: string;
  ownerId: string;
  date: string; // YYYY-MM-DD
  slotStart?: string | null;
  slotEnd?: string | null;
  note?: string | null;
  intake?: RecordedReceptionIntake | null;
  isOnline: boolean;
  derivedStatus: string;
  checkedInAt?: string | null;
  cancelReason?: string | null;
  cancelledAt?: string | null;
}

export interface MyQueueItem extends Omit<OnlineAppointmentService, 'orderId'> {
  orderId: QueueOrderRef | string;
}

/** GET /api/appointment-services/my-queue (Veterinarian, Groomer): emergencies first */
export interface ListMyQueueResponse {
  message: string;
  data: MyQueueItem[];
}

export interface UpdateGroomingServiceResponse {
  message: string;
  data: OnlineAppointmentService;
}

export interface GroomingNoteService extends MyQueueItem {
  groomingNote: GroomingNote;
}

export interface GroomingNoteResponse {
  message: string;
  data: GroomingNoteService;
}

export interface ListMyGroomingNotesResponse {
  message: string;
  data: GroomingNoteService[];
}

export interface CancelAppointmentServicePayload {
  reason: string;
}

export interface CancelAppointmentServiceResponse {
  message: string;
  data: OnlineAppointmentService;
}
