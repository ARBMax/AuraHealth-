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
let lastSpokenText = '';
let lastSpokenEndedAt = 0;
let speechGeneration = 0;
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

// Cooldown after TTS ends so room echo / speaker tail never triggers self-recognition
const POST_SPEECH_COOLDOWN_MS = 850;

const cancelPendingSpeechDebounce = () => {
  if (speechDebounceTimer) {
    window.clearTimeout(speechDebounceTimer);
    speechDebounceTimer = null;
  }
  pendingFinalTranscript = '';
  interimTranscript = '';
};

const hardStopRecognition = () => {
  cancelPendingSpeechDebounce();
  if (restartTimer) {
    window.clearTimeout(restartTimer);
    restartTimer = null;
  }
  isStarting = false;
  isListening = false;
  if (recognitionInstance) {
    const rec = recognitionInstance;
    recognitionInstance = null;
    // Detach handlers first so aborted events cannot trigger onresult/onend resume
    rec.onresult = null;
    rec.onend = null;
    rec.onerror = null;
    rec.onstart = null;
    try {
      rec.abort();
    } catch {
      // ignore
    }
  }
};

const isLikelySelfEcho = (heardText: string): boolean => {
  if (!lastSpokenText) return false;
  const elapsed = Date.now() - lastSpokenEndedAt;
  // Only check during speech or within 3 seconds after speech ends
  if (!isCurrentlySpeaking && elapsed > 3000) return false;

  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2);

  const heardWords = normalize(heardText);
  if (heardWords.length === 0) return false;

  const spokenSet = new Set(normalize(lastSpokenText));
  if (spokenSet.size === 0) return false;

  let matches = 0;
  for (const w of heardWords) {
    if (spokenSet.has(w)) matches++;
  }
  const overlapRatio = matches / heardWords.length;
  return overlapRatio >= 0.6;
};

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
      speechGeneration++;
      window.speechSynthesis.cancel();
      isCurrentlySpeaking = false;
      currentUtteranceText = '';
      lastSpokenEndedAt = Date.now();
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

const scheduleRecognitionResume = (delayMs = POST_SPEECH_COOLDOWN_MS) => {
  if (typeof window === 'undefined') return;
  if (restartTimer) window.clearTimeout(restartTimer);
  if (!liveConversationMode || isCurrentlySpeaking || isStarting || isListening) return;

  restartTimer = window.setTimeout(() => {
    restartTimer = null;
    if (liveConversationMode && !isCurrentlySpeaking && !isListening && !isStarting) {
      startRecognitionSession();
    }
  }, delayMs);
};

const WAKE_PHRASES = /\b(start listening|wake up|resume listening|listen again|hey aura|aura listen)\b/i;
const SLEEP_PHRASES = /\b(stop listening|pause listening|go to sleep|stand by|aura sleep)\b/i;

const flushPendingSpeech = (rec: SpeechRecognitionInstance) => {
  if (isCurrentlySpeaking || rec !== recognitionInstance) {
    cancelPendingSpeechDebounce();
    return;
  }

  const textToSend = pendingFinalTranscript.trim();
  if (!textToSend) return;
  pendingFinalTranscript = '';
  interimTranscript = '';

  // Drop anything that sounds like AURA's own speaker output
  if (isLikelySelfEcho(textToSend)) {
    if (import.meta.env.DEV) {
      console.debug('[AURA Voice] Dropped likely self-echo:', textToSend);
    }
    return;
  }

  // Voice-activated sleep/standby mode
  if (!isSleepMode && SLEEP_PHRASES.test(textToSend)) {
    isSleepMode = true;
    hardStopRecognition();
    notifyVoiceState();
    speakAsAura('Standing by. Call me when you need me.', { interrupt: true });
    return;
  }

  // Voice-activated wake-up from standby
  if (isSleepMode) {
    if (WAKE_PHRASES.test(textToSend)) {
      isSleepMode = false;
      hardStopRecognition();
      notifyVoiceState();
      speakAsAura("I'm listening.", { interrupt: true });
    }
    return;
  }

  hardStopRecognition();
  notifyVoiceState();
  if (utteranceHandler) {
    utteranceHandler(textToSend);
  }
};

const startRecognitionSession = () => {
  if (typeof window === 'undefined' || isStarting || isListening || isCurrentlySpeaking) return;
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

  hardStopRecognition();
  isStarting = true;
  try {
    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';

    rec.onstart = () => {
      if (rec !== recognitionInstance) return;
      isStarting = false;
      if (isCurrentlySpeaking) {
        hardStopRecognition();
        return;
      }
      isListening = true;
      micError = null;
      notifyVoiceState();
    };

    rec.onresult = (event) => {
      // Strictly ignore any microphone input while AURA is speaking or from a stale session
      if (isCurrentlySpeaking || rec !== recognitionInstance) {
        cancelPendingSpeechDebounce();
        return;
      }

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

      const candidateInterim = interim.trim();
      if (candidateInterim && isLikelySelfEcho(candidateInterim)) {
        return;
      }

      if (finalChunk.trim()) {
        if (!isLikelySelfEcho(finalChunk.trim())) {
          pendingFinalTranscript += finalChunk;
        }
      }
      interimTranscript = candidateInterim;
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
      if (rec !== recognitionInstance) return;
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
      if (rec !== recognitionInstance) return;
      recognitionInstance = null;
      isStarting = false;
      isListening = false;
      interimTranscript = '';
      notifyVoiceState();
      if (liveConversationMode && !isCurrentlySpeaking) {
        scheduleRecognitionResume(350);
      }
    };

    recognitionInstance = rec;
    rec.start();
  } catch {
    recognitionInstance = null;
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
    speechGeneration++;
    window.speechSynthesis.cancel();
    isCurrentlySpeaking = false;
    currentUtteranceText = '';
    lastSpokenEndedAt = Date.now();
  }
  startRecognitionSession();
  notifyVoiceState();
};

export const stopLiveVoiceConversation = () => {
  liveConversationMode = false;
  isSleepMode = false;
  hardStopRecognition();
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
  speechGeneration++;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  isCurrentlySpeaking = false;
  currentUtteranceText = '';
  lastSpokenEndedAt = Date.now();
  notifyVoiceState();
  if (liveConversationMode) {
    scheduleRecognitionResume(POST_SPEECH_COOLDOWN_MS);
  }
};

export const speakAsAura = (text: string, options?: { interrupt?: boolean }) => {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  if (!isVoiceEnabled() || !text.trim()) {
    if (liveConversationMode) scheduleRecognitionResume(POST_SPEECH_COOLDOWN_MS);
    return;
  }

  try {
    const gen = ++speechGeneration;

    // Immediately lock speaking state and abort recognition BEFORE queuing TTS
    // so there is zero window where rec.onend/onresult can capture AURA's own voice.
    isCurrentlySpeaking = true;
    currentUtteranceText = text;
    lastSpokenText = text;
    hardStopRecognition();
    notifyVoiceState();

    if (options?.interrupt) {
      window.speechSynthesis.cancel();
    }

    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickVoice();
    if (voice) utterance.voice = voice;
    utterance.rate = 1.04;
    utterance.pitch = 1.0;
    utterance.volume = 0.95;

    let settled = false;
    const finishSpeech = () => {
      if (settled || gen !== speechGeneration) return;
      settled = true;
      isCurrentlySpeaking = false;
      currentUtteranceText = '';
      lastSpokenEndedAt = Date.now();
      notifyVoiceState();
      if (liveConversationMode) {
        scheduleRecognitionResume(POST_SPEECH_COOLDOWN_MS);
      }
    };

    // Safety watchdog in case browser speechSynthesis stalls without firing onend
    const watchdogMs = Math.max(4000, Math.min(20000, text.length * 85));
    const watchdog = window.setTimeout(finishSpeech, watchdogMs);

    utterance.onstart = () => {
      if (gen !== speechGeneration) return;
      hasUnlockedAudio = true;
      pendingBriefing = null;
      isCurrentlySpeaking = true;
      currentUtteranceText = text;
      hardStopRecognition();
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
    isCurrentlySpeaking = false;
    currentUtteranceText = '';
    lastSpokenEndedAt = Date.now();
    notifyVoiceState();
    if (liveConversationMode) {
      scheduleRecognitionResume(POST_SPEECH_COOLDOWN_MS);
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
