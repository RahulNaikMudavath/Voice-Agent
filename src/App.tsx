import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FrontDeskPanel, type SyncedBookingEntry } from './components/FrontDeskPanel';
import { Header } from './components/Header';
import { ScenarioDock } from './components/ScenarioDock';
import { VoiceStage, type StageState } from './components/VoiceStage';
import { SCENARIOS } from './data/scenarios';
import type {
  BookingCardData,
  BookingMutation,
  ChatMessage,
  QuickPrompt,
  RoleView,
  Scenario,
  ScenarioId,
} from './types/receptionist';

interface ScenarioSessionState {
  messages: ChatMessage[];
  folioActions: string[];
  suiteStatus: string;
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

function formatTime(secs: number): string {
  const m = String(Math.floor(secs / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export default function App() {
  const [currentScenario, setCurrentScenario] = useState<Scenario>(SCENARIOS[0]);
  const [role, setRole] = useState<RoleView>('guest');
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [isAmbienceEnabled, setIsAmbienceEnabled] = useState(false);
  const [isHandsFree, setIsHandsFree] = useState(true);
  const [isCallActive, setIsCallActive] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [isKaiCadenceActive, setIsKaiCadenceActive] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isLiveMicActive, setIsLiveMicActive] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>(
    SCENARIOS[0].initialMessages
  );
  const [folioActions, setFolioActions] = useState<string[]>(SCENARIOS[0].actions);
  const [suiteStatus, setSuiteStatus] = useState<string>(SCENARIOS[0].status);
  const [highlightedBookingId, setHighlightedBookingId] = useState<string | null>(null);
  const [highlightTick, setHighlightTick] = useState(0);
  const [statusPulseKey, setStatusPulseKey] = useState(0);
  const [folioPulseKey, setFolioPulseKey] = useState(0);
  const [latencyLabel, setLatencyLabel] = useState('Ready · Live');
  const [micNotice, setMicNotice] = useState<string | null>(null);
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
  const isCallActiveRef = useRef(false);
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
  const speakTextRef = useRef<
    ((text: string, messageId?: string, allowNudge?: boolean) => void) | null
  >(null);

  // Live microphone analyser refs (60fps bar scaling without React re-renders)
  const waveformBarsRef = useRef<Array<HTMLSpanElement | null>>([]);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number | null>(null);

  const speechSupported = Boolean(getSpeechRecognitionCtor());

  useEffect(() => {
    callSecondsRef.current = callSeconds;
  }, [callSeconds]);

  useEffect(() => {
    isCallActiveRef.current = isCallActive;
  }, [isCallActive]);

  useEffect(() => {
    isAudioEnabledRef.current = isAudioEnabled;
  }, [isAudioEnabled]);

  useEffect(() => {
    isHandsFreeRef.current = isHandsFree;
  }, [isHandsFree]);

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

  const startMicMeter = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      return;
    }

    stopMicMeter();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const ctx = new Ctor();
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

      const tick = () => {
        analyser.getByteFrequencyData(bins);
        for (let i = 0; i < 7; i++) {
          const bar = waveformBarsRef.current[i];
          if (!bar) continue;
          const raw = bins[bandIndices[i]] ?? 0;
          const normalized = Math.min(1, raw / 190);
          const scale = 0.24 + normalized * 0.92;
          const opacity = 0.55 + normalized * 0.45;
          bar.style.transform = `scaleY(${scale.toFixed(3)})`;
          bar.style.opacity = opacity.toFixed(2);
        }
        micRafRef.current = window.requestAnimationFrame(tick);
      };

      micRafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Gracefully fall back to CSS animation if mic stream is unavailable
      stopMicMeter();
    }
  }, [stopMicMeter]);

  const stopSpeech = useCallback(() => {
    speechGenerationRef.current += 1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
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

  const stopListening = useCallback(() => {
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore abort errors
      }
      recognitionRef.current = null;
    }
    stopMicMeter();
    setInterimTranscript('');
    setIsListening(false);
  }, [stopMicMeter]);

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
      const nudgeText =
        'Take your time—I’m still on the line whenever you’d like to check anything for your stay.';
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
          autoListenTimerRef.current = window.setTimeout(() => {
            autoListenTimerRef.current = null;
            startListeningRef.current?.(true);
          }, 360);
        }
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
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 0.98;
        utterance.pitch = 1.0;

        const voices = window.speechSynthesis.getVoices();
        const preferredVoice =
          voices.find(
            (v) =>
              v.lang.startsWith('en') &&
              /samantha|daniel|karen|moira|aria|google us english|natural/i.test(v.name)
          ) || voices.find((v) => v.lang.startsWith('en'));
        if (preferredVoice) {
          utterance.voice = preferredVoice;
        }

        utterance.onboundary = () => {
          if (speechGenerationRef.current !== gen) return;
          pulseKaiWaveform();
        };

        utterance.onend = finishSpeech;
        utterance.onerror = finishSpeech;

        window.speechSynthesis.speak(utterance);

        // Safety timeout in case sandboxed browsers suppress onend
        pulseTimeoutRef.current = window.setTimeout(
          finishSpeech,
          Math.min(12000, Math.max(2400, text.length * 75))
        );
      } catch {
        pulseTimeoutRef.current = window.setTimeout(finishSpeech, 2000);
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
        // Let the gentle welcome chime breathe before Kai greets the guest
        greetingTimerRef.current = window.setTimeout(() => {
          greetingTimerRef.current = null;
          if (isCallActiveRef.current) {
            speakText(target.initialMessages[0].text, target.initialMessages[0].id);
          }
        }, 280);
      }
    },
    [clearTurnTimers, currentScenario, speakText]
  );

  const endCall = useCallback(() => {
    const wasActive = isCallActiveRef.current;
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
  }, [clearTurnTimers, stopListening, stopSpeech]);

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
  useEffect(() => {
    scenarioSessionsRef.current[currentScenario.id] = {
      messages,
      folioActions,
      suiteStatus,
    };
  }, [currentScenario.id, folioActions, messages, suiteStatus]);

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

      try {
        const res = await fetch('/api/kai/respond', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: guestText,
            scenario: {
              title: currentScenario.title,
              guestName: currentScenario.guestName,
              dates: currentScenario.dates,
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
          reply?: string;
          action?: string;
          suiteStatus?: string;
          booking?: Omit<BookingCardData, 'id' | 'status'>;
          bookingMutation?: BookingMutation;
          latencyMs?: number;
          error?: string;
        };

        if (!res.ok || !data.reply) {
          throw new Error(
            data.error || 'Unable to reach Kai right now. Please try again.'
          );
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
            : 'Unable to reach Kai right now. Please try again.';
        appendMessage('kai', msg, 1, true, undefined, guestText);
      } finally {
        setIsThinking(false);
      }
    },
    [
      addFolioAction,
      appendMessage,
      applyBookingMutation,
      currentScenario,
      folioActions,
      messages,
      speakText,
      startCall,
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

  const startListeningSession = useCallback(
    (fromAutoLoop = false) => {
      const RecognitionCtor = getSpeechRecognitionCtor();
      if (!RecognitionCtor) return;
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

      manualStopRef.current = false;
      setMicNotice(null);
      setInterimTranscript('');
      setIsMuted(false);
      stopSpeech();

      let finalCaptured = '';
      let latestInterim = '';
      let submitted = false;

      const submitTranscript = (text: string) => {
        const clean = text.trim();
        if (!clean || submitted) return;
        submitted = true;
        setInterimTranscript('');
        void sendCustomMessageRef.current?.(clean);
      };

      try {
        const recognition = new RecognitionCtor();
        recognition.lang = 'en-US';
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
          let newFinal = false;

          for (let i = startIdx; i < event.results.length; i++) {
            const res = event.results[i];
            const piece = res?.[0]?.transcript ?? '';
            if (res?.isFinal) {
              finalCaptured += `${piece} `;
              newFinal = true;
            } else {
              interimChunk += piece;
            }
          }

          latestInterim = `${finalCaptured}${interimChunk}`.trim();
          setInterimTranscript(latestInterim);

          if (newFinal && finalCaptured.trim()) {
            const toSend = finalCaptured.trim();
            finalCaptured = '';
            latestInterim = '';
            stopMicMeter();
            setIsListening(false);
            recognitionRef.current = null;
            try {
              recognition.stop();
            } catch {
              // Ignore stop errors
            }
            submitTranscript(toSend);
          }
        };

        recognition.onerror = (ev) => {
          stopMicMeter();
          setIsListening(false);
          setInterimTranscript('');
          recognitionRef.current = null;
          if (ev?.error === 'not-allowed' || ev?.error === 'service-not-allowed') {
            micActivatedRef.current = false;
            manualStopRef.current = true;
            setIsMuted(true);
            setMicNotice(
              'Microphone access was blocked. Allow microphone access or type your request below.'
            );
          } else if (ev?.error !== 'aborted' && ev?.error !== 'no-speech') {
            setMicNotice('Could not hear that clearly. Please try again or type below.');
          }
        };

        recognition.onend = () => {
          stopMicMeter();
          setIsListening(false);
          recognitionRef.current = null;
          if (!submitted && !manualStopRef.current && latestInterim.trim()) {
            submitTranscript(latestInterim);
            return;
          }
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
        stopMicMeter();
        setIsListening(false);
        setInterimTranscript('');
        setMicNotice('Unable to start microphone. Please type your request below.');
      }
    },
    [scheduleSilenceNudge, startCall, startMicMeter, stopMicMeter, stopSpeech]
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
    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor) {
      setIsMuted((prev) => !prev);
      setMicNotice(
        'Voice dictation is not supported in this browser. Type your request below or select a prompt.'
      );
      return;
    }

    if (isListening) {
      manualStopRef.current = true;
      stopListening();
      setMicNotice(null);
      return;
    }

    micActivatedRef.current = true;
    startListeningSession(false);
  }, [isListening, startListeningSession, stopListening]);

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
      setLatencyLabel('Ready · Live');
      if (isCallActiveRef.current) {
        manualStopRef.current = false;
        speakText(sc.initialMessages[0].text, sc.initialMessages[0].id);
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
      }
      if (updatedTitle) {
        addFolioAction(`Updated ${updatedTitle} · ${updates.time}`);
      }
    },
    [addFolioAction, triggerBookingHighlight]
  );

  const handleToggleCancelBooking = useCallback(
    (messageId: string) => {
      let logText = '';
      let targetBookingId = '';
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId || !m.booking) return m;
          targetBookingId = m.booking.id;
          const nextStatus =
            m.booking.status === 'cancelled' ? 'confirmed' : 'cancelled';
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
      }
      if (logText) {
        addFolioAction(logText);
      }
    },
    [addFolioAction, triggerBookingHighlight]
  );

  const handleResetCall = useCallback(() => {
    endCall();
    latencySamplesRef.current = [];
    delete scenarioSessionsRef.current[currentScenario.id];
    prevFolioTotalRef.current = 0;
    setHighlightedBookingId(null);
    setMessages(currentScenario.initialMessages);
    setFolioActions(currentScenario.actions);
    setSuiteStatus(currentScenario.status);
    setLatencyLabel('Ready · Live');
  }, [currentScenario, endCall]);

  const stageState: StageState = isListening
    ? 'listening'
    : isThinking
      ? 'thinking'
      : isSpeaking
        ? 'speaking'
        : 'idle';

  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface font-body">
      <Header
        role={role}
        onRoleChange={setRole}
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
            messages={messages}
            prompts={currentScenario.prompts}
            isCallActive={isCallActive}
            stageState={stageState}
            isMuted={isMuted}
            isListening={isListening}
            isThinking={isThinking}
            isAmbienceEnabled={isAmbienceEnabled}
            isHandsFree={isHandsFree}
            isAudioEnabled={isAudioEnabled}
            callSeconds={callSeconds}
            speechSupported={speechSupported}
            micNotice={micNotice}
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
            onInterruptSpeech={handleInterruptSpeech}
            onSelectPrompt={handleSelectPrompt}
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
              suiteStatus={suiteStatus}
              statusPulseKey={statusPulseKey}
              folioTotal={folioTotal}
              folioPulseKey={folioPulseKey}
              syncedBookings={syncedBookings}
              highlightedBookingId={highlightedBookingId}
              highlightTick={highlightTick}
              folioActions={folioActions}
              latencyLabel={latencyLabel}
              onToggleCancelBooking={handleToggleCancelBooking}
              onResetCall={handleResetCall}
            />
          )}
        </div>

        <ScenarioDock
          scenarios={SCENARIOS}
          activeScenarioId={currentScenario.id}
          onSelectScenario={handleSelectScenario}
        />
      </main>
    </div>
  );
}
