import { useEffect, useRef, useState } from 'react';
import PetService from '@/services/PetService';
import { isValidMongoObjectId } from '@/services/AppointmentServiceService';
import type { StaffAppointment } from '@/types';

const PET_LOOKUP_BATCH_SIZE = 4;
const EMPTY_APPOINTMENTS: readonly StaffAppointment[] = [];

type AppointmentPet = StaffAppointment['petId'] | null | undefined;

const getPetId = (pet: AppointmentPet) =>
  (typeof pet === 'string' ? pet : pet?._id)?.trim() ?? '';

const getInlinePetCode = (pet: AppointmentPet) =>
  typeof pet === 'object' ? pet?.code?.trim() : undefined;

export const getReceptionPetCode = (
  pet: AppointmentPet,
  codes: ReadonlyMap<string, string>
) => getInlinePetCode(pet) || codes.get(getPetId(pet));

export const useAppointmentPetCodes = (
  appointments: readonly StaffAppointment[],
  selectedAppointment: StaffAppointment | null,
  listVisible: boolean
) => {
  const cache = useRef(new Map<string, string>());
  const [codes, setCodes] = useState<ReadonlyMap<string, string>>(
    () => new Map()
  );
  const visibleAppointments = listVisible ? appointments : EMPTY_APPOINTMENTS;
  const selectedPet = selectedAppointment?.petId;
  const lookupIds = new Set<string>();
  for (const pet of [
    selectedPet,
    ...visibleAppointments.map(order => order.petId),
  ]) {
    const id = getPetId(pet);
    if (isValidMongoObjectId(id) && !getInlinePetCode(pet)) {
      lookupIds.add(id);
    }
  }
  // Opening a detail already on this page should not restart its lookup.
  const lookupKey = [...lookupIds].sort().join(',');

  useEffect(() => {
    if (!lookupKey) return;
    const controller = new AbortController();
    const { signal } = controller;
    const ids = lookupKey.split(',').filter(id => !cache.current.has(id));
    const loadCodes = async () => {
      for (
        let offset = 0;
        offset < ids.length && !signal.aborted;
        offset += PET_LOOKUP_BATCH_SIZE
      ) {
        const batch = ids.slice(offset, offset + PET_LOOKUP_BATCH_SIZE);
        const results = await Promise.allSettled(
          batch.map(id => PetService.getPetById(id, { signal }))
        );
        if (signal.aborted) return;

        let changed = false;
        results.forEach((result, index) => {
          if (result.status !== 'fulfilled') return;
          const code = result.value.pet?.code?.trim();
          if (code) {
            cache.current.set(batch[index], code);
            changed = true;
          }
        });
        if (changed) setCodes(new Map(cache.current));
      }
    };
    void loadCodes();
    return () => controller.abort();
  }, [lookupKey, visibleAppointments]);

  return codes;
};
