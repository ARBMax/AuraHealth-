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
let liveConversationMode = false;
let interimTranscript = '';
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
  if (!liveConversationMode || isCurrentlySpeaking) return;

  restartTimer = window.setTimeout(() => {
    if (liveConversationMode && !isCurrentlySpeaking && !isListening) {
      startRecognitionSession();
    }
  }, 260);
};

const startRecognitionSession = () => {
  if (typeof window === 'undefined') return;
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

      interimTranscript = interim.trim();
      notifyVoiceState();

      const cleanedFinal = finalChunk.trim();
      if (cleanedFinal) {
        interimTranscript = '';
        // Stop listening briefly while AURA processes & speaks so AURA doesn't hear itself
        try {
          rec.stop();
        } catch {
          // ignore
        }
        isListening = false;
        notifyVoiceState();
        if (utteranceHandler) {
          utteranceHandler(cleanedFinal);
        }
      }
    };

    rec.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        micError = 'Microphone permission denied. Please allow mic access in your browser.';
        liveConversationMode = false;
        isListening = false;
      } else if (event.error === 'audio-capture') {
        micError = 'No microphone detected. Check your audio input device.';
        liveConversationMode = false;
        isListening = false;
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        micError = `Mic reconnecting (${event.error})...`;
      }
      interimTranscript = '';
      notifyVoiceState();
    };

    rec.onend = () => {
      isListening = false;
      interimTranscript = '';
      notifyVoiceState();
      if (liveConversationMode && !isCurrentlySpeaking) {
        scheduleRecognitionResume();
      }
    };

    recognitionInstance = rec;
    try {
      rec.start();
    } catch {
      // Handle InvalidStateError if previous recognition is still winding down
      window.setTimeout(() => {
        if (liveConversationMode && !isCurrentlySpeaking && !isListening) {
          try {
            rec.start();
          } catch {
            isListening = false;
            notifyVoiceState();
          }
        }
      }, 300);
    }
  } catch {
    isListening = false;
    notifyVoiceState();
  }
};

export const startLiveVoiceConversation = () => {
  hasUnlockedAudio = true;
  micError = null;
  liveConversationMode = true;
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
