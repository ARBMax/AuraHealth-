import { AmbulanceDispatch } from '../types/aura';

// Storage key version 2 - ensures any old dummy data in user's browser is completely cleared out
const STORAGE_KEY = 'aura_user_ambulance_dispatches_v2';

export const loadAmbulanceDispatches = (): AmbulanceDispatch[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('Failed to load ambulance dispatches from localStorage', err);
  }
  // Zero dummy data by default
  return [];
};

export const saveAmbulanceDispatches = (dispatches: AmbulanceDispatch[]) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dispatches));
    window.dispatchEvent(new Event('aura_ambulance_sync'));
  } catch (err) {
    console.error('Failed to save ambulance dispatches', err);
  }
};

export const fetchRemoteAmbulances = async (): Promise<AmbulanceDispatch[] | null> => {
  try {
    const res = await fetch('/api/ambulances', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.dispatches) ? data.dispatches : null;
  } catch {
    return null;
  }
};

export const postRemoteAmbulance = async (dispatch: AmbulanceDispatch): Promise<void> => {
  try {
    await fetch('/api/ambulances', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dispatch),
    });
  } catch {
    // Fallback to localStorage only when API is unavailable
  }
};

export const patchRemoteAmbulance = async (
  id: string,
  updates: Partial<Pick<AmbulanceDispatch, 'status' | 'acknowledgedByED'>>
): Promise<void> => {
  try {
    await fetch('/api/ambulances', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...updates }),
    });
  } catch {
    // Ignore if offline/local-only
  }
};

export const deleteRemoteAmbulance = async (id?: string, all = false): Promise<void> => {
  try {
    const url = all ? '/api/ambulances?all=true' : `/api/ambulances?id=${encodeURIComponent(id || '')}`;
    await fetch(url, { method: 'DELETE' });
  } catch {
    // Ignore if offline/local-only
  }
};
