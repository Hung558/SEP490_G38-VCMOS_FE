import AppointmentServiceService from '@/services/AppointmentServiceService';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import CageService, {
  extractApiError as extractCageError,
  type Cage,
  type CageLayout,
} from '@/services/CageService';
import CageAssignmentService from '@/services/CageAssignmentService';
import AppointmentOrderService, {
  extractApiError,
  getAppointmentOwnerPhone,
  getAppointmentPetName,
} from '@/services/AppointmentOrderService';
import PetService from '@/services/PetService';
import type { CageAssignment, StaffAppointment } from '@/types';
import {
  CAGE_BOARD_REFRESH_MS,
  cageOrdersFromMyQueue,
  CAGE_HOLDING_ORDER_STATUSES,
  getAssignmentOrder,
  getOrderPetId,
  indexOpenAssignmentsByCage,
  pickOrdersWithoutCage,
} from './cageBoardHelpers';

/** What a cage card shows about the pet inside (fetched once per order) */
export interface CageOccupant {
  petName?: string;
  petCode?: string;
  photoUrl?: string | null;
  weight?: number | null;
  ownerName?: string;
  ownerPhone?: string;
}

interface UseCageBoardOptions {
  /** Board view is on screen; polling stops otherwise */
  active: boolean;
  /** Clinic staff can read cage assignments (Admin gets 403) */
  canSeeAssignments: boolean;
  canReadOwner: boolean;
  /** Receptionist can look orders up (owner phone) and assign/move/release */
  isReceptionist: boolean;
  isVeterinarian: boolean;
  canAssign: boolean;
}

export const useCageBoard = ({
  active,
  canSeeAssignments,
  canReadOwner,
  isReceptionist,
  isVeterinarian,
  canAssign,
}: UseCageBoardOptions) => {
  const [layout, setLayout] = useState<CageLayout | null>(null);
  const [assignments, setAssignments] = useState<CageAssignment[]>([]);
  const [occupants, setOccupants] = useState<Map<string, CageOccupant>>(
    () => new Map()
  );
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [mutating, setMutating] = useState(false);

  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const occupantRequestedRef = useRef(new Set<string>());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Reuse loaded pet and owner details across layout polls.
  const loadOccupant = useCallback(
    async (key: string, petId?: string, orderCode?: string) => {
      if (occupantRequestedRef.current.has(key)) return;
      occupantRequestedRef.current.add(key);
      const occupant: CageOccupant = {};
      const [petResult, orderResult] = await Promise.allSettled([
        petId ? PetService.getPetById(petId) : Promise.resolve(undefined),
        canReadOwner && orderCode
          ? AppointmentOrderService.listStaffAppointments({
              code: orderCode,
              page: 1,
              limit: 1,
            })
          : Promise.resolve(undefined),
      ]);
      if (petResult.status === 'fulfilled' && petResult.value?.pet) {
        const pet = petResult.value.pet;
        occupant.petName = pet.name;
        occupant.petCode = pet.code;
        occupant.photoUrl = pet.photoUrl;
        occupant.weight = pet.weight;
      }
      if (orderResult.status === 'fulfilled' && orderResult.value) {
        const full = orderResult.value.data?.find(o => o._id === key);
        if (full) {
          occupant.petName =
            occupant.petName || getAppointmentPetName(full.petId);
          occupant.ownerName =
            typeof full.ownerId === 'object'
              ? full.ownerId?.fullName
              : undefined;
          const phone = getAppointmentOwnerPhone(full.ownerId);
          occupant.ownerPhone = phone !== '-' ? phone : undefined;
        }
      }
      if (!mountedRef.current) return;
      if (
        petResult.status === 'rejected' ||
        orderResult.status === 'rejected'
      ) {
        occupantRequestedRef.current.delete(key);
      }
      setOccupants(prev => {
        const previous = prev.get(key);
        return new Map(prev).set(key, {
          petName: occupant.petName ?? previous?.petName,
          petCode: occupant.petCode ?? previous?.petCode,
          photoUrl: occupant.photoUrl ?? previous?.photoUrl,
          weight: occupant.weight ?? previous?.weight,
          ownerName: occupant.ownerName ?? previous?.ownerName,
          ownerPhone: occupant.ownerPhone ?? previous?.ownerPhone,
        });
      });
    },
    [canReadOwner]
  );

  // A refresh asked for while one is running (e.g. right after a mutation) runs next
  const pendingRef = useRef(false);
  const refreshRef = useRef<() => Promise<void>>(async () => {});

  const refresh = useCallback(async () => {
    if (inFlightRef.current) {
      pendingRef.current = true;
      return;
    }
    inFlightRef.current = true;
    try {
      const [layoutRes, assignmentRes] = await Promise.all([
        CageService.getLayout(),
        canSeeAssignments
          ? CageAssignmentService.listCageAssignments({ active: true })
          : Promise.resolve(undefined),
      ]);
      if (!mountedRef.current) return;
      setLayout(layoutRes.data);
      const open = assignmentRes?.data || [];
      setAssignments(open);
      setError(null);
      setLastUpdated(new Date());
      const openByCage = indexOpenAssignmentsByCage(open);
      for (const cage of layoutRes.data.cages) {
        if (cage.status !== 'Occupied') continue;
        const activeAssignment = cage.activeAssignment;
        const fallback = openByCage.get(cage._id);
        const fallbackOrder = fallback
          ? getAssignmentOrder(fallback)
          : undefined;
        const petId =
          activeAssignment?.pet?._id ?? getOrderPetId(fallbackOrder?.order);
        const key = activeAssignment?.orderId ?? petId ?? fallbackOrder?.id;
        if (key)
          void loadOccupant(
            key,
            petId,
            activeAssignment?.orderCode ?? fallbackOrder?.order?.code
          );
      }
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setError(extractCageError(err).message);
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) setLoaded(true);
      if (pendingRef.current && mountedRef.current) {
        pendingRef.current = false;
        void refreshRef.current();
      }
    }
  }, [canSeeAssignments, loadOccupant]);
  refreshRef.current = refresh;

  // Poll while the board is on screen and the browser tab is visible
  useEffect(() => {
    if (!active) return;
    void refresh();
    const tick = () => {
      if (!document.hidden) void refresh();
    };
    const timer = window.setInterval(tick, CAGE_BOARD_REFRESH_MS);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [active, refresh]);

  const assignmentsByCage = indexOpenAssignmentsByCage(assignments);

  /** Reception sees clinic orders; vet/spa use their token-scoped queue, never the reception-only endpoint. */
  const loadOrdersWithoutCage = useCallback(async () => {
    if (!canAssign) return [];
    const orders = isReceptionist
      ? (
          await Promise.all(
            CAGE_HOLDING_ORDER_STATUSES.map(status =>
              AppointmentOrderService.listStaffAppointments({
                status,
                page: 1,
                limit: 100,
              })
            )
          )
        ).flatMap(result => result.data || [])
      : cageOrdersFromMyQueue(
          (await AppointmentServiceService.listMyQueue()).data || []
        );
    const open = await CageAssignmentService.listCageAssignments({
      active: true,
    });
    const candidates = pickOrdersWithoutCage(orders, open.data || []);
    if (isReceptionist) return candidates;
    const petIds = [
      ...new Set(
        candidates.map(getOrderPetId).filter((id): id is string => Boolean(id))
      ),
    ];
    const pets = new Map(
      await Promise.all(
        petIds.map(async id => {
          try {
            return [id, (await PetService.getPetById(id)).pet] as const;
          } catch {
            return [id, undefined] as const;
          }
        })
      )
    );
    return candidates.map(order => {
      const pet = pets.get(getOrderPetId(order) || '');
      return pet
        ? {
            ...order,
            petId: { _id: pet._id, name: pet.name, weight: pet.weight },
          }
        : order;
    });
  }, [canAssign, isReceptionist]);

  /** Weight of an order's pet for the BR-11 check; undefined when unknown */
  const loadPetWeight = useCallback(
    async (petId?: string): Promise<number | undefined> => {
      if (!petId) return undefined;
      try {
        const res = await PetService.getPetById(petId);
        const weight = res.pet?.weight;
        return typeof weight === 'number' && weight > 0 ? weight : undefined;
      } catch {
        return undefined;
      }
    },
    []
  );

  const runMutation = useCallback(
    async (work: () => Promise<void>) => {
      if (mutating) return false;
      setMutating(true);
      try {
        await work();
        return true;
      } catch (err: unknown) {
        toast.error(extractApiError(err, 'Thao tác chuồng thất bại').message);
        return false;
      } finally {
        setMutating(false);
        void refresh();
      }
    },
    [mutating, refresh]
  );

  const assignPet = (cage: Cage, order: StaffAppointment) =>
    !canAssign
      ? Promise.resolve(false)
      : runMutation(async () => {
          await CageAssignmentService.createCageAssignment({
            cageId: cage._id,
            orderId: order._id,
          });
          toast.success(`Đã xếp ${order.code} vào chuồng ${cage.label}`);
        });

  const canReleaseCage = (cage: Cage) =>
    isReceptionist || (isVeterinarian && cage.zone !== 'InpatientWard');

  const releasePet = (cage: Cage, assignment: CageAssignment) =>
    !canReleaseCage(cage) || assignment.releasedAt != null
      ? Promise.resolve(false)
      : runMutation(async () => {
          await CageAssignmentService.releaseAssignment(assignment._id);
          toast.success(`Đã giải phóng chuồng ${cage.label}`);
        });

  return {
    layout,
    cages: layout?.cages ?? [],
    assignmentsByCage,
    occupants,
    loaded,
    error,
    lastUpdated,
    mutating,
    refresh,
    loadOrdersWithoutCage,
    loadPetWeight,
    assignPet,
    canReleaseCage,
    releasePet,
  };
};
