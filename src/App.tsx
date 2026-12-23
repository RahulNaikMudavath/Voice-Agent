import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CallSummaryCard } from './components/CallSummaryCard';
import { FrontDeskPanel, type SyncedBookingEntry } from './components/FrontDeskPanel';
import { Header } from './components/Header';
import { ScenarioDock } from './components/ScenarioDock';
import { VoiceStage, type MicNotice, type StageState } from './components/VoiceStage';
import {
  findBestVoiceForLanguage,
  getLanguageOption,
} from './data/languages';
import { SCENARIOS } from './data/scenarios';
import type {
  BookingCardData,
  BookingMutation,
  CallSummaryData,
  ChatMessage,
  EscalationAlert,
  GuestSentiment,
  InventorySlot,
  LanguageCode,
  QuickPrompt,
  RoleView,
  Scenario,
  ScenarioId,
  ToolTraceItem,
} from './types/receptionist';

interface ScenarioSessionState {
  messages: ChatMessage[];
  folioActions: string[];
  suiteStatus: string;
  guestNameOverride: string | null;
  selectedUnit: string;
  checkInDate: string;
  checkOutDate: string;
  sentiment: GuestSentiment;
  followUpPrompts: string[] | null;
  toolTrace: ToolTraceItem[];
  escalation: EscalationAlert | null;
}

function formatStayDates(checkIn: string, checkOut: string): {
  shortLabel: string | null;
  folioLabel: string;
  promptLabel: string;
} {
  if (!checkIn && !checkOut) {
    return {
      shortLabel: null,
      folioLabel: 'Flexible',
      promptLabel: 'Flexible',
    };
  }

  const fmtShort = (iso: string) => {
    const d = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };
  const fmtFull = (iso: string) => {
    const d = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  if (checkIn && checkOut) {
    const inMs = new Date(`${checkIn}T00:00:00`).getTime();
    const outMs = new Date(`${checkOut}T00:00:00`).getTime();
    const nights = Math.max(0, Math.round((outMs - inMs) / 86400000));
    const nightsSuffix = nights > 0 ? ` · ${nights}n` : '';
    const nightsWord = nights > 0 ? ` (${nights} ${nights === 1 ? 'night' : 'nights'})` : '';
    return {
      shortLabel: `${fmtShort(checkIn)} – ${fmtShort(checkOut)}${nightsSuffix}`,
      folioLabel: `${fmtShort(checkIn)} – ${fmtShort(checkOut)}${nightsWord}`,
      promptLabel: `${fmtFull(checkIn)} to ${fmtFull(checkOut)}${nightsWord}`,
    };
  }

  const single = checkIn || checkOut;
  const tag = checkIn ? 'Check-in' : 'Check-out';
  return {
    shortLabel: `${tag} ${fmtShort(single)}`,
    folioLabel: `${tag}: ${fmtShort(single)}`,
    promptLabel: `${tag} on ${fmtFull(single)}`,
  };
}
import {
  playActionConfirmChime,
  playHangupTone,
  playWelcomeChime,
  startOceanAmbience,
  stopOceanAmbience,
} from './utils/soundDesign';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function canRecordAudio(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) {
    return 'audio/webm';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio recording.'));
    reader.readAsDataURL(blob);
  });
}

function getMicAccessErrorMessage(err: unknown): string {
  const name = (err as { name?: string })?.name ?? '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Microphone permission is blocked. Click the lock/mic icon in your browser address bar to allow microphone access.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone detected. Connect a microphone or headset and try again.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Your microphone is currently in use by another app. Close it and tap the mic again.';
  }
  return 'Could not access your microphone. Check browser permissions or type your request below.';
}

function cleanReplyText(raw: string): string {
  const trimmed = raw.trim();
  if (
    /^\s*\{/.test(trimmed) ||
    /"(?:action|suiteStatus|followUpPrompts|toolCalls|sentiment)"\s*:/.test(trimmed)
  ) {
    const match = trimmed.match(/"reply"\s*:\s*"((?:\\.|[^"\\])*)/);
    if (match) {
      try {
        return JSON.parse(`"${match[1]}"`) as string;
      } catch {
        return match[1].replace(/\\n/g, ' ').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      }
    }
  }
  return trimmed;
}

function formatTime(secs: number): string {
  const m = String(Math.floor(secs / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  return `${m}:${s}`;
}

const DEFAULT_PAUSE_TO_SEND_MS = 1200;
const PAUSE_OPTIONS_MS = [1200, 1800, 2500] as const;

export default function App() {
  const [currentScenario, setCurrentScenario] = useState<Scenario>(SCENARIOS[0]);
  const [role, setRole] = useState<RoleView>('guest');
  const [languageCode, setLanguageCode] = useState<LanguageCode>('en-US');
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [isAmbienceEnabled, setIsAmbienceEnabled] = useState(false);
  const [isHandsFree, setIsHandsFree] = useState(true);
  const [pauseMs, setPauseMs] = useState<number>(DEFAULT_PAUSE_TO_SEND_MS);
  const [isAwaitingPauseSubmit, setIsAwaitingPauseSubmit] = useState(false);
  const [isCallActive, setIsCallActive] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [isKaiCadenceActive, setIsKaiCadenceActive] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isRecorderMode, setIsRecorderMode] = useState(false);
  const [isLiveMicActive, setIsLiveMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [isThinking, setIsThinking] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>(
    SCENARIOS[0].initialMessages
  );
  const [folioActions, setFolioActions] = useState<string[]>(SCENARIOS[0].actions);
  const [suiteStatus, setSuiteStatus] = useState<string>(SCENARIOS[0].status);
  const [guestNameOverride, setGuestNameOverride] = useState<string | null>(null);
  const [selectedUnit, setSelectedUnit] = useState<string>('');
  const [checkInDate, setCheckInDate] = useState<string>('');
  const [checkOutDate, setCheckOutDate] = useState<string>('');
  const [datesPulseKey, setDatesPulseKey] = useState<number>(0);
  const [sentiment, setSentiment] = useState<GuestSentiment>('warm');
  const [followUpPrompts, setFollowUpPrompts] = useState<string[] | null>(null);
  const [toolTrace, setToolTrace] = useState<ToolTraceItem[]>([]);
  const [escalation, setEscalation] = useState<EscalationAlert | null>(null);
  const [inventory, setInventory] = useState<InventorySlot[]>([]);
  const [callSummary, setCallSummary] = useState<CallSummaryData | null>(null);
  const [summaryMessages, setSummaryMessages] = useState<ChatMessage[]>([]);
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const summaryRequestIdRef = useRef(0);
  const [highlightedBookingId, setHighlightedBookingId] = useState<string | null>(null);
  const [highlightTick, setHighlightTick] = useState(0);
  const [statusPulseKey, setStatusPulseKey] = useState(0);
  const [folioPulseKey, setFolioPulseKey] = useState(0);
  const [latencyLabel, setLatencyLabel] = useState('Ready · Live');
  const [micNotice, setMicNotice] = useState<MicNotice | null>(null);
  const [interimTranscript, setInterimTranscript] = useState('');

  const scenarioSessionsRef = useRef<Partial<Record<ScenarioId, ScenarioSessionState>>>({});
  const highlightClearTimerRef = useRef<number | null>(null);
  const prevFolioTotalRef = useRef<number>(0);

  const callSecondsRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const pulseTimeoutRef = useRef<number | null>(null);
  const greetingTimerRef = useRef<number | null>(null);
  const promptReplyTimerRef = useRef<number | null>(null);
  const autoListenTimerRef = useRef<number | null>(null);
  const silenceNudgeTimerRef = useRef<number | null>(null);
  const cadenceDecayTimerRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const ttsKeepAliveRef = useRef<number | null>(null);
  const pauseSubmitTimerRef = useRef<number | null>(null);
  const pauseMsRef = useRef<number>(DEFAULT_PAUSE_TO_SEND_MS);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const discardRecordingRef = useRef(false);
  const useRecorderFallbackRef = useRef(!getSpeechRecognitionCtor());
  const interimTranscriptRef = useRef('');
  const micPeakRef = useRef(0);
  const lastLevelPaintRef = useRef(0);
  const vadSpeechDetectedRef = useRef(false);
  const vadSilenceStartRef = useRef<number | null>(null);
  const isCallActiveRef = useRef(false);
  const languageCodeRef = useRef<LanguageCode>('en-US');
  const isAudioEnabledRef = useRef(true);
  const isHandsFreeRef = useRef(true);
  const isMutedRef = useRef(false);
  const isListeningRef = useRef(false);
  const isThinkingRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const micActivatedRef = useRef(false);
  const manualStopRef = useRef(false);
  const hasSentSilenceNudgeRef = useRef(false);
  const speechGenerationRef = useRef(0);
  const latencySamplesRef = useRef<number[]>([]);
  const msgCounterRef = useRef(1);
  const startListeningRef = useRef<((fromAutoLoop?: boolean) => void) | null>(null);
  const sendCustomMessageRef = useRef<((text: string) => Promise<void>) | null>(null);
  const sendAudioClipRef = useRef<((blob: Blob) => Promise<void>) | null>(null);
  const speakTextRef = useRef<
    ((text: string, messageId?: string, allowNudge?: boolean) => void) | null
  >(null);

  // Live microphone analyser refs (60fps bar scaling without React re-renders)
  const waveformBarsRef = useRef<Array<HTMLSpanElement | null>>([]);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number | null>(null);

  const speechSupported = Boolean(getSpeechRecognitionCtor() || canRecordAudio());

  useEffect(() => {
    callSecondsRef.current = callSeconds;
  }, [callSeconds]);

  useEffect(() => {
    isCallActiveRef.current = isCallActive;
  }, [isCallActive]);

  useEffect(() => {
    languageCodeRef.current = languageCode;
  }, [languageCode]);

  // Load persistent mock PMS inventory on boot
  useEffect(() => {
    void fetch('/api/pms/inventory')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { slots?: InventorySlot[] } | null) => {
        if (data?.slots && Array.isArray(data.slots)) {
          setInventory(data.slots);
        }
      })
      .catch(() => {
        // Offline / static preview mode
      });
  }, []);

  // Pre-warm speechSynthesis voices list (loads asynchronously on Chrome/Edge)
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.getVoices();
    const handleVoicesChanged = () => {
      window.speechSynthesis.getVoices();
    };
    window.speechSynthesis.addEventListener?.('voiceschanged', handleVoicesChanged);
    return () => {
      window.speechSynthesis.removeEventListener?.(
        'voiceschanged',
        handleVoicesChanged
      );
    };
  }, []);

  useEffect(() => {
    isAudioEnabledRef.current = isAudioEnabled;
  }, [isAudioEnabled]);

  useEffect(() => {
    isHandsFreeRef.current = isHandsFree;
  }, [isHandsFree]);

  useEffect(() => {
    pauseMsRef.current = pauseMs;
  }, [pauseMs]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isListeningRef.current = isListening;
  }, [isListening]);

  useEffect(() => {
    isThinkingRef.current = isThinking;
  }, [isThinking]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  // Keep shoreline ocean ambience synchronized with call state & audio mute toggles
  useEffect(() => {
    if (isCallActive && isAudioEnabled && isAmbienceEnabled) {
      startOceanAmbience();
    } else {
      stopOceanAmbience();
    }
  }, [isCallActive, isAudioEnabled, isAmbienceEnabled]);

  const clearWaveformBars = useCallback(() => {
    waveformBarsRef.current.forEach((bar) => {
      if (bar) {
        bar.style.transform = '';
        bar.style.opacity = '';
      }
    });
  }, []);

  const clearTurnTimers = useCallback(() => {
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
    if (silenceNudgeTimerRef.current !== null) {
      window.clearTimeout(silenceNudgeTimerRef.current);
      silenceNudgeTimerRef.current = null;
    }
    if (cadenceDecayTimerRef.current !== null) {
      window.clearTimeout(cadenceDecayTimerRef.current);
      cadenceDecayTimerRef.current = null;
    }
    if (greetingTimerRef.current !== null) {
      window.clearTimeout(greetingTimerRef.current);
      greetingTimerRef.current = null;
    }
    if (promptReplyTimerRef.current !== null) {
      window.clearTimeout(promptReplyTimerRef.current);
      promptReplyTimerRef.current = null;
    }
    if (pauseSubmitTimerRef.current !== null) {
      window.clearTimeout(pauseSubmitTimerRef.current);
      pauseSubmitTimerRef.current = null;
    }
    if (ttsKeepAliveRef.current !== null) {
      window.clearInterval(ttsKeepAliveRef.current);
      ttsKeepAliveRef.current = null;
    }
    setIsAwaitingPauseSubmit(false);
  }, []);

  const stopMicMeter = useCallback(() => {
    if (micRafRef.current !== null) {
      window.cancelAnimationFrame(micRafRef.current);
      micRafRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (micAudioCtxRef.current) {
      micAudioCtxRef.current.close().catch(() => {
        // Ignore close errors
      });
      micAudioCtxRef.current = null;
    }
    clearWaveformBars();
    setMicLevel(0);
    setIsLiveMicActive(false);
  }, [clearWaveformBars]);

  const pulseKaiWaveform = useCallback(() => {
    setIsKaiCadenceActive(true);
    const envelope = [0.46, 0.72, 0.58, 1.0, 0.64, 0.82, 0.42];
    for (let i = 0; i < 7; i++) {
      const bar = waveformBarsRef.current[i];
      if (!bar) continue;
      const jitter = 0.78 + Math.random() * 0.34;
      const scale = Math.max(0.24, Math.min(1.08, envelope[i] * jitter));
      bar.style.transform = `scaleY(${scale.toFixed(3)})`;
      bar.style.opacity = Math.min(1, 0.55 + scale * 0.45).toFixed(2);
    }

    if (cadenceDecayTimerRef.current !== null) {
      window.clearTimeout(cadenceDecayTimerRef.current);
    }
    cadenceDecayTimerRef.current = window.setTimeout(() => {
      for (let i = 0; i < 7; i++) {
        const bar = waveformBarsRef.current[i];
        if (!bar) continue;
        bar.style.transform = 'scaleY(0.32)';
        bar.style.opacity = '0.6';
      }
    }, 220);
  }, []);

  const startMicMeter = useCallback(
    async (
      existingStream?: MediaStream,
      options?: { enableVadAutoStop?: boolean; onVadSilence?: () => void }
    ): Promise<MediaStream | null> => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        return null;
      }

      stopMicMeter();
      micPeakRef.current = 0;
      vadSpeechDetectedRef.current = false;
      vadSilenceStartRef.current = null;

      try {
        const stream =
          existingStream ??
          (await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          }));
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!Ctor) {
          return stream;
        }

        const ctx = new Ctor();
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {
            // Ignore resume failures
          });
        }
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);

        micStreamRef.current = stream;
        micAudioCtxRef.current = ctx;
        setIsLiveMicActive(true);

        const bins = new Uint8Array(analyser.frequencyBinCount);
        const bandIndices = [1, 2, 3, 4, 6, 8, 10];
        const sessionStart = performance.now();

        const tick = (now: number) => {
          analyser.getByteFrequencyData(bins);
          let energySum = 0;
          for (let i = 0; i < 7; i++) {
            const bar = waveformBarsRef.current[i];
            const raw = bins[bandIndices[i]] ?? 0;
            energySum += raw;
            if (!bar) continue;
            const normalized = Math.min(1, raw / 160);
            const scale = 0.24 + normalized * 0.92;
            const opacity = 0.55 + normalized * 0.45;
            bar.style.transform = `scaleY(${scale.toFixed(3)})`;
            bar.style.opacity = opacity.toFixed(2);
          }

          const levelPct = Math.min(100, Math.round((energySum / (7 * 135)) * 100));
          if (levelPct > micPeakRef.current) {
            micPeakRef.current = levelPct;
          }
          if (now - lastLevelPaintRef.current > 80) {
            lastLevelPaintRef.current = now;
            setMicLevel(levelPct);
          }

          if (options?.enableVadAutoStop && options.onVadSilence) {
            if (levelPct >= 10) {
              vadSpeechDetectedRef.current = true;
              vadSilenceStartRef.current = null;
            } else if (vadSpeechDetectedRef.current && now - sessionStart > 900) {
              if (vadSilenceStartRef.current === null) {
                vadSilenceStartRef.current = now;
                setIsAwaitingPauseSubmit(true);
              } else if (now - vadSilenceStartRef.current >= pauseMsRef.current) {
                setIsAwaitingPauseSubmit(false);
                options.onVadSilence();
                return;
              }
            } else if (now - sessionStart > 18000) {
              setIsAwaitingPauseSubmit(false);
              options.onVadSilence();
              return;
            }
            if (levelPct >= 10) {
              setIsAwaitingPauseSubmit(false);
            }
          }

          micRafRef.current = window.requestAnimationFrame(tick);
        };

        micRafRef.current = window.requestAnimationFrame(tick);
        return stream;
      } catch (err) {
        stopMicMeter();
        if (!existingStream) {
          setMicNotice({
            message: getMicAccessErrorMessage(err),
            tone: 'error',
          });
          setIsMuted(true);
        }
        return null;
      }
    },
    [stopMicMeter]
  );

  const stopSpeech = useCallback(() => {
    speechGenerationRef.current += 1;
    activeUtteranceRef.current = null;
    if (ttsKeepAliveRef.current !== null) {
      window.clearInterval(ttsKeepAliveRef.current);
      ttsKeepAliveRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // Ignore synthesis cancel errors in sandboxed iframes
      }
    }
    if (pulseTimeoutRef.current !== null) {
      window.clearTimeout(pulseTimeoutRef.current);
      pulseTimeoutRef.current = null;
    }
    if (cadenceDecayTimerRef.current !== null) {
      window.clearTimeout(cadenceDecayTimerRef.current);
      cadenceDecayTimerRef.current = null;
    }
    setIsSpeaking(false);
    setSpeakingMessageId(null);
    setIsKaiCadenceActive(false);
    clearWaveformBars();
  }, [clearWaveformBars]);

  const stopListening = useCallback(
    (discard = true) => {
      if (autoListenTimerRef.current !== null) {
        window.clearTimeout(autoListenTimerRef.current);
        autoListenTimerRef.current = null;
      }
      if (pauseSubmitTimerRef.current !== null) {
        window.clearTimeout(pauseSubmitTimerRef.current);
        pauseSubmitTimerRef.current = null;
      }
      setIsAwaitingPauseSubmit(false);
      if (mediaRecorderRef.current) {
        discardRecordingRef.current = discard;
        try {
          if (mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
          }
        } catch {
          // Ignore recorder stop errors
        }
        if (discard) {
          mediaRecorderRef.current = null;
          recordedChunksRef.current = [];
        }
      }
      if (recognitionRef.current) {
        try {
          if (discard) {
            recognitionRef.current.abort();
          } else {
            recognitionRef.current.stop();
          }
        } catch {
          // Ignore stop/abort errors
        }
        if (discard) {
          recognitionRef.current = null;
        }
      }
      if (discard) {
        stopMicMeter();
        interimTranscriptRef.current = '';
        setInterimTranscript('');
        setIsListening(false);
        setIsRecorderMode(false);
      }
    },
    [stopMicMeter]
  );

  const appendMessage = useCallback(
    (
      sender: 'kai' | 'guest',
      text: string,
      timeOffset = 0,
      isError = false,
      booking?: Omit<BookingCardData, 'id' | 'status'>,
      retryText?: string
    ) => {
      msgCounterRef.current += 1;
      const msgId = `${sender}-${Date.now()}-${msgCounterRef.current}`;
      const msg: ChatMessage = {
        id: msgId,
        sender,
        time: formatTime(callSecondsRef.current + timeOffset),
        text,
        isError,
        retryText,
        booking: booking
          ? {
              ...booking,
              id: `booking-${msgId}`,
              status: 'confirmed',
            }
          : undefined,
      };
      setMessages((prev) => [...prev, msg]);
      return msg;
    },
    []
  );

  const scheduleSilenceNudge = useCallback(() => {
    if (silenceNudgeTimerRef.current !== null) {
      window.clearTimeout(silenceNudgeTimerRef.current);
      silenceNudgeTimerRef.current = null;
    }
    if (!isCallActiveRef.current || hasSentSilenceNudgeRef.current) return;

    silenceNudgeTimerRef.current = window.setTimeout(() => {
      silenceNudgeTimerRef.current = null;
      if (
        !isCallActiveRef.current ||
        isSpeakingRef.current ||
        isThinkingRef.current ||
        hasSentSilenceNudgeRef.current
      ) {
        return;
      }
      hasSentSilenceNudgeRef.current = true;
      const lang = getLanguageOption(languageCodeRef.current);
      const nudgeText = lang.silenceNudge;
      const nudgeMsg = appendMessage('kai', nudgeText);
      speakTextRef.current?.(nudgeText, nudgeMsg.id, false);
    }, 12000);
  }, [appendMessage]);

  const speakText = useCallback(
    (text: string, messageId?: string, allowNudge = true) => {
      if (pulseTimeoutRef.current !== null) {
        window.clearTimeout(pulseTimeoutRef.current);
        pulseTimeoutRef.current = null;
      }
      if (autoListenTimerRef.current !== null) {
        window.clearTimeout(autoListenTimerRef.current);
        autoListenTimerRef.current = null;
      }
      if (silenceNudgeTimerRef.current !== null) {
        window.clearTimeout(silenceNudgeTimerRef.current);
        silenceNudgeTimerRef.current = null;
      }

      const gen = speechGenerationRef.current + 1;
      speechGenerationRef.current = gen;

      setIsSpeaking(true);
      setSpeakingMessageId(messageId ?? null);
      setIsKaiCadenceActive(false);

      const finishSpeech = () => {
        if (speechGenerationRef.current !== gen) return;
        activeUtteranceRef.current = null;
        if (ttsKeepAliveRef.current !== null) {
          window.clearInterval(ttsKeepAliveRef.current);
          ttsKeepAliveRef.current = null;
        }
        if (pulseTimeoutRef.current !== null) {
          window.clearTimeout(pulseTimeoutRef.current);
          pulseTimeoutRef.current = null;
        }
        if (cadenceDecayTimerRef.current !== null) {
          window.clearTimeout(cadenceDecayTimerRef.current);
          cadenceDecayTimerRef.current = null;
        }
        setIsSpeaking(false);
        setSpeakingMessageId(null);
        setIsKaiCadenceActive(false);
        clearWaveformBars();

        if (!isCallActiveRef.current || isThinkingRef.current || isListeningRef.current) {
          return;
        }

        if (allowNudge) {
          scheduleSilenceNudge();
        }

        if (
          isHandsFreeRef.current &&
          micActivatedRef.current &&
          !isMutedRef.current &&
          !manualStopRef.current &&
          speechSupported
        ) {
          // Leave a clean 650ms gap after Kai's voice finishes so speaker echo
          // never clips the greeting or triggers premature mic capture.
          autoListenTimerRef.current = window.setTimeout(() => {
            autoListenTimerRef.current = null;
            startListeningRef.current?.(true);
          }, 650);
        }
      };

      const armSafetyTimeout = (ms: number) => {
        if (pulseTimeoutRef.current !== null) {
          window.clearTimeout(pulseTimeoutRef.current);
        }
        pulseTimeoutRef.current = window.setTimeout(finishSpeech, ms);
      };

      if (
        !isAudioEnabledRef.current ||
        typeof window === 'undefined' ||
        !('speechSynthesis' in window)
      ) {
        pulseTimeoutRef.current = window.setTimeout(finishSpeech, 2000);
        return;
      }

      try {
        const activeLang = getLanguageOption(languageCodeRef.current);
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
        }
        if (ttsKeepAliveRef.current !== null) {
          window.clearInterval(ttsKeepAliveRef.current);
          ttsKeepAliveRef.current = null;
        }

        const utterance = new SpeechSynthesisUtterance(text);
        activeUtteranceRef.current = utterance;
        utterance.lang = activeLang.speechLang;
        utterance.rate = 0.96;
        utterance.pitch = 1.0;

        const voices = window.speechSynthesis.getVoices();
        const preferredVoice = findBestVoiceForLanguage(voices, activeLang);
        if (preferredVoice) {
          utterance.voice = preferredVoice;
        }

        const initialMaxMs = Math.min(45000, Math.max(8000, text.length * 160));

        utterance.onstart = () => {
          if (speechGenerationRef.current !== gen) return;
          armSafetyTimeout(initialMaxMs);
        };

        utterance.onboundary = () => {
          if (speechGenerationRef.current !== gen) return;
          pulseKaiWaveform();
          // Extend safety timeout while voice is actively advancing through words
          armSafetyTimeout(10000);
        };

        utterance.onend = finishSpeech;
        utterance.onerror = finishSpeech;

        // Chrome/Edge workaround: periodically nudge paused synthesis so long
        // statements finish cleanly without dropping mid-sentence.
        ttsKeepAliveRef.current = window.setInterval(() => {
          if (speechGenerationRef.current !== gen) {
            if (ttsKeepAliveRef.current !== null) {
              window.clearInterval(ttsKeepAliveRef.current);
              ttsKeepAliveRef.current = null;
            }
            return;
          }
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
        }, 4000);

        window.speechSynthesis.speak(utterance);

        // Generous fallback timeout in case a sandboxed browser suppresses onend
        armSafetyTimeout(initialMaxMs);
      } catch {
        pulseTimeoutRef.current = window.setTimeout(finishSpeech, 2500);
      }
    },
    [clearWaveformBars, pulseKaiWaveform, scheduleSilenceNudge, speechSupported]
  );

  useEffect(() => {
    speakTextRef.current = speakText;
  }, [speakText]);

  const startCall = useCallback(
    (speakGreeting: boolean, scenarioOverride?: Scenario) => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
      clearTurnTimers();
      hasSentSilenceNudgeRef.current = false;
      manualStopRef.current = false;
      summaryRequestIdRef.current += 1;
      setCallSummary(null);
      setSummaryMessages([]);
      setIsLoadingSummary(false);
      if (isHandsFreeRef.current && speechSupported && !isMutedRef.current) {
        micActivatedRef.current = true;
      }

      const wasActive = isCallActiveRef.current;
      setIsCallActive(true);
      setCallSeconds(2);
      callSecondsRef.current = 2;

      if (!wasActive && isAudioEnabledRef.current) {
        playWelcomeChime();
      }

      timerRef.current = window.setInterval(() => {
        setCallSeconds((prev) => prev + 1);
      }, 1000);

      if (speakGreeting) {
        const target = scenarioOverride ?? currentScenario;
        const activeLang = getLanguageOption(languageCodeRef.current);
        const greetingText =
          activeLang.code === 'en-US'
            ? target.initialMessages[0].text
            : activeLang.greeting;
        // Let the gentle welcome chime breathe before Kai greets the guest
        greetingTimerRef.current = window.setTimeout(() => {
          greetingTimerRef.current = null;
          if (isCallActiveRef.current) {
            speakText(greetingText, target.initialMessages[0].id);
          }
        }, 280);
      }
    },
    [clearTurnTimers, currentScenario, speakText]
  );

  const endCall = useCallback(() => {
    const wasActive = isCallActiveRef.current;
    const endedDuration = callSecondsRef.current;
    manualStopRef.current = true;
    micActivatedRef.current = false;
    hasSentSilenceNudgeRef.current = false;
    clearTurnTimers();
    setIsCallActive(false);
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setCallSeconds(0);
    callSecondsRef.current = 0;
    stopListening();
    stopSpeech();
    stopOceanAmbience();
    if (wasActive && isAudioEnabledRef.current) {
      playHangupTone();
    }
    setMicNotice(null);

    if (wasActive && (messages.length > 1 || endedDuration >= 5)) {
      const endedMessagesSnapshot = [...messages];
      const confirmed = endedMessagesSnapshot
        .filter((m) => m.sender === 'kai' && m.booking && m.booking.status === 'confirmed')
        .map((m) => ({
          title: m.booking!.title,
          location: m.booking!.location,
          time: m.booking!.time,
          price: m.booking!.price,
        }));
      const cancelledCount = endedMessagesSnapshot.filter(
        (m) => m.sender === 'kai' && m.booking && m.booking.status === 'cancelled'
      ).length;
      const total = confirmed.reduce(
        (sum, b) => sum + (typeof b.price === 'number' ? b.price : 0),
        0
      );
      const validMessages = endedMessagesSnapshot.filter((m) => !m.isError);
      const activeLang = getLanguageOption(languageCodeRef.current);

      const endedGuestName = (() => {
        const namePart = guestNameOverride?.trim() || currentScenario.guestName;
        return selectedUnit.trim()
          ? `${namePart} · ${selectedUnit.trim()}`
          : `${namePart} · Unit not selected`;
      })();

      const instantSummary: CallSummaryData = {
        durationLabel: formatTime(endedDuration),
        guestName: endedGuestName,
        scenarioTitle: currentScenario.title,
        languageLabel: activeLang.label,
        sentiment,
        turnCount: Math.max(0, validMessages.length - 1),
        folioTotal: total,
        confirmedBookings: confirmed,
        cancelledCount,
        highlights: folioActions,
        openFollowUp: escalation ? escalation.reason : null,
        generatedAt: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      setSummaryMessages(endedMessagesSnapshot);
      setCallSummary(instantSummary);

      if (validMessages.length > 1) {
        const reqId = summaryRequestIdRef.current + 1;
        summaryRequestIdRef.current = reqId;
        setIsLoadingSummary(true);

        void fetch('/api/kai/summarize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            guestName: endedGuestName,
            scenarioTitle: currentScenario.title,
            messages: validMessages.slice(-20).map((m) => ({
              sender: m.sender,
              time: m.time,
              text: m.text,
            })),
            bookings: endedMessagesSnapshot
              .filter((m) => m.sender === 'kai' && m.booking)
              .map((m) => ({
                id: m.booking!.id,
                title: m.booking!.title,
                location: m.booking!.location,
                time: m.booking!.time,
                price: m.booking!.price,
                status: m.booking!.status,
              })),
            actions: folioActions,
            escalationReason: escalation ? escalation.reason : null,
          }),
        })
          .then(async (r) => {
            if (!r.ok) return null;
            return (await r.json().catch(() => null)) as { summary?: string } | null;
          })
          .then((data) => {
            if (summaryRequestIdRef.current !== reqId) return;
            if (data?.summary) {
              setCallSummary((prev) =>
                prev ? { ...prev, aiSummary: data.summary } : prev
              );
            }
          })
          .catch(() => {
            // Keep instant local summary silently if AI recap is unavailable
          })
          .finally(() => {
            if (summaryRequestIdRef.current === reqId) {
              setIsLoadingSummary(false);
            }
          });
      }
    }

    // Clear the live call screen immediately on End Call so previous messages,
    // bookings, unit, guest name, and alerts disappear for the next caller.
    if (wasActive) {
      const freshLang = getLanguageOption(languageCodeRef.current);
      const freshGreeting =
        freshLang.code === 'en-US'
          ? currentScenario.initialMessages
          : [{ ...currentScenario.initialMessages[0], text: freshLang.greeting }];
      delete scenarioSessionsRef.current[currentScenario.id];
      latencySamplesRef.current = [];
      prevFolioTotalRef.current = 0;
      setHighlightedBookingId(null);
      setMessages(freshGreeting);
      setFolioActions(currentScenario.actions);
      setSuiteStatus(currentScenario.status);
      setGuestNameOverride(null);
      setSelectedUnit('');
      setCheckInDate('');
      setCheckOutDate('');
      setSentiment('warm');
      setFollowUpPrompts(null);
      setToolTrace([]);
      setEscalation(null);
      setLatencyLabel('Ready · Live');
    }
  }, [
    clearTurnTimers,
    currentScenario,
    escalation,
    folioActions,
    guestNameOverride,
    messages,
    selectedUnit,
    sentiment,
    stopListening,
    stopSpeech,
  ]);

  const syncedBookings = useMemo<SyncedBookingEntry[]>(() => {
    const entries: SyncedBookingEntry[] = [];
    for (const msg of messages) {
      if (msg.sender === 'kai' && msg.booking) {
        entries.push({ messageId: msg.id, booking: msg.booking });
      }
    }
    return entries;
  }, [messages]);

  const folioTotal = useMemo(
    () =>
      syncedBookings.reduce((sum, entry) => {
        if (entry.booking.status !== 'confirmed') return sum;
        return sum + (typeof entry.booking.price === 'number' ? entry.booking.price : 0);
      }, 0),
    [syncedBookings]
  );

  // Save current scenario state so switching guests preserves active bookings & transcripts
  const activeGuestName = useMemo(() => {
    const namePart = guestNameOverride?.trim() || currentScenario.guestName;
    return selectedUnit.trim()
      ? `${namePart} · ${selectedUnit.trim()}`
      : `${namePart} · Unit not selected`;
  }, [currentScenario.guestName, guestNameOverride, selectedUnit]);

  const stayDatesInfo = useMemo(
    () => formatStayDates(checkInDate, checkOutDate),
    [checkInDate, checkOutDate]
  );

  const handleDatesChange = useCallback((nextIn: string, nextOut: string) => {
    setCheckInDate(nextIn);
    setCheckOutDate(nextOut);
    setDatesPulseKey((k) => k + 1);
  }, []);

  useEffect(() => {
    scenarioSessionsRef.current[currentScenario.id] = {
      messages,
      folioActions,
      suiteStatus,
      guestNameOverride,
      selectedUnit,
      checkInDate,
      checkOutDate,
      sentiment,
      followUpPrompts,
      toolTrace,
      escalation,
    };
  }, [
    checkInDate,
    checkOutDate,
    currentScenario.id,
    escalation,
    folioActions,
    followUpPrompts,
    guestNameOverride,
    messages,
    selectedUnit,
    sentiment,
    suiteStatus,
    toolTrace,
  ]);

  // Pulse the Folio Balance card whenever the confirmed total changes
  useEffect(() => {
    if (prevFolioTotalRef.current !== folioTotal) {
      prevFolioTotalRef.current = folioTotal;
      setFolioPulseKey((k) => k + 1);
    }
  }, [folioTotal]);

  const triggerBookingHighlight = useCallback((bookingId: string) => {
    setHighlightedBookingId(bookingId);
    setHighlightTick((t) => t + 1);
    if (highlightClearTimerRef.current !== null) {
      window.clearTimeout(highlightClearTimerRef.current);
    }
    highlightClearTimerRef.current = window.setTimeout(() => {
      setHighlightedBookingId(null);
      highlightClearTimerRef.current = null;
    }, 1250);
  }, []);

  const updateSuiteStatus = useCallback((nextStatus?: string) => {
    const clean = nextStatus?.trim();
    if (!clean) return;
    setSuiteStatus((prev) => {
      if (prev === clean) return prev;
      setStatusPulseKey((k) => k + 1);
      return clean;
    });
  }, []);

  const applyBookingMutation = useCallback(
    (mutation: BookingMutation): string | null => {
      let matchedBookingId: string | null = null;
      let logSummary: string | null = null;

      setMessages((prev) => {
        const targetIndex = prev.findIndex((m) => {
          if (!m.booking) return false;
          if (mutation.targetId && m.booking.id === mutation.targetId) return true;
          if (
            mutation.title &&
            m.booking.title.toLowerCase().includes(mutation.title.toLowerCase())
          ) {
            return true;
          }
          return false;
        });

        if (targetIndex === -1) return prev;

        const targetMsg = prev[targetIndex];
        if (!targetMsg.booking) return prev;
        matchedBookingId = targetMsg.booking.id;

        const updatedBooking: BookingCardData = { ...targetMsg.booking };

        if (mutation.operation === 'cancel') {
          updatedBooking.status = 'cancelled';
          logSummary = `Cancelled ${updatedBooking.title}`;
        } else if (mutation.operation === 'restore') {
          updatedBooking.status = 'confirmed';
          logSummary = `Restored ${updatedBooking.title} · ${updatedBooking.time}`;
        } else {
          updatedBooking.status = 'confirmed';
          updatedBooking.isUpdated = true;
          if (mutation.time) updatedBooking.time = mutation.time;
          if (mutation.note !== undefined) {
            updatedBooking.note = mutation.note || undefined;
          }
          if (typeof mutation.price === 'number') {
            updatedBooking.price = mutation.price;
          }
          logSummary = `Updated ${updatedBooking.title} · ${updatedBooking.time}`;
        }

        const next = [...prev];
        next[targetIndex] = { ...targetMsg, booking: updatedBooking };
        return next;
      });

      if (matchedBookingId) {
        triggerBookingHighlight(matchedBookingId);
      }
      return logSummary;
    },
    [triggerBookingHighlight]
  );

  useEffect(() => {
    return () => {
      if (highlightClearTimerRef.current !== null) {
        window.clearTimeout(highlightClearTimerRef.current);
      }
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (pulseTimeoutRef.current !== null) window.clearTimeout(pulseTimeoutRef.current);
      clearTurnTimers();
      stopListening();
      stopSpeech();
      stopOceanAmbience();
    };
  }, [clearTurnTimers, stopListening, stopSpeech]);

  const addFolioAction = useCallback((actionText: string) => {
    const clean = actionText.trim();
    if (!clean) return;
    setFolioActions((prev) => {
      if (prev.includes(clean)) return prev;
      if (isAudioEnabledRef.current) {
        playActionConfirmChime();
      }
      return [clean, ...prev];
    });
  }, []);

  const applyTurnInsights = useCallback(
    (payload: {
      detectedGuestName?: string;
      sentiment?: GuestSentiment;
      followUpPrompts?: string[];
      toolCalls?: Array<{ tool: string; summary: string }>;
      escalation?: { needed: boolean; reason: string; urgency: 'normal' | 'high' };
    }) => {
      if (payload.detectedGuestName?.trim()) {
        setGuestNameOverride(payload.detectedGuestName.trim());
      }
      if (payload.sentiment) {
        setSentiment(payload.sentiment);
      }
      if (payload.followUpPrompts && payload.followUpPrompts.length > 0) {
        setFollowUpPrompts(payload.followUpPrompts);
      }
      if (payload.toolCalls && payload.toolCalls.length > 0) {
        const nowStamp = formatTime(callSecondsRef.current);
        const added: ToolTraceItem[] = payload.toolCalls.map((call, idx) => ({
          id: `trace-${Date.now()}-${idx}-${call.tool}`,
          tool: call.tool,
          summary: call.summary,
          time: nowStamp,
        }));
        setToolTrace((prev) => [...added, ...prev].slice(0, 12));
      }
      if (payload.escalation?.needed) {
        setEscalation({
          reason: payload.escalation.reason,
          urgency: payload.escalation.urgency,
          time: formatTime(callSecondsRef.current),
        });
      }
    },
    []
  );

  const handleSelectPrompt = useCallback(
    (prompt: QuickPrompt) => {
      setMicNotice(null);
      manualStopRef.current = false;
      hasSentSilenceNudgeRef.current = false;
      if (silenceNudgeTimerRef.current !== null) {
        window.clearTimeout(silenceNudgeTimerRef.current);
        silenceNudgeTimerRef.current = null;
      }
      if (promptReplyTimerRef.current !== null) {
        window.clearTimeout(promptReplyTimerRef.current);
        promptReplyTimerRef.current = null;
      }
      stopListening();
      stopSpeech();
      if (!isCallActiveRef.current) {
        startCall(false);
      }
      appendMessage('guest', prompt.label);

      promptReplyTimerRef.current = window.setTimeout(() => {
        promptReplyTimerRef.current = null;
        const kaiMsg = appendMessage('kai', prompt.reply, 1, false, prompt.booking);
        if (kaiMsg.booking) {
          triggerBookingHighlight(kaiMsg.booking.id);
          void fetch('/api/pms/bookings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: kaiMsg.booking.id,
              guestName: currentScenario.guestName,
              title: kaiMsg.booking.title,
              location: kaiMsg.booking.location,
              time: kaiMsg.booking.time,
              price: kaiMsg.booking.price,
            }),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((resData: { inventory?: InventorySlot[] } | null) => {
              if (resData?.inventory) setInventory(resData.inventory);
            })
            .catch(() => {
              // Ignore persistence errors in offline demo mode
            });
        }
        if (prompt.scenarioStatus) {
          updateSuiteStatus(prompt.scenarioStatus);
        }
        addFolioAction(prompt.action);
        if (latencySamplesRef.current.length === 0) {
          setLatencyLabel('Demo · Instant');
        }
        speakText(prompt.reply, kaiMsg.id);
      }, 420);
    },
    [
      addFolioAction,
      appendMessage,
      speakText,
      startCall,
      stayDatesInfo.promptLabel,
      stopListening,
      stopSpeech,
      triggerBookingHighlight,
      updateSuiteStatus,
    ]
  );

  const handleSendCustomMessage = useCallback(
    async (guestText: string) => {
      setMicNotice(null);
      manualStopRef.current = false;
      hasSentSilenceNudgeRef.current = false;
      if (silenceNudgeTimerRef.current !== null) {
        window.clearTimeout(silenceNudgeTimerRef.current);
        silenceNudgeTimerRef.current = null;
      }
      stopListening();
      stopSpeech();
      if (!isCallActiveRef.current) {
        startCall(false);
      }

      const priorHistory = messages.filter((m) => !m.isError);
      appendMessage('guest', guestText);
      setIsThinking(true);

      let streamingMsgId: string | null = null;

      try {
        const payloadBody = JSON.stringify({
          message: guestText,
          language: {
            code: getLanguageOption(languageCodeRef.current).code,
            label: getLanguageOption(languageCodeRef.current).label,
          },
          scenario: {
            title: currentScenario.title,
            guestName: activeGuestName,
            dates: stayDatesInfo.promptLabel,
            status: suiteStatus,
            existingActions: folioActions,
            bookings: syncedBookings.map(({ booking }) => ({
              id: booking.id,
              title: booking.title,
              location: booking.location,
              time: booking.time,
              note: booking.note,
              price: booking.price,
              status: booking.status,
            })),
          },
          history: priorHistory.slice(-8).map((m) => ({
            sender: m.sender,
            time: m.time,
            text: m.text,
          })),
        });

        type KaiTurnData = {
          reply?: string;
          action?: string;
          detectedGuestName?: string;
          suiteStatus?: string;
          sentiment?: GuestSentiment;
          followUpPrompts?: string[];
          toolCalls?: Array<{ tool: string; summary: string }>;
          escalation?: { needed: boolean; reason: string; urgency: 'normal' | 'high' };
          booking?: Omit<BookingCardData, 'id' | 'status'>;
          bookingMutation?: BookingMutation;
          inventory?: InventorySlot[];
          latencyMs?: number;
          firstByteMs?: number | null;
          error?: string;
        };

        let data: KaiTurnData = {};
        const streamRes = await fetch('/api/kai/respond-stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payloadBody,
        });

        if (
          streamRes.ok &&
          streamRes.body &&
          streamRes.headers.get('content-type')?.includes('text/event-stream')
        ) {
          const reader = streamRes.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const blocks = buffer.split('\n\n');
            buffer = blocks.pop() ?? '';

            for (const block of blocks) {
              const eventMatch = block.match(/^event:\s*(\w+)/m);
              const dataMatch = block.match(/^data:\s*(.+)$/m);
              if (!eventMatch || !dataMatch) continue;
              const eventName = eventMatch[1];
              const parsed = JSON.parse(dataMatch[1]) as KaiTurnData & { text?: string };

              if (eventName === 'delta' && parsed.text) {
                if (!streamingMsgId) {
                  setIsThinking(false);
                  const created = appendMessage('kai', parsed.text, 1);
                  streamingMsgId = created.id;
                } else {
                  const targetId = streamingMsgId;
                  const partialText = parsed.text;
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === targetId ? { ...m, text: partialText } : m
                    )
                  );
                }
              } else if (eventName === 'done') {
                data = parsed;
              } else if (eventName === 'error') {
                throw new Error(
                  parsed.error || 'Unable to stream response from Kai right now.'
                );
              }
            }
          }
        } else {
          const res = await fetch('/api/kai/respond', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payloadBody,
          });
          data = (await res.json().catch(() => ({}))) as KaiTurnData;
          if (!res.ok || !data.reply) {
            throw new Error(
              data.error || 'Unable to reach Kai right now. Please try again.'
            );
          }
        }

        if (!data.reply) {
          throw new Error(
            data.error || 'Unable to reach Kai right now. Please try again.'
          );
        }
        data.reply = cleanReplyText(data.reply);

        if (Array.isArray(data.inventory)) {
          setInventory(data.inventory);
        }

        let mutationLog: string | null = null;
        if (data.bookingMutation) {
          mutationLog = applyBookingMutation(data.bookingMutation);
        }

        let finalMsgId: string;
        let createdBookingId: string | null = null;

        if (streamingMsgId) {
          finalMsgId = streamingMsgId;
          const bookingObj =
            !mutationLog && data.booking
              ? {
                  ...data.booking,
                  id: `booking-${finalMsgId}`,
                  status: 'confirmed' as const,
                }
              : undefined;
          if (bookingObj) createdBookingId = bookingObj.id;
          const finalReply = data.reply;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === finalMsgId
                ? { ...m, text: finalReply, booking: bookingObj }
                : m
            )
          );
        } else {
          const kaiMsg = appendMessage(
            'kai',
            data.reply,
            1,
            false,
            mutationLog ? undefined : data.booking
          );
          finalMsgId = kaiMsg.id;
          if (kaiMsg.booking) createdBookingId = kaiMsg.booking.id;
        }

        if (createdBookingId) {
          triggerBookingHighlight(createdBookingId);
        }
        if (data.suiteStatus) {
          updateSuiteStatus(data.suiteStatus);
        }
        applyTurnInsights(data);
        if (data.action) {
          addFolioAction(data.action);
        } else if (mutationLog) {
          addFolioAction(mutationLog);
        }
        if (typeof data.latencyMs === 'number') {
          latencySamplesRef.current = [
            ...latencySamplesRef.current.slice(-9),
            data.latencyMs,
          ];
          const avg = Math.round(
            latencySamplesRef.current.reduce((sum, v) => sum + v, 0) /
              latencySamplesRef.current.length
          );
          if (typeof data.firstByteMs === 'number') {
            setLatencyLabel(`${data.firstByteMs}ms TTFT · avg ${avg}ms`);
          } else {
            setLatencyLabel(
              latencySamplesRef.current.length > 1
                ? `${data.latencyMs}ms · avg ${avg}ms`
                : `${data.latencyMs}ms · Live`
            );
          }
        }
        speakText(data.reply, finalMsgId);
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to reach Kai right now. Please try again.';
        if (streamingMsgId) {
          const failedId = streamingMsgId;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === failedId
                ? { ...m, text: msg, isError: true, retryText: guestText }
                : m
            )
          );
        } else {
          appendMessage('kai', msg, 1, true, undefined, guestText);
        }
      } finally {
        setIsThinking(false);
      }
    },
    [
      activeGuestName,
      addFolioAction,
      appendMessage,
      applyBookingMutation,
      applyTurnInsights,
      currentScenario,
      folioActions,
      messages,
      speakText,
      startCall,
      stayDatesInfo.promptLabel,
      stopListening,
      stopSpeech,
      suiteStatus,
      syncedBookings,
      triggerBookingHighlight,
      updateSuiteStatus,
    ]
  );

  useEffect(() => {
    sendCustomMessageRef.current = handleSendCustomMessage;
  }, [handleSendCustomMessage]);

  const handleSendAudioClip = useCallback(
    async (audioBlob: Blob) => {
      setMicNotice(null);
      manualStopRef.current = false;
      hasSentSilenceNudgeRef.current = false;
      if (silenceNudgeTimerRef.current !== null) {
        window.clearTimeout(silenceNudgeTimerRef.current);
        silenceNudgeTimerRef.current = null;
      }
      stopSpeech();
      if (!isCallActiveRef.current) {
        startCall(false);
      }

      const priorHistory = messages.filter((m) => !m.isError);
      setIsThinking(true);

      try {
        const audioBase64 = await blobToBase64(audioBlob);
        const res = await fetch('/api/kai/respond-audio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64,
            mimeType: audioBlob.type || 'audio/webm',
            language: {
              code: getLanguageOption(languageCodeRef.current).code,
              label: getLanguageOption(languageCodeRef.current).label,
            },
            scenario: {
              title: currentScenario.title,
              guestName: activeGuestName,
              dates: stayDatesInfo.promptLabel,
              status: suiteStatus,
              existingActions: folioActions,
              bookings: syncedBookings.map(({ booking }) => ({
                id: booking.id,
                title: booking.title,
                location: booking.location,
                time: booking.time,
                note: booking.note,
                price: booking.price,
                status: booking.status,
              })),
            },
            history: priorHistory.slice(-8).map((m) => ({
              sender: m.sender,
              time: m.time,
              text: m.text,
            })),
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          transcript?: string;
          reply?: string;
          action?: string;
          detectedGuestName?: string;
          suiteStatus?: string;
          sentiment?: GuestSentiment;
          followUpPrompts?: string[];
          toolCalls?: Array<{ tool: string; summary: string }>;
          escalation?: { needed: boolean; reason: string; urgency: 'normal' | 'high' };
          booking?: Omit<BookingCardData, 'id' | 'status'>;
          bookingMutation?: BookingMutation;
          inventory?: InventorySlot[];
          latencyMs?: number;
          error?: string;
        };

        if (!res.ok || !data.reply) {
          throw new Error(
            data.error || 'Unable to process your voice message right now.'
          );
        }
        data.reply = cleanReplyText(data.reply);

        if (Array.isArray(data.inventory)) {
          setInventory(data.inventory);
        }

        if (data.transcript) {
          appendMessage('guest', data.transcript);
        }

        let mutationLog: string | null = null;
        if (data.bookingMutation) {
          mutationLog = applyBookingMutation(data.bookingMutation);
        }

        const kaiMsg = appendMessage(
          'kai',
          data.reply,
          1,
          false,
          mutationLog ? undefined : data.booking
        );
        if (kaiMsg.booking) {
          triggerBookingHighlight(kaiMsg.booking.id);
        }
        if (data.suiteStatus) {
          updateSuiteStatus(data.suiteStatus);
        }
        applyTurnInsights(data);
        if (data.action) {
          addFolioAction(data.action);
        } else if (mutationLog) {
          addFolioAction(mutationLog);
        }
        if (typeof data.latencyMs === 'number') {
          latencySamplesRef.current = [
            ...latencySamplesRef.current.slice(-9),
            data.latencyMs,
          ];
          const avg = Math.round(
            latencySamplesRef.current.reduce((sum, v) => sum + v, 0) /
              latencySamplesRef.current.length
          );
          setLatencyLabel(
            latencySamplesRef.current.length > 1
              ? `${data.latencyMs}ms · avg ${avg}ms`
              : `${data.latencyMs}ms · Live`
          );
        }
        speakText(data.reply, kaiMsg.id);
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to process your voice message right now.';
        appendMessage('kai', msg, 1, true);
      } finally {
        setIsThinking(false);
      }
    },
    [
      addFolioAction,
      appendMessage,
      applyBookingMutation,
      applyTurnInsights,
      currentScenario,
      folioActions,
      messages,
      speakText,
      startCall,
      stopSpeech,
      suiteStatus,
      syncedBookings,
      triggerBookingHighlight,
      updateSuiteStatus,
    ]
  );

  useEffect(() => {
    sendAudioClipRef.current = handleSendAudioClip;
  }, [handleSendAudioClip]);

  const startRecorderSession = useCallback(async () => {
    if (!canRecordAudio()) {
      setMicNotice({
        message: 'Direct microphone recording is not supported in this browser.',
        tone: 'error',
      });
      return;
    }

    setIsRecorderMode(true);
    setInterimTranscript('');
    interimTranscriptRef.current = '';
    discardRecordingRef.current = false;
    recordedChunksRef.current = [];

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      setIsRecorderMode(false);
      setIsMuted(true);
      micActivatedRef.current = false;
      manualStopRef.current = true;
      setMicNotice({
        message: getMicAccessErrorMessage(err),
        tone: 'error',
      });
      return;
    }

    try {
      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const wasDiscarded = discardRecordingRef.current;
        const heardSpeech = vadSpeechDetectedRef.current || micPeakRef.current >= 6;
        const chunks = recordedChunksRef.current;
        recordedChunksRef.current = [];
        mediaRecorderRef.current = null;
        stopMicMeter();
        setIsListening(false);
        setIsRecorderMode(false);

        if (wasDiscarded) return;

        if (!heardSpeech || chunks.length === 0) {
          setMicNotice({
            message:
              micPeakRef.current < 4
                ? 'No audio detected from your microphone. Check your input device or unmute your headset.'
                : 'Didn’t catch any speech—tap the mic and try again.',
            tone: 'warning',
          });
          if (isCallActiveRef.current) {
            scheduleSilenceNudge();
          }
          return;
        }

        const blob = new Blob(chunks, {
          type: recorder.mimeType || mimeType || 'audio/webm',
        });
        if (blob.size < 400) {
          setMicNotice({
            message: 'Recording was too short. Tap the mic and speak clearly.',
            tone: 'warning',
          });
          return;
        }

        void sendAudioClipRef.current?.(blob);
      };

      mediaRecorderRef.current = recorder;
      setIsListening(true);
      if (!isCallActiveRef.current) {
        startCall(false);
      }

      recorder.start(250);

      void startMicMeter(stream, {
        enableVadAutoStop: true,
        onVadSilence: () => {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            discardRecordingRef.current = false;
            mediaRecorderRef.current.stop();
          }
        },
      });
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      setIsListening(false);
      setIsRecorderMode(false);
      setMicNotice({
        message: 'Unable to start audio recording. Please try typing your request below.',
        tone: 'error',
      });
    }
  }, [scheduleSilenceNudge, startCall, startMicMeter, stopMicMeter]);

  const startListeningSession = useCallback(
    (fromAutoLoop = false) => {
      const RecognitionCtor = getSpeechRecognitionCtor();
      if (!RecognitionCtor && !canRecordAudio()) return;
      if (isListeningRef.current || isThinkingRef.current) return;
      if (
        fromAutoLoop &&
        (!isCallActiveRef.current ||
          !isHandsFreeRef.current ||
          !micActivatedRef.current ||
          isMutedRef.current ||
          manualStopRef.current)
      ) {
        return;
      }

      if (autoListenTimerRef.current !== null) {
        window.clearTimeout(autoListenTimerRef.current);
        autoListenTimerRef.current = null;
      }
      if (silenceNudgeTimerRef.current !== null) {
        window.clearTimeout(silenceNudgeTimerRef.current);
        silenceNudgeTimerRef.current = null;
      }
      if (pauseSubmitTimerRef.current !== null) {
        window.clearTimeout(pauseSubmitTimerRef.current);
        pauseSubmitTimerRef.current = null;
      }

      manualStopRef.current = false;
      setIsAwaitingPauseSubmit(false);
      setMicNotice(null);
      setInterimTranscript('');
      interimTranscriptRef.current = '';
      setIsMuted(false);
      // Only interrupt speech when the guest manually taps the mic (barge-in),
      // never when the auto-listen loop fires cleanly after Kai's statement ended.
      if (!fromAutoLoop) {
        stopSpeech();
      }

      if (useRecorderFallbackRef.current || !RecognitionCtor) {
        void startRecorderSession();
        return;
      }

      let finalCaptured = '';
      let latestInterim = '';
      let submitted = false;
      let switchedToFallback = false;

      const clearPauseTimer = () => {
        if (pauseSubmitTimerRef.current !== null) {
          window.clearTimeout(pauseSubmitTimerRef.current);
          pauseSubmitTimerRef.current = null;
        }
        setIsAwaitingPauseSubmit(false);
      };

      const submitTranscript = (text: string) => {
        const clean = text.trim();
        if (!clean || submitted) return;
        submitted = true;
        clearPauseTimer();
        interimTranscriptRef.current = '';
        setInterimTranscript('');
        void sendCustomMessageRef.current?.(clean);
      };

      const schedulePauseSubmit = (recognition: SpeechRecognitionLike) => {
        if (pauseSubmitTimerRef.current !== null) {
          window.clearTimeout(pauseSubmitTimerRef.current);
        }
        setIsAwaitingPauseSubmit(true);
        pauseSubmitTimerRef.current = window.setTimeout(() => {
          pauseSubmitTimerRef.current = null;
          setIsAwaitingPauseSubmit(false);
          const fullText = (latestInterim || finalCaptured).trim();
          if (!fullText || submitted) return;
          stopMicMeter();
          setIsListening(false);
          recognitionRef.current = null;
          try {
            recognition.stop();
          } catch {
            // Ignore stop errors
          }
          submitTranscript(fullText);
        }, pauseMsRef.current);
      };

      try {
        setIsRecorderMode(false);
        const recognition = new RecognitionCtor();
        recognition.lang = getLanguageOption(languageCodeRef.current).speechLang;
        // Keep listening continuously across natural breaths; only send once
        // the user pauses for pauseMsRef.current milliseconds.
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;

        recognition.onstart = () => {
          setIsListening(true);
          void startMicMeter();
          if (!isCallActiveRef.current) {
            startCall(false);
          }
        };

        recognition.onresult = (event) => {
          const startIdx = event.resultIndex ?? 0;
          let interimChunk = '';

          for (let i = startIdx; i < event.results.length; i++) {
            const res = event.results[i];
            const piece = res?.[0]?.transcript ?? '';
            if (res?.isFinal) {
              finalCaptured += `${piece} `;
            } else {
              interimChunk += piece;
            }
          }

          latestInterim = `${finalCaptured}${interimChunk}`.trim();
          interimTranscriptRef.current = latestInterim;
          setInterimTranscript(latestInterim);

          if (latestInterim) {
            schedulePauseSubmit(recognition);
          }
        };

        recognition.onerror = (ev) => {
          const errCode = ev?.error ?? '';
          clearPauseTimer();
          stopMicMeter();
          setIsListening(false);
          recognitionRef.current = null;

          if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
            micActivatedRef.current = false;
            manualStopRef.current = true;
            setIsMuted(true);
            setMicNotice({
              message:
                'Microphone access was blocked. Click the lock/mic icon in your browser address bar to allow access.',
              tone: 'error',
            });
            return;
          }

          if (
            (errCode === 'network' || errCode === 'audio-capture') &&
            canRecordAudio()
          ) {
            switchedToFallback = true;
            useRecorderFallbackRef.current = true;
            setMicNotice({
              message:
                'Browser speech service unavailable—switched to direct mic recording. Speak now and pause to send!',
              tone: 'info',
            });
            void startRecorderSession();
            return;
          }

          if (errCode === 'no-speech') {
            if (latestInterim.trim()) {
              submitTranscript(latestInterim);
              return;
            }
            setMicNotice({
              message:
                micPeakRef.current < 4
                  ? 'No audio detected from your mic. Check your input device or unmute your headset.'
                  : 'Didn’t catch any words—tap the mic and speak clearly.',
              tone: 'warning',
            });
            return;
          }

          if (errCode !== 'aborted') {
            setMicNotice({
              message: 'Could not hear that clearly. Please tap the mic and try again.',
              tone: 'warning',
            });
          }
        };

        recognition.onend = () => {
          if (switchedToFallback) return;
          clearPauseTimer();
          stopMicMeter();
          setIsListening(false);
          recognitionRef.current = null;
          if (!submitted && latestInterim.trim()) {
            submitTranscript(latestInterim);
            return;
          }
          interimTranscriptRef.current = '';
          setInterimTranscript('');
          if (
            isCallActiveRef.current &&
            !isSpeakingRef.current &&
            !isThinkingRef.current &&
            !submitted
          ) {
            scheduleSilenceNudge();
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch {
        clearPauseTimer();
        stopMicMeter();
        setIsListening(false);
        interimTranscriptRef.current = '';
        setInterimTranscript('');
        if (canRecordAudio()) {
          useRecorderFallbackRef.current = true;
          void startRecorderSession();
        } else {
          setMicNotice({
            message: 'Unable to start microphone. Please type your request below.',
            tone: 'error',
          });
        }
      }
    },
    [
      scheduleSilenceNudge,
      startCall,
      startMicMeter,
      startRecorderSession,
      stopMicMeter,
      stopSpeech,
    ]
  );

  useEffect(() => {
    startListeningRef.current = startListeningSession;
  }, [startListeningSession]);

  const handleToggleCall = useCallback(() => {
    if (isCallActive) {
      endCall();
    } else {
      startCall(true);
    }
  }, [endCall, isCallActive, startCall]);

  const handleLanguageChange = useCallback(
    (nextCode: LanguageCode) => {
      const nextLang = getLanguageOption(nextCode);
      languageCodeRef.current = nextCode;
      setLanguageCode(nextCode);
      setMicNotice(null);

      // Update the initial greeting bubble smoothly if conversation hasn't started yet
      setMessages((prev) => {
        if (prev.length === 1 && prev[0].sender === 'kai') {
          const text =
            nextCode === 'en-US'
              ? currentScenario.initialMessages[0].text
              : nextLang.greeting;
          return [{ ...prev[0], text }];
        }
        return prev;
      });

      const wasListening = isListeningRef.current;
      stopListening();
      stopSpeech();

      if (isCallActiveRef.current) {
        const greetMsgText =
          nextCode === 'en-US'
            ? currentScenario.initialMessages[0].text
            : nextLang.greeting;
        if (messages.length > 1) {
          const added = appendMessage('kai', greetMsgText);
          speakText(greetMsgText, added.id);
        } else {
          speakText(greetMsgText, messages[0]?.id);
        }
      } else if (wasListening) {
        startListeningSession(false);
      }
    },
    [appendMessage, currentScenario, messages, speakText, startListeningSession, stopListening, stopSpeech]
  );

  const handleToggleAudio = useCallback(() => {
    setIsAudioEnabled((prev) => {
      const next = !prev;
      if (!next) {
        stopSpeech();
        stopOceanAmbience();
      }
      return next;
    });
  }, [stopSpeech]);

  const handleToggleAmbience = useCallback(() => {
    setIsAmbienceEnabled((prev) => {
      const next = !prev;
      if (next && isCallActiveRef.current && isAudioEnabledRef.current) {
        startOceanAmbience();
      } else if (!next) {
        stopOceanAmbience();
      }
      return next;
    });
  }, []);

  const handleCyclePauseMs = useCallback(() => {
    setPauseMs((prev) => {
      const idx = PAUSE_OPTIONS_MS.indexOf(prev as (typeof PAUSE_OPTIONS_MS)[number]);
      const next = PAUSE_OPTIONS_MS[(idx + 1) % PAUSE_OPTIONS_MS.length];
      pauseMsRef.current = next;
      return next;
    });
  }, []);

  const handleToggleHandsFree = useCallback(() => {
    setIsHandsFree((prev) => {
      const next = !prev;
      isHandsFreeRef.current = next;
      if (!next && autoListenTimerRef.current !== null) {
        window.clearTimeout(autoListenTimerRef.current);
        autoListenTimerRef.current = null;
      }
      return next;
    });
  }, []);

  const handleInterruptSpeech = useCallback(() => {
    stopSpeech();
    if (
      isCallActiveRef.current &&
      isHandsFreeRef.current &&
      micActivatedRef.current &&
      !isMutedRef.current &&
      speechSupported
    ) {
      startListeningSession(true);
    } else if (isCallActiveRef.current) {
      scheduleSilenceNudge();
    }
  }, [scheduleSilenceNudge, speechSupported, startListeningSession, stopSpeech]);

  const handleToggleMic = useCallback(() => {
    if (!getSpeechRecognitionCtor() && !canRecordAudio()) {
      setIsMuted((prev) => !prev);
      setMicNotice({
        message:
          'Voice input is not supported in this browser. Type your request below or select a prompt.',
        tone: 'error',
      });
      return;
    }

    if (isListening) {
      // Stop and send whatever was already captured / recorded instead of throwing it away
      if (isRecorderMode && mediaRecorderRef.current) {
        stopListening(false);
        return;
      }
      if (interimTranscriptRef.current.trim()) {
        stopListening(false);
        return;
      }
      manualStopRef.current = true;
      stopListening(true);
      setMicNotice(null);
      return;
    }

    micActivatedRef.current = true;
    startListeningSession(false);
  }, [isListening, isRecorderMode, startListeningSession, stopListening]);

  const handleSelectScenario = useCallback(
    (sc: Scenario) => {
      manualStopRef.current = true;
      hasSentSilenceNudgeRef.current = false;
      latencySamplesRef.current = [];
      clearTurnTimers();
      stopListening();
      stopSpeech();
      setMicNotice(null);
      setHighlightedBookingId(null);
      summaryRequestIdRef.current += 1;
      setCallSummary(null);
      setSummaryMessages([]);
      setIsLoadingSummary(false);

      const saved = scenarioSessionsRef.current[sc.id];
      const nextMessages = saved?.messages ?? sc.initialMessages;
      const nextActions = saved?.folioActions ?? sc.actions;
      const nextStatus = saved?.suiteStatus ?? sc.status;
      const nextTotal = nextMessages.reduce((sum, msg) => {
        if (msg.sender !== 'kai' || !msg.booking || msg.booking.status !== 'confirmed') {
          return sum;
        }
        return sum + (typeof msg.booking.price === 'number' ? msg.booking.price : 0);
      }, 0);
      prevFolioTotalRef.current = nextTotal;

      setCurrentScenario(sc);
      setMessages(nextMessages);
      setFolioActions(nextActions);
      setSuiteStatus(nextStatus);
      setGuestNameOverride(saved?.guestNameOverride ?? null);
      setSelectedUnit(saved?.selectedUnit ?? '');
      setCheckInDate(saved?.checkInDate ?? '');
      setCheckOutDate(saved?.checkOutDate ?? '');
      setSentiment(saved?.sentiment ?? 'warm');
      setFollowUpPrompts(saved?.followUpPrompts ?? null);
      setToolTrace(saved?.toolTrace ?? []);
      setEscalation(saved?.escalation ?? null);
      setLatencyLabel('Ready · Live');
      if (isCallActiveRef.current) {
        manualStopRef.current = false;
        const activeLang = getLanguageOption(languageCodeRef.current);
        const greetingText =
          activeLang.code === 'en-US'
            ? sc.initialMessages[0].text
            : activeLang.greeting;
        speakText(greetingText, sc.initialMessages[0].id);
      }
    },
    [clearTurnTimers, speakText, stopListening, stopSpeech]
  );

  const handleUpdateBooking = useCallback(
    (messageId: string, updates: { time: string; note: string }) => {
      let updatedTitle = '';
      let updatedBookingId = '';
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId || !m.booking) return m;
          updatedTitle = m.booking.title;
          updatedBookingId = m.booking.id;
          return {
            ...m,
            booking: {
              ...m.booking,
              time: updates.time,
              note: updates.note || undefined,
              isUpdated: true,
            },
          };
        })
      );
      if (updatedBookingId) {
        triggerBookingHighlight(updatedBookingId);
        void fetch(`/api/pms/bookings/${encodeURIComponent(updatedBookingId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            operation: 'update',
            time: updates.time,
            guestName: currentScenario.guestName,
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((resData: { inventory?: InventorySlot[] } | null) => {
            if (resData?.inventory) setInventory(resData.inventory);
          })
          .catch(() => {
            // Ignore offline errors
          });
      }
      if (updatedTitle) {
        addFolioAction(`Updated ${updatedTitle} · ${updates.time}`);
      }
    },
    [addFolioAction, currentScenario.guestName, triggerBookingHighlight]
  );

  const handleToggleCancelBooking = useCallback(
    (messageId: string) => {
      let logText = '';
      let targetBookingId = '';
      let targetOp: 'cancel' | 'restore' = 'cancel';
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId || !m.booking) return m;
          targetBookingId = m.booking.id;
          const nextStatus =
            m.booking.status === 'cancelled' ? 'confirmed' : 'cancelled';
          targetOp = nextStatus === 'cancelled' ? 'cancel' : 'restore';
          logText =
            nextStatus === 'cancelled'
              ? `Cancelled ${m.booking.title}`
              : `Restored ${m.booking.title} · ${m.booking.time}`;
          return {
            ...m,
            booking: {
              ...m.booking,
              status: nextStatus,
            },
          };
        })
      );
      if (targetBookingId) {
        triggerBookingHighlight(targetBookingId);
        void fetch(`/api/pms/bookings/${encodeURIComponent(targetBookingId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            operation: targetOp,
            guestName: currentScenario.guestName,
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((resData: { inventory?: InventorySlot[] } | null) => {
            if (resData?.inventory) setInventory(resData.inventory);
          })
          .catch(() => {
            // Ignore offline errors
          });
      }
      if (logText) {
        addFolioAction(logText);
      }
    },
    [addFolioAction, currentScenario.guestName, triggerBookingHighlight]
  );

  const handleResetCall = useCallback(() => {
    endCall();
    summaryRequestIdRef.current += 1;
    setCallSummary(null);
    setIsLoadingSummary(false);
    latencySamplesRef.current = [];
    delete scenarioSessionsRef.current[currentScenario.id];
    prevFolioTotalRef.current = 0;
    setHighlightedBookingId(null);
    setMessages(currentScenario.initialMessages);
    setFolioActions(currentScenario.actions);
    setSuiteStatus(currentScenario.status);
    setGuestNameOverride(null);
    setSelectedUnit('');
    setCheckInDate('');
    setCheckOutDate('');
    setSentiment('warm');
    setFollowUpPrompts(null);
    setToolTrace([]);
    setEscalation(null);
    setLatencyLabel('Ready · Live');
    void fetch('/api/pms/reset', { method: 'POST' })
      .then((r) => (r.ok ? r.json() : null))
      .then((resData: { slots?: InventorySlot[] } | null) => {
        if (resData?.slots) setInventory(resData.slots);
      })
      .catch(() => {
        // Ignore offline errors
      });
  }, [currentScenario, endCall]);

  const stageState: StageState = isListening
    ? 'listening'
    : isThinking
      ? 'thinking'
      : isSpeaking
        ? 'speaking'
        : 'idle';

  const activeLanguage = getLanguageOption(languageCode);

  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface font-body">
      <Header
        role={role}
        onRoleChange={setRole}
        languageCode={languageCode}
        onLanguageChange={handleLanguageChange}
        isAudioEnabled={isAudioEnabled}
        onToggleAudio={handleToggleAudio}
      />

      <main className="flex-1 w-full max-w-6xl mx-auto px-gutter-lg py-gutter-lg flex flex-col gap-gutter-lg">
        <div
          id="studio-grid"
          className={`grid grid-cols-1 gap-gutter-lg items-start ${
            role === 'desk' ? 'lg:grid-cols-12' : ''
          }`}
        >
          <VoiceStage
            scenarioBadge={currentScenario.badgeLabel}
            selectedUnit={selectedUnit}
            onUnitChange={setSelectedUnit}
            checkInDate={checkInDate}
            checkOutDate={checkOutDate}
            datesShortLabel={stayDatesInfo.shortLabel}
            onDatesChange={handleDatesChange}
            inputPlaceholder={activeLanguage.placeholder}
            isRtl={activeLanguage.rtl}
            messages={messages}
            prompts={currentScenario.prompts}
            followUpPrompts={followUpPrompts}
            escalation={escalation}
            isCallActive={isCallActive}
            stageState={stageState}
            isMuted={isMuted}
            isListening={isListening}
            isRecorderMode={isRecorderMode}
            isThinking={isThinking}
            isAmbienceEnabled={isAmbienceEnabled}
            isHandsFree={isHandsFree}
            pauseMs={pauseMs}
            isAwaitingPauseSubmit={isAwaitingPauseSubmit}
            isAudioEnabled={isAudioEnabled}
            callSeconds={callSeconds}
            speechSupported={speechSupported}
            micNotice={micNotice}
            micLevel={micLevel}
            interimTranscript={interimTranscript}
            speakingMessageId={speakingMessageId}
            highlightedBookingId={highlightedBookingId}
            highlightTick={highlightTick}
            isKaiCadenceActive={isKaiCadenceActive}
            waveformBarsRef={waveformBarsRef}
            isLiveMicActive={isLiveMicActive}
            onToggleCall={handleToggleCall}
            onToggleMic={handleToggleMic}
            onToggleAmbience={handleToggleAmbience}
            onToggleHandsFree={handleToggleHandsFree}
            onCyclePauseMs={handleCyclePauseMs}
            onInterruptSpeech={handleInterruptSpeech}
            onSelectPrompt={handleSelectPrompt}
            onSelectFollowUp={(text) => {
              void handleSendCustomMessage(text);
            }}
            onSendCustomMessage={(text) => {
              void handleSendCustomMessage(text);
            }}
            onRetryMessage={(retryText) => {
              void handleSendCustomMessage(retryText);
            }}
            onUpdateBooking={handleUpdateBooking}
            onToggleCancelBooking={handleToggleCancelBooking}
            isSplitLayout={role === 'desk'}
          />

          {role === 'desk' && (
            <FrontDeskPanel
              scenario={currentScenario}
              guestNameDisplay={activeGuestName}
              datesDisplay={stayDatesInfo.folioLabel}
              datesPulseKey={datesPulseKey}
              suiteStatus={suiteStatus}
              statusPulseKey={statusPulseKey}
              sentiment={sentiment}
              escalation={escalation}
              toolTrace={toolTrace}
              inventory={inventory}
              folioTotal={folioTotal}
              folioPulseKey={folioPulseKey}
              syncedBookings={syncedBookings}
              highlightedBookingId={highlightedBookingId}
              highlightTick={highlightTick}
              folioActions={folioActions}
              latencyLabel={latencyLabel}
              onDismissEscalation={() => setEscalation(null)}
              onToggleCancelBooking={handleToggleCancelBooking}
              onResetCall={handleResetCall}
            />
          )}
        </div>

        {callSummary && (
          <CallSummaryCard
            summary={callSummary}
            isLoadingAiRecap={isLoadingSummary}
            messages={summaryMessages}
            onDismiss={() => {
              summaryRequestIdRef.current += 1;
              setCallSummary(null);
              setSummaryMessages([]);
              setIsLoadingSummary(false);
            }}
          />
        )}

        <ScenarioDock
          scenarios={SCENARIOS}
          activeScenarioId={currentScenario.id}
          onSelectScenario={handleSelectScenario}
        />
      </main>
    </div>
  );
}
