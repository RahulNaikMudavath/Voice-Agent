import { useState } from 'react';
import { CheckCircle2, RefreshCw, Waves } from 'lucide-react';
import { VILLA_PREVIEW_URL } from '../data/scenarios';
import type { Scenario } from '../types/receptionist';

interface FrontDeskPanelProps {
  scenario: Scenario;
  folioActions: string[];
  latencyLabel: string;
  onResetCall: () => void;
}

export function FrontDeskPanel({
  scenario,
  folioActions,
  latencyLabel,
  onResetCall,
}: FrontDeskPanelProps) {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <aside id="front-desk-panel" className="lg:col-span-5 flex flex-col gap-gutter-md">
      <article className="rounded-lg bg-light-surface-container-low border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
        <header className="flex items-center justify-between gap-gutter-sm">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="font-label text-label-sm text-light-primary">
              Live Front Desk Folio
            </span>
            <h2
              id="folio-guest-name"
              className="font-title text-title-lg text-light-on-surface truncate"
            >
              {scenario.guestName}
            </h2>
          </div>
          <span className="px-gutter-sm py-1 rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm text-light-on-surface tabular-nums whitespace-nowrap shrink-0">
            {latencyLabel}
          </span>
        </header>

        {!imageFailed ? (
          <img
            src={VILLA_PREVIEW_URL}
            alt={scenario.villaLabel}
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
            className="w-full h-36 object-cover rounded-md border border-light-outline-variant"
          />
        ) : (
          <div className="w-full h-36 rounded-md border border-light-outline-variant bg-gradient-to-br from-light-surface-container to-light-surface-variant flex flex-col items-center justify-center gap-1.5 text-light-on-surface-variant">
            <Waves className="w-6 h-6 text-light-primary" strokeWidth={1.6} aria-hidden="true" />
            <span className="font-label text-label-sm">{scenario.villaLabel}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-gutter-sm">
          <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Stay Dates
            </span>
            <span
              id="folio-dates"
              className="font-body text-body-md text-light-on-surface tabular-nums"
            >
              {scenario.dates}
            </span>
          </div>
          <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Suite Status
            </span>
            <span id="folio-status" className="font-label text-label-lg text-success">
              {scenario.status}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-gutter-sm">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            AI Receptionist Actions
          </span>
          <ul id="folio-actions-list" className="flex flex-col gap-gutter-xs">
            {folioActions.map((act, idx) => (
              <li
                key={`${idx}-${act}`}
                className="message-enter flex items-center gap-gutter-sm rounded-md bg-light-surface-container-lowest border border-light-outline-variant px-gutter-md py-2"
              >
                <CheckCircle2
                  className="w-[18px] h-[18px] text-success shrink-0"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span className="font-body text-body-md text-light-on-surface">{act}</span>
              </li>
            ))}
          </ul>
        </div>

        <footer className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
          <span className="font-body text-body-md text-light-on-surface-variant">
            Synced with Resort PMS
          </span>
          <button
            id="btn-reset-demo"
            type="button"
            onClick={onResetCall}
            className="inline-flex items-center gap-1.5 px-gutter-md py-2 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-body text-label-sm whitespace-nowrap shrink-0 hover:bg-light-surface-container transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-1"
          >
            <RefreshCw className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            <span>Reset Call</span>
          </button>
        </footer>
      </article>
    </aside>
  );
}
