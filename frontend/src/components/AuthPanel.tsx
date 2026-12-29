import { KeyRound, Loader2, LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { ApiError, loginAccount, registerAccount } from '../lib/api';
import { AuthAccess } from '../types/api';
import { ErrorAlert } from './ErrorAlert';

interface AuthPanelProps {
  notice?: string | null;
  onAuthenticated: (access: AuthAccess) => void;
  onOpenPublicDemo: () => void;
  onOpenLocalReader: () => void;
}

const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{3,64}$/;

export function AuthPanel({
  notice,
  onAuthenticated,
  onOpenPublicDemo,
  onOpenLocalReader,
}: AuthPanelProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim();
    if (!USERNAME_PATTERN.test(cleanUser)) {
      setError('Username must be 3–64 characters using ASCII letters, digits, dots, underscores, or hyphens.');
      return;
    }
    if (password.length < 15 || password.length > 256 || !password.trim()) {
      setError('Use a passphrase between 15 and 256 characters.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const access =
        mode === 'register'
          ? await registerAccount({ username: cleanUser, password, remember_me: rememberMe })
          : await loginAccount({ username: cleanUser, password, remember_me: rememberMe });
      setPassword('');
      onAuthenticated(access);
    } catch (err) {
      setError(err instanceof ApiError ? err : 'Authentication failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-3.5 py-2">
      <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] space-y-4">
        <div className="space-y-1.5 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-navy text-canvas">
            <KeyRound className="h-5 w-5 text-[#5EEAD4]" />
          </div>
          <h1 className="font-editorial text-2xl font-semibold text-navy">
            {mode === 'login' ? 'Sign In to Your Workspace' : 'Create Local Account'}
          </h1>
          <p className="text-xs text-slate-meta leading-relaxed">
            {mode === 'login'
              ? 'Sign in to access your private courses, documents, and study plans. Sessions last up to 8 hours.'
              : 'Create a local account to save your private courses, documents, and study plans.'}
          </p>
        </div>

        {notice && (
          <div
            role="status"
            className="rounded-xl border border-amber-border bg-amber-soft/70 px-3.5 py-2.5 text-xs font-medium text-amber-text"
          >
            {notice}
          </div>
        )}

        <div className="grid grid-cols-2 rounded-lg border border-border-subtle bg-canvas p-0.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 transition-colors ${
              mode === 'login' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" /> Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 transition-colors ${
              mode === 'register' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" /> Register
          </button>
        </div>

        {error && <ErrorAlert error={error} onDismiss={() => setError(null)} />}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div>
            <label htmlFor="auth-username" className="block text-xs font-semibold text-navy-muted mb-1">
              Username
            </label>
            <input
              id="auth-username"
              type="text"
              autoComplete="username"
              required
              minLength={3}
              maxLength={64}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="student01"
              className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-navy focus:border-teal focus:bg-surface"
            />
            <p className="mt-1 text-[10px] text-slate-meta">
              3–64 characters: letters, digits, dots, underscores, or hyphens (case-insensitive). Punctuation counts, including a final dot.
            </p>
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-semibold text-navy-muted mb-1">
              Passphrase
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              required
              minLength={15}
              maxLength={256}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 15 characters"
              className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-navy focus:border-teal focus:bg-surface"
            />
            <p className="mt-1 text-[10px] text-slate-meta">
              15–256 characters. Passwords are case-sensitive.
            </p>
          </div>

          {mode === 'register' && /[._-]$/.test(username.trim()) && (
            <p role="status" className="text-xs text-amber-text">
              Your username ends in punctuation. Include it every time you sign in.
            </p>
          )}
          <label className="flex items-start gap-2 text-xs text-navy-muted">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(event) => setRememberMe(event.target.checked)}
              className="accent-teal"
            />
            <span>
              Remember me on this device for up to 14 days
              <span className="block mt-1 text-slate-meta">
                Use only on a private device. Sign out to revoke access.
              </span>
            </span>
          </label>

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal px-4 py-2.5 text-sm font-semibold text-canvas hover:bg-teal-dark disabled:opacity-60"
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'login' ? 'Sign In' : 'Register & Sign In'}
          </button>
        </form>

        <div className="flex items-start gap-2 rounded-xl bg-canvas border border-border-subtle px-3 py-2.5 text-[11px] text-slate-meta">
          <ShieldCheck className="h-4 w-4 shrink-0 text-teal mt-0.5" />
          <p className="leading-relaxed">
            Older unassigned courses stay private until a local administrator links them to an
            account.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
        <span className="text-slate-meta">Public stateless tools:</span>
        <button
          type="button"
          onClick={onOpenPublicDemo}
          className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1 font-medium text-navy hover:border-teal"
        >
          Baseline /api/plan Demo
        </button>
        <button
          type="button"
          onClick={onOpenLocalReader}
          className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1 font-medium text-navy hover:border-teal"
        >
          Local /api/pages Reader
        </button>
      </div>
    </div>
  );
}
