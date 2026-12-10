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
    { id: 'command_center', label: 'Command Center', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
    { id: 'ambulances', label: 'EMS Ambulances', icon: <Truck className="w-3.5 h-3.5" /> },
    { id: 'resources', label: 'Resource Management', icon: <BedDouble className="w-3.5 h-3.5" /> },
    { id: 'doctors', label: 'Doctor Allocation', icon: <Stethoscope className="w-3.5 h-3.5" /> },
    { id: 'aura', label: 'AURA AI', icon: <Cpu className="w-3.5 h-3.5" /> },
  ];

  const showLiveCaption =
    Boolean(speechState.micError) ||
    Boolean(speechState.interimText) ||
    (speechState.speaking && Boolean(speechState.text)) ||
    speechState.liveMode;

  return (
    <header className={`sticky top-0 z-50 transition-colors border-b backdrop-blur-xl ${
      isDark
        ? 'bg-[#060A12]/80 border-slate-800/80 text-slate-100 shadow-lg shadow-black/20'
        : 'bg-white/85 border-slate-200/90 text-slate-800 shadow-xs'
    }`}>
      {/* Primary Top Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        {/* Zone 1: Brand Wordmark + Emblem */}
        <button
          onClick={() => setActiveTab('command_center')}
          className="flex items-center gap-2.5 cursor-pointer text-left shrink-0 group"
        >
          <span className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all shadow-sm ${
            isDark
              ? 'bg-gradient-to-br from-teal-400 to-emerald-500 text-slate-950 shadow-teal-500/25 group-hover:shadow-teal-400/40'
              : 'bg-gradient-to-br from-teal-600 to-emerald-600 text-white shadow-teal-600/20'
          }`}>
            <Activity className="w-4 h-4 stroke-[2.5]" />
          </span>
          <span className={`text-lg font-bold tracking-tight transition-colors ${
            isDark ? 'text-white group-hover:text-teal-300' : 'text-slate-900 group-hover:text-teal-700'
          }`}>
            Aura<span className={isDark ? 'text-teal-400' : 'text-teal-600'}>Health</span>
          </span>
        </button>

        {/* Zone 2: Pill Navigation Links (Desktop) */}
        <nav className={`hidden lg:flex items-center gap-1 p-1 rounded-xl border font-mono text-xs ${
          isDark
            ? 'bg-slate-900/70 border-slate-800/80'
            : 'bg-slate-100/90 border-slate-200/80'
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
                      ? 'bg-teal-500/15 text-teal-300 border border-teal-500/40 shadow-xs shadow-teal-500/10'
                      : 'bg-white text-teal-700 border border-teal-200/80 font-semibold shadow-xs'
                    : isDark
                      ? 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60 border border-transparent'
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
                  ? 'bg-rose-500/20 border-rose-500/50 text-rose-400 shadow-sm shadow-rose-500/20'
                  : isDark
                    ? 'bg-teal-500/15 border-teal-500/40 text-teal-300 hover:bg-teal-500/25'
                    : 'bg-teal-50 border-teal-200 text-teal-800 hover:bg-teal-100'
              }`}
            >
              {speechState.liveMode ? (
                <Mic className="w-3.5 h-3.5 text-rose-400 animate-pulse" />
              ) : (
                <MicOff className="w-3.5 h-3.5 text-teal-500" />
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
                  ? 'bg-slate-900/80 border-slate-700/80 text-teal-400 hover:bg-slate-800'
                  : 'bg-slate-100 border-slate-200 text-teal-700 hover:bg-slate-200'
                : isDark
                  ? 'bg-slate-900/80 border-slate-800 text-slate-500'
                  : 'bg-slate-100 border-slate-200 text-slate-400'
            }`}
          >
            {speechState.enabled ? (
              <Volume2 className={`w-4 h-4 ${speechState.speaking ? 'animate-pulse text-emerald-400' : ''}`} />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
          </button>

          <button
            onClick={toggleTheme}
            title={isDark ? 'Switch to Clinical Light Theme' : 'Switch to Obsidian Dark Theme'}
            className={`p-2 rounded-xl border transition-all cursor-pointer ${
              isDark
                ? 'bg-slate-900/80 border-slate-700/80 text-amber-300 hover:bg-slate-800 hover:border-slate-600'
                : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            onClick={onPrint}
            title="Print or export clinical operations dossier"
            className="hidden md:flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 rounded-xl transition-all cursor-pointer shadow-sm shadow-teal-600/20"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* Live Two-Way Speech Caption Strip (Visible across all tabs) */}
      {showLiveCaption && (
        <div className={`border-t px-4 py-2 text-xs font-mono flex items-center justify-center gap-2 ${
          speechState.micError
            ? 'bg-rose-950/70 border-rose-500/40 text-rose-200'
            : speechState.interimText || speechState.listening
              ? isDark ? 'bg-rose-950/35 border-rose-500/25 text-rose-200' : 'bg-rose-50 border-rose-200 text-rose-900'
              : isDark ? 'bg-teal-950/60 border-teal-500/30 text-teal-200' : 'bg-teal-50 border-teal-200 text-teal-900'
        }`}>
          {speechState.micError ? (
            <span>{speechState.micError}</span>
          ) : speechState.speaking && speechState.text ? (
            <>
              <span className="h-2 w-2 rounded-full bg-teal-400 animate-ping shrink-0" />
              <span className="font-bold shrink-0">AURA:</span>
              <span className="truncate max-w-4xl">{speechState.text}</span>
            </>
          ) : speechState.interimText ? (
            <>
              <span className="h-2 w-2 rounded-full bg-rose-400 animate-ping shrink-0" />
              <span className="font-bold shrink-0">YOU:</span>
              <span className="truncate max-w-4xl italic">{speechState.interimText}</span>
            </>
          ) : (
            <>
              <span className="h-2 w-2 rounded-full bg-rose-400 animate-pulse shrink-0" />
              <span>AURA Live Mic Active — Speak anytime (e.g., &ldquo;Any incoming ambulances?&rdquo; or &ldquo;Open EMS tab&rdquo;)</span>
            </>
          )}
        </div>
      )}

      {/* Responsive Secondary Navigation Strip */}
      <div className={`lg:hidden flex items-center gap-1.5 px-4 py-2 overflow-x-auto scrollbar-none border-t ${
        isDark ? 'border-slate-800/80 bg-[#060A12]/90' : 'border-slate-200/80 bg-slate-50/90'
      }`}>
        {navItems.map(item => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap rounded-lg font-mono transition-all cursor-pointer ${
                isActive
                  ? isDark
                    ? 'bg-teal-500 text-slate-950 font-bold shadow-xs'
                    : 'bg-teal-600 text-white font-bold shadow-xs'
                  : isDark
                    ? 'text-slate-400 hover:text-slate-200 bg-slate-900/70 border border-slate-800/70'
                    : 'text-slate-600 hover:text-slate-900 bg-white border border-slate-200'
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
