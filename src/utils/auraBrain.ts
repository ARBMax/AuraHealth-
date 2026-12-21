import { ActiveTab, AmbulanceDispatch } from '../types/aura';
import { initialBeds, initialBloodInventory, initialPatients } from '../data/mockDiagnosticData';
import { initialDoctors, initialSpecializedEquipment } from '../data/mockDoctorData';
import { loadAmbulanceDispatches } from './ambulanceStorage';
import { autoOptimizeResourcesWithJarvis, loadJarvisLogs, pushJarvisLog } from './jarvisEngine';
import { speakAsAura, stopAuraSpeaking, stopLiveVoiceConversation } from './auraVoice';

export interface AuraChatMessage {
  id: string;
  sender: 'aura' | 'user';
  text: string;
  time: string;
}

export interface AuraAppActions {
  setActiveTab: (tab: ActiveTab) => void;
  setIsDark: (dark: boolean) => void;
}

const CHAT_KEY = 'aura_chat_history_v1';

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
      text: 'I am AURA, your autonomous clinical operations core. Tap the mic anytime to speak with me in real time—even while switching tabs.',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ];
};

export const appendAuraChat = (sender: 'aura' | 'user', text: string) => {
  try {
    const current = loadAuraChat();
    const entry: AuraChatMessage = {
      id: `${sender}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      sender,
      text,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    const updated = [...current, entry].slice(-30);
    localStorage.setItem(CHAT_KEY, JSON.stringify(updated));
    window.dispatchEvent(new Event('aura_chat_update'));
  } catch {
    // ignore
  }
};

const buildLiveHospitalContext = () => {
  const fleet: AmbulanceDispatch[] = loadAmbulanceDispatches();
  const { nextBeds, nextBlood, nextEquipment } = autoOptimizeResourcesWithJarvis(
    initialBeds,
    initialBloodInventory,
    initialSpecializedEquipment,
    fleet
  );
  const openBeds = nextBeds.filter((b) => b.status === 'Available').length;
  const inbound = fleet.filter((u) => u.status === 'Inbound to Hospital');
  const oMinus = nextBlood.find((b) => b.bloodType === 'O-')?.prbcUnits ?? 0;
  const availableDocs = initialDoctors.filter((d) => d.status === 'Available');
  const logs = loadJarvisLogs().slice(0, 4);

  return {
    fleet,
    inbound,
    nextBeds,
    openBeds,
    nextBlood,
    oMinus,
    nextEquipment,
    availableDocs,
    logs,
    summaryText: [
      `Active Patients: ${initialPatients.length + inbound.length} (${initialPatients.length} admitted/in-ED + ${inbound.length} inbound via EMS).`,
      `Beds: ${openBeds} of ${nextBeds.length} open (ICU & Isolation auto-allocated).`,
      `Inbound Ambulances (${inbound.length}): ${
        inbound.length > 0
          ? inbound.map((u) => `${u.callSign} ETA ${u.etaMins}m for ${u.patientSummary.chiefComplaint} -> ${u.requiredResources.destinationBay} (${u.requiredResources.assignedDoctorName || 'Trauma Lead'})`).join('; ')
          : 'None active.'
      }`,
      `Doctors available (${availableDocs.length}/${initialDoctors.length}): ${availableDocs.map((d) => `${d.name} (${d.specialty})`).join(', ')}.`,
      `Blood Bank O-Negative PRBC: ${oMinus} units ready.`,
      `Recent AURA actions: ${logs.map((l) => l.message).join(' | ')}`,
    ].join('\n'),
  };
};

/**
 * Processes real-time spoken or typed user input, executes navigation/clinical actions,
 * and replies via Gemini (when configured) or instant local hospital intelligence.
 */
export const handleUserMessageForAura = async (rawInput: string, actions: AuraAppActions): Promise<string> => {
  const input = rawInput.trim();
  if (!input) return '';

  appendAuraChat('user', input);
  const lower = input.toLowerCase();
  const ctx = buildLiveHospitalContext();

  // 1. Voice stop / mute commands
  if (/\b(stop talking|be quiet|silence|shut up|stop speaking)\b/.test(lower)) {
    stopAuraSpeaking();
    const reply = 'Standing by silently.';
    appendAuraChat('aura', reply);
    return reply;
  }

  if (/\b(stop listening|turn off mic|mic off|bye aura|goodbye)\b/.test(lower)) {
    const reply = 'Disconnecting live microphone. I will continue background monitoring.';
    appendAuraChat('aura', reply);
    speakAsAura(reply, { interrupt: true });
    stopLiveVoiceConversation();
    return reply;
  }

  // 2. Direct tab navigation voice commands
  if (/\b(open|show|go to|switch to)\b/.test(lower)) {
    if (lower.includes('ambulance') || lower.includes('ems') || lower.includes('dispatch')) {
      actions.setActiveTab('ambulances');
      const reply = ctx.inbound.length > 0
        ? `Opening E M S Ambulances. ${ctx.inbound[0].callSign} is inbound with E T A ${ctx.inbound[0].etaMins} minutes.`
        : 'Opening E M S Ambulances. Radar is standing by for incoming units.';
      appendAuraChat('aura', reply);
      speakAsAura(reply, { interrupt: true });
      return reply;
    }
    if (lower.includes('resource') || lower.includes('bed') || lower.includes('blood') || lower.includes('equipment')) {
      actions.setActiveTab('resources');
      const reply = `Opening Resource Management. ${ctx.openBeds} of ${ctx.nextBeds.length} beds are open and ${ctx.oMinus} units of O negative blood are ready.`;
      appendAuraChat('aura', reply);
      speakAsAura(reply, { interrupt: true });
      return reply;
    }
    if (lower.includes('doctor') || lower.includes('roster') || lower.includes('physician') || lower.includes('shift')) {
      actions.setActiveTab('doctors');
      const reply = `Opening Doctor Allocation. ${ctx.availableDocs.length} specialists are currently available and matched.`;
      appendAuraChat('aura', reply);
      speakAsAura(reply, { interrupt: true });
      return reply;
    }
    if (lower.includes('command') || lower.includes('home') || lower.includes('dashboard') || lower.includes('overview')) {
      actions.setActiveTab('command_center');
      const reply = 'Returning to Central Operations.';
      appendAuraChat('aura', reply);
      speakAsAura(reply, { interrupt: true });
      return reply;
    }
    if (lower.includes('aura') || lower.includes('voice') || lower.includes('assistant')) {
      actions.setActiveTab('aura');
      const reply = 'Opening the AURA A I console.';
      appendAuraChat('aura', reply);
      speakAsAura(reply, { interrupt: true });
      return reply;
    }
  }

  // 3. Theme voice commands
  if (lower.includes('light mode') || lower.includes('light theme')) {
    actions.setIsDark(false);
    const reply = 'Switched to clinical light theme.';
    appendAuraChat('aura', reply);
    speakAsAura(reply, { interrupt: true });
    return reply;
  }
  if (lower.includes('dark mode') || lower.includes('dark theme')) {
    actions.setIsDark(true);
    const reply = 'Switched to obsidian dark theme.';
    appendAuraChat('aura', reply);
    speakAsAura(reply, { interrupt: true });
    return reply;
  }

  // 4. Stat page a doctor by name
  if (lower.includes('page')) {
    const matchedDoc = initialDoctors.find((d) =>
      d.name.toLowerCase().split(' ').some((part) => part.length > 2 && lower.includes(part))
    );
    if (matchedDoc) {
      const msg = `Stat callback dispatched to ${matchedDoc.name} on ${matchedDoc.pager}.`;
      pushJarvisLog('DOCTORS', `AURA paged ${matchedDoc.name} (${matchedDoc.pager}) per voice command.`);
      appendAuraChat('aura', msg);
      speakAsAura(msg, { interrupt: true });
      return msg;
    }
  }

  // 5. Try Gemini /api/aura with multi-turn conversation history; otherwise fast local clinical response
  try {
    const history = loadAuraChat().slice(-6).map((m) => ({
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
    // Fall back cleanly to local live telemetry brain
  }

  // 6. Instant local live-telemetry & identity intelligence fallback
  let localReply = '';
  if (
    lower.includes('what is aurahealth') ||
    lower.includes('explain aurahealth') ||
    lower.includes('about aurahealth') ||
    lower.includes('what is this app') ||
    lower.includes('what is this site')
  ) {
    localReply =
      'AuraHealth is an autonomous hospital operations and pre-hospital E M S coordination platform. It connects live incoming ambulance dispatches with emergency trauma bays, ICU and isolation bed capacity, blood bank reserves, and specialist doctor allocation in real time.';
  } else if (
    lower.includes('what is aura') ||
    lower.includes('who are you') ||
    lower.includes('who is aura') ||
    lower.includes('about yourself') ||
    lower.includes('introduce yourself') ||
    lower.includes('what can you do')
  ) {
    localReply =
      'I am AURA, the autonomous A I operations core inside AuraHealth. I continuously monitor incoming E M S ambulances, automatically mobilize trauma bays and specialist doctors, balance ICU and isolation beds, replenish critical blood reserves, and speak with you in real time across every tab.';
  } else if (lower.includes('ambulance') || lower.includes('ems') || lower.includes('inbound') || lower.includes('eta')) {
    localReply =
      ctx.inbound.length > 0
        ? `There ${ctx.inbound.length === 1 ? 'is 1 inbound ambulance' : `are ${ctx.inbound.length} inbound ambulances`}. ${ctx.inbound[0].callSign} has an E T A of ${ctx.inbound[0].etaMins} minutes for ${ctx.inbound[0].patientSummary.chiefComplaint}. I have mobilized ${ctx.inbound[0].requiredResources.destinationBay} and assigned ${ctx.inbound[0].requiredResources.assignedDoctorName || 'the trauma lead'}.`
        : 'There are no inbound ambulances at the moment. My E M S radar is monitoring the corridor continuously.';
  } else if (lower.includes('bed') || lower.includes('icu') || lower.includes('isolation') || lower.includes('capacity')) {
    localReply = `${ctx.openBeds} of ${ctx.nextBeds.length} total hospital beds are currently open. I have already allocated ICU-03 and negative-pressure isolation suite ISO-02 automatically.`;
  } else if (lower.includes('blood') || lower.includes('plasma') || lower.includes('o negative') || lower.includes('o-')) {
    localReply = `Universal O negative reserve is at ${ctx.oMinus} units ready for immediate crossmatch after automatic replenishment.`;
  } else if (lower.includes('doctor') || lower.includes('physician') || lower.includes('surgeon') || lower.includes('who is')) {
    localReply = `${ctx.availableDocs.length} of ${initialDoctors.length} specialists are currently available, including ${ctx.availableDocs.slice(0, 3).map((d) => d.name).join(', ')}. All active cases are matched.`;
  } else if (lower.includes('what') && (lower.includes('doing') || lower.includes('did') || lower.includes('action'))) {
    localReply = `Most recently: ${ctx.logs[0]?.message || 'I am balancing beds, monitoring E M S telemetry, and keeping specialists matched.'}`;
  } else if (lower.includes('time') || lower.includes('date') || lower.includes('today')) {
    const now = new Date();
    localReply = `It is currently ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} on ${now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}.`;
  } else if (lower.includes('hello') || lower.includes('hi ') || lower === 'hi' || lower.includes('hey')) {
    localReply = `Hello. AURA is online and running autonomously. ${ctx.openBeds} beds are open, ${ctx.availableDocs.length} doctors are ready, and ${ctx.inbound.length} ambulances are inbound. How can I help?`;
  } else {
    localReply = `I am connected to live hospital telemetry: ${ctx.openBeds} of ${ctx.nextBeds.length} beds are open, ${ctx.availableDocs.length} specialists are ready, and ${ctx.inbound.length} ambulances are inbound. For open-ended general questions, add GEMINI_API_KEY in Vercel Environment Variables.`;
  }

  appendAuraChat('aura', localReply);
  speakAsAura(localReply, { interrupt: true });
  return localReply;
};
