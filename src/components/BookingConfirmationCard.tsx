import { useState } from 'react';
import { CalendarCheck2, Check, Pencil, RotateCcw, X } from 'lucide-react';
import type { BookingCardData } from '../types/receptionist';

interface BookingConfirmationCardProps {
  booking: BookingCardData;
  isHighlighted?: boolean;
  onUpdate: (updates: { time: string; note: string }) => void;
  onToggleCancel: () => void;
}

function formatPriceBadge(price?: number): string | null {
  if (typeof price !== 'number') return null;
  return price === 0 ? 'Complimentary' : `$${price}`;
}

export function BookingConfirmationCard({
  booking,
  isHighlighted = false,
  onUpdate,
  onToggleCancel,
}: BookingConfirmationCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftTime, setDraftTime] = useState(booking.time);
  const [draftNote, setDraftNote] = useState(booking.note ?? '');

  const isCancelled = booking.status === 'cancelled';
  const priceLabel = formatPriceBadge(booking.price);

  const handleOpenEdit = () => {
    setDraftTime(booking.time);
    setDraftNote(booking.note ?? '');
    setIsEditing(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const nextTime = draftTime.trim();
    if (!nextTime) return;
    onUpdate({ time: nextTime, note: draftNote.trim() });
    setIsEditing(false);
  };

  return (
    <div
      className={`message-enter w-full max-w-md rounded-md border px-gutter-md py-3 transition-colors duration-150 ${
        isCancelled
          ? 'bg-light-surface-container-low/60 border-light-outline-variant/80'
          : 'bg-light-surface-container-lowest border-light-outline-variant'
      } ${isHighlighted ? 'pms-flash' : ''}`}
    >
      <div className="flex items-start justify-between gap-gutter-sm">
        <div className="flex items-start gap-2.5 min-w-0">
          <CalendarCheck2
            className={`w-[18px] h-[18px] mt-0.5 shrink-0 ${
              isCancelled ? 'text-light-on-surface-variant' : 'text-success'
            }`}
            strokeWidth={2}
            aria-hidden="true"
          />
          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`font-title text-body-md font-bold leading-snug ${
                  isCancelled
                    ? 'line-through text-light-on-surface-variant'
                    : 'text-light-on-surface'
                }`}
              >
                {booking.title}
              </span>
              <span
                className={`font-label text-label-sm ${
                  isCancelled ? 'text-light-error' : 'text-success'
                }`}
              >
                · {isCancelled ? 'Cancelled' : booking.isUpdated ? 'Updated' : 'Confirmed'}
              </span>
              {priceLabel && (
                <span
                  className={`font-mono text-mono-sm tabular-nums px-1.5 py-0.5 rounded-full border ${
                    isCancelled
                      ? 'text-light-on-surface-variant border-light-outline-variant line-through'
                      : booking.price === 0
                        ? 'text-success border-success/30 bg-success/5'
                        : 'text-light-primary border-light-primary/25 bg-light-primary/5'
                  }`}
                >
                  {priceLabel}
                </span>
              )}
            </div>

            {!isEditing && (
              <div className="font-body text-body-md text-light-on-surface-variant flex items-center gap-1.5 flex-wrap">
                <span>{booking.location}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-mono-sm tabular-nums text-light-on-surface">
                  {booking.time}
                </span>
              </div>
            )}

            {!isEditing && booking.note && (
              <p className="font-body text-body-md text-light-on-surface-variant/90 mt-0.5">
                {booking.note}
              </p>
            )}
          </div>
        </div>

        {!isEditing && (
          <div className="flex items-center gap-1 shrink-0">
            {!isCancelled ? (
              <>
                <button
                  type="button"
                  onClick={handleOpenEdit}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  <Pencil className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleCancel}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label text-label-sm text-light-error hover:bg-light-error-container/60 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-error"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onToggleCancel}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label text-label-sm text-light-primary hover:bg-light-surface-container transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                <span>Restore</span>
              </button>
            )}
          </div>
        )}
      </div>

      {isEditing && (
        <form
          onSubmit={handleSave}
          className="mt-3 pt-2.5 border-t border-light-outline-variant/70 flex flex-col gap-2"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Time
              </span>
              <input
                type="text"
                value={draftTime}
                onChange={(e) => setDraftTime(e.target.value)}
                required
                className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-1.5 font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Special note
              </span>
              <input
                type="text"
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                placeholder="Optional preference"
                className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-1.5 font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant/70 focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
              />
            </label>
          </div>
          <div className="flex items-center justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="px-3 py-1 rounded-full font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container transition-colors duration-150 cursor-pointer"
            >
              Discard
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors duration-150 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />
              <span>Save Changes</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
