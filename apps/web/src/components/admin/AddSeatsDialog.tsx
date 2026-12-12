import { addSeatsSchema } from '@ticketcraft/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError, apiFetch, type EventDto } from '../../lib/api.js';
import { useToast } from '../ui/Toast.js';

export interface AddSeatsDialogProps {
  event: EventDto | null;
  onClose: () => void;
}

export function AddSeatsDialog({ event, onClose }: AddSeatsDialogProps): ReactNode {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [seatsInput, setSeatsInput] = useState('25');
  const [fieldError, setFieldError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (event) {
      setSeatsInput('25');
      setFieldError(null);
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }
    } else if (dialog.open || dialog.hasAttribute('open')) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [event]);

  const mutation = useMutation({
    mutationFn: (seats: number) =>
      apiFetch<EventDto>(`/api/events/${encodeURIComponent(event?.id ?? '')}/add-seats`, {
        method: 'POST',
        body: JSON.stringify({ seats }),
      }),
    onSuccess: async (updated, seats) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['events'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] }),
      ]);
      showToast(
        `Added ${seats} seats to ${updated.name} (capacity now ${updated.capacity}).`,
        'success',
      );
      onClose();
    },
    onError: (err) => {
      const message =
        err instanceof ApiError ? err.message : 'Unable to add seats. Please try again.';
      showToast(message, 'error');
      setFieldError(message);
    },
  });

  if (!event) {
    return null;
  }

  const parsedNumber = Number(seatsInput);
  const validSeatsPreview = Number.isInteger(parsedNumber) && parsedNumber > 0 ? parsedNumber : 0;
  const resultingCapacity = event.capacity + validSeatsPreview;

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFieldError(null);

    const parsed = addSeatsSchema.safeParse({ seats: Number(seatsInput) });
    if (!parsed.success) {
      setFieldError('Enter a positive whole number of seats to add.');
      return;
    }
    if (event.capacity + parsed.data.seats > 100_000) {
      setFieldError('Total capacity cannot exceed 100,000 seats.');
      return;
    }

    mutation.mutate(parsed.data.seats);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="add-seats-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!mutation.isPending) onClose();
      }}
      className="fixed inset-0 m-auto w-[min(92vw,28rem)] rounded-2xl border border-border bg-surface p-0 text-ink shadow-xl backdrop:bg-canvas/75"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4 p-6">
        <div>
          <h2 id="add-seats-title" className="font-display text-lg font-bold text-ink">
            Add seats · {event.name}
          </h2>
          <p className="mt-1 text-xs text-muted">Code: {event.code}</p>
        </div>

        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface-low p-4 text-sm">
          <div>
            <dt className="text-xs text-muted">Current capacity</dt>
            <dd className="font-display text-lg font-bold text-ink tabular-nums">
              {event.capacity}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Resulting capacity</dt>
            <dd className="font-display text-lg font-bold text-accent-text tabular-nums">
              {resultingCapacity}
            </dd>
          </div>
        </dl>

        <div>
          <label htmlFor="seats-to-add" className="block text-sm font-medium text-ink">
            Seats to add
          </label>
          <input
            id="seats-to-add"
            type="number"
            min="1"
            step="1"
            value={seatsInput}
            onChange={(e) => setSeatsInput(e.target.value)}
            aria-invalid={Boolean(fieldError)}
            aria-describedby={fieldError ? 'add-seats-error' : undefined}
            className="mt-1.5 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:outline-2 focus-visible:outline-focus-ring"
          />
          {fieldError && (
            <p id="add-seats-error" className="mt-1.5 text-xs font-medium text-danger">
              {fieldError}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            disabled={mutation.isPending}
            onClick={onClose}
            className="inline-flex min-h-11 items-center rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-focus-ring"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={mutation.isPending}
            className="inline-flex min-h-11 items-center rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-focus-ring"
          >
            {mutation.isPending ? 'Saving…' : 'Add seats'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
