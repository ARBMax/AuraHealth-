import React from 'react';

export type AuraOrbState = 'idle' | 'listening' | 'analyzing' | 'responding' | 'waiting' | 'error';

interface AuraCoreOrbProps {
  state: AuraOrbState;
  onClick?: () => void;
  disabled?: boolean;
  size?: 'md' | 'lg';
}

const TICKS = Array.from({ length: 36 }, (_, i) => {
  const angle = (i * 10 * Math.PI) / 180;
  const isMajor = i % 3 === 0;
  const r1 = isMajor ? 80 : 83;
  const r2 = 88;
  return {
    x1: 100 + r1 * Math.cos(angle),
    y1: 100 + r1 * Math.sin(angle),
    x2: 100 + r2 * Math.cos(angle),
    y2: 100 + r2 * Math.sin(angle),
    isMajor,
  };
});

export const AuraCoreOrb: React.FC<AuraCoreOrbProps> = ({
  state,
  onClick,
  disabled = false,
  size = 'lg',
}) => {
  const dims = size === 'lg' ? 'w-60 h-60 sm:w-64 sm:h-64' : 'w-44 h-44';
  const coreDims = size === 'lg' ? 'w-36 h-36 sm:w-40 sm:h-40' : 'w-28 h-28';

  const stateLabel =
    state === 'listening'
      ? 'LISTENING'
      : state === 'analyzing'
        ? 'ANALYZING SCHEDULES'
        : state === 'responding'
          ? 'SPEAKING'
          : state === 'waiting'
            ? 'AWAITING CONFIRMATION'
            : state === 'error'
              ? 'SYSTEM ERROR'
              : 'CO-PILOT READY';

  const isSpeaking = state === 'responding';
  const isListening = state === 'listening';
  const isAnalyzing = state === 'analyzing';
  const isWaiting = state === 'waiting';
  const isError = state === 'error';

  const accentStroke = isError
    ? 'rgba(244, 63, 94, 0.7)'
    : isWaiting
      ? 'rgba(245, 166, 35, 0.85)'
      : isListening || isAnalyzing
        ? 'rgba(245, 166, 35, 0.75)'
        : 'rgba(245, 166, 35, 0.35)';

  return (
    <div className="flex flex-col items-center gap-2.5">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        title={isListening ? 'Stop live voice' : 'Tap to speak with AURA'}
        className={`relative ${dims} flex items-center justify-center cursor-pointer group focus:outline-none disabled:cursor-not-allowed`}
      >
        {/* Warm ambient radial aura */}
        <div
          aria-hidden="true"
          className={`absolute inset-2 rounded-full blur-2xl transition-all duration-500 ${
            isError
              ? 'bg-rose-500/20 scale-105'
              : isListening
                ? 'bg-[#F5A623]/30 scale-110'
                : isSpeaking
                  ? 'bg-[#F4F1EA]/22 scale-105'
                  : isAnalyzing
                    ? 'bg-[#F5A623]/32 scale-105 animate-pulse'
                    : isWaiting
                      ? 'bg-[#F5A623]/25 scale-105'
                      : 'bg-[#F5A623]/14 group-hover:bg-[#F5A623]/22'
          }`}
        />

        {/* Outer concentric rotating SVG assembly + precision tick marks */}
        <svg
          viewBox="0 0 200 200"
          className="absolute inset-0 w-full h-full animate-aura-orbit pointer-events-none"
        >
          <defs>
            <radialGradient id="auraCoreHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(245, 166, 35, 0.22)" />
              <stop offset="55%" stopColor="rgba(245, 166, 35, 0.06)" />
              <stop offset="100%" stopColor="rgba(14, 14, 16, 0)" />
            </radialGradient>
          </defs>
          <circle cx="100" cy="100" r="96" fill="url(#auraCoreHalo)" />
          <circle
            cx="100"
            cy="100"
            r="94"
            fill="none"
            stroke={accentStroke}
            strokeWidth={isWaiting ? '1.6' : '1.1'}
            strokeDasharray="24 10 4 10 14 14"
          />
          {TICKS.map((t, idx) => (
            <line
              key={idx}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={t.isMajor ? 'rgba(245, 166, 35, 0.55)' : 'rgba(212, 163, 115, 0.22)'}
              strokeWidth={t.isMajor ? '1.3' : '0.8'}
              strokeLinecap="round"
            />
          ))}
        </svg>

        {/* Counter-rotating geometric segmented arc ring */}
        <svg
          viewBox="0 0 200 200"
          className="absolute inset-2.5 w-[calc(100%-1.25rem)] h-[calc(100%-1.25rem)] animate-aura-orbit-reverse pointer-events-none"
        >
          <circle
            cx="100"
            cy="100"
            r="74"
            fill="none"
            stroke={isListening || isAnalyzing ? 'rgba(245, 166, 35, 0.85)' : 'rgba(212, 163, 115, 0.42)'}
            strokeWidth="1.5"
            strokeDasharray="36 18 8 18"
          />
          <circle
            cx="100"
            cy="100"
            r="67"
            fill="none"
            stroke="rgba(244, 241, 234, 0.16)"
            strokeWidth="0.8"
            strokeDasharray="2 8"
          />
        </svg>

        {/* Reactive pulse ring */}
        <span
          className={`absolute inset-6 rounded-full border transition-all duration-300 ${
            isError
              ? 'border-rose-500/60'
              : isListening
                ? 'border-[#F5A623]/75 animate-ping'
                : isAnalyzing
                  ? 'border-[#F5A623]/80 animate-pulse'
                  : isWaiting
                    ? 'border-[#F5A623] shadow-[0_0_24px_rgba(245,166,35,0.45)]'
                    : isSpeaking
                      ? 'border-[#F4F1EA]/65 animate-aura-pulse'
                      : 'border-[#F5A623]/22 animate-aura-pulse'
          }`}
        />

        {/* Core Sphere: Precision JARVIS Geometric Core + Reactive Audio Waveform */}
        <div
          className={`relative ${coreDims} rounded-full flex items-center justify-center transition-all duration-300 border overflow-hidden ${
            isError
              ? 'bg-gradient-to-b from-[#241317] to-[#0E0E10] border-rose-500/70 shadow-[0_0_30px_rgba(244,63,94,0.28)]'
              : isListening
                ? 'bg-gradient-to-b from-[#211C13] to-[#0E0E10] border-[#F5A623]/90 shadow-[0_0_38px_rgba(245,166,35,0.48)] scale-105'
                : isSpeaking
                  ? 'bg-gradient-to-b from-[#25221B] to-[#0E0E10] border-[#F4F1EA]/75 shadow-[0_0_34px_rgba(244,241,234,0.3)] scale-[1.03]'
                  : isAnalyzing
                    ? 'bg-gradient-to-b from-[#241C0F] to-[#0E0E10] border-[#F5A623]/85 shadow-[0_0_32px_rgba(245,166,35,0.38)]'
                    : isWaiting
                      ? 'bg-gradient-to-b from-[#211B11] to-[#0E0E10] border-[#F5A623] shadow-[0_0_28px_rgba(245,166,35,0.36)]'
                      : 'bg-gradient-to-b from-[#19191F] to-[#0E0E10] border-[#F5A623]/40 group-hover:border-[#F5A623]/75 shadow-[0_0_26px_rgba(245,166,35,0.16)]'
          }`}
        >
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(245,166,35,0.16),transparent_65%)] pointer-events-none"
          />

          {/* Inner Geometric Hexagon / Reticle */}
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none">
            <polygon
              points="60,18 96,39 96,81 60,102 24,81 24,39"
              fill="none"
              stroke={isError ? 'rgba(244,63,94,0.35)' : 'rgba(245,166,35,0.28)'}
              strokeWidth="1"
            />
            <circle
              cx="60"
              cy="60"
              r="30"
              fill="none"
              stroke={isSpeaking ? 'rgba(244,241,234,0.4)' : 'rgba(212,163,115,0.3)'}
              strokeWidth="1"
              strokeDasharray="6 6"
            />
            {/* Cardinal crosshairs */}
            <line x1="60" y1="10" x2="60" y2="24" stroke="rgba(245,166,35,0.45)" strokeWidth="1" />
            <line x1="60" y1="96" x2="60" y2="110" stroke="rgba(245,166,35,0.45)" strokeWidth="1" />
            <line x1="10" y1="60" x2="24" y2="60" stroke="rgba(245,166,35,0.45)" strokeWidth="1" />
            <line x1="96" y1="60" x2="110" y2="60" stroke="rgba(245,166,35,0.45)" strokeWidth="1" />
          </svg>

          {/* Reactive Audio Waveform Bars */}
          <div className="relative z-10 flex items-center justify-center gap-1.5 h-12">
            {[
              { h: 'h-3', anim: 'animate-aura-voice-1', activeH: 'h-7' },
              { h: 'h-5', anim: 'animate-aura-voice-2', activeH: 'h-10' },
              { h: 'h-7', anim: 'animate-aura-voice-3', activeH: 'h-12' },
              { h: 'h-9', anim: 'animate-aura-voice-1', activeH: 'h-12' },
              { h: 'h-7', anim: 'animate-aura-voice-2', activeH: 'h-11' },
              { h: 'h-5', anim: 'animate-aura-voice-3', activeH: 'h-9' },
              { h: 'h-3', anim: 'animate-aura-voice-1', activeH: 'h-6' },
            ].map((bar, i) => {
              const energetic = isSpeaking || isListening;
              const barColor = isError
                ? 'bg-rose-400'
                : i % 2 === 1 && (isSpeaking || isListening)
                  ? 'bg-[#F4F1EA]'
                  : 'bg-[#F5A623]';
              return (
                <span
                  key={i}
                  className={`w-1 rounded-full transition-all duration-300 ${barColor} ${
                    energetic
                      ? `${bar.activeH} ${bar.anim}`
                      : isAnalyzing || isWaiting
                        ? `${bar.h} animate-pulse opacity-90`
                        : `${bar.h} opacity-70 group-hover:opacity-100`
                  }`}
                />
              );
            })}
          </div>
        </div>
      </button>

      {/* State Readout Pill */}
      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#141418]/90 border border-[#F5A623]/25 text-[10px] font-mono tracking-widest text-[#F5A623]">
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            isError
              ? 'bg-rose-400'
              : isListening
                ? 'bg-[#F5A623] animate-ping'
                : isSpeaking
                  ? 'bg-[#F4F1EA] animate-pulse'
                  : isWaiting
                    ? 'bg-[#F5A623] animate-pulse'
                    : 'bg-[#F5A623]/80'
          }`}
        />
        <span>{stateLabel}</span>
      </div>
    </div>
  );
};
