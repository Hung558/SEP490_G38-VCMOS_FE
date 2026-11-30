export type CageSize = 'S' | 'M' | 'L' | 'XL';
export type CageStatus = 'Available' | 'Occupied';
export type CageQueryStatus = CageStatus | 'Deleted';
/** InpatientWard = khu nội trú; Holding = khu chuồng chờ */
export type CageZone = 'Holding' | 'InpatientWard';

export interface Cage {
  _id: string;
  label: string;
  size: CageSize;
  /** Overrides the size limit of BR-11 when set */
  maxWeightKg?: number | null;
  /** Missing on cages created before the field existed: the BE treats them as neither zone */
  zone?: CageZone;
  gridRow?: number;
  gridCol?: number;
  isIsolated: boolean;
  status: CageStatus;
  deletedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  __v?: number;
}

export interface CageLayoutCage extends Cage {
  activeAssignment: {
    assignmentId: string | null;
    inpatientRecordId?: string;
    orderId: string | null;
    orderCode: string | null;
    assignedAt: string | null;
    pet: { _id: string; name: string } | null;
  } | null;
}

export interface CageGrid {
  maxRow: number;
  maxCol: number;
  cages: CageLayoutCage[];
}

export type CageGridZone = 'holding' | 'inpatient';
export type CageSubGrid = 'normal' | 'isolated';

export interface CageLayout {
  totalCages: number;
  zones: Record<CageGridZone, CageGrid & Record<CageSubGrid, CageGrid>>;
  cages: CageLayoutCage[];
}

export interface CagePosition {
  zone: CageZone;
  gridRow: number;
  gridCol: number;
  isIsolated: boolean;
}

export type CageSort =
  | 'label'
  | '-label'
  | 'size'
  | '-size'
  | 'status'
  | '-status'
  | 'createdAt'
  | '-createdAt'
  | 'updatedAt'
  | '-updatedAt';

export interface CageListParams {
  status?: CageQueryStatus;
  size?: CageSize;
  isIsolated?: boolean;
  page?: number;
  limit?: number;
  sort?: CageSort;
}

export interface CageListData {
  items: Cage[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CageCreatePayload extends CagePosition {
  label: string;
  size: CageSize;
  maxWeightKg?: number | null;
  status?: CageStatus;
}

export interface CageUpdatePayload extends Partial<CagePosition> {
  label?: string;
  size?: CageSize;
  maxWeightKg?: number | null;
  status?: CageStatus;
}

export type CageFormValues = CageUpdatePayload;

export type CageFieldErrors = Record<string, string>;
