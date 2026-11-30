import type { ClinicalStaffRole } from '@/types';
import type { Room } from '../RoomService';

export type SubtaskStatus = 'Pending' | 'InProgress' | 'Completed';
type Ref<T> = string | ({ _id: string } & T) | null;
type StaffRef = Ref<{
  fullName?: string;
  code?: string;
  role?: ClinicalStaffRole;
}>;

export type SubtaskRoom = Pick<
  Room,
  '_id' | 'code' | 'name' | 'allowedRole' | 'createdAt' | 'serviceIds'
>;

export interface SubtaskRequest {
  _id: string;
  code?: string;
  roomId?: Ref<Pick<SubtaskRoom, 'code' | 'name' | 'allowedRole'>>;
  appointmentServiceId: Ref<{
    orderId: Ref<{
      code?: string;
      date?: string;
      note?: string;
      petId?: Ref<{ name?: string }>;
    }>;
    serviceId?: Ref<{ name?: string }>;
  }>;
  assignedStaffId: StaffRef;
  requestedById: StaffRef;
  /** Dịch vụ trong danh mục (nếu có); BE tính phí sub-task theo dịch vụ này */
  serviceId?: Ref<{ code?: string; name?: string; category?: string }>;
  taskType: string;
  instructions?: string;
  status: SubtaskStatus;
  resultText?: string;
  resultImageUrl?: string;
  createdAt?: string;
  claimedAt?: string | null;
  completedAt?: string | null;
}

export interface CreateSubtask {
  appointmentServiceId: string;
  roomId?: string;
  taskType: string;
  instructions?: string;
  /** Dịch vụ trong danh mục để tính phí và định tuyến phiếu. */
  serviceId?: string;
}

export interface SubtaskResult {
  resultText?: string;
  resultImage?: File;
}
