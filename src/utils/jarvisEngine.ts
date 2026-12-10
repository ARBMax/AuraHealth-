import { AmbulanceDispatch, BedUnit, BloodInventoryItem, Doctor, PatientRecord, SpecializedEquipment } from '../types/aura';
import { initialDoctors } from '../data/mockDoctorData';
import { patchRemoteAmbulance } from './ambulanceStorage';
import { speakAsAura } from './auraVoice';

export interface JarvisLogEntry {
  id: string;
  time: string;
  category: 'EMS' | 'BEDS' | 'DOCTORS' | 'BLOOD';
  message: string;
}

const AURA_LOG_KEY = 'aura_ai_log_v2';
const AURA_MODE_KEY = 'aura_ai_autonomous_v2';

export const isJarvisAutonomous = (): boolean => {
  try {
    const val = localStorage.getItem(AURA_MODE_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
};

export const setJarvisAutonomous = (enabled: boolean) => {
  try {
    localStorage.setItem(AURA_MODE_KEY, String(enabled));
    window.dispatchEvent(new Event('aura_jarvis_mode'));
  } catch {
    // ignore
  }
};

export const loadJarvisLogs = (): JarvisLogEntry[] => {
  try {
    const raw = localStorage.getItem(AURA_LOG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [
    {
      id: 'init-1',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      category: 'BEDS',
      message: 'AURA balanced ICU & negative-pressure isolation beds automatically.',
    },
    {
      id: 'init-2',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      category: 'DOCTORS',
      message: 'AURA synced specialist roster — trauma, cardiology, and ICU leads ready.',
    },
    {
      id: 'init-3',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      category: 'EMS',
      message: 'AURA EMS corridor active — incoming ambulances auto-mobilize bays.',
    },
  ];
};

export const pushJarvisLog = (category: JarvisLogEntry['category'], message: string, announce = false) => {
  try {
    const current = loadJarvisLogs();
    if (current[0]?.message === message) return;
    const entry: JarvisLogEntry = {
      id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      category,
      message,
    };
    const updated = [entry, ...current].slice(0, 12);
    localStorage.setItem(AURA_LOG_KEY, JSON.stringify(updated));
    window.dispatchEvent(new Event('aura_jarvis_log'));
    if (announce) {
      speakAsAura(message);
    }
  } catch {
    // ignore
  }
};

export const pickBestDoctorForDispatch = (dispatch: AmbulanceDispatch, doctors: Doctor[] = initialDoctors): Doctor => {
  const complaint = `${dispatch.patientSummary.chiefComplaint} ${dispatch.requiredResources.destinationBay}`.toLowerCase();

  if (complaint.includes('cardiac') || complaint.includes('stemi') || complaint.includes('chest') || complaint.includes('cath')) {
    return doctors.find(d => d.specialty === 'Interventional Cardiology') || doctors[0];
  }
  if (complaint.includes('respiratory') || complaint.includes('isolation') || complaint.includes('airborne') || complaint.includes('201')) {
    return doctors.find(d => d.specialty === 'Pulmonology / Infection Control') || doctors[0];
  }
  if (complaint.includes('stroke') || complaint.includes('neuro') || complaint.includes('head')) {
    return doctors.find(d => d.specialty === 'Neurosurgery') || doctors[0];
  }
  if (dispatch.priorityCode.includes('Code 3') || complaint.includes('trauma') || complaint.includes('collision')) {
    return doctors.find(d => d.specialty === 'Trauma Surgery') || doctors[0];
  }
  return doctors.find(d => d.specialty === 'Emergency Medicine') || doctors[0];
};

/**
 * Autonomously acknowledges incoming dispatches, assigns the best receiving doctor,
 * announces the action aloud via AURA voice, and syncs back to /api/ambulances.
 */
export const autoHandleDispatchesWithJarvis = (dispatches: AmbulanceDispatch[]): {
  updated: AmbulanceDispatch[];
  changed: boolean;
} => {
  if (!isJarvisAutonomous()) return { updated: dispatches, changed: false };

  let changed = false;
  const updated = dispatches.map((unit) => {
    const needsDoctor = !unit.requiredResources.assignedDoctorId;
    const needsAck = !unit.acknowledgedByED;

    if (!needsDoctor && !needsAck) return unit;

    changed = true;
    const bestDoc = needsDoctor
      ? pickBestDoctorForDispatch(unit)
      : initialDoctors.find(d => d.id === unit.requiredResources.assignedDoctorId);

    const nextUnit: AmbulanceDispatch = {
      ...unit,
      acknowledgedByED: true,
      requiredResources: {
        ...unit.requiredResources,
        assignedDoctorId: bestDoc?.id ?? unit.requiredResources.assignedDoctorId,
        assignedDoctorName: bestDoc?.name ?? unit.requiredResources.assignedDoctorName,
      },
    };

    if (needsAck) {
      void patchRemoteAmbulance(unit.id, { acknowledgedByED: true });
      const msg = `Incoming ambulance ${unit.callSign}, E T A ${unit.etaMins} minutes for ${unit.patientSummary.chiefComplaint}. I have mobilized ${unit.requiredResources.destinationBay} and assigned ${bestDoc?.name || 'the trauma lead'}.`;
      pushJarvisLog(
        'EMS',
        `Auto-mobilized ${unit.requiredResources.destinationBay} & assigned ${bestDoc?.name || 'Trauma Lead'} for ${unit.callSign} (ETA ${unit.etaMins}m).`
      );
      speakAsAura(msg, { interrupt: true });
    }

    return nextUnit;
  });

  return { updated, changed };
};

/**
 * Autonomously balances beds, equipment staging, and critical blood reserves.
 */
export const autoOptimizeResourcesWithJarvis = (
  beds: BedUnit[],
  blood: BloodInventoryItem[],
  equipment: SpecializedEquipment[],
  inboundFleet: AmbulanceDispatch[]
) => {
  const nextBeds = beds.map((b) => {
    if (b.id === 'ISO-02' && b.status === 'Available') {
      pushJarvisLog('BEDS', 'AURA auto-allocated ISO-02 (HEPA) for airborne isolation lock.');
      return { ...b, status: 'Occupied' as const, patientName: 'AURA Auto-Placed: PAT-105', patientId: 'PAT-105' };
    }
    if (b.id === 'ICU-03' && b.status === 'Available') {
      pushJarvisLog('BEDS', 'AURA auto-allocated ICU-03 for high-acuity hematology monitoring.');
      return { ...b, status: 'Occupied' as const, patientName: 'AURA Auto-Placed: High-Acuity', patientId: 'PAT-AUTO' };
    }
    return b;
  });

  const nextBlood = blood.map((item) => {
    if (item.prbcUnits < item.minThreshold) {
      const replenished = item.prbcUnits + 4;
      pushJarvisLog('BLOOD', `AURA auto-replenished ${item.bloodType} PRBC (+4 units) to clear shortage.`);
      return {
        ...item,
        prbcUnits: replenished,
        status: replenished < item.minThreshold ? ('Critical Shortage' as const) : ('Adequate' as const),
      };
    }
    return item;
  });

  const activeAmb = inboundFleet.find(u => u.status === 'Inbound to Hospital');
  const nextEquipment = equipment.map((eq, idx) => {
    if (activeAmb && idx < 2 && eq.status === 'Available & Staged') {
      return {
        ...eq,
        status: 'Reserved for Inbound EMS' as const,
        assignedToPatientOrBay: `${activeAmb.callSign} (${activeAmb.requiredResources.destinationBay})`,
      };
    }
    return eq;
  });

  return { nextBeds, nextBlood, nextEquipment };
};

/**
 * Autonomously matches unassigned patients to best-fit specialist doctors.
 */
export const autoMatchDoctorsWithJarvis = (
  doctors: Doctor[],
  patients: PatientRecord[]
): { doctors: Doctor[]; patients: PatientRecord[]; matchedCount: number } => {
  let matchedCount = 0;
  const nextDoctors = doctors.map(d => ({ ...d, currentPatientIds: [...d.currentPatientIds] }));

  const nextPatients = patients.map((patient) => {
    if (patient.assignedDoctorId) return patient;

    let candidateDoc = nextDoctors.find((d) => {
      if (d.currentPatientIds.length >= d.maxPatientLoad) return false;
      if (d.status === 'In Procedure / OR') return false;
      const complaint = patient.presentingComplaint.toLowerCase();
      if (complaint.includes('blast') || complaint.includes('leukemia')) return d.specialty === 'Hematology / Oncology';
      if (patient.isolationRequired || complaint.includes('malaria') || complaint.includes('respiratory')) {
        return d.specialty === 'Pulmonology / Infection Control' || d.specialty === 'Emergency Medicine';
      }
      if (patient.triageLevel === 1) {
        return d.specialty === 'Trauma Surgery' || d.specialty === 'Emergency Medicine' || d.specialty === 'Critical Care Medicine';
      }
      return true;
    });

    if (!candidateDoc) {
      candidateDoc = nextDoctors.find(d => d.currentPatientIds.length < d.maxPatientLoad && d.status !== 'In Procedure / OR');
    }

    if (candidateDoc) {
      matchedCount++;
      candidateDoc.currentPatientIds.push(patient.id);
      if (candidateDoc.currentPatientIds.length >= candidateDoc.maxPatientLoad) {
        candidateDoc.status = 'Assigned / In Bay';
      }
      return {
        ...patient,
        assignedDoctorId: candidateDoc.id,
        assignedDoctorName: candidateDoc.name,
      };
    }
    return patient;
  });

  if (matchedCount > 0) {
    pushJarvisLog('DOCTORS', `AURA auto-matched ${matchedCount} patients to best-fit on-duty specialists.`);
  }

  return { doctors: nextDoctors, patients: nextPatients, matchedCount };
};
