import { useMemo, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Eye,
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
    desc: 'Private by default. Non-owners and strangers receive identical 404s across every route.',
    icon: ShieldCheck,
  },
  {
    code: 'G2',
    title: 'Instant Revocation',
    desc: 'Revoking access immediately invalidates direct IDs, download links, and share tokens.',
    icon: ZapOff,
  },
  {
    code: 'G3',
    title: 'Server-Enforced Levels',
    desc: 'VIEW-only grantees are blocked with 403 on download endpoints and cannot escalate.',
    icon: EyeOff,
  },
  {
    code: 'G4',
    title: 'Owner Sovereignty',
    desc: 'Only document owners (or admins) can share, change levels, revoke, or delete files.',
    icon: FileKey2,
  },
  {
    code: 'G5',
    title: 'Tamper-Evident Ledger',
    desc: 'Every action is SHA-256 hash-chained and protected by database triggers against mutation.',
    icon: CheckCircle2,
  },
];

const HOW_IT_WORKS = [
  { step: '01', title: 'Upload Privately', desc: 'Magic-byte sniffed & stored outside webroot.' },
  { step: '02', title: 'Grant Exact Access', desc: 'Choose VIEW or DOWNLOAD per colleague.' },
  { step: '03', title: 'Revoke & Audit', desc: 'One click cuts off all links; chain proves it.' },
];

function computePasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: 'Enter at least 8 characters', color: 'bg-slate-400/40' };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;

  if (score <= 1) return { score: 1, label: 'Weak', color: 'bg-rose-500' };
  if (score === 2) return { score: 2, label: 'Fair', color: 'bg-amber-500' };
  if (score === 3) return { score: 3, label: 'Good', color: 'bg-cyan-500' };
  return { score: 4, label: 'Strong', color: 'bg-emerald-500' };
}

export function AuthScreen({ onAuthenticated, theme, onToggleTheme }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const emailInvalid = email.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const passwordTooShort = mode === 'signup' && password.length > 0 && password.length < 8;
  const strength = useMemo(() => computePasswordStrength(password), [password]);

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
    <div className="min-h-[100dvh] flex flex-col vault-grid-bg bg-[var(--bg-base)] text-[var(--text-primary)]">
      <a href="#auth-main" className="skip-link">
        Skip to sign in
      </a>

      <header className="relative z-20 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-500 p-[1px] shadow-lg shrink-0">
            <div className="w-full h-full rounded-[11px] bg-[var(--bg-elevated)] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-indigo-600 dark:text-cyan-400" />
            </div>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold tracking-tight text-lg">TrustVault</span>
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 border border-indigo-500/25">
              <Sparkles className="w-3 h-3" />
              Zero-Trust Vault
            </span>
          </div>
        </div>
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </header>

      <main
        id="auth-main"
        className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 lg:py-14 grid lg:grid-cols-12 gap-8 lg:gap-10 items-start lg:items-center"
      >
        {/* Left: Hero with scoped aurora */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="lg:col-span-7 relative space-y-6 overflow-hidden rounded-3xl p-2 sm:p-4"
        >
          {/* Aurora confined to hero only */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden -z-10">
            <div className="aurora-blob absolute -top-28 -left-20 w-80 h-80 rounded-full bg-indigo-600/25 blur-[100px]" />
            <div className="aurora-blob absolute top-1/4 left-1/3 w-72 h-72 rounded-full bg-violet-600/20 blur-[100px]" />
            <div className="aurora-blob absolute bottom-0 right-0 w-72 h-72 rounded-full bg-cyan-500/20 blur-[100px]" />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500/25 via-violet-500/20 to-cyan-500/25 border border-indigo-400/35 shadow-lg">
              <motion.span
                aria-hidden="true"
                animate={{ scale: [1, 1.12, 1], opacity: [0.45, 0.85, 0.45] }}
                transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                className="absolute inset-0 rounded-2xl border border-cyan-400/40"
              />
              <motion.span
                animate={{ rotate: [0, -6, 6, 0] }}
                transition={{ duration: 3.5, repeat: Infinity, repeatDelay: 3 }}
                className="inline-flex text-indigo-600 dark:text-cyan-300"
              >
                <Lock className="w-5 h-5" />
              </motion.span>
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 text-xs font-medium text-indigo-800 dark:text-indigo-200">
              <span>Zero-Trust Server Enforcement &amp; Hash-Chained Audit</span>
            </div>
          </div>

          <h1 className="font-bold tracking-tight leading-[1.08]" style={{ fontSize: 'var(--text-hero)' }}>
            Confidential sharing where{' '}
            <span className="bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-500 bg-clip-text text-transparent">
              revoked means gone
            </span>
            .
          </h1>

          <p className="text-sm sm:text-base text-[var(--text-secondary)] max-w-xl leading-relaxed">
            Upload sensitive files privately by default, enforce VIEW vs DOWNLOAD on every server byte
            stream, and prove every access in an append-only SHA-256 ledger.
          </p>

          {/* 5 Guarantees Grid */}
          <div className="grid sm:grid-cols-2 gap-3">
            {GUARANTEES.map((g, idx) => {
              const Icon = g.icon;
              return (
                <motion.div
                  key={g.code}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.05 * idx }}
                  className={`p-3.5 rounded-2xl vault-glass hover:border-indigo-500/35 transition ${idx === 4 ? 'sm:col-span-2' : ''}`}
                >
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center shrink-0 text-indigo-600 dark:text-cyan-400">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-200">
                          {g.code}
                        </span>
                        <h2 className="text-xs font-semibold text-[var(--text-primary)]">
                          {g.title}
                        </h2>
                      </div>
                      <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
                        {g.desc}
                      </p>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>

          {/* 3-Step How It Works */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            {HOW_IT_WORKS.map((item) => (
              <div
                key={item.step}
                className="p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)]"
              >
                <div className="font-mono text-xs font-semibold text-indigo-600 dark:text-cyan-400">
                  {item.step}
                </div>
                <div className="text-xs font-semibold mt-0.5">{item.title}</div>
                <div className="text-xs text-[var(--text-muted)] mt-0.5">{item.desc}</div>
              </div>
            ))}
          </div>
        </motion.section>

        {/* Right: Auth Card */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.08 }}
          className="lg:col-span-5 w-full"
        >
          <div className="rounded-2xl vault-glass p-5 sm:p-7">
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)] mb-6"
            >
              {(['login', 'signup'] as const).map((tabKey) => {
                const active = mode === tabKey;
                return (
                  <button
                    key={tabKey}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setMode(tabKey);
                      setError(null);
                    }}
                    className={`relative min-h-11 px-2 flex items-center justify-center gap-1.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition cursor-pointer ${
                      active
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="auth-tab-pill"
                        className="absolute inset-0 rounded-lg bg-[var(--bg-elevated)] shadow border border-[var(--border-subtle)]"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-2">
                      {tabKey === 'login' ? (
                        <>
                          <LogIn className="w-4 h-4" />
                          Sign In
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-4 h-4" />
                          Create Account
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5" htmlFor="auth-name">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alice Chen"
                    className="w-full min-h-11 px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5" htmlFor="auth-email">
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
                  className="w-full min-h-11 px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)]"
                />
                {emailInvalid && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                    Enter a valid email address.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5" htmlFor="auth-password">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'signup' ? 8 : 1}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    aria-invalid={passwordTooShort}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'Minimum 8 characters' : '••••••••'}
                    className="w-full min-h-11 pl-3.5 pr-12 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="min-h-11 min-w-11 absolute right-0 top-0 inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {mode === 'signup' && (
                  <div className="mt-2 space-y-1">
                    <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                      {[1, 2, 3, 4].map((seg) => (
                        <div
                          key={seg}
                          className={`h-1.5 rounded-full transition-colors ${
                            strength.score >= seg ? strength.color : 'bg-slate-300 dark:bg-white/10'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">
                      Strength: <span className="font-medium text-[var(--text-secondary)]">{strength.label}</span>
                    </p>
                  </div>
                )}

                {passwordTooShort && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                    Password must be at least 8 characters.
                  </p>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  aria-live="polite"
                  className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-700 dark:text-rose-200 font-medium"
                >
                  {error}
                </div>
              )}

              <div className="p-[1.5px] rounded-xl cta-gradient-border overflow-hidden shadow-lg">
                <motion.button
                  whileTap={{ scale: 0.99 }}
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-11 flex items-center justify-center gap-2 py-2.5 px-4 rounded-[10.5px] bg-slate-950 dark:bg-[#11131C] hover:bg-slate-900 text-white text-sm font-medium transition disabled:opacity-60 cursor-pointer"
                >
                  <Lock className="w-4 h-4 text-cyan-400" />
                  {submitting
                    ? 'Verifying credentials...'
                    : mode === 'login'
                      ? 'Unlock TrustVault'
                      : 'Create Protected Account'}
                </motion.button>
              </div>
            </form>

            <p className="text-center text-xs text-[var(--text-muted)] mt-5">
              HttpOnly SameSite cookies • Rate-limited auth • Zero-trust server checks
            </p>
          </div>
        </motion.section>
      </main>

      <footer className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
        <span>TrustVault — Enforced Server-Side Confidentiality</span>
        <span>Private by default • Revoke immediately • Append-only SHA-256 audit</span>
      </footer>
    </div>
  );
}
