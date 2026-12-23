import { useState } from 'react';
import {
  CalendarCheck2,
  Check,
  ClipboardCopy,
  Download,
  FileText,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { CallSummaryData, ChatMessage, GuestSentiment } from '../types/receptionist';

interface CallSummaryCardProps {
  summary: CallSummaryData;
  isLoadingAiRecap: boolean;
  messages: ChatMessage[];
  onDismiss: () => void;
}

const SENTIMENT_LABEL: Record<GuestSentiment, string> = {
  warm: 'Warm',
  neutral: 'Neutral',
  urgent: 'Urgent',
  frustrated: 'Frustrated',
};

function buildPlainTextSummary(summary: CallSummaryData): string {
  const lines = [
    `Kaimana Beach Resort — Post-Call Summary`,
    `Guest: ${summary.guestName} (${summary.scenarioTitle})`,
    `Duration: ${summary.durationLabel} | Turns: ${summary.turnCount} | Language: ${summary.languageLabel} | Mood: ${SENTIMENT_LABEL[summary.sentiment]}`,
    `Generated: ${summary.generatedAt}`,
  ];

  if (summary.aiSummary) {
    lines.push('', `Recap: ${summary.aiSummary}`);
  }

  lines.push(
    '',
    `Confirmed Reservations (${summary.confirmedBookings.length}) · Folio Total: ${
      summary.folioTotal > 0 ? `$${summary.folioTotal}` : 'Complimentary'
    }`
  );
  if (summary.confirmedBookings.length > 0) {
    for (const b of summary.confirmedBookings) {
      const priceText =
        typeof b.price === 'number'
          ? b.price === 0
            ? 'Comp.'
            : `$${b.price}`
          : '—';
      lines.push(`- ${b.title} (${b.location}, ${b.time}) — ${priceText}`);
    }
  } else {
    lines.push('- None');
  }

  if (summary.cancelledCount > 0) {
    lines.push(`Cancelled: ${summary.cancelledCount}`);
  }

  if (summary.openFollowUp) {
    lines.push('', `Open Follow-Up: ${summary.openFollowUp}`);
  }

  if (summary.highlights.length > 0) {
    lines.push('', 'PMS Actions Logged:');
    for (const act of summary.highlights) {
      lines.push(`- ${act}`);
    }
  }

  return lines.join('\n');
}

function buildTranscriptExport(summary: CallSummaryData, messages: ChatMessage[]): string {
  const header = [
    buildPlainTextSummary(summary),
    '',
    '--- Full Call Transcript ---',
    '',
  ].join('\n');

  const body = messages
    .filter((m) => !m.isError)
    .map((m) => {
      const who = m.sender === 'kai' ? 'Kai (Receptionist)' : 'Guest';
      const bookingNote = m.booking
        ? `\n  [Reservation: ${m.booking.title} · ${m.booking.location} · ${m.booking.time} · ${m.booking.status}]`
        : '';
      return `[${m.time}] ${who}: ${m.text}${bookingNote}`;
    })
    .join('\n\n');

  return `${header}${body}\n`;
}

export function CallSummaryCard({
  summary,
  isLoadingAiRecap,
  messages,
  onDismiss,
}: CallSummaryCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const text = buildPlainTextSummary(summary);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback for restricted clipboard contexts
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } catch {
        // Ignore copy failure
      }
      document.body.removeChild(textarea);
    }
  };

  const handleDownloadTranscript = () => {
    const content = buildTranscriptExport(summary, messages);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const safeName = summary.scenarioTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    anchor.href = url;
    anchor.download = `kaimana-call-${safeName}.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  return (
    <article
      id="post-call-summary-card"
      aria-label="Post-call summary"
      className="message-enter rounded-lg bg-light-surface-container-lowest border-2 border-light-primary/30 p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
    >
      <header className="flex items-start justify-between gap-gutter-md flex-wrap">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full bg-light-primary/10 text-light-primary flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-0.5 min-w-0">
            <h2 className="font-title text-title-lg text-light-on-surface leading-tight">
              Post-Call Summary · {summary.guestName}
            </h2>
            <div className="flex items-center gap-2 flex-wrap font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              <span>{summary.durationLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{summary.turnCount} turns</span>
              <span aria-hidden="true">·</span>
              <span>{summary.languageLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{SENTIMENT_LABEL[summary.sentiment]} mood</span>
            </div>
          </div>
        </div>

        <button
          id="btn-dismiss-summary"
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss call summary"
          className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container cursor-pointer transition-colors duration-150 shrink-0"
        >
          <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
        </button>
      </header>

      {(summary.aiSummary || isLoadingAiRecap) && (
        <div className="rounded-md bg-light-surface-container-low border border-light-outline-variant px-gutter-md py-3 flex items-start gap-2">
          <Sparkles
            className="w-4 h-4 text-light-primary mt-0.5 shrink-0"
            strokeWidth={2}
            aria-hidden="true"
          />
          <p className="font-body text-body-md text-light-on-surface text-pretty">
            {summary.aiSummary ? (
              summary.aiSummary
            ) : (
              <span className="text-light-on-surface-variant italic">
                Generating concise hospitality recap…
              </span>
            )}
          </p>
        </div>
      )}

      {summary.openFollowUp && (
        <div className="rounded-md bg-warning/10 border border-warning/35 px-gutter-md py-2.5 flex items-center gap-2 text-body-md text-light-on-surface">
          <ShieldAlert className="w-4 h-4 text-warning shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>
            <strong>Open follow-up:</strong> {summary.openFollowUp}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Confirmed Bookings ({summary.confirmedBookings.length})
            </span>
            <span className="font-mono text-mono-sm text-light-primary font-bold tabular-nums">
              {summary.folioTotal > 0 ? `$${summary.folioTotal}` : 'Comp.'}
            </span>
          </div>
          {summary.confirmedBookings.length > 0 ? (
            <ul className="flex flex-col gap-1.5">
              {summary.confirmedBookings.map((b, idx) => (
                <li
                  key={`${idx}-${b.title}`}
                  className="flex items-center gap-2 rounded-md bg-light-surface-container-low border border-light-outline-variant/80 px-2.5 py-1.5 font-body text-body-md text-light-on-surface"
                >
                  <CalendarCheck2
                    className="w-4 h-4 text-success shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span className="truncate font-bold">{b.title}</span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant shrink-0 ml-auto tabular-nums">
                    {b.time}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="font-body text-body-md text-light-on-surface-variant italic">
              No new reservations booked during this call.
            </p>
          )}
          {summary.cancelledCount > 0 && (
            <span className="font-mono text-mono-sm text-light-error">
              {summary.cancelledCount} cancelled{' '}
              {summary.cancelledCount === 1 ? 'reservation' : 'reservations'}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Front Desk Actions ({summary.highlights.length})
          </span>
          {summary.highlights.length > 0 ? (
            <ul className="flex flex-col gap-1 font-body text-body-md text-light-on-surface">
              {summary.highlights.slice(0, 5).map((item, idx) => (
                <li key={`${idx}-${item}`} className="truncate">
                  • {item}
                </li>
              ))}
            </ul>
          ) : (
            <p className="font-body text-body-md text-light-on-surface-variant italic">
              No PMS updates logged.
            </p>
          )}
        </div>
      </div>

      <footer className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant flex-wrap">
        <span className="font-mono text-mono-sm text-light-on-surface-variant">
          Saved {summary.generatedAt}
        </span>
        <div className="flex items-center gap-gutter-sm flex-wrap">
          <button
            id="btn-copy-summary"
            type="button"
            onClick={() => {
              void handleCopy();
            }}
            className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container transition-colors duration-150 cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-success" strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <ClipboardCopy className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            )}
            <span>{copied ? 'Copied!' : 'Copy Summary'}</span>
          </button>

          <button
            id="btn-download-transcript"
            type="button"
            onClick={handleDownloadTranscript}
            className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors duration-150 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            <span>Download .txt</span>
          </button>
        </div>
      </footer>
    </article>
  );
}
