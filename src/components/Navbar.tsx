import React, { useEffect, useState } from 'react';
import { ActiveTab } from '../types/aura';
import { getAuraSpeechState, setVoiceEnabled, toggleLiveVoiceConversation } from '../utils/auraVoice';
import { Printer, Sun, Moon, LayoutDashboard, BedDouble, Truck, Stethoscope, Activity, Volume2, VolumeX, Cpu, Mic, MicOff } from 'lucide-react';

interface NavbarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  onCopyAll: () => void;
  onPrint: () => void;
  copied: boolean;
  isDark: boolean;
  toggleTheme: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  onPrint,
  isDark,
  toggleTheme
}) => {
  const [speechState, setSpeechState] = useState(() => getAuraSpeechState());

  useEffect(() => {
    const syncVoice = () => setSpeechState(getAuraSpeechState());
    window.addEventListener('aura_voice_state', syncVoice);
    return () => window.removeEventListener('aura_voice_state', syncVoice);
  }, []);

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
    { id: 'command_center', label: 'AURA HUD', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
    { id: 'ambulances', label: 'EMS Ambulances', icon: <Truck className="w-3.5 h-3.5" /> },
    { id: 'resources', label: 'Resources', icon: <BedDouble className="w-3.5 h-3.5" /> },
    { id: 'doctors', label: 'Doctors', icon: <Stethoscope className="w-3.5 h-3.5" /> },
    { id: 'aura', label: 'AURA Console', icon: <Cpu className="w-3.5 h-3.5" /> },
  ];

  const showLiveCaption =
    Boolean(speechState.micError) ||
    Boolean(speechState.interimText) ||
    (speechState.speaking && Boolean(speechState.text)) ||
    speechState.liveMode;

  return (
    <header className={`sticky top-0 z-50 transition-colors border-b backdrop-blur-xl ${
      isDark
        ? 'bg-[#0E0E10]/85 border-[#F5A623]/15 text-[#F4F1EA] shadow-lg shadow-black/40'
        : 'bg-[#F4F1EA]/90 border-amber-900/15 text-[#141418] shadow-xs'
    }`}>
      {/* Primary Top Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        {/* Zone 1: Brand Wordmark + Brushed Amber Emblem */}
        <button
          onClick={() => setActiveTab('command_center')}
          className="flex items-center gap-2.5 cursor-pointer text-left shrink-0 group"
        >
          <span className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all border ${
            isDark
              ? 'bg-gradient-to-br from-[#F5A623] to-[#D4A373] text-[#0E0E10] border-[#F4F1EA]/25 shadow-[0_0_18px_rgba(245,166,35,0.28)]'
              : 'bg-gradient-to-br from-[#D98A16] to-[#B57B45] text-white border-amber-700/20'
          }`}>
            <Activity className="w-4 h-4 stroke-[2.5]" />
          </span>
          <span className={`text-lg font-bold tracking-tight transition-colors ${
            isDark ? 'text-[#F4F1EA] group-hover:text-[#F5A623]' : 'text-[#141418] group-hover:text-amber-700'
          }`}>
            Aura<span className="text-[#F5A623]">Health</span>
          </span>
        </button>

        {/* Zone 2: Pill Navigation Links (Desktop) */}
        <nav className={`hidden lg:flex items-center gap-1 p-1 rounded-xl border font-mono text-xs ${
          isDark
            ? 'bg-[#141418]/90 border-[#F5A623]/15'
            : 'bg-stone-200/70 border-amber-900/15'
        }`}>
          {navItems.map(item => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                  isActive
                    ? isDark
                      ? 'bg-[#F5A623]/15 text-[#F5A623] border border-[#F5A623]/40 shadow-xs'
                      : 'bg-white text-amber-800 border border-amber-500/30 font-semibold shadow-xs'
                    : isDark
                      ? 'text-[#D4A373]/75 hover:text-[#F4F1EA] hover:bg-white/5 border border-transparent'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-white/60 border border-transparent'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Real-Time Talk to AURA + Audio Mute + Theme + Print */}
        <div className="flex items-center gap-2 shrink-0">
          {speechState.micSupported && (
            <button
              onClick={toggleLiveVoiceConversation}
              title={speechState.liveMode ? 'Stop talking to AURA' : 'Talk to AURA in real time'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-mono font-semibold cursor-pointer transition-all ${
                speechState.liveMode
                  ? 'bg-[#F5A623] border-[#F4F1EA]/40 text-[#0E0E10] shadow-[0_0_16px_rgba(245,166,35,0.4)]'
                  : isDark
                    ? 'bg-[#F5A623]/12 border-[#F5A623]/35 text-[#F5A623] hover:bg-[#F5A623]/20'
                    : 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
              }`}
            >
              {speechState.liveMode ? (
                <Mic className="w-3.5 h-3.5 animate-pulse" />
              ) : (
                <MicOff className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {speechState.liveMode ? (speechState.listening ? 'LISTENING' : 'LIVE MIC') : 'Talk to AURA'}
              </span>
            </button>
          )}

          <button
            onClick={() => setVoiceEnabled(!speechState.enabled)}
            title={speechState.enabled ? 'Mute AURA voice output' : 'Enable AURA voice output'}
            className={`p-2 rounded-xl border transition-all cursor-pointer ${
              speechState.enabled
                ? isDark
                  ? 'bg-[#141418] border-[#F5A623]/25 text-[#F5A623] hover:border-[#F5A623]/50'
                  : 'bg-white border-amber-900/20 text-amber-700 hover:bg-amber-50'
                : isDark
                  ? 'bg-[#141418] border-white/10 text-stone-500'
                  : 'bg-stone-100 border-stone-200 text-stone-400'
            }`}
          >
            {speechState.enabled ? (
              <Volume2 className={`w-4 h-4 ${speechState.speaking ? 'animate-pulse' : ''}`} />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
          </button>

          <button
            onClick={toggleTheme}
            title={isDark ? 'Switch to Warm Porcelain Theme' : 'Switch to Matte Graphite HUD'}
            className={`p-2 rounded-xl border transition-all cursor-pointer ${
              isDark
                ? 'bg-[#141418] border-[#F5A623]/20 text-[#D4A373] hover:border-[#F5A623]/45'
                : 'bg-white border-amber-900/20 text-stone-700 hover:bg-stone-100'
            }`}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            onClick={onPrint}
            title="Print or export clinical operations dossier"
            className="hidden md:flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0E0E10] bg-gradient-to-r from-[#F5A623] to-[#D4A373] hover:brightness-110 rounded-xl transition-all cursor-pointer shadow-sm"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* Live Two-Way Speech Caption Strip */}
      {showLiveCaption && (
        <div className={`border-t px-4 py-2 text-xs font-mono flex items-center justify-center gap-2 ${
          speechState.micError
            ? 'bg-rose-950/75 border-rose-500/40 text-rose-200'
            : isDark
              ? 'bg-[#141418]/95 border-[#F5A623]/20 text-[#F4F1EA]'
              : 'bg-amber-50/90 border-amber-300/60 text-stone-900'
        }`}>
          {speechState.micError ? (
            <span>{speechState.micError}</span>
          ) : speechState.speaking && speechState.text ? (
            <>
              <span className="h-2 w-2 rounded-full bg-[#F5A623] animate-ping shrink-0" />
              <span className="font-bold text-[#F5A623] shrink-0">AURA:</span>
              <span className="truncate max-w-4xl">{speechState.text}</span>
            </>
          ) : speechState.interimText ? (
            <>
              <span className="h-2 w-2 rounded-full bg-[#D4A373] animate-ping shrink-0" />
              <span className="font-bold text-[#D4A373] shrink-0">YOU:</span>
              <span className="truncate max-w-4xl italic">{speechState.interimText}</span>
            </>
          ) : (
            <>
              <span className="h-2 w-2 rounded-full bg-[#F5A623] animate-pulse shrink-0" />
              <span>AURA Live Mic Active — Speak anytime (e.g., &ldquo;What is AuraHealth?&rdquo; or &ldquo;Open EMS&rdquo;)</span>
            </>
          )}
        </div>
      )}

      {/* Responsive Secondary Navigation Strip */}
      <div className={`lg:hidden flex items-center gap-1.5 px-4 py-2 overflow-x-auto scrollbar-none border-t ${
        isDark ? 'border-[#F5A623]/15 bg-[#0E0E10]/95' : 'border-amber-900/15 bg-[#F4F1EA]/95'
      }`}>
        {navItems.map(item => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap rounded-lg font-mono transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#F5A623] text-[#0E0E10] font-bold shadow-xs'
                  : isDark
                    ? 'text-[#D4A373]/80 hover:text-[#F4F1EA] bg-[#141418] border border-[#F5A623]/15'
                    : 'text-stone-600 hover:text-stone-900 bg-white border border-amber-900/15'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </header>
  );
};
