import type { ClinicalStaffRole } from '../types/api/staff.api';

const defaultRooms = {
  Groomer: { name: 'Grooming Room', label: 'Phòng Spa' },
  Veterinarian: { name: 'Paraclinical Room', label: 'Phòng Cận lâm sàng' },
};

export const hasDefaultRoomName = (name: string, role: ClinicalStaffRole) =>
  name.toLowerCase() === defaultRooms[role].name.toLowerCase();

export const displayRoomName = (name: string): string =>
  Object.values(defaultRooms).find(
    room => room.name.toLowerCase() === name.toLowerCase()
  )?.label ?? name;
