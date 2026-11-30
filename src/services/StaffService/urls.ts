export const apiStaffList = '/users/staff';
export const apiStaffQueue = (staffId: string) =>
  `${apiStaffList}/${encodeURIComponent(staffId)}/queue`;
