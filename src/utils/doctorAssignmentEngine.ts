import { Doctor } from '../types/aura';
import { initialDoctors } from '../data/mockDoctorData';
import { loadLiveBeds, saveLiveBeds } from './resourceStore';

export type AssignmentMode = 'manual' | 'assist' | 'autopilot';

export type AssignmentStatus = 'AUTO-ASSIGNED' | 'PENDING REVIEW' | 'CONFLICT';

export interface AssignmentAuditEntry {
  id: string;
  time: string;
  doctorId: string;
  doctorName: string;
  specialty: string;
  caseLabel: string;
  urgency: 'Critical' | 'Urgent' | 'Routine';
  trigger: 'Manual' | 'Auto' | 'Assist';
  status: AssignmentStatus;
  rationale: string;
  undone?: boolean;
}

export interface ScoredDoctorCandidate {
  doctor: Doctor;
  score: number;
  currentLoad: number;
  maxLoad: number;
  available: boolean;
  rationale: string;
}

const MODE_KEY = 'aura_assignment_mode_v1';
const AUDIT_KEY = 'aura_assignment_audit_v2';
const DOCTORS_STATE_KEY = 'aura_doctors_live_v2';

export const getAssignmentMode = (): AssignmentMode => {
  try {
    const val = localStorage.getItem(MODE_KEY);
    if (val === 'manual' || val === 'assist' || val === 'autopilot') return val;
  } catch {
    // ignore
  }
  return 'autopilot';
};

export const setAssignmentMode = (mode: AssignmentMode) => {
  try {
    localStorage.setItem(MODE_KEY, mode);
    window.dispatchEvent(new Event('aura_assignment_mode'));
  } catch {
    // ignore
  }
};

export const loadLiveDoctors = (): Doctor[] => {
  const freshBase = initialDoctors.map((d) => ({ ...d, currentPatientIds: [...d.currentPatientIds] }));
  try {
    const raw = localStorage.getItem(DOCTORS_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        // Always keep canonical metadata (name, badgeNumber, specialty, location) from initialDoctors
        // while preserving live runtime status & assigned patient loads.
        return freshBase.map((base) => {
          const saved = parsed.find((d: Doctor) => d.id === base.id);
          if (!saved) return base;
          const savedIds = Array.isArray(saved.currentPatientIds)
            ? saved.currentPatientIds
            : base.currentPatientIds;
          // Self-heal stuck 'Assigned / In Bay' status when doctor still has capacity
          const healedStatus =
            saved.status === 'Assigned / In Bay' && savedIds.length < base.maxPatientLoad
              ? 'Available'
              : (saved.status ?? base.status);
          return {
            ...base,
            status: healedStatus,
            currentPatientIds: savedIds,
            assignedInboundUnitId: saved.assignedInboundUnitId ?? base.assignedInboundUnitId,
          };
        });
      }
    }
  } catch {
    // ignore
  }
  return freshBase;
};

export const saveLiveDoctors = (doctors: Doctor[]) => {
  try {
    localStorage.setItem(DOCTORS_STATE_KEY, JSON.stringify(doctors));
    window.dispatchEvent(new Event('aura_doctors_update'));
  } catch {
    // ignore
  }
};

export const loadAssignmentAudit = (): AssignmentAuditEntry[] => {
  try {
    const raw = localStorage.getItem(AUDIT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [
    {
      id: 'aud-init-1',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      doctorId: 'DOC-01',
      doctorName: 'Dr. Alex Vance',
      specialty: 'Internal Medicine',
      caseLabel: 'General Ward Standby',
      urgency: 'Urgent',
      trigger: 'Auto',
      status: 'AUTO-ASSIGNED',
      rationale: 'Best Internal Medicine match (Badge #800) with 0/4 load on duty.',
    },
  ];
};

const saveAssignmentAudit = (entries: AssignmentAuditEntry[]) => {
  try {
    localStorage.setItem(AUDIT_KEY, JSON.stringify(entries.slice(0, 20)));
    window.dispatchEvent(new Event('aura_audit_update'));
  } catch {
    // ignore
  }
};

export const inferSpecialtyFromText = (text: string): string | null => {
  const lower = text.toLowerCase();
  if (lower.includes('cardiac') || lower.includes('stemi') || lower.includes('heart') || lower.includes('chest')) {
    return 'Cardiology';
  }
  if (lower.includes('internal') || lower.includes('general') || lower.includes('fever') || lower.includes('ward')) {
    return 'Internal Medicine';
  }
  if (lower.includes('trauma') || lower.includes('collision') || lower.includes('bleed') || lower.includes('mvc')) {
    return 'Trauma Surgery';
  }
  if (lower.includes('neuro') || lower.includes('stroke') || lower.includes('head') || lower.includes('brain')) {
    return 'Neurosurgery';
  }
  if (lower.includes('respiratory') || lower.includes('isolation') || lower.includes('airborne') || lower.includes('lung') || lower.includes('pediatric')) {
    return 'Pulmonology / Infection Control';
  }
  if (lower.includes('blast') || lower.includes('leukemia') || lower.includes('blood') || lower.includes('heme')) {
    return 'Hematology / Oncology';
  }
  if (lower.includes('icu') || lower.includes('critical') || lower.includes('sepsis')) {
    return 'Critical Care Medicine';
  }
  if (lower.includes('er') || lower.includes('emergency') || lower.includes('walk-in')) {
    return 'Emergency Medicine';
  }
  return null;
};

export const inferUrgencyFromText = (text: string): 'Critical' | 'Urgent' | 'Routine' => {
  const lower = text.toLowerCase();
  if (lower.includes('critical') || lower.includes('code 3') || lower.includes('stemi') || lower.includes('trauma') || lower.includes('stroke')) {
    return 'Critical';
  }
  if (lower.includes('urgent') || lower.includes('er') || lower.includes('cardiac') || lower.includes('room')) {
    return 'Urgent';
  }
  return 'Routine';
};

/**
 * Scores all doctors by specialty match, shift availability, active load, and urgency.
 */
export const rankDoctorsForCase = (
  caseText: string,
  doctors: Doctor[] = loadLiveDoctors()
): ScoredDoctorCandidate[] => {
  const targetSpecialty = inferSpecialtyFromText(caseText);
  const urgency = inferUrgencyFromText(caseText);

  const scored = doctors.map((doc) => {
    let score = 0;
    const currentLoad = doc.currentPatientIds.length;
    const maxLoad = doc.maxPatientLoad;
    const hasCapacity = currentLoad < maxLoad;
    const isAvailable =
      (doc.status === 'Available' || doc.status === 'Assigned / In Bay') && hasCapacity;

    // 1. Specialty match (highest weight)
    const specialtyMatch = targetSpecialty ? doc.specialty === targetSpecialty : false;
    if (specialtyMatch) score += 50;
    else if (!targetSpecialty && doc.specialty === 'Emergency Medicine') score += 25;

    // 2. Availability / shift status
    if (doc.status === 'Available') score += 30;
    else if (doc.status === 'Assigned / In Bay') score += 12;
    else score -= 40; // In Procedure / OR

    // 3. Active patient load balancing
    const loadRatio = currentLoad / Math.max(1, maxLoad);
    score += Math.round((1 - loadRatio) * 20);
    if (!hasCapacity) score -= 35;

    // 4. Urgency alignment
    if (urgency === 'Critical' && doc.experienceLevel === 'Attending Physician') score += 8;

    const shortSpec = doc.specialty.split('/')[0].trim();
    const rationale = specialtyMatch
      ? `Best ${shortSpec} match with ${currentLoad}/${maxLoad} load (${doc.status.toLowerCase()}).`
      : `${shortSpec} lead available at ${currentLoad}/${maxLoad} load.`;

    return {
      doctor: doc,
      score,
      currentLoad,
      maxLoad,
      available: isAvailable,
      rationale,
    };
  });

  return scored.sort((a, b) => b.score - a.score);
};

export const executeDoctorAssignment = (params: {
  doctorId: string;
  caseLabel: string;
  urgency?: 'Critical' | 'Urgent' | 'Routine';
  trigger: 'Manual' | 'Auto' | 'Assist';
  status?: AssignmentStatus;
  rationale: string;
}): AssignmentAuditEntry => {
  const doctors = loadLiveDoctors();
  const target = doctors.find((d) => d.id === params.doctorId) || doctors[0];
  const caseToken = `CASE-${Date.now().toString().slice(-4)}`;

  const updatedDoctors = doctors.map((d) => {
    if (d.id !== target.id) return d;
    const nextIds = [...d.currentPatientIds, caseToken];
    return {
      ...d,
      currentPatientIds: nextIds,
      status: nextIds.length >= d.maxPatientLoad ? ('Assigned / In Bay' as const) : d.status,
    };
  });
  saveLiveDoctors(updatedDoctors);

  const entry: AssignmentAuditEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    doctorId: target.id,
    doctorName: target.name,
    specialty: target.specialty,
    caseLabel: params.caseLabel,
    urgency: params.urgency || 'Urgent',
    trigger: params.trigger,
    status: params.status || (params.trigger === 'Auto' ? 'AUTO-ASSIGNED' : 'PENDING REVIEW'),
    rationale: params.rationale,
  };

  const currentAudit = loadAssignmentAudit();
  saveAssignmentAudit([entry, ...currentAudit]);

  // Reflect the assigned doctor's name directly on the matching bed (if caseLabel mentions a bed ID)
  try {
    const beds = loadLiveBeds();
    const upperLabel = params.caseLabel.toUpperCase();
    let bedMatched = false;
    const updatedBeds = beds.map((b) => {
      if (upperLabel.includes(b.id.toUpperCase())) {
        bedMatched = true;
        const basePatient = b.patientName && !b.patientName.includes(target.name)
          ? b.patientName
          : params.caseLabel;
        return {
          ...b,
          status: 'Occupied' as const,
          patientName: basePatient.includes(target.name) ? basePatient : `${basePatient} · ${target.name}`,
          patientId: b.patientId || caseToken,
        };
      }
      return b;
    });
    if (bedMatched) saveLiveBeds(updatedBeds);
  } catch {
    // ignore bed sync errors
  }

  // Sync to /api/doctor-assignments for AuraHealth-doctor app (Badge #800 / #801)
  const badgeToSync =
    target.badgeNumber || (target.id === 'DOC-01' ? '800' : target.id === 'DOC-02' ? '801' : '');
  if (badgeToSync) {
    void fetch('/api/doctor-assignments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: entry.id,
        badgeNumber: badgeToSync,
        doctorId: target.id,
        doctorName: target.name,
        specialty: target.specialty,
        patientId: caseToken,
        caseLabel: entry.caseLabel,
        urgency: entry.urgency,
        rationale: entry.rationale,
      }),
    }).catch((err) => console.error('Failed to sync assignment to /api/doctor-assignments:', err));
  }

  return entry;
};

export const undoAssignment = (auditId: string): AssignmentAuditEntry | null => {
  const audit = loadAssignmentAudit();
  const targetEntry = audit.find((a) => a.id === auditId);
  if (!targetEntry || targetEntry.undone) return null;

  const doctors = loadLiveDoctors();
  const updatedDoctors = doctors.map((d) => {
    if (d.id !== targetEntry.doctorId) return d;
    const nextIds = d.currentPatientIds.slice(0, -1);
    return {
      ...d,
      currentPatientIds: nextIds,
      status: nextIds.length < d.maxPatientLoad && d.status === 'Assigned / In Bay' ? ('Available' as const) : d.status,
    };
  });
  saveLiveDoctors(updatedDoctors);

  const updatedAudit = audit.map((a) => (a.id === auditId ? { ...a, undone: true } : a));
  saveAssignmentAudit(updatedAudit);

  void fetch(`/api/doctor-assignments?id=${encodeURIComponent(auditId)}`, {
    method: 'DELETE',
  }).catch(() => {});

  return targetEntry;
};
