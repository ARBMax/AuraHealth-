import React from 'react';
import { Mic, MicOff, Cpu } from 'lucide-react';

export type AuraOrbState = 'idle' | 'listening' | 'analyzing' | 'responding';

interface AuraCoreOrbProps {
  state: AuraOrbState;
  onClick?: () => void;
  disabled?: boolean;
  size?: 'md' | 'lg';
}

export const AuraCoreOrb: React.FC<AuraCoreOrbProps> = ({
  state,
  onClick,
  disabled = false,
  size = 'lg',
}) => {
  const dims = size === 'lg' ? 'w-44 h-44 sm:w-48 sm:h-48' : 'w-36 h-36';
  const coreDims = size === 'lg' ? 'w-24 h-24 sm:w-28 sm:h-28' : 'w-20 h-20';

  const stateLabel =
    state === 'listening'
      ? 'LISTENING'
      : state === 'analyzing'
        ? 'ANALYZING'
        : state === 'responding'
          ? 'RESPONDING'
          : 'AUTONOMOUS IDLE';

  return (
    <div className="flex flex-col items-center gap-3">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        title={state === 'listening' ? 'Stop live voice' : 'Tap to speak with AURA'}
        className={`relative ${dims} flex items-center justify-center cursor-pointer group focus:outline-none disabled:cursor-not-allowed`}
      >
        {/* Warm ambient radial aura */}
        <div
          aria-hidden="true"
          className={`absolute inset-0 rounded-full blur-2xl transition-all duration-500 ${
            state === 'listening'
              ? 'bg-[#F5A623]/25 scale-110'
              : state === 'responding'
                ? 'bg-[#F5A623]/20 scale-105'
                : state === 'analyzing'
                  ? 'bg-[#D4A373]/20 scale-105'
                  : 'bg-[#F5A623]/10 group-hover:bg-[#F5A623]/18'
          }`}
        />

        {/* Outer concentric rotating dashed arc */}
        <svg
          viewBox="0 0 200 200"
          className="absolute inset-0 w-full h-full animate-aura-orbit pointer-events-none"
        >
          <circle
            cx="100"
            cy="100"
            r="92"
            fill="none"
            stroke="rgba(245, 166, 35, 0.28)"
            strokeWidth="1"
            strokeDasharray="18 10 4 10"
          />
          <circle
            cx="100"
            cy="100"
            r="84"
            fill="none"
            stroke="rgba(244, 241, 234, 0.14)"
            strokeWidth="0.75"
            strokeDasharray="40 24"
          />
        </svg>

        {/* Counter-rotating precision inner ring */}
        <svg
          viewBox="0 0 200 200"
          className="absolute inset-3 w-[calc(100%-1.5rem)] h-[calc(100%-1.5rem)] animate-aura-orbit-reverse pointer-events-none"
        >
          <circle
            cx="100"
            cy="100"
            r="74"
            fill="none"
            stroke={state === 'listening' ? 'rgba(245, 166, 35, 0.65)' : 'rgba(212, 163, 115, 0.32)'}
            strokeWidth="1.25"
            strokeDasharray="6 14"
          />
        </svg>

        {/* Reactive pulse ring */}
        <span
          className={`absolute inset-7 rounded-full border transition-all duration-300 ${
            state === 'listening'
              ? 'border-[#F5A623]/70 animate-ping'
              : state === 'responding'
                ? 'border-[#F4F1EA]/45 animate-aura-pulse'
                : 'border-[#F5A623]/20 animate-aura-pulse'
          }`}
        />

        {/* Core Sphere */}
        <div
          className={`relative ${coreDims} rounded-full flex flex-col items-center justify-center transition-all duration-300 border ${
            state === 'listening'
              ? 'bg-gradient-to-br from-[#F5A623] to-[#D4A373] text-[#0E0E10] border-[#F4F1EA]/60 shadow-[0_0_35px_rgba(245,166,35,0.45)] scale-105'
              : state === 'responding'
                ? 'bg-gradient-to-br from-[#1C1C22] to-[#121216] text-[#F5A623] border-[#F5A623]/60 shadow-[0_0_28px_rgba(245,166,35,0.3)] scale-102'
                : 'bg-gradient-to-br from-[#18181E] to-[#0E0E10] text-[#F4F1EA] border-[#F5A623]/30 group-hover:border-[#F5A623]/65 shadow-[0_0_20px_rgba(245,166,35,0.12)]'
          }`}
        >
          {state === 'listening' ? (
            <Mic className="w-7 h-7 animate-pulse" />
          ) : state === 'responding' || state === 'analyzing' ? (
            <Cpu className="w-7 h-7 text-[#F5A623] animate-spin" style={{ animationDuration: '6s' }} />
          ) : (
            <MicOff className="w-6 h-6 text-[#F5A623]/85 group-hover:text-[#F5A623] transition-colors" />
          )}
          <span className="mt-1 text-[9px] font-mono tracking-[0.2em] uppercase opacity-80">
            AURA
          </span>
        </div>
      </button>

      {/* State Readout Pill */}
      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#141418]/90 border border-[#F5A623]/25 text-[10px] font-mono tracking-widest text-[#F5A623]">
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            state === 'listening'
              ? 'bg-[#F5A623] animate-ping'
              : state === 'responding'
                ? 'bg-[#F4F1EA] animate-pulse'
                : 'bg-[#F5A623]/80'
          }`}
        />
        <span>{stateLabel}</span>
      </div>
    </div>
  );
};
