import React, { useEffect, useRef, useState } from 'react';
import { ActiveTab } from '../types/aura';
import { loadJarvisLogs, JarvisLogEntry } from '../utils/jarvisEngine';
import {
  getAuraSpeechState,
  setVoiceEnabled,
  stopAuraSpeaking,
  toggleLiveVoiceConversation,
} from '../utils/auraVoice';
import {
  AuraChatMessage,
  handleUserMessageForAura,
  loadAuraChat,
} from '../utils/auraBrain';
import { Cpu, Volume2, VolumeX, Send, Square, Sparkles, Radio, Mic, MicOff } from 'lucide-react';

interface AuraAssistantViewProps {
  isDark?: boolean;
  onNavigateToTab: (tab: ActiveTab) => void;
  onToggleDark: (dark: boolean) => void;
}

export const AuraAssistantView: React.FC<AuraAssistantViewProps> = ({
  isDark = true,
  onNavigateToTab,
  onToggleDark,
}) => {
  const [speechState, setSpeechState] = useState(() => getAuraSpeechState());
  const [logs, setLogs] = useState<JarvisLogEntry[]>(() => loadJarvisLogs());
  const [messages, setMessages] = useState<AuraChatMessage[]>(() => loadAuraChat());
  const [query, setQuery] = useState('');
  const [isSending, setIsSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncVoice = () => setSpeechState(getAuraSpeechState());
    const syncLogs = () => setLogs(loadJarvisLogs());
    const syncChat = () => setMessages(loadAuraChat());

    window.addEventListener('aura_voice_state', syncVoice);
    window.addEventListener('aura_jarvis_log', syncLogs);
    window.addEventListener('aura_chat_update', syncChat);
    return () => {
      window.removeEventListener('aura_voice_state', syncVoice);
      window.removeEventListener('aura_jarvis_log', syncLogs);
      window.removeEventListener('aura_chat_update', syncChat);
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, speechState.interimText]);

  const sendPrompt = async (text: string) => {
    if (!text.trim() || isSending) return;
    setIsSending(true);
    try {
      await handleUserMessageForAura(text, {
        setActiveTab: onNavigateToTab,
        setIsDark: onToggleDark,
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleAskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setQuery('');
    void sendPrompt(q);
  };

  const cardBg = isDark
    ? 'bg-[#0C1322]/85 backdrop-blur-md border-slate-800/80 shadow-lg shadow-black/20'
    : 'bg-white border-slate-200/90 shadow-sm shadow-slate-200/40';
  const subCardBg = isDark
    ? 'bg-[#080D17]/80 border-slate-800/75'
    : 'bg-slate-50/90 border-slate-200/80';
  const headingColor = isDark ? 'text-white' : 'text-slate-900';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-teal-600 dark:text-teal-400 font-semibold mb-1">
            Real-Time Two-Way Voice & Autonomous Core
          </p>
          <h1 className={`text-2xl sm:text-3xl font-bold tracking-tight ${headingColor}`}>
            AURA AI
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {speechState.speaking && (
            <button
              onClick={stopAuraSpeaking}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-500/15 text-rose-500 border border-rose-500/30 hover:bg-rose-500/25 cursor-pointer transition-colors"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Interrupt Speech</span>
            </button>
          )}
          <button
            onClick={() => setVoiceEnabled(!speechState.enabled)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
              speechState.enabled
                ? 'bg-teal-500/15 border-teal-500/40 text-teal-600 dark:text-teal-300'
                : isDark
                  ? 'bg-slate-900 border-slate-700 text-slate-400'
                  : 'bg-slate-100 border-slate-200 text-slate-600'
            }`}
          >
            {speechState.enabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            <span>{speechState.enabled ? 'Speaker On' : 'Speaker Muted'}</span>
          </button>
        </div>
      </div>

      {/* Main 2-Column AURA Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left (5 Cols): Interactive Tap-to-Talk Voice Orb + Actions */}
        <div className="lg:col-span-5 space-y-6">
          <div className={`p-7 rounded-2xl border text-center space-y-5 ${cardBg}`}>
            {/* Interactive Voice Orb Button */}
            <button
              type="button"
              onClick={toggleLiveVoiceConversation}
              disabled={!speechState.micSupported}
              className="relative w-36 h-36 mx-auto flex items-center justify-center cursor-pointer group disabled:cursor-not-allowed"
              title={speechState.liveMode ? 'Stop live conversation' : 'Start talking to AURA in real time'}
            >
              <span
                className={`absolute inset-0 rounded-full border-2 ${
                  speechState.liveMode
                    ? 'border-rose-500/50 animate-ping'
                    : speechState.speaking
                      ? 'border-teal-400/50 animate-ping'
                      : 'border-teal-500/25 group-hover:border-teal-400/60'
                }`}
              />
              <span
                className={`absolute inset-2.5 rounded-full border ${
                  speechState.liveMode
                    ? 'border-rose-400/60 animate-pulse'
                    : 'border-emerald-400/35'
                }`}
              />
              <div
                className={`w-24 h-24 rounded-full flex flex-col items-center justify-center shadow-xl transition-all ${
                  speechState.liveMode
                    ? 'bg-gradient-to-br from-rose-500 to-rose-600 text-white scale-105 shadow-rose-500/35'
                    : speechState.speaking
                      ? 'bg-gradient-to-br from-teal-400 to-emerald-500 text-slate-950 scale-105 shadow-teal-500/40'
                      : 'bg-gradient-to-br from-teal-600/25 to-emerald-600/20 text-teal-400 border border-teal-500/40 group-hover:scale-105'
                }`}
              >
                {speechState.liveMode ? (
                  <Mic className="w-9 h-9 animate-pulse" />
                ) : speechState.speaking ? (
                  <Cpu className="w-9 h-9 animate-spin" style={{ animationDuration: '6s' }} />
                ) : (
                  <MicOff className="w-8 h-8" />
                )}
              </div>
            </button>

            <div className="space-y-1.5">
              <div className={`inline-flex items-center gap-2 text-xs font-mono font-semibold ${
                speechState.liveMode ? 'text-rose-500' : 'text-teal-600 dark:text-teal-400'
              }`}>
                <Radio className="w-3.5 h-3.5 animate-pulse" />
                <span>
                  {speechState.liveMode
                    ? speechState.listening
                      ? 'LISTENING TO YOU IN REAL TIME'
                      : 'PROCESSING & REPLYING'
                    : speechState.speaking
                      ? 'SPEAKING ACROSS ALL TABS'
                      : 'TAP ORB TO TALK TO AURA'}
                </span>
              </div>

              {speechState.interimText ? (
                <p className="text-xs font-mono text-rose-400 italic px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/20">
                  &ldquo;{speechState.interimText}&rdquo;
                </p>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                  {speechState.micSupported
                    ? 'Hands-free voice loop: speak naturally, interrupt AURA anytime, and keep talking even as you switch hospital tabs.'
                    : 'Your browser does not support SpeechRecognition. Use Chrome or Edge for live microphone input, or type below.'}
                </p>
              )}

              {speechState.micError && (
                <p className="text-xs text-rose-500 font-medium pt-1">{speechState.micError}</p>
              )}
            </div>

            {/* Quick Voice / Tap Prompts */}
            <div className="grid grid-cols-2 gap-2.5 pt-2 text-xs">
              <button
                onClick={() => void sendPrompt('Give me a full hospital briefing')}
                className={`p-3 rounded-xl border font-semibold cursor-pointer transition-all hover:border-teal-500/50 ${subCardBg} ${headingColor}`}
              >
                Full Briefing
              </button>
              <button
                onClick={() => void sendPrompt('Any incoming ambulances?')}
                className={`p-3 rounded-xl border font-semibold cursor-pointer transition-all hover:border-rose-500/50 ${subCardBg} ${headingColor}`}
              >
                EMS Status
              </button>
              <button
                onClick={() => void sendPrompt('How many beds are open?')}
                className={`p-3 rounded-xl border font-semibold cursor-pointer transition-all hover:border-teal-500/50 ${subCardBg} ${headingColor}`}
              >
                Bed Report
              </button>
              <button
                onClick={() => void sendPrompt('Check blood bank and doctors')}
                className={`p-3 rounded-xl border font-semibold cursor-pointer transition-all hover:border-amber-500/50 ${subCardBg} ${headingColor}`}
              >
                Blood & Doctors
              </button>
            </div>
          </div>

          {/* Autonomous Execution Log */}
          <div className={`p-6 rounded-2xl border space-y-3.5 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h2 className={`text-sm font-bold flex items-center gap-2 ${headingColor}`}>
                <Sparkles className="w-4 h-4 text-teal-500" />
                <span>Recent Autonomous Actions</span>
              </h2>
              <span className="text-[11px] font-mono text-slate-400">Live</span>
            </div>
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {logs.slice(0, 5).map(log => (
                <div key={log.id} className={`p-3 rounded-xl border text-xs ${subCardBg}`}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono font-bold text-[10px] text-teal-600 dark:text-teal-400">{log.category}</span>
                    <span className="font-mono text-[10px] text-slate-400">{log.time}</span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 leading-relaxed">{log.message}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right (7 Cols): Real-Time Voice Transcript & Ask AURA */}
        <div className={`lg:col-span-7 p-6 rounded-2xl border flex flex-col justify-between min-h-[540px] space-y-5 ${cardBg}`}>
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80 pb-3.5">
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <h2 className={`text-base font-bold ${headingColor}`}>Real-Time Conversation</h2>
            </div>
            <span className="text-xs font-mono text-teal-600 dark:text-teal-400">
              {speechState.listening ? 'Mic Listening...' : speechState.speaking ? 'AURA Speaking...' : 'Ready'}
            </span>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto max-h-[400px] pr-1">
            {messages.map(msg => (
              <div
                key={msg.id}
                className={`p-4 rounded-2xl border text-sm ${
                  msg.sender === 'aura'
                    ? isDark
                      ? 'bg-teal-950/30 border-teal-500/25 text-slate-200 mr-6'
                      : 'bg-teal-50/70 border-teal-200 text-slate-800 mr-6'
                    : isDark
                      ? 'bg-slate-900 border-slate-700 text-white ml-10'
                      : 'bg-slate-100 border-slate-200 text-slate-900 ml-10'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                  <span className={msg.sender === 'aura' ? 'text-teal-600 dark:text-teal-400 font-bold' : 'text-slate-400 font-semibold'}>
                    {msg.sender === 'aura' ? 'AURA AI' : 'YOU'}
                  </span>
                  <span className="text-slate-400">{msg.time}</span>
                </div>
                <p className="leading-relaxed text-xs sm:text-sm">{msg.text}</p>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          {/* Ask AURA Input + Mic */}
          <form onSubmit={handleAskSubmit} className="flex items-center gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800/80">
            {speechState.micSupported && (
              <button
                type="button"
                onClick={toggleLiveVoiceConversation}
                title={speechState.liveMode ? 'Stop mic' : 'Start speaking'}
                className={`p-2.5 rounded-xl border cursor-pointer transition-all ${
                  speechState.liveMode
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-400'
                    : isDark
                      ? 'bg-[#080D17] border-slate-700 text-teal-400 hover:border-teal-500'
                      : 'bg-slate-50 border-slate-300 text-teal-700 hover:border-teal-500'
                }`}
              >
                <Mic className={`w-4 h-4 ${speechState.listening ? 'animate-pulse' : ''}`} />
              </button>
            )}
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Speak with the mic or type (e.g., 'Open EMS tab', 'Page Dr. Elena')..."
              className={`flex-1 px-4 py-2.5 rounded-xl border text-xs sm:text-sm outline-none transition-colors ${
                isDark
                  ? 'bg-[#080D17] border-slate-700 text-white placeholder:text-slate-500 focus:border-teal-500'
                  : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-teal-500'
              }`}
            />
            <button
              type="submit"
              disabled={isSending}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-sm shadow-teal-600/20 disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
