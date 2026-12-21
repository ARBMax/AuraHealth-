import React, { useState, useEffect } from 'react';
import { initialBeds, initialBloodInventory, initialPatients } from '../data/mockDiagnosticData';
import { loadAmbulanceDispatches, fetchRemoteAmbulances, saveAmbulanceDispatches } from '../utils/ambulanceStorage';
import { initialDoctors } from '../data/mockDoctorData';
import {
  autoHandleDispatchesWithJarvis,
  autoOptimizeResourcesWithJarvis,
  loadJarvisLogs,
  JarvisLogEntry,
} from '../utils/jarvisEngine';
import { getAuraSpeechState, toggleLiveVoiceConversation, speakAsAura } from '../utils/auraVoice';
import { handleUserMessageForAura, loadAuraChat, AuraChatMessage } from '../utils/auraBrain';
import { AuraCoreOrb, AuraOrbState } from './AuraCoreOrb';
import { ActiveTab, AmbulanceDispatch } from '../types/aura';
import {
  BedDouble,
  Droplet,
  Bell,
  Truck,
  Stethoscope,
  Clock,
  CheckCircle2,
  Send,
  Mic,
  ArrowUpRight,
  Cpu,
} from 'lucide-react';

interface CommandCenterViewProps {
  isDark?: boolean;
  onNavigateToAmbulances?: () => void;
  onNavigateToDoctors?: () => void;
  onNavigateToTab?: (tab: ActiveTab) => void;
}

type SectorKey = 'ems' | 'beds' | 'doctors' | 'blood';

export const CommandCenterView: React.FC<CommandCenterViewProps> = ({
  isDark = true,
  onNavigateToAmbulances,
  onNavigateToDoctors,
  onNavigateToTab,
}) => {
  const [fleet, setFleet] = useState<AmbulanceDispatch[]>([]);
  const [jarvisLogs, setJarvisLogs] = useState<JarvisLogEntry[]>(() => loadJarvisLogs());
  const [speechState, setSpeechState] = useState(() => getAuraSpeechState());
  const [chatHistory, setChatHistory] = useState<AuraChatMessage[]>(() => loadAuraChat());
  const [activeSector, setActiveSector] = useState<SectorKey>('ems');
  const [commandInput, setCommandInput] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );

  const [{ nextBeds: initialAutoBeds, nextBlood: initialAutoBlood }] = useState(() =>
    autoOptimizeResourcesWithJarvis(initialBeds, initialBloodInventory, [], loadAmbulanceDispatches())
  );
  const [beds, setBeds] = useState(initialAutoBeds);
  const [blood, setBlood] = useState(initialAutoBlood);

  useEffect(() => {
    const processFleet = (incoming: AmbulanceDispatch[]) => {
      const { updated, changed } = autoHandleDispatchesWithJarvis(incoming);
      setFleet(updated);
      if (changed) saveAmbulanceDispatches(updated);
      setJarvisLogs(loadJarvisLogs());
    };

    processFleet(loadAmbulanceDispatches());

    const syncRemote = async () => {
      const remote = await fetchRemoteAmbulances();
      if (remote) processFleet(remote);
    };
    void syncRemote();

    const pollId = window.setInterval(() => void syncRemote(), 1500);
    const timeInterval = window.setInterval(() => {
      setCurrentTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 30000);

    const onSync = () => processFleet(loadAmbulanceDispatches());
    const onLog = () => setJarvisLogs(loadJarvisLogs());
    const onVoice = () => setSpeechState(getAuraSpeechState());
    const onChat = () => setChatHistory(loadAuraChat());

    window.addEventListener('aura_ambulance_sync', onSync);
    window.addEventListener('aura_jarvis_log', onLog);
    window.addEventListener('aura_voice_state', onVoice);
    window.addEventListener('aura_chat_update', onChat);
    return () => {
      window.clearInterval(pollId);
      window.clearInterval(timeInterval);
      window.removeEventListener('aura_ambulance_sync', onSync);
      window.removeEventListener('aura_jarvis_log', onLog);
      window.removeEventListener('aura_voice_state', onVoice);
      window.removeEventListener('aura_chat_update', onChat);
    };
  }, []);

  const showToast = (msg: string) => {
    setActionToast(msg);
    window.setTimeout(() => setActionToast(null), 3200);
  };

  const handleTabRoute = (tab: ActiveTab) => {
    if (onNavigateToTab) onNavigateToTab(tab);
    else if (tab === 'ambulances' && onNavigateToAmbulances) onNavigateToAmbulances();
    else if (tab === 'doctors' && onNavigateToDoctors) onNavigateToDoctors();
  };

  const handleCommandSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = commandInput.trim();
    if (!q || isAnalyzing) return;
    setCommandInput('');
    setIsAnalyzing(true);
    try {
      await handleUserMessageForAura(q, {
        setActiveTab: handleTabRoute,
        setIsDark: () => {},
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleToggleBed = (bedId: string) => {
    setBeds((prev) =>
      prev.map((b) =>
        b.id === bedId
          ? {
              ...b,
              status: b.status === 'Available' ? 'Occupied' : 'Available',
              patientName: b.status === 'Available' ? 'Manual Override' : undefined,
            }
          : b
      )
    );
    showToast(`Bed ${bedId} status toggled.`);
  };

  const handleRestockOminus = () => {
    setBlood((prev) =>
      prev.map((item) =>
        item.bloodType === 'O-'
          ? { ...item, prbcUnits: item.prbcUnits + 2, status: 'Adequate' }
          : item
      )
    );
    speakAsAura('Added 2 units of O negative blood to reserve.', { interrupt: true });
    showToast('O-Negative reserve +2 units.');
  };

  const orbState: AuraOrbState =
    speechState.liveMode && speechState.listening
      ? 'listening'
      : isAnalyzing
        ? 'analyzing'
        : speechState.speaking
          ? 'responding'
          : 'idle';

  const totalBeds = beds.length;
  const openBeds = beds.filter((b) => b.status === 'Available').length;
  const totalOminus = blood.find((b) => b.bloodType === 'O-')?.prbcUnits || 0;
  const inboundUnits = fleet.filter((u) => u.status === 'Inbound to Hospital');
  const activePatientsCount = initialPatients.length + inboundUnits.length;
  const availableDocs = initialDoctors.filter((d) => d.status === 'Available').length;
  const closestAmbulance = inboundUnits[0] || fleet[0];
  const latestAuraMsg = [...chatHistory].reverse().find((m) => m.sender === 'aura');

  const cardClass = isDark ? 'hud-card' : 'hud-card-light';
  const headingColor = isDark ? 'text-[#F4F1EA]' : 'text-[#141418]';
  const mutedColor = isDark ? 'text-[#D4A373]/75' : 'text-stone-500';
  const subSurface = isDark ? 'bg-[#0E0E10]/75 border-[#F5A623]/15' : 'bg-stone-100/80 border-amber-900/15';

  const sectors: {
    key: SectorKey;
    label: string;
    metric: string;
    sub: string;
    icon: React.ReactNode;
  }[] = [
    {
      key: 'ems',
      label: 'EMS Corridor',
      metric: `${inboundUnits.length} Inbound`,
      sub: closestAmbulance ? `${closestAmbulance.callSign} · ${closestAmbulance.etaMins}m` : 'Radar clear',
      icon: <Truck className="w-4 h-4 text-[#F5A623]" />,
    },
    {
      key: 'beds',
      label: 'ICU & Beds',
      metric: `${openBeds}/${totalBeds} Open`,
      sub: 'Click to toggle beds',
      icon: <BedDouble className="w-4 h-4 text-[#F5A623]" />,
    },
    {
      key: 'doctors',
      label: 'On-Shift Leads',
      metric: `${availableDocs}/${initialDoctors.length} Ready`,
      sub: '1-tap stat callback',
      icon: <Stethoscope className="w-4 h-4 text-[#D4A373]" />,
    },
    {
      key: 'blood',
      label: 'Blood Vault',
      metric: `${totalOminus} Units O-`,
      sub: 'Universal reserve',
      icon: <Droplet className="w-4 h-4 text-[#F5A623]" />,
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {actionToast && (
        <div
          className={`p-3 rounded-xl border text-xs font-mono flex items-center gap-2 ${
            isDark ? 'bg-[#F5A623]/10 border-[#F5A623]/35 text-[#F4F1EA]' : 'bg-amber-50 border-amber-300 text-stone-900'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 text-[#F5A623] shrink-0" />
          <span>{actionToast}</span>
        </div>
      )}

      {/* MAIN IMMERSIVE AURA STAGE */}
      <div className={`relative rounded-3xl p-6 sm:p-8 overflow-hidden ${cardClass}`}>
        {/* Precision Corner Reticles */}
        <span className="pointer-events-none absolute top-3 left-3 w-3 h-3 border-t border-l border-[#F5A623]/45" />
        <span className="pointer-events-none absolute top-3 right-3 w-3 h-3 border-t border-r border-[#F5A623]/45" />
        <span className="pointer-events-none absolute bottom-3 left-3 w-3 h-3 border-b border-l border-[#F5A623]/45" />
        <span className="pointer-events-none absolute bottom-3 right-3 w-3 h-3 border-b border-r border-[#F5A623]/45" />

        {/* Stage Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono mb-6">
          <div className="flex items-center gap-2 text-[#F5A623]">
            <Cpu className="w-3.5 h-3.5 animate-pulse" />
            <span className="tracking-widest uppercase font-semibold">AURA · Autonomous Hospital Core</span>
          </div>
          <div className={`flex items-center gap-3 ${mutedColor}`}>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3 text-[#F5A623]" />
              {currentTime}
            </span>
            <span>·</span>
            <span className="text-[#F4F1EA] font-semibold">{activePatientsCount} Active Patients</span>
            <span>·</span>
            <span>Throughput 94.8% (+12.4%)</span>
          </div>
        </div>

        {/* Centerpiece: Left Sector Nodes | AURA Face | Right Sector Nodes */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left Orbital Nodes */}
          <div className="lg:col-span-3 space-y-3 order-2 lg:order-1">
            {sectors.slice(0, 2).map((sec) => {
              const selected = activeSector === sec.key;
              return (
                <button
                  key={sec.key}
                  type="button"
                  onClick={() => setActiveSector(sec.key)}
                  className={`w-full p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                    selected
                      ? 'bg-[#F5A623]/12 border-[#F5A623]/60 shadow-[0_0_20px_rgba(245,166,35,0.12)]'
                      : `${subSurface} hover:border-[#F5A623]/40`
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className={`text-[11px] font-mono uppercase tracking-wider ${mutedColor}`}>{sec.label}</span>
                    {sec.icon}
                  </div>
                  <div className={`text-lg font-bold font-mono ${headingColor}`}>{sec.metric}</div>
                  <div className={`text-[11px] mt-0.5 truncate ${mutedColor}`}>{sec.sub}</div>
                </button>
              );
            })}
          </div>

          {/* Center: AURA Holographic Face + Live Voice Readout */}
          <div className="lg:col-span-6 flex flex-col items-center gap-4 order-1 lg:order-2">
            <AuraCoreOrb
              state={orbState}
              onClick={toggleLiveVoiceConversation}
              disabled={!speechState.micSupported}
              size="lg"
            />

            <div className={`w-full max-w-md p-3.5 rounded-2xl border text-center text-xs leading-relaxed ${subSurface}`}>
              <p className={headingColor}>
                {speechState.interimText
                  ? `"${speechState.interimText}"`
                  : latestAuraMsg?.text || 'Tap my face to speak, or ask me anything below.'}
              </p>
            </div>
          </div>

          {/* Right Orbital Nodes */}
          <div className="lg:col-span-3 space-y-3 order-3">
            {sectors.slice(2, 4).map((sec) => {
              const selected = activeSector === sec.key;
              return (
                <button
                  key={sec.key}
                  type="button"
                  onClick={() => setActiveSector(sec.key)}
                  className={`w-full p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                    selected
                      ? 'bg-[#F5A623]/12 border-[#F5A623]/60 shadow-[0_0_20px_rgba(245,166,35,0.12)]'
                      : `${subSurface} hover:border-[#F5A623]/40`
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className={`text-[11px] font-mono uppercase tracking-wider ${mutedColor}`}>{sec.label}</span>
                    {sec.icon}
                  </div>
                  <div className={`text-lg font-bold font-mono ${headingColor}`}>{sec.metric}</div>
                  <div className={`text-[11px] mt-0.5 truncate ${mutedColor}`}>{sec.sub}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sleek Command / Voice Input Bar */}
        <div className="mt-6 max-w-2xl mx-auto space-y-2.5">
          <form onSubmit={handleCommandSubmit} className="flex items-center gap-2">
            {speechState.micSupported && (
              <button
                type="button"
                onClick={toggleLiveVoiceConversation}
                title={speechState.liveMode ? 'Stop voice' : 'Speak to AURA'}
                className={`p-2.5 rounded-xl border cursor-pointer transition-all shrink-0 ${
                  speechState.liveMode
                    ? 'bg-[#F5A623] border-[#F4F1EA]/40 text-[#0E0E10]'
                    : `${subSurface} text-[#F5A623] hover:border-[#F5A623]/50`
                }`}
              >
                <Mic className={`w-4 h-4 ${speechState.listening ? 'animate-pulse' : ''}`} />
              </button>
            )}
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              placeholder="Ask AURA anything (e.g., 'What is AuraHealth?', 'Open EMS', 'Open Beds')..."
              className={`flex-1 px-4 py-2.5 rounded-xl border text-xs sm:text-sm outline-none transition-colors ${
                isDark
                  ? 'bg-[#0E0E10]/85 border-[#F5A623]/25 text-[#F4F1EA] placeholder:text-[#D4A373]/45 focus:border-[#F5A623]/70'
                  : 'bg-white border-amber-900/20 text-stone-900 placeholder:text-stone-400 focus:border-amber-600'
              }`}
            />
            <button
              type="submit"
              disabled={isAnalyzing}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#D4A373] hover:brightness-110 text-[#0E0E10] text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ask</span>
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-mono">
            {['What is AURA?', 'What is AuraHealth?', 'Inbound EMS?', 'Open EMS'].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => void handleUserMessageForAura(chip, { setActiveTab: handleTabRoute, setIsDark: () => {} })}
                className={`px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                  isDark
                    ? 'bg-[#0E0E10]/60 border-[#F5A623]/15 text-[#D4A373] hover:border-[#F5A623]/45 hover:text-[#F4F1EA]'
                    : 'bg-white/70 border-amber-900/15 text-stone-700 hover:border-amber-600'
                }`}
              >
                {chip}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* INTERACTIVE SECTOR INSPECTOR (Dynamically changes when you click any Orbital Node) */}
      <div className={`p-5 sm:p-6 rounded-2xl space-y-4 ${cardClass}`}>
        <div className="flex items-center justify-between border-b border-[#F5A623]/15 pb-3">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#F5A623] font-semibold">
            <span>
              {activeSector === 'ems' && 'Live EMS Corridor Inspector'}
              {activeSector === 'beds' && 'Interactive Bed Matrix (Tap to Toggle)'}
              {activeSector === 'doctors' && 'On-Shift Specialists (Tap Bell to Page)'}
              {activeSector === 'blood' && 'Blood Bank Reserve'}
            </span>
          </div>
          <button
            onClick={() =>
              handleTabRoute(
                activeSector === 'ems' ? 'ambulances' : activeSector === 'doctors' ? 'doctors' : 'resources'
              )
            }
            className="text-xs font-mono text-[#D4A373] hover:text-[#F5A623] flex items-center gap-1 cursor-pointer"
          >
            <span>Open Full View</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {activeSector === 'ems' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {fleet.length > 0 ? (
              fleet.slice(0, 4).map((u) => (
                <div key={u.id} className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${subSurface}`}>
                  <div className="min-w-0">
                    <div className={`text-sm font-bold ${headingColor}`}>{u.callSign} · ETA {u.etaMins}m</div>
                    <div className={`text-xs truncate ${mutedColor}`}>{u.patientSummary.chiefComplaint} &rarr; {u.requiredResources.destinationBay}</div>
                  </div>
                  <span className="text-[10px] font-mono px-2.5 py-1 rounded-full bg-[#F5A623]/15 text-[#F5A623] shrink-0">
                    AURA Staged
                  </span>
                </div>
              ))
            ) : (
              jarvisLogs.slice(0, 2).map((log) => (
                <div key={log.id} className={`p-3.5 rounded-xl border text-xs ${subSurface}`}>
                  <div className="font-mono text-[10px] text-[#F5A623] mb-1">{log.category} · {log.time}</div>
                  <div className={headingColor}>{log.message}</div>
                </div>
              ))
            )}
          </div>
        )}

        {activeSector === 'beds' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
            {beds.slice(0, 12).map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => handleToggleBed(b.id)}
                className={`p-3 rounded-xl border text-left font-mono text-xs cursor-pointer transition-all ${
                  b.status === 'Available'
                    ? 'bg-[#F5A623]/12 border-[#F5A623]/45 text-[#F5A623]'
                    : `${subSurface} opacity-75`
                }`}
              >
                <div className={`font-bold ${headingColor}`}>{b.id}</div>
                <div className="text-[10px] mt-0.5">{b.status}</div>
              </button>
            ))}
          </div>
        )}

        {activeSector === 'doctors' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {initialDoctors.slice(0, 6).map((doc) => (
              <div key={doc.id} className={`p-3.5 rounded-xl border flex items-center justify-between gap-2 ${subSurface}`}>
                <div className="min-w-0">
                  <div className={`text-xs font-bold truncate ${headingColor}`}>{doc.name}</div>
                  <div className={`text-[11px] truncate ${mutedColor}`}>{doc.specialty}</div>
                </div>
                <button
                  onClick={() => {
                    speakAsAura(`Paging ${doc.name} on ${doc.pager}.`, { interrupt: true });
                    showToast(`AURA paged ${doc.name} (${doc.pager}).`);
                  }}
                  className="p-2 rounded-lg border border-[#F5A623]/30 text-[#F5A623] hover:bg-[#F5A623]/15 cursor-pointer shrink-0"
                  title={`Page ${doc.name}`}
                >
                  <Bell className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {activeSector === 'blood' && (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap gap-3">
              {blood.slice(0, 4).map((b) => (
                <div key={b.bloodType} className={`px-4 py-3 rounded-xl border font-mono text-xs ${subSurface}`}>
                  <span className={`font-bold text-sm ${headingColor}`}>{b.bloodType}</span>
                  <span className="ml-2 text-[#F5A623]">{b.prbcUnits}u</span>
                </div>
              ))}
            </div>
            <button
              onClick={handleRestockOminus}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#D4A373] text-[#0E0E10] text-xs font-bold cursor-pointer hover:brightness-110"
            >
              +2 Units O- Reserve
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
