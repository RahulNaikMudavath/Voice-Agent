import { useState } from 'react';
import {
  Activity,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Waves,
  X,
} from 'lucide-react';
import { VILLA_PREVIEW_URL } from '../data/scenarios';
import type {
  BookingCardData,
  EscalationAlert,
  GuestSentiment,
  InventoryCategory,
  InventorySlot,
  Scenario,
  ToolTraceItem,
} from '../types/receptionist';

export interface SyncedBookingEntry {
  messageId: string;
  booking: BookingCardData;
}

interface FrontDeskPanelProps {
  scenario: Scenario;
  guestNameDisplay?: string;
  datesDisplay?: string;
  datesPulseKey?: number;
  suiteStatus: string;
  statusPulseKey: number;
  sentiment: GuestSentiment;
  escalation: EscalationAlert | null;
  toolTrace: ToolTraceItem[];
  inventory: InventorySlot[];
  folioTotal: number;
  folioPulseKey: number;
  syncedBookings: SyncedBookingEntry[];
  highlightedBookingId: string | null;
  highlightTick: number;
  folioActions: string[];
  latencyLabel: string;
  onDismissEscalation: () => void;
  onToggleCancelBooking: (messageId: string) => void;
  onResetCall: () => void;
}

const SENTIMENT_META: Record<
  GuestSentiment,
  { label: string; dotClass: string; badgeClass: string }
> = {
  warm: {
    label: 'Warm',
    dotClass: 'bg-success',
    badgeClass: 'text-success border-success/30 bg-success/5',
  },
  neutral: {
    label: 'Neutral',
    dotClass: 'bg-light-secondary',
    badgeClass: 'text-light-secondary border-light-secondary/30 bg-light-secondary/5',
  },
  urgent: {
    label: 'Urgent',
    dotClass: 'bg-warning',
    badgeClass: 'text-warning border-warning/35 bg-warning/10',
  },
  frustrated: {
    label: 'Frustrated',
    dotClass: 'bg-light-error',
    badgeClass: 'text-light-error border-light-error/35 bg-light-error-container/60',
  },
};

function formatBookingCharge(price?: number): string {
  if (typeof price !== 'number') return '—';
  return price === 0 ? 'Comp.' : `$${price}`;
}

const INVENTORY_LABELS: Record<InventoryCategory, string> = {
  spa: 'Spa',
  cabana: 'Cabanas',
  dining: 'Dining',
  transfer: 'SUVs',
};

export function FrontDeskPanel({
  scenario,
  guestNameDisplay,
  datesDisplay,
  datesPulseKey = 0,
  suiteStatus,
  statusPulseKey,
  sentiment,
  escalation,
  toolTrace,
  inventory,
  folioTotal,
  folioPulseKey,
  syncedBookings,
  highlightedBookingId,
  highlightTick,
  folioActions,
  latencyLabel,
  onDismissEscalation,
  onToggleCancelBooking,
  onResetCall,
}: FrontDeskPanelProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const [isTraceOpen, setIsTraceOpen] = useState(true);
  const [isInventoryOpen, setIsInventoryOpen] = useState(false);
  const openSlotsCount = inventory.filter((s) => s.status === 'open').length;
  const sentimentInfo = SENTIMENT_META[sentiment];
  const confirmedCount = syncedBookings.filter(
    (entry) => entry.booking.status === 'confirmed'
  ).length;

  return (
    <aside id="front-desk-panel" className="lg:col-span-5 flex flex-col gap-gutter-md">
      <article className="rounded-lg bg-light-surface-container-low border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
        <header className="flex items-center justify-between gap-gutter-sm flex-wrap">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="font-label text-label-sm text-light-primary">
              Live Front Desk Folio
            </span>
            <h2
              id="folio-guest-name"
              className="font-title text-title-lg text-light-on-surface truncate"
            >
              {guestNameDisplay || scenario.guestName}
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            <span
              id="folio-sentiment-pill"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-label text-label-sm whitespace-nowrap ${sentimentInfo.badgeClass}`}
              title="Live guest mood inferred by Kai"
            >
              <span
                className={`w-2 h-2 rounded-full ${sentimentInfo.dotClass}`}
                aria-hidden="true"
              />
              <span>{sentimentInfo.label}</span>
            </span>
            <span className="px-gutter-sm py-1 rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm text-light-on-surface tabular-nums whitespace-nowrap">
              {latencyLabel}
            </span>
          </div>
        </header>

        {escalation && (
          <div
            id="front-desk-escalation-banner"
            role="alert"
            className={`message-enter rounded-md border px-gutter-md py-3 flex items-start justify-between gap-gutter-sm ${
              escalation.urgency === 'high'
                ? 'bg-light-error-container border-light-error/45 text-light-on-error-container'
                : 'bg-warning/10 border-warning/40 text-light-on-surface'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0">
              <ShieldAlert
                className={`w-5 h-5 mt-0.5 shrink-0 ${
                  escalation.urgency === 'high' ? 'text-light-error' : 'text-warning'
                }`}
                strokeWidth={2}
                aria-hidden="true"
              />
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="font-label text-label-sm">
                  {escalation.urgency === 'high'
                    ? 'Urgent Human Handoff'
                    : 'Manager Follow-Up Requested'}{' '}
                  · <span className="font-mono tabular-nums">{escalation.time}</span>
                </span>
                <span className="font-body text-body-md">{escalation.reason}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissEscalation}
              className="px-2.5 py-1 rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface whitespace-nowrap shrink-0 hover:bg-light-surface-container cursor-pointer transition-colors duration-150"
            >
              Handled
            </button>
          </div>
        )}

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
          <div
            key={`dates-${datesPulseKey}`}
            className={`rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md flex flex-col gap-1 ${
              datesPulseKey > 0 ? 'pms-flash' : ''
            }`}
          >
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Stay Dates
            </span>
            <span
              id="folio-dates"
              className="font-body text-body-md text-light-on-surface tabular-nums"
            >
              {datesDisplay || scenario.dates}
            </span>
          </div>
          <div
            key={`status-${statusPulseKey}`}
            className={`rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md flex flex-col gap-1 ${
              statusPulseKey > 0 ? 'pms-flash' : ''
            }`}
          >
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Suite Status
            </span>
            <span id="folio-status" className="font-label text-label-lg text-success truncate">
              {suiteStatus}
            </span>
          </div>
        </div>

        <div
          key={`folio-${folioPulseKey}`}
          className={`rounded-md bg-light-surface-container-lowest border border-light-outline-variant px-gutter-md py-2.5 flex items-center justify-between gap-gutter-sm ${
            folioPulseKey > 0 ? 'pms-flash' : ''
          }`}
        >
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Estimated Folio Balance
            </span>
            <span className="font-body text-body-md text-light-on-surface-variant">
              {confirmedCount} active {confirmedCount === 1 ? 'reservation' : 'reservations'}
            </span>
          </div>
          <span
            id="folio-balance-total"
            className="font-mono text-title-lg font-bold text-light-primary tabular-nums"
          >
            {folioTotal > 0 ? `$${folioTotal.toLocaleString('en-US')}` : 'Complimentary'}
          </span>
        </div>

        <div className="flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Active Reservations
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {confirmedCount}/{syncedBookings.length}
            </span>
          </div>

          {syncedBookings.length === 0 ? (
            <div className="rounded-md border border-dashed border-light-outline-variant bg-light-surface-container-lowest/60 px-gutter-md py-3 font-body text-body-md text-light-on-surface-variant">
              Bookings confirmed with Kai appear here in real time.
            </div>
          ) : (
            <ul id="folio-bookings-list" className="flex flex-col gap-gutter-xs">
              {syncedBookings.map(({ messageId, booking }) => {
                const isCancelled = booking.status === 'cancelled';
                const isFlashing = highlightedBookingId === booking.id;
                return (
                  <li
                    key={isFlashing ? `${booking.id}-${highlightTick}` : booking.id}
                    className={`message-enter rounded-md border px-gutter-md py-2.5 flex items-start justify-between gap-gutter-sm transition-colors duration-150 ${
                      isCancelled
                        ? 'bg-light-surface-container-low/60 border-light-outline-variant/80'
                        : 'bg-light-surface-container-lowest border-light-outline-variant'
                    } ${isFlashing ? 'pms-flash' : ''}`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <CalendarCheck2
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          isCancelled ? 'text-light-on-surface-variant' : 'text-success'
                        }`}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      <div className="flex flex-col min-w-0">
                        <span
                          className={`font-body text-body-md font-bold truncate ${
                            isCancelled
                              ? 'line-through text-light-on-surface-variant'
                              : 'text-light-on-surface'
                          }`}
                        >
                          {booking.title}
                        </span>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums truncate">
                          {booking.time}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`font-mono text-mono-sm tabular-nums ${
                          isCancelled
                            ? 'line-through text-light-on-surface-variant'
                            : 'text-light-on-surface'
                        }`}
                      >
                        {formatBookingCharge(booking.price)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onToggleCancelBooking(messageId)}
                        title={isCancelled ? 'Restore reservation' : 'Cancel reservation'}
                        aria-label={
                          isCancelled
                            ? `Restore ${booking.title}`
                            : `Cancel ${booking.title}`
                        }
                        className={`inline-flex items-center justify-center w-7 h-7 rounded-full border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                          isCancelled
                            ? 'border-light-primary/30 text-light-primary hover:bg-light-surface-container'
                            : 'border-light-outline-variant text-light-on-surface-variant hover:text-light-error hover:border-light-error/40 hover:bg-light-error-container/50'
                        }`}
                      >
                        {isCancelled ? (
                          <RotateCcw className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                        ) : (
                          <X className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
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

        {toolTrace.length > 0 && (
          <div className="flex flex-col gap-gutter-xs rounded-md border border-light-outline-variant bg-light-surface-container-lowest/70 p-gutter-sm">
            <button
              id="btn-toggle-tool-trace"
              type="button"
              aria-expanded={isTraceOpen}
              onClick={() => setIsTraceOpen((prev) => !prev)}
              className="w-full flex items-center justify-between gap-gutter-sm px-1.5 py-0.5 text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant">
                <Activity className="w-3.5 h-3.5 text-light-primary" strokeWidth={2} aria-hidden="true" />
                <span>Agent Tool Trace</span>
                <span className="font-mono text-mono-sm tabular-nums text-light-primary">
                  ({toolTrace.length})
                </span>
              </span>
              {isTraceOpen ? (
                <ChevronUp className="w-4 h-4 text-light-on-surface-variant" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-light-on-surface-variant" aria-hidden="true" />
              )}
            </button>
            {isTraceOpen && (
              <ul id="folio-tool-trace" className="flex flex-col gap-1 pt-1 px-1.5">
                {toolTrace.map((item) => (
                  <li
                    key={item.id}
                    className="message-enter flex items-baseline justify-between gap-2 text-body-md border-t border-light-outline-variant/50 pt-1.5 first:border-t-0 first:pt-0"
                  >
                    <div className="flex flex-col min-w-0">
                      <code className="font-mono text-mono-sm text-light-primary truncate">
                        {item.tool}()
                      </code>
                      <span className="font-body text-body-md text-light-on-surface-variant">
                        {item.summary}
                      </span>
                    </div>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums shrink-0">
                      {item.time}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {inventory.length > 0 && (
          <div className="flex flex-col gap-gutter-xs rounded-md border border-light-outline-variant bg-light-surface-container-lowest/70 p-gutter-sm">
            <button
              id="btn-toggle-inventory"
              type="button"
              aria-expanded={isInventoryOpen}
              onClick={() => setIsInventoryOpen((prev) => !prev)}
              className="w-full flex items-center justify-between gap-gutter-sm px-1.5 py-0.5 text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant">
                <Database className="w-3.5 h-3.5 text-light-secondary" strokeWidth={2} aria-hidden="true" />
                <span>Live Resort Inventory</span>
                <span className="font-mono text-mono-sm tabular-nums text-success">
                  ({openSlotsCount}/{inventory.length} open)
                </span>
              </span>
              {isInventoryOpen ? (
                <ChevronUp className="w-4 h-4 text-light-on-surface-variant" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-light-on-surface-variant" aria-hidden="true" />
              )}
            </button>
            {isInventoryOpen && (
              <div id="folio-inventory-grid" className="flex flex-col gap-2 pt-1.5 px-1.5">
                {(['spa', 'cabana', 'dining', 'transfer'] as InventoryCategory[]).map((cat) => {
                  const slots = inventory.filter((s) => s.category === cat);
                  if (slots.length === 0) return null;
                  return (
                    <div key={cat} className="flex items-start gap-2 flex-wrap">
                      <span className="font-label text-label-sm text-light-on-surface-variant w-16 shrink-0 pt-0.5">
                        {INVENTORY_LABELS[cat]}
                      </span>
                      <div className="flex items-center gap-1 flex-wrap flex-1 min-w-0">
                        {slots.map((slot) => (
                          <span
                            key={slot.id}
                            title={
                              slot.status === 'booked'
                                ? `Booked by ${slot.bookedBy || 'guest'}`
                                : `Open · $${slot.price}`
                            }
                            className={`px-2 py-0.5 rounded-full border font-mono text-mono-sm tabular-nums whitespace-nowrap ${
                              slot.status === 'open'
                                ? 'bg-success/5 text-success border-success/30'
                                : 'bg-light-surface-container text-light-on-surface-variant border-light-outline-variant line-through'
                            }`}
                          >
                            {slot.timeOrUnit}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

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
