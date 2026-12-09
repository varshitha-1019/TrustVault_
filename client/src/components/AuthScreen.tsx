import { Suspense, lazy, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileKey2,
  FileText,
  Link2,
  Lock,
  LogIn,
  Menu,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Unlink,
  Upload,
  UserPlus,
  X,
  ZapOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api';
import type { User } from '../types';
import { FocusDialog } from './FocusDialog';
import { ThemeToggle } from './ThemeToggle';

const HeroCanvas = lazy(() => import('./HeroCanvas'));
const VaultHeroIllustration = lazy(() => import('./VaultHeroIllustration'));

interface AuthScreenProps {
  onAuthenticated: (user: User) => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

const HERO_WORDS_LEAD = ['Confidential', 'sharing', 'where'];
const HERO_WORDS_ACCENT = ['revoked', 'means', 'gone.'];

const TRUST_STATS = [
  { metric: '404', label: 'for strangers & revoked links', accent: 'text-rose-600 dark:text-rose-300' },
  { metric: '0', label: 'stale links after revoke', accent: 'text-cyan-700 dark:text-cyan-300' },
  { metric: 'SHA-256', label: 'chained append-only audit', accent: 'text-emerald-700 dark:text-emerald-300' },
  { metric: 'G1–G5', label: 'server-enforced guarantees', accent: 'text-violet-700 dark:text-violet-300' },
];

const GUARANTEES = [
  {
    code: 'G1',
    title: 'Zero Unauthorized Access',
    desc: 'Private by default. Non-owners, strangers, and deleted IDs receive identical 404 responses on every route.',
    icon: ShieldCheck,
    glow: 'group-hover:shadow-indigo-500/20',
    badge: 'bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border-indigo-500/35',
    iconColor: 'text-indigo-600 dark:text-indigo-300',
  },
  {
    code: 'G2',
    title: 'Instant Revocation',
    desc: 'Revoking access sets revoked_at immediately, killing direct IDs, download URLs, and share tokens in one click.',
    icon: ZapOff,
    glow: 'group-hover:shadow-rose-500/20',
    badge: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35',
    iconColor: 'text-rose-600 dark:text-rose-300',
  },
  {
    code: 'G3',
    title: 'Server-Enforced Levels',
    desc: 'VIEW-only recipients stream safely inline and receive 403 Forbidden on /download with zero self-escalation.',
    icon: EyeOff,
    glow: 'group-hover:shadow-cyan-500/20',
    badge: 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border-cyan-500/35',
    iconColor: 'text-cyan-700 dark:text-cyan-300',
  },
  {
    code: 'G4',
    title: 'Owner Sovereignty',
    desc: 'Only the document owner or an admin can grant, upgrade, revoke shares, purge bytes, or inspect doc audit.',
    icon: FileKey2,
    glow: 'group-hover:shadow-violet-500/20',
    badge: 'bg-violet-500/15 text-violet-800 dark:text-violet-200 border-violet-500/35',
    iconColor: 'text-violet-700 dark:text-violet-300',
  },
  {
    code: 'G5',
    title: 'Tamper-Evident Ledger',
    desc: 'Every upload, share, view, download, and denial is SHA-256 chained and guarded by database triggers.',
    icon: CheckCircle2,
    glow: 'group-hover:shadow-emerald-500/20',
    badge: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35',
    iconColor: 'text-emerald-700 dark:text-emerald-300',
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Upload Privately',
    desc: 'Files are magic-byte sniffed and stored inside database blobs—never exposed in a static directory.',
    icon: Upload,
  },
  {
    step: '02',
    title: 'Grant Exact Access',
    desc: 'Assign VIEW or DOWNLOAD per colleague and upgrade or downgrade permissions at any time.',
    icon: Lock,
  },
  {
    step: '03',
    title: 'Revoke & Prove It',
    desc: 'One click severs every link immediately while the hash-chained ledger proves who accessed what.',
    icon: ShieldCheck,
  },
];

const CHAIN_DEMO = [
  { seq: 101, action: 'upload', actor: 'alice@corp', prev: '000000', hash: '9f4a21c8', badge: 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border-cyan-500/35' },
  { seq: 102, action: 'share', actor: 'bob (VIEW)', prev: '9f4a21', hash: '3e8b77d2', badge: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35' },
  { seq: 103, action: 'view', actor: 'bob@corp', prev: '3e8b77', hash: '71c0e4a9', badge: 'bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border-indigo-500/35' },
  { seq: 104, action: 'revoke', actor: 'alice@corp', prev: '71c0e4', hash: 'd9bfb183', badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/35' },
  { seq: 105, action: 'access_denied', actor: 'bob (404)', prev: 'd9bfb1', hash: '5ac3e544', badge: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35' },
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
  const reducedMotion = useReducedMotion();
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [activeBlockIdx, setActiveBlockIdx] = useState(0);
  const [simulateTamper, setSimulateTamper] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 14);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setActiveBlockIdx((i) => (i + 1) % CHAIN_DEMO.length);
    }, 1500);
    return () => window.clearInterval(id);
  }, [reducedMotion]);

  function openAuth(nextMode: 'login' | 'signup') {
    setMode(nextMode);
    setError(null);
    setMobileMenuOpen(false);
    setAuthModalOpen(true);
  }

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
      setAuthModalOpen(false);
      onAuthenticated(res.user);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Authentication failed';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  const navLinks = [
    { href: '#guarantees', label: 'Guarantees' },
    { href: '#how-it-works', label: 'How it works' },
    { href: '#audit-chain', label: 'Audit Chain' },
    { href: '#preview', label: 'Preview' },
  ];

  return (
    <div className="min-h-[100dvh] flex flex-col tv-mesh-bg text-[var(--text-primary)] relative overflow-x-clip">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 tv-noise-overlay z-0" />
      <a href="#hero-main" className="skip-link">
        Skip to main content
      </a>

      {/* Sticky Translucent Navbar */}
      <header
        className={`sticky top-0 z-40 transition-all duration-200 ${
          scrolled
            ? 'bg-[var(--surface-1)] backdrop-blur-xl border-b border-[var(--border-subtle)] shadow-lg'
            : 'bg-transparent border-b border-transparent'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <a href="#hero-main" className="flex items-center gap-2.5 min-w-0 min-h-11">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-500 p-[1.5px] shadow-md shrink-0">
              <div className="w-full h-full rounded-[10.5px] bg-[var(--bg-elevated)] flex items-center justify-center">
                <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-cyan-300" />
              </div>
            </div>
            <span className="font-bold tracking-tight text-base sm:text-lg truncate">TrustVault</span>
            <span className="hidden xl:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border border-indigo-500/30">
              <Sparkles className="w-3 h-3" />
              Zero-Trust
            </span>
          </a>

          <nav aria-label="Landing sections" className="hidden lg:flex items-center gap-1">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="min-h-11 inline-flex items-center px-3.5 rounded-xl text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] transition"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            <button
              type="button"
              onClick={() => openAuth('login')}
              className="hidden sm:inline-flex min-h-11 items-center px-4 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)] text-sm font-medium cursor-pointer transition"
            >
              Sign in
            </button>
            <div className="hidden sm:block p-[1.5px] rounded-xl cta-gradient-border">
              <button
                type="button"
                onClick={() => openAuth('signup')}
                className="min-h-11 inline-flex items-center gap-1.5 px-4 rounded-[10.5px] bg-[#0b0d24] text-white text-sm font-medium cursor-pointer tv-btn-sheen"
              >
                Get started free
              </button>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface-1)] text-[var(--text-primary)] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main id="hero-main" className="relative z-10 flex-1">
        {/* HERO SECTION */}
        <section className="relative min-h-[calc(100dvh-4rem)] flex items-center py-10 sm:py-16 lg:py-20 overflow-hidden vault-grid-bg">
          {/* Aurora blobs + particle canvas */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="aurora-blob absolute -top-28 -left-24 w-96 h-96 rounded-full bg-indigo-600/25 blur-[110px]" />
            <div className="aurora-blob absolute top-1/4 right-1/4 w-80 h-80 rounded-full bg-violet-600/20 blur-[110px]" />
            <div className="aurora-blob absolute bottom-0 right-0 w-96 h-96 rounded-full bg-cyan-500/20 blur-[110px]" />
            <div className="aurora-blob absolute bottom-10 left-1/3 w-72 h-72 rounded-full bg-pink-500/12 blur-[110px]" />
            <Suspense fallback={null}>
              <HeroCanvas theme={theme} />
            </Suspense>
          </div>

          <div className="relative max-w-7xl w-full mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35 }}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-indigo-500/35 bg-[var(--surface-1)] backdrop-blur-md text-xs font-medium text-indigo-800 dark:text-indigo-200 shadow-sm"
              >
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
                <span>Server-Enforced Confidentiality &amp; SHA-256 Audit</span>
              </motion.div>

              <h1
                className="font-extrabold tracking-tight leading-[1.06]"
                style={{ fontSize: 'var(--text-hero)' }}
              >
                {HERO_WORDS_LEAD.map((word, idx) => (
                  <motion.span
                    key={word}
                    initial={reducedMotion ? false : { opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, delay: 0.06 * idx }}
                    className="inline-block mr-[0.26em]"
                  >
                    {word}
                  </motion.span>
                ))}
                <span className="hero-gradient-text inline-block">
                  {HERO_WORDS_ACCENT.map((word, idx) => (
                    <motion.span
                      key={word}
                      initial={reducedMotion ? false : { opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.38, delay: 0.18 + 0.07 * idx }}
                      className="inline-block mr-[0.26em] last:mr-0"
                    >
                      {word}
                    </motion.span>
                  ))}
                </span>
              </h1>

              <motion.p
                initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.32 }}
                className="text-base sm:text-lg text-[var(--text-secondary)] max-w-xl leading-relaxed"
              >
                Upload sensitive documents privately by default, enforce{' '}
                <span className="font-semibold text-[var(--text-primary)]">VIEW</span> vs{' '}
                <span className="font-semibold text-[var(--text-primary)]">DOWNLOAD</span> on every
                server byte stream, and sever revoked links with cryptographic proof.
              </motion.p>

              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.42 }}
                className="flex flex-wrap items-center gap-3 pt-1"
              >
                <div className="p-[2px] rounded-2xl cta-gradient-border">
                  <button
                    type="button"
                    onClick={() => openAuth('signup')}
                    className="min-h-12 inline-flex items-center justify-center gap-2 px-6 py-3 rounded-[14px] bg-[#090b1e] hover:bg-[#0f1333] text-white text-sm sm:text-base font-semibold cursor-pointer tv-btn-sheen"
                  >
                    Get started free
                    <ArrowRight className="w-4 h-4 text-cyan-300" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => openAuth('login')}
                  className="min-h-12 inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl vault-glass hover:border-indigo-500/45 text-sm sm:text-base font-semibold cursor-pointer transition tv-btn-sheen"
                >
                  <LogIn className="w-4 h-4 text-indigo-600 dark:text-cyan-300" />
                  Sign in
                </button>
              </motion.div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--text-muted)] pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  Private by default
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-cyan-500" />
                  No static file URLs
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-violet-500" />
                  404 isolation for strangers
                </span>
              </div>
            </div>

            {/* Hero 3D Interactive Vault Visual */}
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, scale: 0.96, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.22 }}
              className="lg:col-span-6"
            >
              <Suspense
                fallback={
                  <div className="h-80 rounded-3xl vault-glass animate-pulse" aria-hidden="true" />
                }
              >
                <VaultHeroIllustration />
              </Suspense>
            </motion.div>
          </div>
        </section>

        {/* TRUST / STAT STRIP */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 -mt-4 pb-12">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {TRUST_STATS.map((item, idx) => (
              <motion.div
                key={item.label}
                initial={reducedMotion ? false : { opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.35, delay: idx * 0.06 }}
                className="p-4 sm:p-5 rounded-2xl vault-glass text-center sm:text-left"
              >
                <div className={`text-2xl sm:text-3xl font-extrabold font-mono tracking-tight ${item.accent}`}>
                  {item.metric}
                </div>
                <div className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">{item.label}</div>
              </motion.div>
            ))}
          </div>
        </section>

        {/* FIVE GUARANTEES (G1-G5) */}
        <section id="guarantees" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            className="max-w-2xl space-y-2"
          >
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-cyan-300">
              Verified Architecture
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight">
              Five server-enforced guarantees
            </h2>
            <p className="text-sm sm:text-base text-[var(--text-secondary)]">
              Security is never a client-side toggle. Every route, blob stream, and audit row enforces
              G1–G5 inside the server and database.
            </p>
          </motion.div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {GUARANTEES.map((g, idx) => {
              const Icon = g.icon;
              return (
                <motion.article
                  key={g.code}
                  initial={reducedMotion ? false : { opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.35, delay: idx * 0.06 }}
                  whileHover={reducedMotion ? undefined : { y: -4 }}
                  className={`group p-5 sm:p-6 rounded-3xl vault-glass vault-card-lift space-y-3 ${g.glow} ${
                    idx === 4 ? 'sm:col-span-2 lg:col-span-1' : ''
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <motion.div
                      whileHover={reducedMotion ? undefined : { rotate: [0, -8, 8, 0] }}
                      transition={{ duration: 0.45 }}
                      className={`w-11 h-11 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-subtle)] flex items-center justify-center ${g.iconColor}`}
                    >
                      <Icon className="w-5 h-5" />
                    </motion.div>
                    <span className={`font-mono text-xs font-bold px-2.5 py-0.5 rounded-full border ${g.badge}`}>
                      {g.code}
                    </span>
                  </div>
                  <h3 className="text-base sm:text-lg font-semibold">{g.title}</h3>
                  <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">{g.desc}</p>
                </motion.article>
              );
            })}
          </div>
        </section>

        {/* 3-STEP HOW IT WORKS WITH CONNECTING LINE */}
        <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            className="text-center max-w-2xl mx-auto space-y-2"
          >
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-violet-700 dark:text-violet-300">
              Workflow
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight">
              Three steps from upload to proof
            </h2>
          </motion.div>

          <div className="relative">
            {/* Animated connecting line (desktop) */}
            <div
              aria-hidden="true"
              className="hidden lg:block absolute top-11 left-[16%] right-[16%] h-0.5 bg-[var(--border-subtle)] overflow-hidden"
            >
              <motion.div
                initial={reducedMotion ? false : { scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ duration: 0.9, ease: 'easeOut' }}
                className="h-full w-full origin-left bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-400"
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 relative z-10">
              {HOW_IT_WORKS.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <motion.div
                    key={item.step}
                    initial={reducedMotion ? false : { opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ duration: 0.35, delay: idx * 0.1 }}
                    className="p-6 rounded-3xl vault-glass space-y-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white flex items-center justify-center shadow-lg">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="font-mono text-xs font-bold text-indigo-700 dark:text-cyan-300">
                        STEP {item.step}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold">{item.title}</h3>
                    <p className="text-sm text-[var(--text-muted)] leading-relaxed">{item.desc}</p>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </section>

        {/* LIVE AUDIT CHAIN VISUAL */}
        <section id="audit-chain" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            className="rounded-3xl vault-glass p-5 sm:p-8 space-y-6"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Cryptographic Integrity
                </span>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  Live SHA-256 Hash-Chained Audit Ledger
                </h2>
                <p className="text-sm text-[var(--text-secondary)] max-w-2xl">
                  Every event links to the previous entry&apos;s SHA-256 digest. If any row were altered,
                  the verification chain immediately pinpoints the exact broken sequence number.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSimulateTamper((t) => !t)}
                  className={`min-h-11 inline-flex items-center gap-2 px-4 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                    simulateTamper
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35'
                      : 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35'
                  }`}
                >
                  {simulateTamper ? (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      Restore Verified Chain
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="w-4 h-4" />
                      Simulate Tamper
                    </>
                  )}
                </button>
              </div>
            </div>

            <div
              className={`rounded-2xl border p-4 transition-colors ${
                simulateTamper
                  ? 'bg-rose-500/10 border-rose-500/40'
                  : 'bg-emerald-500/10 border-emerald-500/35'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium mb-4">
                <span
                  className={`inline-flex items-center gap-2 ${
                    simulateTamper
                      ? 'text-rose-800 dark:text-rose-200'
                      : 'text-emerald-800 dark:text-emerald-200'
                  }`}
                >
                  {simulateTamper ? (
                    <>
                      <ShieldAlert className="w-4 h-4" />
                      Chain broken at #103 — prev_hash mismatch detected
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      Chain verified • 5 sequential SHA-256 blocks intact
                    </>
                  )}
                </span>
                <span className="font-mono text-[var(--text-muted)]">APPEND-ONLY + DB TRIGGERS</span>
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-label="Interactive audit hash-chain preview"
                className="flex items-stretch gap-2 overflow-x-auto pb-2"
              >
                {CHAIN_DEMO.map((block, i) => {
                  const isActive = i === activeBlockIdx;
                  const isBroken = simulateTamper && i >= 2;
                  return (
                    <div key={block.seq} className="flex items-center gap-2 shrink-0">
                      <div
                        className={`min-w-[168px] p-3.5 rounded-2xl border font-mono text-xs transition-all ${
                          isBroken
                            ? 'bg-rose-500/15 border-rose-500/50 text-rose-900 dark:text-rose-100'
                            : isActive
                              ? 'bg-[var(--bg-elevated)] border-cyan-400 shadow-lg ring-2 ring-cyan-400/25'
                              : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold">#{block.seq}</span>
                          <span className={`font-sans text-[11px] font-semibold px-2 py-0.5 rounded-full border ${block.badge}`}>
                            {block.action}
                          </span>
                        </div>
                        <div className="text-[11px] font-sans text-[var(--text-secondary)] mt-1.5 truncate">
                          {block.actor}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] mt-1">
                          prev: {isBroken && i === 2 ? 'TAMPER' : `${block.prev}…`}
                        </div>
                        <div className="text-[11px] font-semibold mt-0.5">
                          hash: {block.hash}…
                        </div>
                      </div>

                      {i < CHAIN_DEMO.length - 1 && (
                        <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                          <span
                            className={`w-3 h-0.5 rounded-full ${
                              simulateTamper && i >= 1 ? 'bg-rose-500/70' : 'bg-emerald-500/60'
                            }`}
                          />
                          <span
                            className={`p-1 rounded-full border ${
                              simulateTamper && i === 1
                                ? 'bg-rose-500/20 border-rose-500 text-rose-500'
                                : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-500'
                            }`}
                          >
                            {simulateTamper && i === 1 ? (
                              <Unlink className="w-3 h-3" />
                            ) : (
                              <Link2 className="w-3 h-3" />
                            )}
                          </span>
                          <span
                            className={`w-3 h-0.5 rounded-full ${
                              simulateTamper && i >= 1 ? 'bg-rose-500/70' : 'bg-emerald-500/60'
                            }`}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        </section>

        {/* MOCK DASHBOARD BROWSER-FRAME PREVIEW */}
        <section id="preview" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-6">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
              Inside The Vault
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight">
              Built for speed, clarity, and instant control
            </h2>
          </div>

          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            className="rounded-3xl vault-glass overflow-hidden border border-[var(--border-strong)] shadow-2xl"
          >
            {/* Browser Chrome */}
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--surface-2)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span className="w-3 h-3 rounded-full bg-rose-400/80" />
                <span className="w-3 h-3 rounded-full bg-amber-400/80" />
                <span className="w-3 h-3 rounded-full bg-emerald-400/80" />
              </div>
              <div className="px-3 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-muted)] truncate">
                https://trustvault.local/owned
              </div>
              <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300 hidden sm:inline">
                HTTPS • SameSite=Lax
              </span>
            </div>

            {/* Mock UI Body */}
            <div className="p-4 sm:p-6 grid md:grid-cols-12 gap-4 bg-[#080a1a]/95 text-slate-100">
              <div className="hidden md:flex md:col-span-3 flex-col gap-2 p-3 rounded-2xl bg-[#0e1130] border border-indigo-400/15">
                <div className="px-3 py-2 rounded-xl bg-indigo-500/20 border border-indigo-400/35 text-xs font-semibold text-white">
                  My Documents
                </div>
                <div className="px-3 py-2 rounded-xl text-xs text-slate-400">Shared With Me</div>
                <div className="px-3 py-2 rounded-xl text-xs text-slate-400">Audit Trail</div>
              </div>
              <div className="md:col-span-9 space-y-3">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-xl bg-[#0e1130] border border-indigo-400/15">
                    <div className="text-[11px] text-slate-400">Owned</div>
                    <div className="text-lg font-bold text-indigo-300">12</div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#0e1130] border border-indigo-400/15">
                    <div className="text-[11px] text-slate-400">Active Grants</div>
                    <div className="text-lg font-bold text-cyan-300">4</div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#0e1130] border border-indigo-400/15">
                    <div className="text-[11px] text-slate-400">Chain Status</div>
                    <div className="text-lg font-bold text-emerald-300">Intact</div>
                  </div>
                </div>

                {[
                  { name: 'Series-B-Cap-Table.pdf', type: 'PDF', badge: 'VIEW ONLY', badgeCls: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35' },
                  { name: 'Q4-Security-Audit.docx', type: 'DOCX', badge: 'DOWNLOAD', badgeCls: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35' },
                  { name: 'Board-Strategy-2027.txt', type: 'TXT', badge: 'PRIVATE', badgeCls: 'bg-slate-500/20 text-slate-300 border-slate-400/30' },
                ].map((row) => (
                  <div
                    key={row.name}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#0e1130] border border-indigo-400/15"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-[10px] font-bold px-2 py-1 rounded-lg bg-indigo-500/20 text-indigo-200">
                        {row.type}
                      </span>
                      <FileText className="w-4 h-4 text-cyan-300 shrink-0" />
                      <span className="text-xs font-medium truncate">{row.name}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full border ${row.badgeCls}`}>
                        {row.badge}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-white/10 text-[11px] font-medium">Open</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </section>

        {/* FINAL CTA BAND */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="relative rounded-3xl vault-glass p-7 sm:p-12 overflow-hidden text-center space-y-5 border border-[var(--border-strong)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-48 rounded-full bg-indigo-500/25 blur-[90px]"
            />
            <h2 className="relative text-2xl sm:text-4xl font-bold tracking-tight">
              Ready to share without losing control?
            </h2>
            <p className="relative text-sm sm:text-base text-[var(--text-secondary)] max-w-xl mx-auto">
              Create your private vault in seconds. Enforce VIEW or DOWNLOAD per person and revoke
              any link instantaneously.
            </p>
            <div className="relative flex flex-wrap items-center justify-center gap-3 pt-2">
              <div className="p-[2px] rounded-2xl cta-gradient-border">
                <button
                  type="button"
                  onClick={() => openAuth('signup')}
                  className="min-h-12 inline-flex items-center gap-2 px-6 py-3 rounded-[14px] bg-[#090b1e] text-white text-sm font-semibold cursor-pointer tv-btn-sheen"
                >
                  <Play className="w-4 h-4 text-cyan-300" />
                  Get started free
                </button>
              </div>
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="min-h-12 inline-flex items-center gap-2 px-6 py-3 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)] text-sm font-semibold cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                Sign in to existing vault
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* POLISHED FOOTER */}
      <footer className="relative z-10 border-t border-[var(--border-subtle)] bg-[var(--surface-1)] backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-cyan-400" />
            <span className="font-semibold text-[var(--text-primary)]">TrustVault</span>
            <span>— Enforced Server-Side Confidentiality</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <a href="#guarantees" className="hover:text-[var(--text-primary)] py-2">Guarantees</a>
            <a href="#how-it-works" className="hover:text-[var(--text-primary)] py-2">Workflow</a>
            <a href="#audit-chain" className="hover:text-[var(--text-primary)] py-2">Audit Ledger</a>
            <button
              type="button"
              onClick={() => openAuth('login')}
              className="hover:text-[var(--text-primary)] py-2 cursor-pointer"
            >
              Sign in
            </button>
          </div>
        </div>
      </footer>

      {/* MOBILE ANIMATED NAVIGATION SHEET */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <FocusDialog
            onClose={() => setMobileMenuOpen(false)}
            labelledBy="mobile-nav-title"
            maxWidthClass="max-w-md"
          >
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 id="mobile-nav-title" className="text-base font-semibold">
                  TrustVault Navigation
                </h2>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl hover:bg-[var(--surface-2)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex flex-col gap-1.5">
                {navLinks.map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="min-h-11 px-4 rounded-xl flex items-center text-sm font-medium bg-[var(--surface-2)] hover:bg-[var(--bg-elevated)]"
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => openAuth('login')}
                  className="min-h-11 rounded-xl border border-[var(--border-strong)] text-sm font-medium cursor-pointer"
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => openAuth('signup')}
                  className="min-h-11 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 text-white text-sm font-medium cursor-pointer"
                >
                  Get started
                </button>
              </div>
            </div>
          </FocusDialog>
        )}
      </AnimatePresence>

      {/* GLASS-MORPHISM SIGN IN / SIGN UP MODAL */}
      <AnimatePresence>
        {authModalOpen && (
          <FocusDialog
            onClose={() => setAuthModalOpen(false)}
            labelledBy="auth-dialog-title"
            maxWidthClass="max-w-md"
          >
            <div className="p-5 sm:p-7 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-500 flex items-center justify-center text-white shrink-0">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 id="auth-dialog-title" className="text-base font-semibold truncate">
                      {mode === 'login' ? 'Sign in to TrustVault' : 'Create your private vault'}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      HttpOnly cookies • Server-enforced sessions
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(false)}
                  aria-label="Close authentication modal"
                  className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)]"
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
                    <label
                      className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
                      htmlFor="auth-name"
                    >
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
                  <label
                    className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
                    htmlFor="auth-email"
                  >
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
                  <label
                    className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
                    htmlFor="auth-password"
                  >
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
                        Strength:{' '}
                        <span className="font-medium text-[var(--text-secondary)]">
                          {strength.label}
                        </span>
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
                    className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200 font-medium"
                  >
                    {error}
                  </div>
                )}

                <div className="p-[1.5px] rounded-xl cta-gradient-border overflow-hidden shadow-lg">
                  <motion.button
                    whileTap={{ scale: 0.99 }}
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-11 flex items-center justify-center gap-2 py-2.5 px-4 rounded-[10.5px] bg-[#090b1e] hover:bg-[#101436] text-white text-sm font-medium transition disabled:opacity-60 cursor-pointer tv-btn-sheen"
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
            </div>
          </FocusDialog>
        )}
      </AnimatePresence>
    </div>
  );
}
export default AuthScreen;
