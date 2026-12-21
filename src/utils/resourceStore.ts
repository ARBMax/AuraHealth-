import { BedUnit, BloodInventoryItem } from '../types/aura';
import { initialBeds, initialBloodInventory } from '../data/mockDiagnosticData';
import { loadAmbulanceDispatches } from './ambulanceStorage';
import { autoOptimizeResourcesWithJarvis } from './jarvisEngine';

const BEDS_KEY = 'aura_live_beds_v2';
const BLOOD_KEY = 'aura_live_blood_v1';
const RESOURCE_EVENT = 'aura_resources_update';

export const loadLiveBeds = (): BedUnit[] => {
  try {
    const raw = localStorage.getItem(BEDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  const { nextBeds } = autoOptimizeResourcesWithJarvis(
    initialBeds,
    initialBloodInventory,
    [],
    loadAmbulanceDispatches()
  );
  return nextBeds;
};

export const saveLiveBeds = (beds: BedUnit[]) => {
  try {
    localStorage.setItem(BEDS_KEY, JSON.stringify(beds));
    window.dispatchEvent(new Event(RESOURCE_EVENT));
  } catch {
    // ignore
  }
};

export const toggleLiveBedStatus = (bedId: string, patientLabel = 'Manual Override'): BedUnit[] => {
  const current = loadLiveBeds();
  const updated = current.map((b) => {
    if (b.id !== bedId) return b;
    const nextOccupied = b.status === 'Available';
    return {
      ...b,
      status: (nextOccupied ? 'Occupied' : 'Available') as BedUnit['status'],
      patientName: nextOccupied ? patientLabel : undefined,
      patientId: nextOccupied ? `PAT-${bedId}` : undefined,
    };
  });
  saveLiveBeds(updated);
  return updated;
};

export const loadLiveBlood = (): BloodInventoryItem[] => {
  try {
    const raw = localStorage.getItem(BLOOD_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  const { nextBlood } = autoOptimizeResourcesWithJarvis(
    initialBeds,
    initialBloodInventory,
    [],
    loadAmbulanceDispatches()
  );
  return nextBlood;
};

export const saveLiveBlood = (blood: BloodInventoryItem[]) => {
  try {
    localStorage.setItem(BLOOD_KEY, JSON.stringify(blood));
    window.dispatchEvent(new Event(RESOURCE_EVENT));
  } catch {
    // ignore
  }
};

export const adjustLiveBloodUnits = (bloodType: string, delta: number): BloodInventoryItem[] => {
  const current = loadLiveBlood();
  const updated = current.map((item) => {
    if (item.bloodType !== bloodType) return item;
    const nextUnits = Math.max(0, item.prbcUnits + delta);
    const status: BloodInventoryItem['status'] =
      nextUnits <= 3 ? 'Critical Shortage' : nextUnits <= 6 ? 'Caution' : 'Adequate';
    return { ...item, prbcUnits: nextUnits, status };
  });
  saveLiveBlood(updated);
  return updated;
};
