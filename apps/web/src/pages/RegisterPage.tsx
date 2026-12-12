import { registerSchema } from '@ticketcraft/shared';
import { Lock, Mail, User } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { safeNextPath } from '../components/RouteGuards.js';
import { ApiError } from '../lib/api.js';
import { useAuth } from '../lib/auth.js';

interface RegisterErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

export default function RegisterPage(): ReactNode {
  const { user, isLoading, signUp } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawNext = searchParams.get('next');
  const destination = safeNextPath(rawNext);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<RegisterErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isLoading && user) {
    return <Navigate to={destination} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const nextErrors: RegisterErrors = {};
    const parsed = registerSchema.safeParse({ name, email, password });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'name' && !nextErrors.name) {
          nextErrors.name = 'Full name is required.';
        } else if (key === 'email' && !nextErrors.email) {
          nextErrors.email = 'Enter a valid email address.';
        } else if (key === 'password' && !nextErrors.password) {
          nextErrors.password = 'Password must be at least 8 characters.';
        }
      }
    }

    if (confirmPassword !== password) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }

    if (Object.keys(nextErrors).length > 0 || !parsed.success) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      await signUp(parsed.data);
      void navigate(destination, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'EMAIL_TAKEN') {
          setFieldErrors({ email: err.message });
        }
        setFormError(err.message);
      } else {
        setFormError('Unable to create account. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const loginHref = rawNext ? `/login?next=${encodeURIComponent(rawNext)}` : '/login';

  return (
    <section className="mx-auto max-w-md py-4 sm:py-8">
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs sm:p-8">
        <div className="mb-6">
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Create your account
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            Book curated concerts, comedy, theatre, and conferences across India.
          </p>
        </div>

        {formError && (
          <div
            role="alert"
            className="mb-5 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm font-medium text-danger"
          >
            {formError}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
          <div>
            <label htmlFor="register-name" className="block text-sm font-medium text-ink">
              Full name
            </label>
            <div className="relative mt-1.5">
              <User
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                id="register-name"
                name="name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? 'register-name-error' : undefined}
                placeholder="Asha Verma"
                className="min-h-11 w-full rounded-lg border border-border-strong bg-surface py-2.5 pr-3.5 pl-10 text-sm text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring"
              />
            </div>
            {fieldErrors.name && (
              <p id="register-name-error" className="mt-1.5 text-xs font-medium text-danger">
                {fieldErrors.name}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="register-email" className="block text-sm font-medium text-ink">
              Email address
            </label>
            <div className="relative mt-1.5">
              <Mail
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                id="register-email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'register-email-error' : undefined}
                placeholder="you@example.com"
                className="min-h-11 w-full rounded-lg border border-border-strong bg-surface py-2.5 pr-3.5 pl-10 text-sm text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring"
              />
            </div>
            {fieldErrors.email && (
              <p id="register-email-error" className="mt-1.5 text-xs font-medium text-danger">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="register-password" className="block text-sm font-medium text-ink">
              Password
            </label>
            <div className="relative mt-1.5">
              <Lock
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                id="register-password"
                name="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'register-password-error' : undefined}
                placeholder="Minimum 8 characters"
                className="min-h-11 w-full rounded-lg border border-border-strong bg-surface py-2.5 pr-3.5 pl-10 text-sm text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring"
              />
            </div>
            {fieldErrors.password && (
              <p id="register-password-error" className="mt-1.5 text-xs font-medium text-danger">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="register-confirm-password"
              className="block text-sm font-medium text-ink"
            >
              Confirm password
            </label>
            <div className="relative mt-1.5">
              <Lock
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                id="register-confirm-password"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                aria-describedby={
                  fieldErrors.confirmPassword ? 'register-confirm-error' : undefined
                }
                placeholder="Re-enter your password"
                className="min-h-11 w-full rounded-lg border border-border-strong bg-surface py-2.5 pr-3.5 pl-10 text-sm text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring"
              />
            </div>
            {fieldErrors.confirmPassword && (
              <p id="register-confirm-error" className="mt-1.5 text-xs font-medium text-danger">
                {fieldErrors.confirmPassword}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            {submitting ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-muted">
          Already have an account?{' '}
          <Link
            to={loginHref}
            className="font-semibold text-accent-text underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </section>
  );
}
