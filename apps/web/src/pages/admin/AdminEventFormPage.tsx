import {
  createEventBodySchema,
  EVENT_CATEGORIES,
  EVENT_CATEGORY_LABELS,
  istLocalToIso,
  rupeesToPaise,
  type EventBodyInput,
  type EventCategory,
} from '@ticketcraft/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { AdminShell } from '../../components/admin/AdminShell.js';
import { ErrorState } from '../../components/ui/StateBlocks.js';
import { useToast } from '../../components/ui/Toast.js';
import { ApiError, apiFetch, type EventDto, type EventFacetsResponse } from '../../lib/api.js';
import { isoToIstDateAndTime, paiseToRupeesInput } from '../../lib/format.js';

interface FormErrors {
  code?: string;
  name?: string;
  venue?: string;
  city?: string;
  startsAt?: string;
  price?: string;
  capacity?: string;
  imageUrl?: string;
}

export default function AdminEventFormPage(): ReactNode {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [venue, setVenue] = useState('');
  const [city, setCity] = useState('');
  const [category, setCategory] = useState<EventCategory>('concert');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('19:00');
  const [priceRupees, setPriceRupees] = useState('499');
  const [capacity, setCapacity] = useState('100');
  const [imageUrl, setImageUrl] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);

  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [hydratedId, setHydratedId] = useState<string | null>(null);

  const facetsQuery = useQuery({
    queryKey: ['events', 'facets'],
    queryFn: () => apiFetch<EventFacetsResponse>('/api/events/facets'),
  });

  const existingQuery = useQuery({
    queryKey: ['events', 'detail', id],
    queryFn: () => apiFetch<EventDto>(`/api/events/${encodeURIComponent(id ?? '')}`),
    enabled: isEdit,
  });

  useEffect(() => {
    const ev = existingQuery.data;
    if (isEdit && ev && hydratedId !== ev.id) {
      const ist = isoToIstDateAndTime(ev.startsAt);
      setCode(ev.code);
      setName(ev.name);
      setDescription(ev.description);
      setVenue(ev.venue);
      setCity(ev.city);
      setCategory(ev.category);
      setDate(ist.date);
      setTime(ist.time);
      setPriceRupees(paiseToRupeesInput(ev.pricePaise));
      setCapacity(String(ev.capacity));
      setImageUrl(ev.imageUrl ?? '');
      setIsFeatured(ev.isFeatured);
      setHydratedId(ev.id);
    }
  }, [isEdit, existingQuery.data, hydratedId]);

  const saveMutation = useMutation({
    mutationFn: (payload: EventBodyInput) => {
      if (isEdit && id) {
        return apiFetch<EventDto>(`/api/events/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch<EventDto>('/api/events', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['events'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] }),
      ]);
      showToast('Event saved successfully.', 'success');
      void navigate('/admin/events');
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        setFormError(err.message);
        if (err.code === 'EVENT_CODE_TAKEN') {
          setErrors((prev) => ({ ...prev, code: err.message }));
        } else if (err.code === 'CAPACITY_BELOW_COMMITTED') {
          setErrors((prev) => ({ ...prev, capacity: err.message }));
        }
      } else {
        setFormError('Unable to save event. Please try again.');
      }
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const nextErrors: FormErrors = {};
    let startsAtIso = '';
    try {
      startsAtIso = istLocalToIso(date, time);
    } catch {
      nextErrors.startsAt = 'Enter a valid IST date and time.';
    }

    let pricePaise = 0;
    try {
      pricePaise = rupeesToPaise(priceRupees);
    } catch {
      nextErrors.price = 'Price must be between ₹0.01 and ₹1,00,000.00.';
    }

    const parsedCap = Number(capacity);
    if (!Number.isInteger(parsedCap) || parsedCap < 0 || parsedCap > 100_000) {
      nextErrors.capacity = 'Capacity must be a whole number between 0 and 100,000.';
    }

    const trimmedImage = imageUrl.trim();
    const rawBody = {
      code,
      name,
      description,
      venue,
      city,
      category,
      startsAt: startsAtIso || '1970-01-01T00:00:00Z',
      pricePaise: pricePaise || 100,
      capacity: Number.isInteger(parsedCap) ? parsedCap : -1,
      imageUrl: trimmedImage.length > 0 ? trimmedImage : null,
      isFeatured,
    };

    const parsed = createEventBodySchema(new Date()).safeParse(rawBody);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'code' && !nextErrors.code) {
          nextErrors.code = 'Use 2–30 uppercase letters, numbers, or hyphens.';
        } else if (key === 'name' && !nextErrors.name) {
          nextErrors.name = 'Event name is required (max 120 chars).';
        } else if (key === 'venue' && !nextErrors.venue) {
          nextErrors.venue = 'Venue is required.';
        } else if (key === 'city' && !nextErrors.city) {
          nextErrors.city = 'City is required.';
        } else if (key === 'startsAt' && !nextErrors.startsAt) {
          nextErrors.startsAt = 'Event date & time must be in the future.';
        } else if (key === 'capacity' && !nextErrors.capacity) {
          nextErrors.capacity = 'Capacity must be between 0 and 100,000.';
        } else if (key === 'imageUrl' && !nextErrors.imageUrl) {
          nextErrors.imageUrl = 'Image URL must be a valid https:// URL or /images/ path.';
        }
      }
    }

    if (Object.keys(nextErrors).length > 0 || !parsed.success) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    saveMutation.mutate(parsed.data);
  };

  if (isEdit && existingQuery.isLoading) {
    return (
      <AdminShell>
        <div
          role="status"
          aria-label="Loading event form"
          className="h-96 animate-pulse rounded-2xl bg-surface-high"
        />
      </AdminShell>
    );
  }

  if (isEdit && existingQuery.isError) {
    return (
      <AdminShell>
        <ErrorState
          title="Could not load event"
          message={
            existingQuery.error instanceof ApiError
              ? existingQuery.error.message
              : 'Unable to fetch event details.'
          }
          onRetry={() => void existingQuery.refetch()}
        />
      </AdminShell>
    );
  }

  return (
    <AdminShell>
      <div className="space-y-4">
        <Link
          to="/admin/events"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to events
        </Link>

        <section className="rounded-2xl border border-border bg-surface p-6 shadow-xs sm:p-8">
          <h2 className="font-display text-xl font-bold text-ink">
            {isEdit ? 'Edit event' : 'Create event'}
          </h2>

          {formError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-danger bg-surface px-4 py-3 text-sm font-medium text-danger"
            >
              {formError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ev-code" className="block text-sm font-medium text-ink">
                  Event code
                </label>
                <input
                  id="ev-code"
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="TC-MUM-1"
                  aria-invalid={Boolean(errors.code)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink uppercase focus-visible:outline-2 focus-visible:outline-focus-ring"
                />
                {errors.code && (
                  <p className="mt-1 text-xs font-medium text-danger">{errors.code}</p>
                )}
              </div>

              <div>
                <label htmlFor="ev-category" className="block text-sm font-medium text-ink">
                  Category
                </label>
                <select
                  id="ev-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as EventCategory)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
                >
                  {EVENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {EVENT_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="ev-name" className="block text-sm font-medium text-ink">
                Event name
              </label>
              <input
                id="ev-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={Boolean(errors.name)}
                className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
              />
              {errors.name && <p className="mt-1 text-xs font-medium text-danger">{errors.name}</p>}
            </div>

            <div>
              <label htmlFor="ev-description" className="block text-sm font-medium text-ink">
                Description
              </label>
              <textarea
                id="ev-description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ev-venue" className="block text-sm font-medium text-ink">
                  Venue
                </label>
                <input
                  id="ev-venue"
                  type="text"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  aria-invalid={Boolean(errors.venue)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
                />
                {errors.venue && (
                  <p className="mt-1 text-xs font-medium text-danger">{errors.venue}</p>
                )}
              </div>

              <div>
                <label htmlFor="ev-city" className="block text-sm font-medium text-ink">
                  City
                </label>
                <input
                  id="ev-city"
                  list="admin-city-datalist"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  aria-invalid={Boolean(errors.city)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
                />
                <datalist id="admin-city-datalist">
                  {(facetsQuery.data?.cities ?? []).map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                {errors.city && (
                  <p className="mt-1 text-xs font-medium text-danger">{errors.city}</p>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <div>
                <label htmlFor="ev-date" className="block text-sm font-medium text-ink">
                  Date (IST)
                </label>
                <input
                  id="ev-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  aria-invalid={Boolean(errors.startsAt)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:outline-2 focus-visible:outline-focus-ring"
                />
              </div>

              <div>
                <label htmlFor="ev-time" className="block text-sm font-medium text-ink">
                  Time (IST)
                </label>
                <input
                  id="ev-time"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  aria-invalid={Boolean(errors.startsAt)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:outline-2 focus-visible:outline-focus-ring"
                />
              </div>

              <div>
                <label htmlFor="ev-price" className="block text-sm font-medium text-ink">
                  Price (₹)
                </label>
                <input
                  id="ev-price"
                  type="text"
                  inputMode="decimal"
                  value={priceRupees}
                  onChange={(e) => setPriceRupees(e.target.value)}
                  aria-invalid={Boolean(errors.price)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:outline-2 focus-visible:outline-focus-ring"
                />
                {errors.price && (
                  <p className="mt-1 text-xs font-medium text-danger">{errors.price}</p>
                )}
              </div>

              <div>
                <label htmlFor="ev-capacity" className="block text-sm font-medium text-ink">
                  Capacity
                </label>
                <input
                  id="ev-capacity"
                  type="number"
                  min="0"
                  step="1"
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                  aria-invalid={Boolean(errors.capacity)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:outline-2 focus-visible:outline-focus-ring"
                />
                {errors.capacity && (
                  <p className="mt-1 text-xs font-medium text-danger">{errors.capacity}</p>
                )}
              </div>
            </div>
            {errors.startsAt && (
              <p className="-mt-2 text-xs font-medium text-danger">{errors.startsAt}</p>
            )}

            <div>
              <label htmlFor="ev-image-url" className="block text-sm font-medium text-ink">
                Image URL (optional, https:// or /images/…)
              </label>
              <input
                id="ev-image-url"
                type="text"
                inputMode="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://example.com/poster.jpg"
                aria-invalid={Boolean(errors.imageUrl)}
                className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
              />
              {errors.imageUrl && (
                <p className="mt-1 text-xs font-medium text-danger">{errors.imageUrl}</p>
              )}
            </div>

            <div className="flex items-center gap-3">
              <input
                id="ev-featured"
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="h-5 w-5 rounded border-border-strong accent-accent"
              />
              <label htmlFor="ev-featured" className="text-sm font-medium text-ink">
                Feature on discovery homepage (replaces any current featured event)
              </label>
            </div>

            <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4">
              <Link
                to="/admin/events"
                className="inline-flex min-h-11 items-center rounded-lg border border-border-strong bg-surface px-5 py-2.5 text-sm font-medium text-ink hover:bg-surface-low"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className="inline-flex min-h-11 items-center rounded-lg bg-accent px-6 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-focus-ring"
              >
                {saveMutation.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Create event'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </AdminShell>
  );
}
