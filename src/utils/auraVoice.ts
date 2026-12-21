// Browser Web Speech API (TTS + Real-Time STT) controller for AURA Autonomous Hospital AI

const VOICE_PREF_KEY = 'aura_voice_enabled_v1';

interface SpeechRecognitionResultAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionResultAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

let isCurrentlySpeaking = false;
let currentUtteranceText = '';
let pendingBriefing: string | null = null;
let hasUnlockedAudio = false;

let isListening = false;
let isStarting = false;
let liveConversationMode = false;
let isSleepMode = false;
let interimTranscript = '';
let pendingFinalTranscript = '';
let speechDebounceTimer: number | null = null;
let micError: string | null = null;
let recognitionInstance: SpeechRecognitionInstance | null = null;
let utteranceHandler: ((finalText: string) => void) | null = null;
let restartTimer: number | null = null;

const notifyVoiceState = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('aura_voice_state'));
  }
};

export const isSpeechRecognitionSupported = (): boolean => {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
};

export const isVoiceEnabled = (): boolean => {
  try {
    const val = localStorage.getItem(VOICE_PREF_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
};

export const setVoiceEnabled = (enabled: boolean) => {
  try {
    localStorage.setItem(VOICE_PREF_KEY, String(enabled));
    if (!enabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      isCurrentlySpeaking = false;
      currentUtteranceText = '';
    }
    notifyVoiceState();
  } catch {
    // ignore
  }
};

export const getAuraSpeechState = () => ({
  speaking: isCurrentlySpeaking,
  text: currentUtteranceText,
  enabled: isVoiceEnabled(),
  listening: isListening,
  liveMode: liveConversationMode,
  sleepMode: isSleepMode,
  interimText: interimTranscript,
  micError,
  micSupported: isSpeechRecognitionSupported(),
});

export const setAuraUtteranceHandler = (handler: (finalText: string) => void) => {
  utteranceHandler = handler;
};

const pickVoice = (): SpeechSynthesisVoice | null => {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  return (
    voices.find((v) => v.lang.startsWith('en') && /natural|google|samantha|aria|jenny|daniel/i.test(v.name)) ||
    voices.find((v) => v.lang.startsWith('en')) ||
    voices[0]
  );
};

const scheduleRecognitionResume = () => {
  if (typeof window === 'undefined') return;
  if (restartTimer) window.clearTimeout(restartTimer);
  if (!liveConversationMode || isCurrentlySpeaking || isStarting || isListening) return;

  restartTimer = window.setTimeout(() => {
    if (liveConversationMode && !isCurrentlySpeaking && !isListening && !isStarting) {
      startRecognitionSession();
    }
  }, 250);
};

const WAKE_PHRASES = /\b(start listening|wake up|resume listening|listen again|hey aura|aura listen)\b/i;
const SLEEP_PHRASES = /\b(stop listening|pause listening|go to sleep|stand by|aura sleep)\b/i;

const flushPendingSpeech = (rec: SpeechRecognitionInstance) => {
  const textToSend = pendingFinalTranscript.trim();
  if (!textToSend) return;
  pendingFinalTranscript = '';
  interimTranscript = '';

  // Voice-activated sleep/standby mode
  if (!isSleepMode && SLEEP_PHRASES.test(textToSend)) {
    isSleepMode = true;
    notifyVoiceState();
    speakAsAura("Standing by. Say 'start listening' whenever you need me.", { interrupt: true });
    return;
  }

  // Voice-activated wake-up from standby
  if (isSleepMode) {
    if (WAKE_PHRASES.test(textToSend)) {
      isSleepMode = false;
      notifyVoiceState();
      speakAsAura("I'm listening.", { interrupt: true });
    }
    return;
  }

  try {
    rec.stop();
  } catch {
    // ignore
  }
  isListening = false;
  notifyVoiceState();
  if (utteranceHandler) {
    utteranceHandler(textToSend);
  }
};

const startRecognitionSession = () => {
  if (typeof window === 'undefined' || isStarting || isListening) return;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!SpeechRec) {
    micError = 'Voice input requires Chrome, Edge, or Safari.';
    liveConversationMode = false;
    notifyVoiceState();
    return;
  }

  isStarting = true;
  try {
    if (recognitionInstance) {
      try {
        recognitionInstance.abort();
      } catch {
        // ignore
      }
    }

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';

    rec.onstart = () => {
      isStarting = false;
      isListening = true;
      micError = null;
      notifyVoiceState();
    };

    rec.onresult = (event) => {
      let interim = '';
      let finalChunk = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript || '';
        if (res.isFinal) {
          finalChunk += transcript + ' ';
        } else {
          interim += transcript;
        }
      }

      if (finalChunk.trim()) {
        pendingFinalTranscript += finalChunk;
      }
      interimTranscript = interim.trim();
      notifyVoiceState();

      // 600ms end-of-speech debounce so voice queries submit promptly without cutting off pauses
      if (pendingFinalTranscript.trim()) {
        if (speechDebounceTimer) window.clearTimeout(speechDebounceTimer);
        speechDebounceTimer = window.setTimeout(() => {
          flushPendingSpeech(rec);
        }, 600);
      }
    };

    rec.onerror = (event) => {
      isStarting = false;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        micError = 'Microphone permission denied (not-allowed). Allow mic access in browser settings.';
        liveConversationMode = false;
        isListening = false;
      } else if (event.error === 'audio-capture') {
        micError = 'No microphone detected (audio-capture). Check your input device.';
        liveConversationMode = false;
        isListening = false;
      } else if (event.error === 'no-speech') {
        micError = 'No speech detected — listening...';
      } else if (event.error === 'network') {
        micError = 'Speech network error — reconnecting...';
      } else if (event.error !== 'aborted') {
        micError = `Mic error: ${event.error}`;
      }
      interimTranscript = '';
      notifyVoiceState();
    };

    rec.onend = () => {
      isStarting = false;
      isListening = false;
      interimTranscript = '';
      notifyVoiceState();
      if (liveConversationMode && !isCurrentlySpeaking) {
        scheduleRecognitionResume();
      }
    };

    recognitionInstance = rec;
    rec.start();
  } catch {
    isStarting = false;
    isListening = false;
    notifyVoiceState();
  }
};

export const startLiveVoiceConversation = () => {
  hasUnlockedAudio = true;
  micError = null;
  liveConversationMode = true;
  isSleepMode = false;
  if (!isVoiceEnabled()) {
    setVoiceEnabled(true);
  }
  // If AURA is currently speaking, interrupt so user can talk immediately (barge-in)
  if (isCurrentlySpeaking && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    isCurrentlySpeaking = false;
    currentUtteranceText = '';
  }
  startRecognitionSession();
  notifyVoiceState();
};

export const stopLiveVoiceConversation = () => {
  liveConversationMode = false;
  isSleepMode = false;
  isListening = false;
  interimTranscript = '';
  if (restartTimer) {
    window.clearTimeout(restartTimer);
    restartTimer = null;
  }
  if (recognitionInstance) {
    try {
      recognitionInstance.stop();
    } catch {
      // ignore
    }
    recognitionInstance = null;
  }
  notifyVoiceState();
};

export const toggleLiveVoiceConversation = () => {
  if (liveConversationMode) {
    stopLiveVoiceConversation();
  } else {
    startLiveVoiceConversation();
  }
};

export const stopAuraSpeaking = () => {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  isCurrentlySpeaking = false;
  currentUtteranceText = '';
  notifyVoiceState();
  if (liveConversationMode) {
    scheduleRecognitionResume();
  }
};

export const speakAsAura = (text: string, options?: { interrupt?: boolean }) => {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  if (!isVoiceEnabled() || !text.trim()) {
    if (liveConversationMode) scheduleRecognitionResume();
    return;
  }

  try {
    if (options?.interrupt) {
      window.speechSynthesis.cancel();
    }

    // Pause recognition while AURA speaks so speakers don't trigger self-echo
    if (isListening && recognitionInstance) {
      try {
        recognitionInstance.stop();
      } catch {
        // ignore
      }
    }

    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickVoice();
    if (voice) utterance.voice = voice;
    utterance.rate = 1.04;
    utterance.pitch = 1.0;
    utterance.volume = 0.95;

    let settled = false;
    const finishSpeech = () => {
      if (settled) return;
      settled = true;
      isCurrentlySpeaking = false;
      currentUtteranceText = '';
      notifyVoiceState();
      if (liveConversationMode) {
        scheduleRecognitionResume();
      }
    };

    // Safety watchdog in case browser speechSynthesis stalls without firing onend
    const watchdogMs = Math.max(4000, Math.min(20000, text.length * 85));
    const watchdog = window.setTimeout(finishSpeech, watchdogMs);

    utterance.onstart = () => {
      hasUnlockedAudio = true;
      pendingBriefing = null;
      isCurrentlySpeaking = true;
      currentUtteranceText = text;
      notifyVoiceState();
    };

    utterance.onend = () => {
      window.clearTimeout(watchdog);
      finishSpeech();
    };

    utterance.onerror = () => {
      window.clearTimeout(watchdog);
      if (!hasUnlockedAudio) {
        pendingBriefing = text;
      }
      finishSpeech();
    };

    window.speechSynthesis.speak(utterance);
  } catch {
    if (liveConversationMode) {
      scheduleRecognitionResume();
    }
  }
};

/**
 * Unlocks speech synthesis on the user's first click/tap if the browser blocked initial autoplay.
 */
export const initAuraVoiceUnlock = () => {
  if (typeof window === 'undefined') return () => {};
  const unlock = () => {
    if (hasUnlockedAudio) return;
    hasUnlockedAudio = true;
    if (pendingBriefing && isVoiceEnabled()) {
      const msg = pendingBriefing;
      pendingBriefing = null;
      speakAsAura(msg, { interrupt: true });
    }
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
  return () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
};
