import React from 'react';

export type AuraOrbState = 'idle' | 'listening' | 'analyzing' | 'responding' | 'waiting' | 'error';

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
  const dims = size === 'lg' ? 'w-56 h-56 sm:w-60 sm:h-60' : 'w-44 h-44';
  const coreDims = size === 'lg' ? 'w-32 h-32 sm:w-36 sm:h-36' : 'w-28 h-28';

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

  return (
    <div className="flex flex-col items-center gap-3">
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
          className={`absolute inset-0 rounded-full blur-2xl transition-all duration-500 ${
            isListening
              ? 'bg-[#F5A623]/28 scale-110'
              : isSpeaking
                ? 'bg-[#F4F1EA]/20 scale-105'
                : isAnalyzing
                  ? 'bg-[#F5A623]/30 scale-105 animate-pulse'
                  : isWaiting
                    ? 'bg-[#F5A623]/25 scale-105'
                    : 'bg-[#F5A623]/12 group-hover:bg-[#F5A623]/20'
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
            r="93"
            fill="none"
            stroke={isWaiting ? 'rgba(245, 166, 35, 0.75)' : 'rgba(245, 166, 35, 0.3)'}
            strokeWidth={isWaiting ? '1.6' : '1'}
            strokeDasharray="18 10 4 10"
          />
          <circle
            cx="100"
            cy="100"
            r="85"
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
            stroke={isListening || isAnalyzing ? 'rgba(245, 166, 35, 0.75)' : 'rgba(212, 163, 115, 0.35)'}
            strokeWidth="1.25"
            strokeDasharray="6 14"
          />
        </svg>

        {/* Reactive pulse / highlighted ring */}
        <span
          className={`absolute inset-7 rounded-full border transition-all duration-300 ${
            isListening
              ? 'border-[#F5A623]/70 animate-ping'
              : isAnalyzing
                ? 'border-[#F5A623]/80 animate-pulse'
                : isWaiting
                  ? 'border-[#F5A623] shadow-[0_0_24px_rgba(245,166,35,0.45)]'
                  : isSpeaking
                    ? 'border-[#F4F1EA]/65 animate-aura-pulse'
                    : 'border-[#F5A623]/20 animate-aura-pulse'
          }`}
        />

        {/* Core Sphere with Expressive AURA Holographic Face */}
        <div
          className={`relative ${coreDims} rounded-full flex flex-col items-center justify-center transition-all duration-300 border overflow-hidden ${
            isListening
              ? 'bg-gradient-to-b from-[#1E1B14] to-[#0E0E10] border-[#F5A623]/85 shadow-[0_0_36px_rgba(245,166,35,0.45)] scale-105'
              : isSpeaking
                ? 'bg-gradient-to-b from-[#24211A] to-[#0E0E10] border-[#F4F1EA]/70 shadow-[0_0_32px_rgba(244,241,234,0.28)] scale-102'
                : isAnalyzing
                  ? 'bg-gradient-to-b from-[#221B10] to-[#0E0E10] border-[#F5A623]/80 shadow-[0_0_30px_rgba(245,166,35,0.35)]'
                  : isWaiting
                    ? 'bg-gradient-to-b from-[#1F1A12] to-[#0E0E10] border-[#F5A623] shadow-[0_0_28px_rgba(245,166,35,0.35)]'
                    : 'bg-gradient-to-b from-[#18181E] to-[#0E0E10] border-[#F5A623]/35 group-hover:border-[#F5A623]/70 shadow-[0_0_22px_rgba(245,166,35,0.14)]'
          }`}
        >
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-[#F5A623]/10 via-transparent to-transparent pointer-events-none"
          />

          <svg viewBox="0 0 120 120" className="w-24 h-24 sm:w-28 sm:h-28 relative z-10">
            <path
              d="M 22 44 L 16 52 L 16 68 L 22 76"
              fill="none"
              stroke="rgba(212, 163, 115, 0.45)"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <path
              d="M 98 44 L 104 52 L 104 68 L 98 76"
              fill="none"
              stroke="rgba(212, 163, 115, 0.45)"
              strokeWidth="1.5"
              strokeLinecap="round"
            />

            <g className={isListening || isAnalyzing ? '' : 'animate-aura-blink'}>
              <rect
                x="33"
                y={isAnalyzing ? '48' : '44'}
                width="18"
                height={isAnalyzing ? '5' : isListening ? '12' : '9'}
                rx="4.5"
                fill={isListening || isSpeaking ? '#F4F1EA' : '#F5A623'}
                className="transition-all duration-200"
              />
              <circle cx="45" cy={isAnalyzing ? '50' : '47'} r="1.6" fill="#0E0E10" opacity="0.45" />

              <rect
                x="69"
                y={isAnalyzing ? '48' : '44'}
                width="18"
                height={isAnalyzing ? '5' : isListening ? '12' : '9'}
                rx="4.5"
                fill={isListening || isSpeaking ? '#F4F1EA' : '#F5A623'}
                className="transition-all duration-200"
              />
              <circle cx="81" cy={isAnalyzing ? '50' : '47'} r="1.6" fill="#0E0E10" opacity="0.45" />
            </g>

            {isSpeaking || isListening ? (
              <g>
                <rect x="40" y="72" width="3.5" height="12" rx="1.75" fill="#F5A623" className="animate-aura-voice-1" />
                <rect x="47" y="69" width="3.5" height="18" rx="1.75" fill="#F4F1EA" className="animate-aura-voice-2" />
                <rect x="54" y="67" width="3.5" height="22" rx="1.75" fill="#F5A623" className="animate-aura-voice-3" />
                <rect x="61" y="67" width="3.5" height="22" rx="1.75" fill="#F5A623" className="animate-aura-voice-2" />
                <rect x="68" y="69" width="3.5" height="18" rx="1.75" fill="#F4F1EA" className="animate-aura-voice-1" />
                <rect x="75" y="72" width="3.5" height="12" rx="1.75" fill="#F5A623" className="animate-aura-voice-3" />
              </g>
            ) : (
              <path
                d="M 44 76 Q 60 82 76 76"
                fill="none"
                stroke="#D4A373"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            )}
          </svg>
        </div>
      </button>

      {/* State Readout Pill */}
      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#141418]/90 border border-[#F5A623]/25 text-[10px] font-mono tracking-widest text-[#F5A623]">
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            isListening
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
