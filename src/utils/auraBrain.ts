import { ActiveTab, AmbulanceDispatch } from '../types/aura';
import { initialBeds, initialBloodInventory, initialPatients } from '../data/mockDiagnosticData';
import { initialSpecializedEquipment } from '../data/mockDoctorData';
import { loadAmbulanceDispatches } from './ambulanceStorage';
import { autoOptimizeResourcesWithJarvis, loadJarvisLogs, pushJarvisLog } from './jarvisEngine';
import { speakAsAura, stopAuraSpeaking, stopLiveVoiceConversation } from './auraVoice';
import {
  executeDoctorAssignment,
  getAssignmentMode,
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
  sender: 'aura' | 'user';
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
let lastReferencedCaseLabel: string | null = null;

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
      text: 'I am AURA, your clinical operations co-pilot. Ask who is free for a case, route an incoming patient, or tap the mic to talk.',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ];
};

export const appendAuraChat = (
  sender: 'aura' | 'user',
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
      lastReferencedCaseLabel = action.caseLabel;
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
          {
            id: `rat-${alt.doctor.id}`,
            label: 'View Rationale',
            kind: 'rationale',
            rationale: alt.rationale,
          },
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
    }
  }
};

const buildLiveHospitalContext = () => {
  const fleet: AmbulanceDispatch[] = loadAmbulanceDispatches();
  const doctors = loadLiveDoctors();
  const { nextBeds, nextBlood, nextEquipment } = autoOptimizeResourcesWithJarvis(
    initialBeds,
    initialBloodInventory,
    initialSpecializedEquipment,
    fleet
  );
  const openBeds = nextBeds.filter((b) => b.status === 'Available').length;
  const inbound = fleet.filter((u) => u.status === 'Inbound to Hospital');
  const oMinus = nextBlood.find((b) => b.bloodType === 'O-')?.prbcUnits ?? 0;
  const availableDocs = doctors.filter((d) => d.status === 'Available');
  const logs = loadJarvisLogs().slice(0, 4);

  return {
    fleet,
    inbound,
    nextBeds,
    openBeds,
    nextBlood,
    oMinus,
    nextEquipment,
    doctors,
    availableDocs,
    logs,
    summaryText: [
      `Assignment Mode: ${getAssignmentMode().toUpperCase()}.`,
      `Active Patients: ${initialPatients.length + inbound.length} (${initialPatients.length} in-ED + ${inbound.length} inbound EMS).`,
      `Beds: ${openBeds} of ${nextBeds.length} open.`,
      `Doctors (${availableDocs.length}/${doctors.length} available): ${doctors.map((d) => `${d.name} (${d.specialty}, ${d.status}, ${d.currentPatientIds.length}/${d.maxPatientLoad} load)`).join('; ')}.`,
      `Inbound Ambulances (${inbound.length}): ${
        inbound.length > 0
          ? inbound.map((u) => `${u.callSign} ETA ${u.etaMins}m (${u.patientSummary.chiefComplaint})`).join('; ')
          : 'None active.'
      }`,
      `Blood Bank O-Negative: ${oMinus} units ready.`,
    ].join('\n'),
  };
};

export const handleUserMessageForAura = async (rawInput: string, actions: AuraAppActions): Promise<string> => {
  const input = rawInput.trim();
  if (!input) return '';

  appendAuraChat('user', input);
  const lower = input.toLowerCase();
  const ctx = buildLiveHospitalContext();
  const mode = getAssignmentMode();

  // 1. Voice stop / mute commands
  if (/\b(stop talking|be quiet|silence|shut up|stop speaking)\b/.test(lower)) {
    stopAuraSpeaking();
    const reply = 'Standing by silently.';
    appendAuraChat('aura', reply);
    return reply;
  }

  if (/\b(stop listening|turn off mic|mic off|bye aura|goodbye)\b/.test(lower)) {
    const reply = 'Disconnecting live mic. I will keep monitoring in the background.';
    appendAuraChat('aura', reply);
    speakAsAura(reply, { interrupt: true });
    stopLiveVoiceConversation();
    return reply;
  }

  // 2. Direct tab navigation
  if (/\b(open|show|go to|switch to)\b/.test(lower)) {
    if (lower.includes('ambulance') || lower.includes('ems') || lower.includes('dispatch')) {
      actions.setActiveTab('ambulances');
      const reply = ctx.inbound.length > 0
        ? `Opening EMS Ambulances. ${ctx.inbound[0].callSign} is inbound, ETA ${ctx.inbound[0].etaMins} minutes.`
        : 'Opening EMS Ambulances. Corridor is clear right now.';
      appendAuraChat('aura', reply);
      speakAsAura(reply, { interrupt: true });
      return reply;
    }
    if (lower.includes('resource') || lower.includes('bed') || lower.includes('blood') || lower.includes('equipment')) {
      actions.setActiveTab('resources');
      const reply = `Opening Resources. ${ctx.openBeds} of ${ctx.nextBeds.length} beds are open and ${ctx.oMinus} units of O-negative are ready.`;
      appendAuraChat('aura', reply);
      speakAsAura(reply, { interrupt: true });
      return reply;
    }
    if (lower.includes('doctor') || lower.includes('roster') || lower.includes('physician') || lower.includes('shift')) {
      actions.setActiveTab('doctors');
      const reply = `Opening Doctor Allocation. ${ctx.availableDocs.length} specialists are available.`;
      appendAuraChat('aura', reply);
      speakAsAura(reply, { interrupt: true });
      return reply;
    }
    if (lower.includes('command') || lower.includes('home') || lower.includes('dashboard') || lower.includes('hud')) {
      actions.setActiveTab('command_center');
      const reply = 'Back on the AURA HUD.';
      appendAuraChat('aura', reply);
      speakAsAura(reply, { interrupt: true });
      return reply;
    }
  }

  // 3. Follow-up pronoun assignment ("put her on it", "assign him", "confirm", "lock it in")
  if (
    lastReferencedDoctorId &&
    (/\b(put (her|him|them) on|assign (her|him|them)|lock (it|that) in|yes|confirm|do it|go ahead)\b/.test(lower))
  ) {
    const doc = ctx.doctors.find((d) => d.id === lastReferencedDoctorId) || ctx.doctors[0];
    const caseLabel = lastReferencedCaseLabel || 'Acute Case';
    const entry = executeDoctorAssignment({
      doctorId: doc.id,
      caseLabel,
      trigger: mode === 'autopilot' ? 'Auto' : 'Assist',
      status: 'AUTO-ASSIGNED',
      rationale: `Assigned ${doc.name} per your confirmation.`,
    });
    const reply = `Done—${entry.doctorName} is assigned to ${entry.caseLabel}.`;
    appendAuraChat('aura', reply, {
      actions: [
        { id: `rat-${entry.id}`, label: 'View Rationale', kind: 'rationale', rationale: entry.rationale },
        { id: `undo-${entry.id}`, label: 'Undo', kind: 'undo', auditId: entry.id },
      ],
    });
    speakAsAura(reply, { interrupt: true });
    return reply;
  }

  // 4. Smart Doctor Assignment & Availability queries ("who's free for...", "assign a doctor to...")
  if (
    /\b(who'?s free|who is free|available for|assign|route|put someone on|cover)\b/.test(lower) &&
    (lower.includes('case') || lower.includes('room') || lower.includes('cardiac') || lower.includes('trauma') || lower.includes('er') || lower.includes('neuro') || lower.includes('doctor'))
  ) {
    const caseMatch = input.match(/(?:for|to|on)\s+(?:the\s+)?(.+)/i);
    const caseLabel = caseMatch ? caseMatch[1].replace(/[?.!]+$/, '').trim() : 'Incoming Acute Case';
    const ranked = rankDoctorsForCase(caseLabel, ctx.doctors);
    const top = ranked[0];
    const backup = ranked[1];

    lastReferencedDoctorId = top.doctor.id;
    lastReferencedCaseLabel = caseLabel;

    // If top doctor is busy/in OR, clarify like a human
    if (!top.available && backup) {
      const reply = `${top.doctor.name} is tied up (${top.doctor.status}, ${top.currentLoad}/${top.maxLoad}). Want me to route ${caseLabel} to ${backup.doctor.name} instead?`;
      lastReferencedDoctorId = backup.doctor.id;
      appendAuraChat('aura', reply, {
        awaitingReply: true,
        actions: [
          {
            id: `conf-${backup.doctor.id}`,
            label: `Confirm ${backup.doctor.name.split(' ').slice(-1)[0]}`,
            kind: 'confirm',
            doctorId: backup.doctor.id,
            doctorName: backup.doctor.name,
            caseLabel,
            rationale: backup.rationale,
          },
          { id: `rat-${backup.doctor.id}`, label: 'View Rationale', kind: 'rationale', rationale: backup.rationale },
        ],
      });
      speakAsAura(reply, { interrupt: true });
      return reply;
    }

    if (mode === 'autopilot' && /\b(assign|route|put|cover)\b/.test(lower)) {
      const entry = executeDoctorAssignment({
        doctorId: top.doctor.id,
        caseLabel,
        trigger: 'Auto',
        status: 'AUTO-ASSIGNED',
        rationale: top.rationale,
      });
      const reply = `Went with ${entry.doctorName} for ${caseLabel}—${top.rationale}`;
      appendAuraChat('aura', reply, {
        actions: [
          { id: `sw-${entry.id}`, label: 'Switch Doctor', kind: 'switch', doctorId: entry.doctorId, caseLabel },
          { id: `undo-${entry.id}`, label: 'Undo', kind: 'undo', auditId: entry.id },
        ],
      });
      speakAsAura(reply, { interrupt: true });
      return reply;
    }

    // Assist or inquiry mode: propose with inline Confirm / Switch / Rationale
    const reply = `${top.doctor.name} is free (${top.currentLoad}/${top.maxLoad} load). ${top.rationale} Want me to put them on ${caseLabel}?`;
    appendAuraChat('aura', reply, {
      awaitingReply: true,
      actions: [
        {
          id: `conf-${top.doctor.id}`,
          label: 'Confirm',
          kind: 'confirm',
          doctorId: top.doctor.id,
          doctorName: top.doctor.name,
          caseLabel,
          rationale: top.rationale,
        },
        { id: `sw-${top.doctor.id}`, label: 'Switch Doctor', kind: 'switch', doctorId: top.doctor.id, caseLabel },
        { id: `rat-${top.doctor.id}`, label: 'View Rationale', kind: 'rationale', rationale: top.rationale },
      ],
    });
    speakAsAura(reply, { interrupt: true });
    return reply;
  }

  // 5. Stat page a doctor by name
  if (lower.includes('page')) {
    const matchedDoc = ctx.doctors.find((d) =>
      d.name.toLowerCase().split(' ').some((part) => part.length > 2 && lower.includes(part))
    );
    if (matchedDoc) {
      const msg = `Stat callback sent to ${matchedDoc.name} on ${matchedDoc.pager}.`;
      pushJarvisLog('DOCTORS', `AURA paged ${matchedDoc.name} (${matchedDoc.pager}).`);
      appendAuraChat('aura', msg);
      speakAsAura(msg, { interrupt: true });
      return msg;
    }
  }

  // 6. Gemini /api/aura with multi-turn memory
  try {
    const history = loadAuraChat().slice(-8).map((m) => ({
      sender: m.sender,
      text: m.text,
    }));
    const res = await fetch('/api/aura', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: input, context: ctx.summaryText, history }),
    });
    if (res.ok) {
      const data = await res.json();
      if (typeof data?.reply === 'string' && data.reply.trim()) {
        appendAuraChat('aura', data.reply);
        speakAsAura(data.reply, { interrupt: true });
        return data.reply;
      }
    }
  } catch {
    // Fall back cleanly to local intelligence
  }

  // 7. Crisp Chief-of-Staff local fallback
  let localReply = '';
  if (lower.includes('what is aurahealth') || lower.includes('about aurahealth') || lower.includes('this app')) {
    localReply =
      'AuraHealth is an autonomous hospital operations OS connecting live EMS ambulances, ICU and isolation beds, blood reserves, and smart doctor routing.';
  } else if (lower.includes('what is aura') || lower.includes('who are you')) {
    localReply =
      'I am AURA, your clinical operations co-pilot. I track live hospital capacity, route doctors to cases, and keep you ahead of bottlenecks.';
  } else if (lower.includes('ambulance') || lower.includes('ems') || lower.includes('inbound')) {
    localReply =
      ctx.inbound.length > 0
        ? `${ctx.inbound.length} inbound right now. ${ctx.inbound[0].callSign} is ${ctx.inbound[0].etaMins} minutes out for ${ctx.inbound[0].patientSummary.chiefComplaint}.`
        : 'EMS corridor is clear—no inbound ambulances at the moment.';
  } else if (lower.includes('bed') || lower.includes('icu') || lower.includes('isolation')) {
    localReply = `${ctx.openBeds} of ${ctx.nextBeds.length} beds are open. ICU and isolation suites are balanced.`;
  } else if (lower.includes('blood') || lower.includes('o-')) {
    localReply = `O-negative reserve is at ${ctx.oMinus} units, ready for immediate crossmatch.`;
  } else {
    localReply = `We have ${initialPatients.length + ctx.inbound.length} active patients, ${ctx.openBeds} open beds, and ${ctx.availableDocs.length} specialists ready. What would you like me to handle?`;
  }

  appendAuraChat('aura', localReply);
  speakAsAura(localReply, { interrupt: true });
  return localReply;
};
