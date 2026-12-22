import { useCallback, useEffect, useRef, useState } from 'react';
import { FrontDeskPanel } from './components/FrontDeskPanel';
import { Header } from './components/Header';
import { ScenarioDock } from './components/ScenarioDock';
import { VoiceStage } from './components/VoiceStage';
import { SCENARIOS } from './data/scenarios';
import type { ChatMessage, QuickPrompt, RoleView, Scenario } from './types/receptionist';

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
  const [isCallActive, setIsCallActive] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isListening, setIsListening] = useState(false);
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
    setIsListening(false);
  }, []);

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
      setIsCallActive(true);
      setCallSeconds(2);
      callSecondsRef.current = 2;

      timerRef.current = window.setInterval(() => {
        setCallSeconds((prev) => prev + 1);
      }, 1000);

      if (speakGreeting) {
        const target = scenarioOverride ?? currentScenario;
        speakText(target.initialMessages[0].text);
      }
    },
    [currentScenario, speakText]
  );

  const endCall = useCallback(() => {
    setIsCallActive(false);
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setCallSeconds(0);
    callSecondsRef.current = 0;
    stopListening();
    stopSpeech();
    setMicNotice(null);
  }, [stopListening, stopSpeech]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (pulseTimeoutRef.current !== null) window.clearTimeout(pulseTimeoutRef.current);
      stopListening();
      stopSpeech();
    };
  }, [stopListening, stopSpeech]);

  const appendMessage = useCallback(
    (sender: 'kai' | 'guest', text: string, timeOffset = 0, isError = false) => {
      msgCounterRef.current += 1;
      const msg: ChatMessage = {
        id: `${sender}-${Date.now()}-${msgCounterRef.current}`,
        sender,
        time: formatTime(callSecondsRef.current + timeOffset),
        text,
        isError,
      };
      setMessages((prev) => [...prev, msg]);
      return msg;
    },
    []
  );

  const addFolioAction = useCallback((actionText: string) => {
    const clean = actionText.trim();
    if (!clean) return;
    setFolioActions((prev) => (prev.includes(clean) ? prev : [clean, ...prev]));
  }, []);

  const handleSelectPrompt = useCallback(
    (prompt: QuickPrompt) => {
      setMicNotice(null);
      if (!isCallActiveRef.current) {
        startCall(false);
      }
      appendMessage('guest', prompt.label);

      window.setTimeout(() => {
        appendMessage('kai', prompt.reply, 1);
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
          latencyMs?: number;
          error?: string;
        };

        if (!res.ok || !data.reply) {
          throw new Error(
            data.error || 'Unable to reach Kai right now. Please try again.'
          );
        }

        appendMessage('kai', data.reply, 1);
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
      }
      return next;
    });
  }, [stopSpeech]);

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
        if (!isCallActiveRef.current) {
          startCall(false);
        }
      };

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          void handleSendCustomMessage(transcript);
        }
      };

      recognition.onerror = (ev) => {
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
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setMicNotice('Unable to start microphone. Please type your request below.');
    }
  }, [handleSendCustomMessage, isListening, startCall, stopListening, stopSpeech]);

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

  const handleResetCall = useCallback(() => {
    endCall();
    setMessages(currentScenario.initialMessages);
    setFolioActions(currentScenario.actions);
    setLatencyLabel('290ms · 99%');
  }, [currentScenario, endCall]);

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
            isSpeaking={isSpeaking}
            isMuted={isMuted}
            isListening={isListening}
            isThinking={isThinking}
            callSeconds={callSeconds}
            speechSupported={speechSupported}
            micNotice={micNotice}
            onToggleCall={handleToggleCall}
            onToggleMic={handleToggleMic}
            onSelectPrompt={handleSelectPrompt}
            onSendCustomMessage={(text) => {
              void handleSendCustomMessage(text);
            }}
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
