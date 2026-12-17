import React, { useState, useEffect } from 'react';
import { initialBeds, initialBloodInventory } from '../data/mockDiagnosticData';
import { loadAmbulanceDispatches, fetchRemoteAmbulances, saveAmbulanceDispatches } from '../utils/ambulanceStorage';
import { initialDoctors } from '../data/mockDoctorData';
import {
  autoHandleDispatchesWithJarvis,
  autoOptimizeResourcesWithJarvis,
  loadJarvisLogs,
  JarvisLogEntry,
} from '../utils/jarvisEngine';
import { getAuraSpeechState, toggleLiveVoiceConversation } from '../utils/auraVoice';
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
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface CommandCenterViewProps {
  isDark?: boolean;
  onNavigateToAmbulances?: () => void;
  onNavigateToDoctors?: () => void;
  onNavigateToTab?: (tab: ActiveTab) => void;
}

type WardKey = 'icu' | 'isolation' | 'trauma' | 'stepdown';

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
  const [selectedWard, setSelectedWard] = useState<WardKey | null>(null);
  const [commandInput, setCommandInput] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );

  const [{ nextBeds: autoBeds, nextBlood: autoBlood }] = useState(() =>
    autoOptimizeResourcesWithJarvis(initialBeds, initialBloodInventory, [], loadAmbulanceDispatches())
  );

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

  const orbState: AuraOrbState = speechState.liveMode && speechState.listening
    ? 'listening'
    : isAnalyzing
      ? 'analyzing'
      : speechState.speaking
        ? 'responding'
        : 'idle';

  const totalBeds = autoBeds.length;
  const occupiedBeds = autoBeds.filter(b => b.status === 'Occupied').length;
  const openBeds = totalBeds - occupiedBeds;
  const occupancyRate = Math.round((occupiedBeds / totalBeds) * 100);
  const totalOminus = autoBlood.find(b => b.bloodType === 'O-')?.prbcUnits || 0;
  const inboundUnits = fleet.filter(u => u.status === 'Inbound to Hospital');
  const availableDocs = initialDoctors.filter(d => d.status === 'Available').length;
  const closestAmbulance = inboundUnits[0] || fleet[0];
  const latestAuraMsg = [...chatHistory].reverse().find(m => m.sender === 'aura');

  const wards: { key: WardKey; name: string; open: number; total: number; beds: typeof autoBeds }[] = [
    {
      key: 'icu',
      name: 'ICU Floor',
      open: autoBeds.filter(b => b.ward.includes('ICU') && b.status === 'Available').length,
      total: autoBeds.filter(b => b.ward.includes('ICU')).length,
      beds: autoBeds.filter(b => b.ward.includes('ICU')),
    },
    {
      key: 'isolation',
      name: 'Isolation',
      open: autoBeds.filter(b => b.ward.includes('Isolation') && b.status === 'Available').length,
      total: autoBeds.filter(b => b.ward.includes('Isolation')).length,
      beds: autoBeds.filter(b => b.ward.includes('Isolation')),
    },
    {
      key: 'trauma',
      name: 'Trauma Bays',
      open: autoBeds.filter(b => (b.ward.includes('Trauma') || b.ward.includes('Emergency')) && b.status === 'Available').length,
      total: autoBeds.filter(b => b.ward.includes('Trauma') || b.ward.includes('Emergency')).length,
      beds: autoBeds.filter(b => b.ward.includes('Trauma') || b.ward.includes('Emergency')),
    },
    {
      key: 'stepdown',
      name: 'Step-Down',
      open: autoBeds.filter(b => !b.ward.includes('ICU') && !b.ward.includes('Isolation') && !b.ward.includes('Trauma') && !b.ward.includes('Emergency') && b.status === 'Available').length,
      total: autoBeds.filter(b => !b.ward.includes('ICU') && !b.ward.includes('Isolation') && !b.ward.includes('Trauma') && !b.ward.includes('Emergency')).length,
      beds: autoBeds.filter(b => !b.ward.includes('ICU') && !b.ward.includes('Isolation') && !b.ward.includes('Trauma') && !b.ward.includes('Emergency')),
    },
  ];

  const cardClass = isDark ? 'hud-card' : 'hud-card-light';
  const headingColor = isDark ? 'text-[#F4F1EA]' : 'text-[#141418]';
  const mutedColor = isDark ? 'text-[#D4A373]/75' : 'text-stone-500';
  const subSurface = isDark ? 'bg-[#0E0E10]/70 border-[#F5A623]/12' : 'bg-stone-100/80 border-amber-900/15';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Top HUD Status Bar & Compact KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => handleTabRoute('resources')}
          className={`p-4 rounded-2xl text-left transition-all cursor-pointer hover:border-[#F5A623]/40 ${cardClass}`}
        >
          <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider mb-2">
            <span className={mutedColor}>Open Beds</span>
            <BedDouble className="w-4 h-4 text-[#F5A623]" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className={`text-2xl font-bold font-mono tabular-nums ${headingColor}`}>
              {openBeds}<span className="text-xs font-normal opacity-50">/{totalBeds}</span>
            </span>
            <span className="text-[11px] font-mono text-[#F5A623] bg-[#F5A623]/10 px-2 py-0.5 rounded-full">
              {occupancyRate}% occ
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={onNavigateToAmbulances}
          className={`p-4 rounded-2xl text-left transition-all cursor-pointer hover:border-rose-400/50 ${cardClass}`}
        >
          <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider mb-2">
            <span className={mutedColor}>Inbound EMS</span>
            <Truck className="w-4 h-4 text-rose-400" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-rose-400">
              {inboundUnits.length}
            </span>
            <span className="text-[11px] font-mono text-[#D4A373] truncate">
              {closestAmbulance ? `${closestAmbulance.callSign} · ${closestAmbulance.etaMins}m` : 'Radar Clear'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={onNavigateToDoctors}
          className={`p-4 rounded-2xl text-left transition-all cursor-pointer hover:border-[#F5A623]/40 ${cardClass}`}
        >
          <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider mb-2">
            <span className={mutedColor}>Specialists</span>
            <Stethoscope className="w-4 h-4 text-[#D4A373]" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className={`text-2xl font-bold font-mono tabular-nums ${headingColor}`}>
              {availableDocs}<span className="text-xs font-normal opacity-50">/{initialDoctors.length}</span>
            </span>
            <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
              +100% cov
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleTabRoute('resources')}
          className={`p-4 rounded-2xl text-left transition-all cursor-pointer hover:border-[#F5A623]/40 ${cardClass}`}
        >
          <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider mb-2">
            <span className={mutedColor}>O- Reserve</span>
            <Droplet className="w-4 h-4 text-[#F5A623]" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#F5A623]">
              {totalOminus} <span className="text-xs font-normal opacity-60">units</span>
            </span>
            <span className="text-[11px] font-mono text-[#D4A373] flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {currentTime}
            </span>
          </div>
        </button>
      </div>

      {actionToast && (
        <div className={`p-3.5 rounded-xl border text-xs font-mono flex items-center gap-2 ${
          isDark ? 'bg-[#F5A623]/10 border-[#F5A623]/35 text-[#F4F1EA]' : 'bg-amber-50 border-amber-300 text-stone-900'
        }`}>
          <CheckCircle2 className="w-4 h-4 text-[#F5A623] shrink-0" />
          <span>{actionToast}</span>
        </div>
      )}

      {/* Symmetrical 3-Column HUD: Left Analytics | Centerpiece AURA Core | Right Operations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* LEFT FLANK (3 Cols): Acuity Sparkline + Ward Matrix */}
        <div className="lg:col-span-3 space-y-5 order-2 lg:order-1">
          {/* Minimalist Vector Sparkline Card */}
          <div className={`p-5 rounded-2xl space-y-3 ${cardClass}`}>
            <div className="flex items-center justify-between">
              <span className={`text-[11px] font-mono uppercase tracking-wider ${mutedColor}`}>
                Throughput Index
              </span>
              <span className="text-[11px] font-mono font-semibold text-[#F5A623] flex items-center gap-0.5">
                +12.4% <ArrowUpRight className="w-3 h-3" />
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className={`text-2xl font-bold font-mono tabular-nums ${headingColor}`}>94.8%</span>
              <span className={`text-[11px] ${mutedColor}`}>nominal</span>
            </div>
            {/* Warm Amber Gradient SVG Sparkline */}
            <svg viewBox="0 0 220 56" className="w-full h-14 overflow-visible">
              <defs>
                <linearGradient id="auraAmberGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F5A623" stopOpacity="0.38" />
                  <stop offset="100%" stopColor="#F5A623" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <path
                d="M 0 42 L 28 36 L 56 39 L 84 26 L 112 30 L 140 18 L 168 22 L 196 10 L 220 12 L 220 56 L 0 56 Z"
                fill="url(#auraAmberGrad)"
              />
              <path
                d="M 0 42 L 28 36 L 56 39 L 84 26 L 112 30 L 140 18 L 168 22 L 196 10 L 220 12"
                fill="none"
                stroke="#F5A623"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="220" cy="12" r="3" fill="#F4F1EA" stroke="#F5A623" strokeWidth="1.5" />
            </svg>
          </div>

          {/* Ward Capacity Compact Progress Bars */}
          <div className={`p-5 rounded-2xl space-y-3 ${cardClass}`}>
            <div className="flex items-center justify-between">
              <span className={`text-[11px] font-mono uppercase tracking-wider ${mutedColor}`}>
                Ward Capacity
              </span>
              <button
                onClick={() => handleTabRoute('resources')}
                className="text-[11px] font-mono text-[#F5A623] hover:underline cursor-pointer"
              >
                Matrix &rarr;
              </button>
            </div>

            <div className="space-y-2.5">
              {wards.map((ward) => {
                const isSelected = selectedWard === ward.key;
                const fillPct = ward.total > 0 ? Math.round(((ward.total - ward.open) / ward.total) * 100) : 0;
                return (
                  <div key={ward.key} className={`rounded-xl border ${subSurface}`}>
                    <button
                      type="button"
                      onClick={() => setSelectedWard(isSelected ? null : ward.key)}
                      className="w-full p-2.5 text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className={`font-medium ${headingColor}`}>{ward.name}</span>
                        <span className="font-mono text-[11px] text-[#D4A373] flex items-center gap-1">
                          {ward.open}/{ward.total}
                          {isSelected ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        </span>
                      </div>
                      <div className="w-full bg-white/10 h-1 rounded-full overflow-hidden">
                        <div
                          className="bg-gradient-to-r from-[#F5A623] to-[#D4A373] h-full rounded-full"
                          style={{ width: `${fillPct}%` }}
                        />
                      </div>
                    </button>
                    {isSelected && (
                      <div className="px-2.5 pb-2.5 pt-1 space-y-1 border-t border-[#F5A623]/10">
                        {ward.beds.slice(0, 3).map((b) => (
                          <div key={b.id} className="flex items-center justify-between text-[10px] font-mono">
                            <span className={headingColor}>{b.id}</span>
                            <span className={b.status === 'Available' ? 'text-[#F5A623]' : 'opacity-50'}>
                              {b.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* CENTERPIECE (6 Cols): AURA Living Core + Sleek Command/Chat Bar */}
        <div className={`lg:col-span-6 p-6 sm:p-7 rounded-2xl flex flex-col items-center justify-between gap-6 order-1 lg:order-2 relative overflow-hidden ${cardClass}`}>
          <div className="w-full flex items-center justify-between text-[11px] font-mono">
            <span className="text-[#F5A623] tracking-widest uppercase font-semibold">
              AURA · Autonomous Core
            </span>
            <span className={mutedColor}>
              {closestAmbulance ? `EMS: ${closestAmbulance.callSign} (${closestAmbulance.etaMins}m)` : 'EMS: Standby'}
            </span>
          </div>

          {/* Centerpiece Orbital Core */}
          <div className="py-2 flex flex-col items-center">
            <AuraCoreOrb
              state={orbState}
              onClick={toggleLiveVoiceConversation}
              disabled={!speechState.micSupported}
              size="lg"
            />
          </div>

          {/* Live AURA Readout / Latest Response */}
          <div className={`w-full p-3.5 rounded-xl border text-xs leading-relaxed ${subSurface}`}>
            <div className="flex items-center justify-between text-[10px] font-mono text-[#F5A623] mb-1">
              <span>{speechState.interimText ? 'OPERATOR VOICE' : 'AURA TELEMETRY'}</span>
              <span>{latestAuraMsg?.time || currentTime}</span>
            </div>
            <p className={`${headingColor} line-clamp-2`}>
              {speechState.interimText
                ? `"${speechState.interimText}"`
                : latestAuraMsg?.text || 'AURA core online. Ask me anything or tap the orb to speak.'}
            </p>
          </div>

          {/* Sleek Command / Chat Bar */}
          <div className="w-full space-y-2.5">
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
                placeholder="Ask AURA anything (e.g., 'What is AuraHealth?', 'Open EMS')..."
                className={`flex-1 px-4 py-2.5 rounded-xl border text-xs sm:text-sm outline-none transition-colors ${
                  isDark
                    ? 'bg-[#0E0E10]/85 border-[#F5A623]/20 text-[#F4F1EA] placeholder:text-[#D4A373]/45 focus:border-[#F5A623]/65'
                    : 'bg-white border-amber-900/20 text-stone-900 placeholder:text-stone-400 focus:border-amber-600'
                }`}
              />
              <button
                type="submit"
                disabled={isAnalyzing}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#D4A373] hover:brightness-110 text-[#0E0E10] text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>

            {/* Quick Command Chips */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-mono">
              {['What is AURA?', 'Inbound EMS?', 'Bed Status', 'Blood & Doctors'].map((chip) => (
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

        {/* RIGHT FLANK (3 Cols): AURA Decisions Feed + On-Shift Specialists */}
        <div className="lg:col-span-3 space-y-5 order-3">
          {/* Autonomous Decisions Feed */}
          <div className={`p-5 rounded-2xl space-y-3 ${cardClass}`}>
            <div className="flex items-center justify-between">
              <span className={`text-[11px] font-mono uppercase tracking-wider ${mutedColor}`}>
                AURA Actions
              </span>
              <span className="h-1.5 w-1.5 rounded-full bg-[#F5A623] animate-pulse" />
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {jarvisLogs.slice(0, 4).map((log) => (
                <div key={log.id} className={`p-2.5 rounded-xl border text-[11px] ${subSurface}`}>
                  <div className="flex items-center justify-between font-mono text-[10px] text-[#F5A623] mb-0.5">
                    <span>{log.category}</span>
                    <span className="opacity-65">{log.time}</span>
                  </div>
                  <p className={`${headingColor} opacity-90 leading-snug line-clamp-2`}>{log.message}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Specialists On Shift */}
          <div className={`p-5 rounded-2xl space-y-3 ${cardClass}`}>
            <div className="flex items-center justify-between">
              <span className={`text-[11px] font-mono uppercase tracking-wider ${mutedColor}`}>
                On-Shift Leads
              </span>
              {onNavigateToDoctors && (
                <button
                  onClick={onNavigateToDoctors}
                  className="text-[11px] font-mono text-[#F5A623] hover:underline cursor-pointer"
                >
                  Roster &rarr;
                </button>
              )}
            </div>

            <div className="space-y-2">
              {initialDoctors.slice(0, 3).map((doc) => (
                <div key={doc.id} className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${subSurface}`}>
                  <div className="min-w-0">
                    <div className={`text-xs font-semibold truncate ${headingColor}`}>{doc.name}</div>
                    <div className={`text-[10px] truncate ${mutedColor}`}>{doc.specialty}</div>
                  </div>
                  <button
                    onClick={() => showToast(`AURA paged ${doc.name} (${doc.pager}).`)}
                    title={`Page ${doc.name}`}
                    className="p-1.5 rounded-lg border border-[#F5A623]/25 text-[#F5A623] hover:bg-[#F5A623]/15 cursor-pointer shrink-0 transition-colors"
                  >
                    <Bell className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
