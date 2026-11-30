import api from './01_axios';
import type { Service } from './ServiceService/types';
import type { ClinicalStaffRole, StaffMember } from '../types/api/staff.api';

export { displayRoomName, hasDefaultRoomName } from './roomNames';

export type RoomRole = ClinicalStaffRole;
export type RoomStatus = 'Active' | 'Inactive';

type RoomStaff = Pick<
  StaffMember,
  '_id' | 'code' | 'fullName' | 'role' | 'status'
>;
type RoomCatalogueService = Pick<
  Service,
  '_id' | 'code' | 'name' | 'category' | 'requiredRole' | 'status'
>;

export interface RoomWrite {
  name: string;
  allowedRole: RoomRole | null;
  staffIds: string[];
  serviceIds: string[];
}

export interface Room {
  _id: string;
  code: string;
  name: string;
  allowedRole: RoomRole | null;
  staffIds: (RoomStaff | string)[];
  serviceIds: (RoomCatalogueService | string)[];
  status: RoomStatus;
  createdAt?: string;
}

type RoomFilters = {
  status?: RoomStatus;
  allowedRole?: RoomRole;
  staffId?: string;
  serviceId?: string;
  search?: string;
};

export const roomRoleLabels: Record<RoomRole, string> = {
  Groomer: 'Nhân viên Spa',
  Veterinarian: 'Bác sĩ thú y',
};

export const roomRefId = (ref: string | { _id: string }) =>
  typeof ref === 'string' ? ref : ref._id;

const roomPath = (id: string) => '/rooms/' + encodeURIComponent(id);

const RoomService = {
  list: (
    params?: RoomFilters,
    signal?: AbortSignal
  ): Promise<{ data: Room[] }> => api.get('/rooms', { params, signal }),
  get: (id: string, signal?: AbortSignal): Promise<{ data: Room }> =>
    api.get(roomPath(id), { signal }),
  create: (values: RoomWrite): Promise<{ data: Room }> =>
    api.post('/rooms', values),
  update: (id: string, values: Partial<RoomWrite>): Promise<{ data: Room }> =>
    api.patch(roomPath(id), values),
  setStatus: (id: string, status: RoomStatus): Promise<{ data: Room }> =>
    api.patch(roomPath(id) + '/status', { status }),
};

export default RoomService;
