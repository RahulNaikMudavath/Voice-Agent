import { useCallback, useEffect, useRef, useState } from 'react';
import { FrontDeskPanel } from './components/FrontDeskPanel';
import { Header } from './components/Header';
import { ScenarioDock } from './components/ScenarioDock';
import { VoiceStage, type StageState } from './components/VoiceStage';
import { SCENARIOS } from './data/scenarios';
import type {
  BookingCardData,
  ChatMessage,
  QuickPrompt,
  RoleView,
  Scenario,
} from './types/receptionist';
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
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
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
  const [isCallActive, setIsCallActive] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isLiveMicActive, setIsLiveMicActive] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>(
    SCENARIOS[0].initialMessages
  );
  const [folioActions, setFolioActions] = useState<string[]>(SCENARIOS[0].actions);
  const [latencyLabel, setLatencyLabel] = useState('290ms · 99%');
  const [micNotice, setMicNotice] = useState<string | null>(null);

  const callSecondsRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const pulseTimeoutRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const isCallActiveRef = useRef(false);
  const isAudioEnabledRef = useRef(true);
  const msgCounterRef = useRef(1);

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

  // Keep shoreline ocean ambience synchronized with call state & audio mute toggles
  useEffect(() => {
    if (isCallActive && isAudioEnabled && isAmbienceEnabled) {
      startOceanAmbience();
    } else {
      stopOceanAmbience();
    }
  }, [isCallActive, isAudioEnabled, isAmbienceEnabled]);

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
    waveformBarsRef.current.forEach((bar) => {
      if (bar) {
        bar.style.transform = '';
        bar.style.opacity = '';
      }
    });
    setIsLiveMicActive(false);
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
    setIsSpeaking(false);
  }, []);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    stopMicMeter();
    setIsListening(false);
  }, [stopMicMeter]);

  const speakText = useCallback((text: string) => {
    if (pulseTimeoutRef.current !== null) {
      window.clearTimeout(pulseTimeoutRef.current);
      pulseTimeoutRef.current = null;
    }

    setIsSpeaking(true);

    if (
      !isAudioEnabledRef.current ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      pulseTimeoutRef.current = window.setTimeout(() => {
        setIsSpeaking(false);
      }, 2200);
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

      utterance.onend = () => {
        setIsSpeaking(false);
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
      };

      window.speechSynthesis.speak(utterance);

      // Safety timeout in case sandboxed browsers suppress onend
      pulseTimeoutRef.current = window.setTimeout(() => {
        setIsSpeaking(false);
      }, Math.min(12000, Math.max(2400, text.length * 75)));
    } catch {
      pulseTimeoutRef.current = window.setTimeout(() => {
        setIsSpeaking(false);
      }, 2200);
    }
  }, []);

  const startCall = useCallback(
    (speakGreeting: boolean, scenarioOverride?: Scenario) => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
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
        // Let the gentle welcome chime breathe before Kai greets the guest
        window.setTimeout(() => {
          if (isCallActiveRef.current) {
            speakText(target.initialMessages[0].text);
          }
        }, 280);
      }
    },
    [currentScenario, speakText]
  );

  const endCall = useCallback(() => {
    const wasActive = isCallActiveRef.current;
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
  }, [stopListening, stopSpeech]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (pulseTimeoutRef.current !== null) window.clearTimeout(pulseTimeoutRef.current);
      stopListening();
      stopSpeech();
      stopOceanAmbience();
    };
  }, [stopListening, stopSpeech]);

  const appendMessage = useCallback(
    (
      sender: 'kai' | 'guest',
      text: string,
      timeOffset = 0,
      isError = false,
      booking?: Omit<BookingCardData, 'id' | 'status'>
    ) => {
      msgCounterRef.current += 1;
      const msgId = `${sender}-${Date.now()}-${msgCounterRef.current}`;
      const msg: ChatMessage = {
        id: msgId,
        sender,
        time: formatTime(callSecondsRef.current + timeOffset),
        text,
        isError,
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
      if (!isCallActiveRef.current) {
        startCall(false);
      }
      appendMessage('guest', prompt.label);

      window.setTimeout(() => {
        appendMessage('kai', prompt.reply, 1, false, prompt.booking);
        addFolioAction(prompt.action);
        speakText(prompt.reply);
      }, 450);
    },
    [addFolioAction, appendMessage, speakText, startCall]
  );

  const handleSendCustomMessage = useCallback(
    async (guestText: string) => {
      setMicNotice(null);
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
              status: currentScenario.status,
              existingActions: folioActions,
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
          booking?: Omit<BookingCardData, 'id' | 'status'>;
          latencyMs?: number;
          error?: string;
        };

        if (!res.ok || !data.reply) {
          throw new Error(
            data.error || 'Unable to reach Kai right now. Please try again.'
          );
        }

        appendMessage('kai', data.reply, 1, false, data.booking);
        if (data.action) {
          addFolioAction(data.action);
        }
        if (typeof data.latencyMs === 'number') {
          setLatencyLabel(`${data.latencyMs}ms · Live`);
        }
        speakText(data.reply);
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to reach Kai right now. Please try again.';
        appendMessage('kai', msg, 1, true);
      } finally {
        setIsThinking(false);
      }
    },
    [
      addFolioAction,
      appendMessage,
      currentScenario,
      folioActions,
      messages,
      speakText,
      startCall,
    ]
  );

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
      stopListening();
      setMicNotice(null);
      return;
    }

    setMicNotice(null);
    setIsMuted(false);
    stopSpeech();

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = 'en-US';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsListening(true);
        void startMicMeter();
        if (!isCallActiveRef.current) {
          startCall(false);
        }
      };

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        stopMicMeter();
        if (transcript) {
          void handleSendCustomMessage(transcript);
        }
      };

      recognition.onerror = (ev) => {
        stopMicMeter();
        setIsListening(false);
        recognitionRef.current = null;
        if (ev?.error === 'not-allowed') {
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
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      stopMicMeter();
      setIsListening(false);
      setMicNotice('Unable to start microphone. Please type your request below.');
    }
  }, [
    handleSendCustomMessage,
    isListening,
    startCall,
    startMicMeter,
    stopListening,
    stopMicMeter,
    stopSpeech,
  ]);

  const handleSelectScenario = useCallback(
    (sc: Scenario) => {
      stopListening();
      stopSpeech();
      setMicNotice(null);
      setCurrentScenario(sc);
      setMessages(sc.initialMessages);
      setFolioActions(sc.actions);
      setLatencyLabel('290ms · 99%');
      if (isCallActiveRef.current) {
        speakText(sc.initialMessages[0].text);
      }
    },
    [speakText, stopListening, stopSpeech]
  );

  const handleUpdateBooking = useCallback(
    (messageId: string, updates: { time: string; note: string }) => {
      let updatedTitle = '';
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId || !m.booking) return m;
          updatedTitle = m.booking.title;
          return {
            ...m,
            booking: {
              ...m.booking,
              time: updates.time,
              note: updates.note || undefined,
            },
          };
        })
      );
      if (updatedTitle) {
        addFolioAction(`Updated ${updatedTitle} · ${updates.time}`);
      }
    },
    [addFolioAction]
  );

  const handleToggleCancelBooking = useCallback(
    (messageId: string) => {
      let logText = '';
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId || !m.booking) return m;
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
      if (logText) {
        addFolioAction(logText);
      }
    },
    [addFolioAction]
  );

  const handleResetCall = useCallback(() => {
    endCall();
    setMessages(currentScenario.initialMessages);
    setFolioActions(currentScenario.actions);
    setLatencyLabel('290ms · 99%');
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
            isAudioEnabled={isAudioEnabled}
            callSeconds={callSeconds}
            speechSupported={speechSupported}
            micNotice={micNotice}
            waveformBarsRef={waveformBarsRef}
            isLiveMicActive={isLiveMicActive}
            onToggleCall={handleToggleCall}
            onToggleMic={handleToggleMic}
            onToggleAmbience={handleToggleAmbience}
            onSelectPrompt={handleSelectPrompt}
            onSendCustomMessage={(text) => {
              void handleSendCustomMessage(text);
            }}
            onUpdateBooking={handleUpdateBooking}
            onToggleCancelBooking={handleToggleCancelBooking}
            isSplitLayout={role === 'desk'}
          />

          {role === 'desk' && (
            <FrontDeskPanel
              scenario={currentScenario}
              folioActions={folioActions}
              latencyLabel={latencyLabel}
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
