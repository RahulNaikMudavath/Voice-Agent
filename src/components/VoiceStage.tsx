import { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Radio,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Waves,
} from 'lucide-react';
import { KAI_AVATAR_URL } from '../data/scenarios';
import { BookingConfirmationCard } from './BookingConfirmationCard';
import type {
  ChatMessage,
  EscalationAlert,
  QuickPrompt,
} from '../types/receptionist';

export type StageState = 'idle' | 'listening' | 'thinking' | 'speaking';

export interface MicNotice {
  message: string;
  tone: 'info' | 'warning' | 'error';
}

interface VoiceStageProps {
  scenarioBadge: string;
  selectedUnit: string;
  onUnitChange: (unit: string) => void;
  checkInDate: string;
  checkOutDate: string;
  datesShortLabel: string | null;
  onDatesChange: (checkIn: string, checkOut: string) => void;
  inputPlaceholder: string;
  isRtl?: boolean;
  messages: ChatMessage[];
  prompts: QuickPrompt[];
  followUpPrompts: string[] | null;
  escalation: EscalationAlert | null;
  isCallActive: boolean;
  stageState: StageState;
  isMuted: boolean;
  isListening: boolean;
  isRecorderMode: boolean;
  isThinking: boolean;
  isAmbienceEnabled: boolean;
  isHandsFree: boolean;
  pauseMs: number;
  isAwaitingPauseSubmit: boolean;
  isAudioEnabled: boolean;
  callSeconds: number;
  speechSupported: boolean;
  micNotice: MicNotice | null;
  micLevel: number;
  interimTranscript: string;
  speakingMessageId: string | null;
  highlightedBookingId: string | null;
  highlightTick: number;
  isKaiCadenceActive: boolean;
  waveformBarsRef: React.MutableRefObject<Array<HTMLSpanElement | null>>;
  isLiveMicActive: boolean;
  onToggleCall: () => void;
  onToggleMic: () => void;
  onToggleAmbience: () => void;
  onToggleHandsFree: () => void;
  onCyclePauseMs: () => void;
  onInterruptSpeech: () => void;
  onSelectPrompt: (prompt: QuickPrompt) => void;
  onSelectFollowUp: (text: string) => void;
  onSendCustomMessage: (text: string) => void;
  onRetryMessage: (retryText: string) => void;
  onUpdateBooking: (
    messageId: string,
    updates: { time: string; note: string }
  ) => void;
  onToggleCancelBooking: (messageId: string) => void;
  isSplitLayout: boolean;
}

function formatCallTime(secs: number): string {
  const m = String(Math.floor(secs / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  return `${m}:${s}`;
}

const BAR_HEIGHT_CLASSES = [
  'h-6',
  'h-8',
  'h-5',
  'h-8',
  'h-6',
  'h-7',
  'h-4',
];

export function VoiceStage({
  scenarioBadge,
  selectedUnit,
  onUnitChange,
  checkInDate,
  checkOutDate,
  datesShortLabel,
  onDatesChange,
  inputPlaceholder,
  isRtl = false,
  messages,
  prompts,
  followUpPrompts,
  escalation,
  isCallActive,
  stageState,
  isMuted,
  isListening,
  isRecorderMode,
  isThinking,
  isAmbienceEnabled,
  isHandsFree,
  pauseMs,
  isAwaitingPauseSubmit,
  isAudioEnabled,
  callSeconds,
  speechSupported,
  micNotice,
  micLevel,
  interimTranscript,
  speakingMessageId,
  highlightedBookingId,
  highlightTick,
  isKaiCadenceActive,
  waveformBarsRef,
  isLiveMicActive,
  onToggleCall,
  onToggleMic,
  onToggleAmbience,
  onToggleHandsFree,
  onCyclePauseMs,
  onInterruptSpeech,
  onSelectPrompt,
  onSelectFollowUp,
  onSendCustomMessage,
  onRetryMessage,
  onUpdateBooking,
  onToggleCancelBooking,
  isSplitLayout,
}: VoiceStageProps) {
  const [inputValue, setInputValue] = useState('');
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [isCustomUnit, setIsCustomUnit] = useState(false);
  const [customUnitDraft, setCustomUnitDraft] = useState('');
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const feedRef = useRef<HTMLDivElement | null>(null);

  const PRESET_UNITS = [
    'Villa 01', 'Villa 02', 'Villa 03', 'Villa 04', 'Villa 05',
    'Villa 08', 'Villa 10', 'Villa 12', 'Villa 14', 'Villa 18', 'Villa 21',
    'Flat 101', 'Flat 102', 'Flat 201', 'Flat 202', 'Flat 301', 'Flat 302', 'Flat 401',
  ];

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTo({
        top: feedRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [messages, isThinking, isListening, interimTranscript]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed || isThinking) return;
    setInputValue('');
    onSendCustomMessage(trimmed);
  };

  const formattedTime = formatCallTime(callSeconds);

  const statusText =
    stageState === 'listening'
      ? `${isRecorderMode ? 'Recording' : 'Listening'} · ${formattedTime}`
      : stageState === 'thinking'
        ? `Checking PMS · ${formattedTime}`
        : stageState === 'speaking'
          ? `Speaking · ${formattedTime}`
          : isCallActive
            ? `Connected · ${formattedTime}`
            : 'Ready · 00:00';

  const statusDotColor =
    stageState === 'listening'
      ? 'bg-light-secondary'
      : stageState === 'thinking'
        ? 'bg-warning'
        : stageState === 'speaking'
          ? 'bg-light-primary'
          : 'bg-success';

  const haloClass =
    stageState === 'listening'
      ? 'avatar-halo avatar-halo-listening'
      : stageState === 'thinking'
        ? 'avatar-halo avatar-halo-thinking'
        : stageState === 'speaking'
          ? 'avatar-halo avatar-halo-speaking'
          : 'avatar-halo';

  const waveformClass =
    isLiveMicActive || isKaiCadenceActive
      ? ''
      : stageState === 'speaking' || stageState === 'listening'
        ? 'is-speaking'
        : stageState === 'thinking'
          ? 'is-thinking'
          : '';

  return (
    <section
      id="voice-stage-col"
      className={
        isSplitLayout
          ? 'w-full lg:col-span-7 flex flex-col gap-gutter-md'
          : 'w-full max-w-3xl mx-auto flex flex-col gap-gutter-md'
      }
    >
      <article className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-lg">
        {/* Voice Agent Header & Visualizer */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-gutter-md pb-gutter-md border-b border-light-outline-variant">
          <div className="flex items-center gap-gutter-md min-w-0">
            <div className="relative shrink-0 w-16 h-16">
              <span
                className={`absolute inset-0 rounded-full border-2 ${haloClass}`}
                aria-hidden="true"
              />
              {!avatarFailed ? (
                <div className="relative w-16 h-16 rounded-full overflow-hidden border border-light-outline-variant bg-light-surface-container">
                  <img
                    src={KAI_AVATAR_URL}
                    alt="Kai, Kaimana Beach Resort AI Receptionist"
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="w-full h-full object-cover object-[50%_26%] scale-[1.5] origin-[50%_26%]"
                  />
                </div>
              ) : (
                <div className="relative w-16 h-16 rounded-full border border-light-outline-variant bg-light-surface-container text-light-primary flex items-center justify-center font-headline text-2xl font-semibold">
                  K
                </div>
              )}
              <span
                className={`absolute bottom-0 right-0 w-4 h-4 rounded-full ${statusDotColor} border-2 border-light-surface-container-lowest transition-colors duration-150`}
                aria-hidden="true"
              />
            </div>

            <div className="flex flex-col gap-1 min-w-0">
              <h1 className="font-display text-headline-lg text-light-on-surface leading-tight text-balance">
                Kai · Resort Receptionist
              </h1>
              <div className="flex items-center gap-gutter-sm flex-wrap">
                <span
                  id="call-status-pill"
                  className="inline-flex items-center gap-1.5 px-gutter-sm py-0.5 rounded-full bg-light-surface-container text-light-on-surface font-mono text-mono-sm tabular-nums whitespace-nowrap"
                >
                  {statusText}
                </span>
                <span
                  id="scenario-badge"
                  className="font-label text-label-sm text-light-primary whitespace-nowrap"
                >
                  {scenarioBadge}
                </span>

                {!isCustomUnit ? (
                  <select
                    id="select-unit-number"
                    aria-label="Choose villa or flat number"
                    value={
                      !selectedUnit
                        ? ''
                        : PRESET_UNITS.includes(selectedUnit)
                          ? selectedUnit
                          : '__custom__'
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__custom__') {
                        setCustomUnitDraft(selectedUnit);
                        setIsCustomUnit(true);
                      } else {
                        onUnitChange(val);
                      }
                    }}
                    className="px-2.5 py-0.5 rounded-full bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-on-surface cursor-pointer focus:outline-none focus:ring-2 focus:ring-light-primary/30"
                  >
                    <option value="">Select Villa / Flat</option>
                    <optgroup label="Oceanfront Villas">
                      {PRESET_UNITS.filter((u) => u.startsWith('Villa')).map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Flats / Suites">
                      {PRESET_UNITS.filter((u) => u.startsWith('Flat')).map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </optgroup>
                    <option value="__custom__">
                      {selectedUnit && !PRESET_UNITS.includes(selectedUnit)
                        ? `${selectedUnit} (Edit…)`
                        : 'Custom Villa / Flat…'}
                    </option>
                  </select>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const clean = customUnitDraft.trim();
                      onUnitChange(clean);
                      setIsCustomUnit(false);
                    }}
                    className="inline-flex items-center gap-1"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={customUnitDraft}
                      onChange={(e) => setCustomUnitDraft(e.target.value)}
                      placeholder="e.g. Flat 504"
                      aria-label="Enter custom villa or flat number"
                      className="w-28 px-2.5 py-0.5 rounded-full bg-light-surface-container-lowest border border-light-primary font-label text-label-sm text-light-on-surface focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-2 py-0.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer"
                    >
                      Set
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCustomUnit(false)}
                      className="px-1.5 py-0.5 rounded-full text-light-on-surface-variant hover:text-light-on-surface font-label text-label-sm cursor-pointer"
                    >
                      ×
                    </button>
                  </form>
                )}

                <button
                  id="btn-dates-picker"
                  type="button"
                  aria-expanded={isDatePickerOpen}
                  onClick={() => setIsDatePickerOpen((prev) => !prev)}
                  title="Optional: choose your stay dates for date-specific answers"
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-label text-label-sm whitespace-nowrap cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/30 ${
                    datesShortLabel
                      ? 'bg-light-primary/10 text-light-primary border-light-primary/35'
                      : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:bg-light-surface-container'
                  }`}
                >
                  <CalendarDays className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span>{datesShortLabel || 'Dates (Optional)'}</span>
                </button>
              </div>
              {isDatePickerOpen && (
                <div
                  id="inline-dates-popover"
                  className="message-enter mt-1.5 p-2.5 rounded-md bg-light-surface-container-low border border-light-outline-variant flex items-end gap-2 flex-wrap"
                >
                  <label className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Check-in
                    </span>
                    <input
                      id="input-checkin-date"
                      type="date"
                      value={checkInDate}
                      onChange={(e) => {
                        const nextIn = e.target.value;
                        const nextOut =
                          checkOutDate && nextIn && checkOutDate < nextIn
                            ? ''
                            : checkOutDate;
                        onDatesChange(nextIn, nextOut);
                      }}
                      className="rounded-sm bg-light-surface-container-lowest border border-light-outline-variant px-2 py-1 font-mono text-mono-sm text-light-on-surface focus:outline-none focus:border-light-primary"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Check-out
                    </span>
                    <input
                      id="input-checkout-date"
                      type="date"
                      min={checkInDate || undefined}
                      value={checkOutDate}
                      onChange={(e) => onDatesChange(checkInDate, e.target.value)}
                      className="rounded-sm bg-light-surface-container-lowest border border-light-outline-variant px-2 py-1 font-mono text-mono-sm text-light-on-surface focus:outline-none focus:border-light-primary"
                    />
                  </label>
                  <div className="flex items-center gap-1.5 ml-auto">
                    {(checkInDate || checkOutDate) && (
                      <button
                        type="button"
                        onClick={() => onDatesChange('', '')}
                        className="px-2.5 py-1 rounded-full font-label text-label-sm text-light-on-surface-variant hover:text-light-error hover:bg-light-error-container/50 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsDatePickerOpen(false)}
                      className="px-3 py-1 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Live Voice Waveform + Call Controls */}
          <div className="flex items-center gap-gutter-md shrink-0">
            <div
              id="waveform-bars"
              className={`flex items-center gap-1 h-8 px-gutter-sm ${waveformClass}`}
              aria-hidden="true"
            >
              {BAR_HEIGHT_CLASSES.map((heightCls, idx) => (
                <span
                  key={idx}
                  ref={(el) => {
                    waveformBarsRef.current[idx] = el;
                  }}
                  className={`voice-bar w-1 ${heightCls} rounded-full transition-colors duration-150 ${
                    isKaiCadenceActive ? 'kai-cadence-bar ' : ''
                  }${
                    stageState === 'listening'
                      ? 'bg-light-secondary'
                      : stageState === 'thinking'
                        ? 'bg-warning'
                        : idx === 3
                          ? 'bg-light-primary'
                          : 'bg-light-secondary'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-gutter-sm">
              {stageState === 'speaking' && (
                <button
                  id="btn-interrupt-kai"
                  type="button"
                  onClick={onInterruptSpeech}
                  title="Interrupt Kai and take the floor"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-light-primary/40 bg-light-surface-container-low text-light-primary font-label text-label-sm whitespace-nowrap shrink-0 hover:bg-light-surface-container transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2"
                >
                  <Square className="w-3 h-3 fill-current" strokeWidth={2} aria-hidden="true" />
                  <span>Stop</span>
                </button>
              )}

              <button
                id="btn-mic-mute"
                type="button"
                aria-label={
                  speechSupported
                    ? isListening
                      ? isRecorderMode
                        ? 'Stop recording and send to Kai'
                        : 'Stop listening and send to Kai'
                      : isMuted
                        ? 'Unmute microphone and speak'
                        : 'Speak to Kai'
                    : 'Toggle microphone'
                }
                aria-pressed={isMuted || isListening}
                onClick={onToggleMic}
                title={
                  speechSupported
                    ? isListening
                      ? isRecorderMode
                        ? 'Recording… click to send now'
                        : 'Listening… click to send now'
                      : 'Click to speak directly to Kai'
                    : isMuted
                      ? 'Unmute microphone'
                      : 'Mute microphone'
                }
                className={`inline-flex items-center justify-center w-11 h-11 rounded-full border transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 ${
                  isListening
                    ? 'bg-light-secondary text-light-on-secondary border-light-secondary'
                    : isMuted
                      ? 'bg-light-surface-container text-light-error border-light-outline-variant'
                      : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:bg-light-surface-container'
                }`}
              >
                {isMuted && !isListening ? (
                  <MicOff className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Mic className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
                )}
              </button>

              <button
                id="btn-call-toggle"
                type="button"
                onClick={onToggleCall}
                className={`shrink-0 inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3 rounded-full font-body text-label-lg whitespace-nowrap transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 ${
                  isCallActive
                    ? 'bg-light-error text-light-on-error hover:opacity-90'
                    : 'bg-light-primary text-light-on-primary hover:bg-light-primary-container'
                }`}
              >
                {isCallActive ? (
                  <PhoneOff className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Phone className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
                )}
                <span>{isCallActive ? 'End Call' : 'Start Call'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Live Transcript Feed */}
        <div
          id="transcript-feed"
          ref={feedRef}
          className="flex flex-col gap-gutter-md min-h-[260px] max-h-[340px] overflow-y-auto pr-gutter-xs"
          aria-live="polite"
        >
          {messages.map((msg) => {
            const isKai = msg.sender === 'kai';
            const isActiveSpeaking =
              isKai && stageState === 'speaking' && msg.id === speakingMessageId;
            return (
              <div
                key={msg.id}
                className={`message-enter flex flex-col gap-gutter-xs max-w-[85%] ${
                  isKai ? 'items-start' : 'items-end self-end'
                }`}
              >
                <div className="flex items-center gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {isKai ? 'Kai · AI Receptionist' : 'Guest'}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                    {msg.time}
                  </span>
                  {isActiveSpeaking && (
                    <span className="font-label text-label-sm text-light-primary">
                      · Speaking
                    </span>
                  )}
                </div>
                <div
                  dir={isRtl ? 'rtl' : 'auto'}
                  className={
                    msg.isError
                      ? 'rounded-lg bg-light-error-container border border-light-error/30 px-gutter-md py-3 text-light-on-error-container font-body text-body-md text-pretty'
                      : isKai
                        ? `rounded-lg bg-light-surface-container-low border border-light-outline-variant px-gutter-md py-3 text-light-on-surface font-body text-body-md text-pretty transition-shadow duration-150 ${
                            isActiveSpeaking ? 'speaking-bubble-active' : ''
                          }`
                        : 'rounded-lg bg-light-primary text-light-on-primary px-gutter-md py-3 font-body text-body-md text-pretty'
                  }
                >
                  {msg.text}
                </div>
                {msg.isError && msg.retryText && (
                  <button
                    type="button"
                    disabled={isThinking}
                    onClick={() => onRetryMessage(msg.retryText as string)}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-light-error/40 bg-light-surface-container-lowest text-light-error font-label text-label-sm hover:bg-light-error-container/60 transition-colors duration-150 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                )}
                {isKai && msg.booking && (
                  <BookingConfirmationCard
                    key={
                      highlightedBookingId === msg.booking.id
                        ? `${msg.booking.id}-${highlightTick}`
                        : msg.booking.id
                    }
                    booking={msg.booking}
                    isHighlighted={highlightedBookingId === msg.booking.id}
                    onUpdate={(updates) => onUpdateBooking(msg.id, updates)}
                    onToggleCancel={() => onToggleCancelBooking(msg.id)}
                  />
                )}
              </div>
            );
          })}

          {(isListening || interimTranscript) && (
            <div
              id="interim-transcript-bubble"
              className="message-enter flex flex-col items-end self-end gap-gutter-xs max-w-[85%]"
            >
              <div className="flex items-center gap-gutter-xs flex-wrap justify-end">
                <span className="font-label text-label-sm text-light-secondary">
                  {isRecorderMode ? 'Guest · Recording' : 'Guest · Live'}
                  {isAwaitingPauseSubmit && (
                    <span className="text-light-on-surface-variant font-normal">
                      {' '}
                      · sending after {(pauseMs / 1000).toFixed(1)}s pause…
                    </span>
                  )}
                </span>
                {isLiveMicActive && (
                  <span
                    className="inline-flex items-center gap-1.5 font-mono text-mono-sm text-light-on-surface-variant tabular-nums"
                    title="Live microphone input level"
                  >
                    <span className="w-12 h-1.5 rounded-full bg-light-surface-container overflow-hidden border border-light-outline-variant/60">
                      <span
                        className="block h-full rounded-full bg-light-secondary transition-[width] duration-100"
                        style={{ width: `${Math.max(4, micLevel)}%` }}
                      />
                    </span>
                    <span>{micLevel}%</span>
                  </span>
                )}
              </div>
              <div className="rounded-lg border border-dashed border-light-secondary/60 bg-light-surface-container-lowest px-gutter-md py-3 text-light-on-surface font-body text-body-md text-pretty">
                {interimTranscript ? (
                  <>
                    <span>{interimTranscript}</span>
                    <span
                      className="interim-caret inline-block w-0.5 h-4 bg-light-secondary align-middle ml-1 rounded-full"
                      aria-hidden="true"
                    />
                  </>
                ) : (
                  <span className="text-light-on-surface-variant italic">
                    {isRecorderMode
                      ? 'Recording your voice… pause or tap mic to send'
                      : 'Listening for your voice… speak now'}
                  </span>
                )}
              </div>
            </div>
          )}

          {isThinking && (
            <div className="message-enter flex flex-col items-start gap-gutter-xs max-w-[85%]">
              <div className="flex items-center gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Kai · AI Receptionist
                </span>
              </div>
              <div className="rounded-lg bg-light-surface-container-low border border-light-outline-variant px-gutter-md py-3 text-light-on-surface-variant font-body text-body-md">
                Checking with the resort desk…
              </div>
            </div>
          )}
        </div>

        {micNotice && (
          <div
            role="status"
            className={`text-body-md rounded-md px-gutter-md py-2 border ${
              micNotice.tone === 'error'
                ? 'text-light-on-error-container bg-light-error-container/70 border-light-error/30'
                : micNotice.tone === 'warning'
                  ? 'text-warning bg-warning/10 border-warning/30'
                  : 'text-light-secondary bg-light-surface-container-low border-light-outline-variant'
            }`}
          >
            {micNotice.message}
          </div>
        )}

        {escalation && (
          <div
            role="status"
            className="message-enter flex items-center gap-2 rounded-md border border-warning/40 bg-warning/10 px-gutter-md py-2 text-body-md text-light-on-surface"
          >
            <ShieldAlert className="w-4 h-4 text-warning shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>
              <strong>Front desk notified:</strong> {escalation.reason}
            </span>
          </div>
        )}

        {/* Quick Guest Prompts, Ambience Toggle & Custom Input */}
        <div className="flex flex-col gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-gutter-sm flex-wrap">
              <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant">
                {followUpPrompts && followUpPrompts.length > 0 ? (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-light-primary" strokeWidth={2} aria-hidden="true" />
                    <span>Suggested next:</span>
                  </>
                ) : (
                  'Try saying as a guest:'
                )}
              </span>

              <div className="flex items-center gap-gutter-xs flex-wrap">
                <button
                  id="btn-handsfree-toggle"
                  type="button"
                  aria-pressed={isHandsFree && speechSupported}
                  disabled={!speechSupported}
                  onClick={onToggleHandsFree}
                  title={
                    !speechSupported
                      ? 'Voice dictation is not supported in this browser'
                      : isHandsFree
                        ? 'Auto-listen after Kai finishes speaking (on)'
                        : 'Click to automatically listen after Kai finishes speaking'
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-label text-label-sm whitespace-nowrap shrink-0 transition-colors duration-150 ease-out cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-1 ${
                    isHandsFree && speechSupported
                      ? 'bg-light-primary/10 text-light-primary border-light-primary/40'
                      : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant hover:text-light-on-surface'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                  <span>
                    {isHandsFree && speechSupported ? 'Hands-Free On' : 'Hands-Free'}
                  </span>
                </button>

                <button
                  id="btn-pause-cycle"
                  type="button"
                  disabled={!speechSupported}
                  onClick={onCyclePauseMs}
                  title="Silence pause required before sending your request (click to cycle 1.2s / 1.8s / 2.5s)"
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface font-mono text-mono-sm tabular-nums whitespace-nowrap shrink-0 transition-colors duration-150 ease-out cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-1"
                >
                  <span>Pause {(pauseMs / 1000).toFixed(1)}s</span>
                </button>

                <button
                  id="btn-ambience-toggle"
                  type="button"
                  aria-pressed={isAmbienceEnabled}
                  disabled={!isAudioEnabled}
                  onClick={onToggleAmbience}
                  title={
                    !isAudioEnabled
                      ? 'Unmute voice to enable ocean ambience'
                      : isAmbienceEnabled
                        ? 'Turn off shoreline ocean breeze during calls'
                        : 'Play subtle shoreline ocean breeze during calls'
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-label text-label-sm whitespace-nowrap shrink-0 transition-colors duration-150 ease-out cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-1 ${
                    isAmbienceEnabled && isAudioEnabled
                      ? 'bg-light-secondary/10 text-light-secondary border-light-secondary/40'
                      : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant hover:text-light-on-surface'
                  }`}
                >
                  <Waves className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                  <span>
                    {isAmbienceEnabled && isAudioEnabled ? 'Ocean Breeze On' : 'Ocean Breeze'}
                  </span>
                </button>
              </div>
            </div>

            <div
              id="quick-prompts-row"
              className="flex flex-wrap items-center gap-gutter-sm"
            >
              {followUpPrompts && followUpPrompts.length > 0
                ? followUpPrompts.map((label, idx) => (
                    <button
                      key={`followup-${idx}-${label}`}
                      type="button"
                      disabled={isThinking}
                      onClick={() => onSelectFollowUp(label)}
                      className="message-enter inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded-full bg-light-primary/5 text-light-primary border border-light-primary/30 font-label text-label-sm hover:bg-light-primary/10 transition-colors duration-150 ease-out cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-1 text-left"
                    >
                      <span>{label}</span>
                    </button>
                  ))
                : prompts.map((prompt) => (
                    <button
                      key={prompt.id}
                      type="button"
                      disabled={isThinking}
                      onClick={() => onSelectPrompt(prompt)}
                      className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-label-sm hover:bg-light-surface-container transition-colors duration-150 ease-out cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-1 text-left"
                    >
                      <span>{prompt.label}</span>
                    </button>
                  ))}
            </div>
          </div>

          <form
            id="custom-utterance-form"
            onSubmit={handleSubmit}
            className="flex items-center gap-gutter-sm"
          >
            <label htmlFor="custom-utterance-input" className="sr-only">
              Speak or type a guest request
            </label>
            <input
              id="custom-utterance-input"
              type="text"
              dir={isRtl ? 'rtl' : 'auto'}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              disabled={isThinking}
              placeholder={inputPlaceholder}
              className="flex-1 min-w-0 rounded-full bg-light-surface-container-low border border-light-outline-variant px-gutter-md py-2.5 font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isThinking || !inputValue.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-gutter-lg py-2.5 rounded-full bg-light-primary text-light-on-primary font-body text-label-lg whitespace-nowrap shrink-0 hover:bg-light-primary-container transition-colors duration-150 ease-out cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2"
            >
              <Send className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden="true" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </article>
    </section>
  );
}
