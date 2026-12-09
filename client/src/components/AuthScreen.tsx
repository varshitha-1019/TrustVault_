import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  EyeOff,
  FileKey2,
  Lock,
  LogIn,
  ShieldCheck,
  Sparkles,
  UserPlus,
  ZapOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api';
import type { User } from '../types';
import { ThemeToggle } from './ThemeToggle';

interface AuthScreenProps {
  onAuthenticated: (user: User) => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

const GUARANTEES = [
  {
    code: 'G1',
    title: 'Zero Unauthorized Access',
    desc: 'Private by default. Non-owners and unshared users receive identical 404s across every route.',
    icon: ShieldCheck,
  },
  {
    code: 'G2',
    title: 'Instant Revocation',
    desc: 'Revoking access immediately invalidates direct IDs, download URLs, and share tokens.',
    icon: ZapOff,
  },
  {
    code: 'G3',
    title: 'Server-Enforced Levels',
    desc: 'View-only grantees are blocked with 403 on download endpoints and cannot self-escalate.',
    icon: EyeOff,
  },
  {
    code: 'G4',
    title: 'Owner Sovereignty',
    desc: 'Only document owners (or admins) can share, modify permissions, revoke, or delete files.',
    icon: FileKey2,
  },
  {
    code: 'G5',
    title: 'Tamper-Evident Ledger',
    desc: 'Every event is SHA-256 hash-chained and guarded by database triggers against edits or deletes.',
    icon: CheckCircle2,
  },
];

export function AuthScreen({ onAuthenticated, theme, onToggleTheme }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const emailInvalid = email.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const passwordTooShort = mode === 'signup' && password.length > 0 && password.length < 8;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (emailInvalid) {
      setError('Please enter a valid work email address.');
      return;
    }
    if (passwordTooShort) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.signup({ email, name, password });
      toast.success(mode === 'login' ? `Welcome back, ${res.user.name}` : 'Vault account created');
      onAuthenticated(res.user);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Authentication failed';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen relative overflow-hidden vault-grid-bg bg-slate-50 dark:bg-[#0A0B10] text-slate-900 dark:text-slate-100">
      {/* Animated aurora backdrop */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="aurora-blob absolute -top-36 -left-24 w-[420px] h-[420px] rounded-full bg-indigo-600/25 blur-[110px]" />
        <div className="aurora-blob absolute top-1/4 right-[-100px] w-[380px] h-[380px] rounded-full bg-violet-600/20 blur-[110px]" />
        <div className="aurora-blob absolute bottom-[-120px] left-1/3 w-[360px] h-[360px] rounded-full bg-cyan-500/15 blur-[110px]" />
      </div>

      <header className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-500 p-[1px] shadow-lg shadow-indigo-500/20">
            <div className="w-full h-full rounded-[11px] bg-white dark:bg-[#0A0B10] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-indigo-500 dark:text-cyan-400" />
            </div>
          </div>
          <div>
            <span className="font-semibold tracking-tight text-lg">TrustVault</span>
            <span className="ml-2 hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20">
              <Sparkles className="w-3 h-3" />
              Zero-Trust Vault
            </span>
          </div>
        </div>
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </header>

      <main className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-10 lg:py-16 grid lg:grid-cols-12 gap-10 items-center">
        {/* Left: Hero & 5 Guarantees */}
        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="lg:col-span-7 space-y-6"
        >
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-indigo-500/25 bg-indigo-500/10 text-xs font-medium text-indigo-600 dark:text-indigo-300">
            <Lock className="w-3.5 h-3.5" />
            Server-Enforced Confidentiality &amp; Hash-Chained Audit
          </div>

          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-[1.1]">
            Confidential sharing where{' '}
            <span className="bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-400 bg-clip-text text-transparent">
              revoked means gone
            </span>
            .
          </h1>

          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
            Every file is private by default, gated by server-side authorization on every byte
            stream, and tracked in a cryptographically chained append-only audit ledger.
          </p>

          <div className="grid sm:grid-cols-2 gap-3 pt-2">
            {GUARANTEES.map((g, idx) => {
              const Icon = g.icon;
              return (
                <motion.div
                  key={g.code}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: 0.06 * idx }}
                  className={`p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white/75 dark:bg-white/[0.03] backdrop-blur-md ${
                    idx === 4 ? 'sm:col-span-2' : ''
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center shrink-0 text-indigo-600 dark:text-cyan-400">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                          {g.code}
                        </span>
                        <h2 className="text-xs font-semibold text-slate-900 dark:text-white">
                          {g.title}
                        </h2>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                        {g.desc}
                      </p>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </motion.section>

        {/* Right: Auth Card */}
        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.1 }}
          className="lg:col-span-5"
        >
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/85 dark:bg-[#11131C]/85 backdrop-blur-xl p-6 sm:p-7 shadow-2xl">
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10 mb-6"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`min-h-11 flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white dark:bg-white/10 text-slate-900 dark:text-white shadow'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <LogIn className="w-4 h-4" />
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className={`min-h-11 flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-white dark:bg-white/10 text-slate-900 dark:text-white shadow'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                Create Account
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5" htmlFor="auth-name">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alice Chen"
                    className="w-full min-h-11 px-3.5 py-2.5 rounded-xl bg-white dark:bg-black/40 border border-slate-300 dark:border-white/10 text-sm text-slate-900 dark:text-white placeholder-slate-400"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5" htmlFor="auth-email">
                  Work Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  aria-invalid={emailInvalid}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alice@company.com"
                  className="w-full min-h-11 px-3.5 py-2.5 rounded-xl bg-white dark:bg-black/40 border border-slate-300 dark:border-white/10 text-sm text-slate-900 dark:text-white placeholder-slate-400"
                />
                {emailInvalid && (
                  <p className="text-xs text-rose-500 mt-1">Enter a valid email address.</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5" htmlFor="auth-password">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === 'signup' ? 8 : 1}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  aria-invalid={passwordTooShort}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'Minimum 8 characters' : '••••••••'}
                  className="w-full min-h-11 px-3.5 py-2.5 rounded-xl bg-white dark:bg-black/40 border border-slate-300 dark:border-white/10 text-sm text-slate-900 dark:text-white placeholder-slate-400"
                />
                {passwordTooShort && (
                  <p className="text-xs text-rose-500 mt-1">Password must be at least 8 characters.</p>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  aria-live="polite"
                  className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300"
                >
                  {error}
                </div>
              )}

              <div className="p-[1.5px] rounded-xl cta-gradient-border shadow-lg shadow-indigo-500/20">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-11 flex items-center justify-center gap-2 py-2.5 px-4 rounded-[10.5px] bg-slate-950 dark:bg-[#11131C] hover:bg-slate-900 dark:hover:bg-[#161926] disabled:opacity-60 text-white text-sm font-medium transition cursor-pointer"
                >
                  <Lock className="w-4 h-4 text-cyan-400" />
                  {submitting
                    ? 'Verifying credentials...'
                    : mode === 'login'
                      ? 'Unlock TrustVault'
                      : 'Create Protected Account'}
                </button>
              </div>
            </form>

            <p className="text-center text-[11px] text-slate-500 dark:text-slate-400 mt-5">
              HttpOnly SameSite cookies • Rate-limited auth • Zero-trust server checks
            </p>
          </div>
        </motion.section>
      </main>
    </div>
  );
}
