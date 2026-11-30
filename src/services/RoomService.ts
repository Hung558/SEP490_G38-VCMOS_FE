import api from './01_axios';

export type RoomType = 'Grooming' | 'Paraclinical';
export type RoomRole = 'Groomer' | 'Veterinarian';
export type RoomStatus = 'Active' | 'Inactive';

interface RoomFields {
  name: string;
  roomType: RoomType;
  allowedRole: RoomRole;
}

export interface Room extends RoomFields {
  _id: string;
  code: string;
  status: RoomStatus;
}

export const roomTypeLabels: Record<RoomType, string> = {
  Grooming: 'Phòng Spa',
  Paraclinical: 'Phòng Cận lâm sàng',
};

export const roomRoleLabels: Record<RoomRole, string> = {
  Groomer: 'Nhân viên Spa',
  Veterinarian: 'Bác sĩ thú y',
};

export const displayRoomName = (name: string): string =>
  name === 'Grooming Room'
    ? roomTypeLabels.Grooming
    : name === 'Paraclinical Room'
      ? roomTypeLabels.Paraclinical
      : name;

const roomPath = (id: string) => '/rooms/' + encodeURIComponent(id);

const RoomService = {
  list: (
    params?: Partial<Pick<Room, 'roomType' | 'allowedRole' | 'status'>>,
    signal?: AbortSignal
  ): Promise<{ data: Room[] }> => api.get('/rooms', { params, signal }),
  create: (values: RoomFields): Promise<{ data: Room }> =>
    api.post('/rooms', values),
  update: (id: string, values: RoomFields): Promise<{ data: Room }> =>
    api.patch(roomPath(id), values),
  setStatus: (id: string, status: RoomStatus): Promise<{ data: Room }> =>
    api.patch(roomPath(id) + '/status', { status }),
};

export default RoomService;
