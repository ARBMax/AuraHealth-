import { ActiveTab, AmbulanceDispatch } from '../types/aura';
import { initialBeds, initialBloodInventory, initialPatients } from '../data/mockDiagnosticData';
import { initialSpecializedEquipment } from '../data/mockDoctorData';
import { loadAmbulanceDispatches } from './ambulanceStorage';
import { autoOptimizeResourcesWithJarvis, pushJarvisLog } from './jarvisEngine';
import { speakAsAura } from './auraVoice';
import {
  executeDoctorAssignment,
  getAssignmentMode,
  loadAssignmentAudit,
  loadLiveDoctors,
  rankDoctorsForCase,
  undoAssignment,
} from './doctorAssignmentEngine';

export interface AuraInlineAction {
  id: string;
  label: string;
  kind: 'confirm' | 'switch' | 'rationale' | 'undo';
  doctorId?: string;
  doctorName?: string;
  caseLabel?: string;
  rationale?: string;
  auditId?: string;
}

export interface AuraChatMessage {
  id: string;
  sender: 'aura' | 'user' | 'error';
  text: string;
  time: string;
  actions?: AuraInlineAction[];
  awaitingReply?: boolean;
}

export interface AuraAppActions {
  setActiveTab: (tab: ActiveTab) => void;
  setIsDark: (dark: boolean) => void;
}

const CHAT_KEY = 'aura_chat_history_v1';

let lastReferencedDoctorId: string | null = null;
let lastReferencedPatientId: string | null = null;
let lastAuditId: string | null = null;

export const loadAuraChat = (): AuraChatMessage[] => {
  try {
    const raw = localStorage.getItem(CHAT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return [
    {
      id: 'welcome',
      sender: 'aura',
      text: 'I am AURA, your clinical operations co-pilot. Ask who is free for a case, route a patient, or ask anything.',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ];
};

export const appendAuraChat = (
  sender: 'aura' | 'user' | 'error',
  text: string,
  extra?: { actions?: AuraInlineAction[]; awaitingReply?: boolean }
) => {
  try {
    const current = loadAuraChat();
    const entry: AuraChatMessage = {
      id: `${sender}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      sender,
      text,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      ...(extra?.actions ? { actions: extra.actions } : {}),
      ...(extra?.awaitingReply ? { awaitingReply: extra.awaitingReply } : {}),
    };
    const updated = [...current, entry].slice(-30);
    localStorage.setItem(CHAT_KEY, JSON.stringify(updated));
    window.dispatchEvent(new Event('aura_chat_update'));
  } catch {
    // ignore
  }
};

export const handleInlineAction = (action: AuraInlineAction) => {
  if (action.kind === 'confirm' && action.doctorId && action.caseLabel) {
    const entry = executeDoctorAssignment({
      doctorId: action.doctorId,
      caseLabel: action.caseLabel,
      trigger: getAssignmentMode() === 'autopilot' ? 'Auto' : 'Assist',
      status: 'AUTO-ASSIGNED',
      rationale: action.rationale || 'Confirmed by operator.',
    });
    lastReferencedDoctorId = entry.doctorId;
    lastReferencedPatientId = entry.caseLabel;
    lastAuditId = entry.id;
    const msg = `Done—${entry.doctorName} is now on ${entry.caseLabel}.`;
    appendAuraChat('aura', msg, {
      actions: [{ id: `undo-${entry.id}`, label: 'Undo', kind: 'undo', auditId: entry.id }],
    });
    speakAsAura(msg, { interrupt: true });
    return;
  }

  if (action.kind === 'switch' && action.caseLabel) {
    const ranked = rankDoctorsForCase(action.caseLabel);
    const alt = ranked.find((c) => c.doctor.id !== action.doctorId && c.available) || ranked[1] || ranked[0];
    if (alt) {
      lastReferencedDoctorId = alt.doctor.id;
      lastReferencedPatientId = action.caseLabel;
      const msg = `Switched recommendation to ${alt.doctor.name} (${alt.currentLoad}/${alt.maxLoad} load). Want me to lock that in?`;
      appendAuraChat('aura', msg, {
        awaitingReply: true,
        actions: [
          {
            id: `conf-${alt.doctor.id}`,
            label: `Confirm ${alt.doctor.name.split(' ').slice(-1)[0]}`,
            kind: 'confirm',
            doctorId: alt.doctor.id,
            doctorName: alt.doctor.name,
            caseLabel: action.caseLabel,
            rationale: alt.rationale,
          },
          { id: `rat-${alt.doctor.id}`, label: 'View Rationale', kind: 'rationale', rationale: alt.rationale },
        ],
      });
      speakAsAura(msg, { interrupt: true });
    }
    return;
  }

  if (action.kind === 'rationale' && action.rationale) {
    appendAuraChat('aura', action.rationale);
    speakAsAura(action.rationale, { interrupt: true });
    return;
  }

  if (action.kind === 'undo' && action.auditId) {
    const undone = undoAssignment(action.auditId);
    if (undone) {
      const msg = `Reverted ${undone.doctorName}'s assignment from ${undone.caseLabel}.`;
      appendAuraChat('aura', msg);
      speakAsAura(msg, { interrupt: true });
    } else {
      appendAuraChat('error', 'Could not undo that assignment—it may have already been reverted.');
    }
  }
};

const buildLiveStateString = () => {
  const fleet: AmbulanceDispatch[] = loadAmbulanceDispatches();
  const doctors = loadLiveDoctors();
  const { nextBeds, nextBlood } = autoOptimizeResourcesWithJarvis(
    initialBeds,
    initialBloodInventory,
    initialSpecializedEquipment,
    fleet
  );
  const openBeds = nextBeds.filter((b) => b.status === 'Available').length;
  const inbound = fleet.filter((u) => u.status === 'Inbound to Hospital');
  const bloodSummary = nextBlood
    .map((b) => `${b.bloodType}: ${b.prbcUnits} PRBC, ${b.plateletUnits} platelets, ${b.ffpUnits} FFP (${b.status})`)
    .join(' | ');

  return [
    `Mode: ${getAssignmentMode()}`,
    `lastReferencedDoctorId: ${lastReferencedDoctorId || 'none'}`,
    `lastReferencedPatientId: ${lastReferencedPatientId || 'none'}`,
    `lastAuditId: ${lastAuditId || 'none'}`,
    `Active Patients: ${initialPatients.length + inbound.length} (${initialPatients.length} in-ED, ${inbound.length} inbound EMS)`,
    `Open Beds: ${openBeds}/${nextBeds.length}`,
    `Blood Bank Inventory: ${bloodSummary}`,
    `Doctors: ${doctors.map((d) => `${d.id} ${d.name} (${d.specialty}, ${d.status}, ${d.currentPatientIds.length}/${d.maxPatientLoad})`).join(' | ')}`,
    `Inbound Ambulances: ${inbound.length > 0 ? inbound.map((u) => `${u.callSign} ETA ${u.etaMins}m (${u.patientSummary.chiefComplaint})`).join(' | ') : 'None'}`,
  ].join('\n');
};

const executeToolCall = (
  name: string,
  args: Record<string, unknown>,
  actions: AuraAppActions
): { result: unknown; inlineActions?: AuraInlineAction[] } => {
  if (name === 'getDoctorsStatus') {
    const filter = typeof args.specialtyFilter === 'string' ? args.specialtyFilter.toLowerCase() : '';
    const docs = loadLiveDoctors().filter((d) =>
      filter ? d.specialty.toLowerCase().includes(filter) : true
    );
    if (docs[0]) lastReferencedDoctorId = docs[0].id;
    return {
      result: docs.map((d) => ({
        id: d.id,
        name: d.name,
        specialty: d.specialty,
        status: d.status,
        load: `${d.currentPatientIds.length}/${d.maxPatientLoad}`,
      })),
    };
  }

  if (name === 'getQueue') {
    const fleet = loadAmbulanceDispatches();
    const inbound = fleet.filter((u) => u.status === 'Inbound to Hospital');
    const { nextBlood } = autoOptimizeResourcesWithJarvis(
      initialBeds,
      initialBloodInventory,
      initialSpecializedEquipment,
      fleet
    );
    return {
      result: {
        activePatients: initialPatients.length + inbound.length,
        bloodBank: nextBlood.map((b) => ({
          bloodType: b.bloodType,
          prbcUnits: b.prbcUnits,
          plateletUnits: b.plateletUnits,
          ffpUnits: b.ffpUnits,
          status: b.status,
        })),
        inboundAmbulances: inbound.map((u) => ({
          callSign: u.callSign,
          etaMins: u.etaMins,
          complaint: u.patientSummary.chiefComplaint,
          bay: u.requiredResources.destinationBay,
        })),
      },
    };
  }

  if (name === 'assignDoctor' || name === 'reassignDoctor') {
    const doctorId = String(args.doctorId || lastReferencedDoctorId || '');
    const caseLabel = String(args.caseLabel || lastReferencedPatientId || 'Acute Case');
    const rationale = String(args.rationale || 'Best available match.');
    const mode = getAssignmentMode();

    const doctors = loadLiveDoctors();
    const doc = doctors.find((d) => d.id === doctorId);
    if (!doc) {
      return { result: { ok: false, error: `Doctor ${doctorId} not found.` } };
    }

    if (mode === 'manual') {
      return {
        result: { ok: false, error: 'System is in Manual mode. Ask the operator to switch to Assist or Auto-Pilot, or confirm manually.' },
      };
    }

    if (mode === 'assist') {
      lastReferencedDoctorId = doc.id;
      lastReferencedPatientId = caseLabel;
      return {
        result: { ok: true, pendingConfirmation: true, doctorName: doc.name, caseLabel },
        inlineActions: [
          {
            id: `conf-${doc.id}`,
            label: `Confirm ${doc.name.split(' ').slice(-1)[0]}`,
            kind: 'confirm',
            doctorId: doc.id,
            doctorName: doc.name,
            caseLabel,
            rationale,
          },
          { id: `sw-${doc.id}`, label: 'Switch Doctor', kind: 'switch', doctorId: doc.id, caseLabel },
        ],
      };
    }

    const entry = executeDoctorAssignment({
      doctorId: doc.id,
      caseLabel,
      trigger: 'Auto',
      status: 'AUTO-ASSIGNED',
      rationale,
    });
    lastReferencedDoctorId = entry.doctorId;
    lastReferencedPatientId = entry.caseLabel;
    lastAuditId = entry.id;

    return {
      result: { ok: true, assigned: true, auditId: entry.id, doctorName: entry.doctorName, caseLabel: entry.caseLabel },
      inlineActions: [
        { id: `sw-${entry.id}`, label: 'Switch Doctor', kind: 'switch', doctorId: entry.doctorId, caseLabel },
        { id: `undo-${entry.id}`, label: 'Undo', kind: 'undo', auditId: entry.id },
      ],
    };
  }

  if (name === 'undoAssignment') {
    const targetId = typeof args.auditId === 'string' && args.auditId
      ? args.auditId
      : lastAuditId || loadAssignmentAudit().find((a) => !a.undone)?.id;
    if (!targetId) {
      return { result: { ok: false, error: 'No active assignment found to undo.' } };
    }
    const undone = undoAssignment(targetId);
    if (!undone) {
      return { result: { ok: false, error: 'Assignment was already undone or not found.' } };
    }
    return { result: { ok: true, undoneDoctor: undone.doctorName, caseLabel: undone.caseLabel } };
  }

  if (name === 'navigateTab') {
    const tab = String(args.tab || 'command_center') as ActiveTab;
    actions.setActiveTab(tab);
    return { result: { ok: true, navigatedTo: tab } };
  }

  if (name === 'pageDoctor') {
    const doc = loadLiveDoctors().find((d) => d.id === String(args.doctorId));
    if (!doc) return { result: { ok: false, error: 'Doctor not found.' } };
    pushJarvisLog('DOCTORS', `AURA paged ${doc.name} (${doc.pager}).`);
    return { result: { ok: true, paged: doc.name, pager: doc.pager } };
  }

  return { result: { ok: false, error: `Unknown tool: ${name}` } };
};

export const handleUserMessageForAura = async (rawInput: string, actions: AuraAppActions): Promise<string> => {
  const input = rawInput.trim();
  if (!input) return '';

  appendAuraChat('user', input);

  const liveState = buildLiveStateString();
  const history = loadAuraChat()
    .filter((m) => m.sender !== 'error')
    .slice(-10)
    .map((m) => ({ sender: m.sender, text: m.text }));

  const payload = { prompt: input, liveState, history };
  if (import.meta.env.DEV) {
    console.debug('[AURA Request]', payload);
  }

  try {
    const res = await fetch('/api/aura', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (import.meta.env.DEV) {
      console.debug('[AURA Raw Response]', data);
    }

    if (!res.ok || data?.error) {
      const errMsg = data?.error || `Server error (${res.status})`;
      appendAuraChat('error', `AURA Error: ${errMsg}`);
      return '';
    }

    // Handle structured tool calls from Gemini
    if (Array.isArray(data?.toolCalls) && data.toolCalls.length > 0) {
      const collectedInlineActions: AuraInlineAction[] = [];
      const toolResults = data.toolCalls.map((tc: { name: string; args: Record<string, unknown> }) => {
        const exec = executeToolCall(tc.name, tc.args || {}, actions);
        if (exec.inlineActions) collectedInlineActions.push(...exec.inlineActions);
        if (import.meta.env.DEV) {
          console.debug('[AURA Tool]', tc.name, tc.args, '=>', exec.result);
        }
        return { name: tc.name, result: exec.result };
      });

      const followUpRes = await fetch('/api/aura', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: input, liveState: buildLiveStateString(), history, toolResults }),
      });

      const followUpData = await followUpRes.json();
      if (!followUpRes.ok || followUpData?.error || !followUpData?.reply) {
        const errMsg = followUpData?.error || 'Failed to finalize response after tool execution.';
        appendAuraChat('error', `AURA Error: ${errMsg}`);
        return '';
      }

      appendAuraChat('aura', followUpData.reply, {
        actions: collectedInlineActions.length > 0 ? collectedInlineActions : undefined,
      });
      speakAsAura(followUpData.reply, { interrupt: true });
      return followUpData.reply;
    }

    if (typeof data?.reply === 'string' && data.reply.trim()) {
      appendAuraChat('aura', data.reply);
      speakAsAura(data.reply, { interrupt: true });
      return data.reply;
    }

    appendAuraChat('error', 'AURA returned an unexpected empty response.');
    return '';
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Network error reaching /api/aura';
    appendAuraChat('error', `AURA Error: ${errMsg}`);
    return '';
  }
};
