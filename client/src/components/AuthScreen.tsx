import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  FileKey2,
  FileText,
  GraduationCap,
  Landmark,
  Link2,
  Lock,
  LogIn,
  Menu,
  Play,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Unlink,
  UserPlus,
  X,
  ZapOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api';
import { COPY, toPlainErrorMessage } from '../copy';
import type { User } from '../types';
import { FocusDialog } from './FocusDialog';
import {
  StepChooseIllustration,
  StepTakeBackIllustration,
  StepUploadIllustration,
} from './Illustrations';
import { ThemeToggle } from './ThemeToggle';
import { OtpVerifyForm } from './OtpVerifyForm';

const HeroCanvas = lazy(() => import('./HeroCanvas'));
const VaultHeroIllustration = lazy(() => import('./VaultHeroIllustration'));

interface AuthScreenProps {
  onAuthenticated: (user: User) => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

const SERVICE_STYLES = [
  {
    icon: ShieldCheck,
    glow: 'group-hover:shadow-indigo-500/20',
    badge: 'bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border-indigo-500/35',
    iconColor: 'text-indigo-600 dark:text-indigo-300',
  },
  {
    icon: ZapOff,
    glow: 'group-hover:shadow-rose-500/20',
    badge: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35',
    iconColor: 'text-rose-600 dark:text-rose-300',
  },
  {
    icon: EyeOff,
    glow: 'group-hover:shadow-cyan-500/20',
    badge: 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border-cyan-500/35',
    iconColor: 'text-cyan-700 dark:text-cyan-300',
  },
  {
    icon: FileKey2,
    glow: 'group-hover:shadow-violet-500/20',
    badge: 'bg-violet-500/15 text-violet-800 dark:text-violet-200 border-violet-500/35',
    iconColor: 'text-violet-700 dark:text-violet-300',
  },
  {
    icon: CheckCircle2,
    glow: 'group-hover:shadow-emerald-500/20',
    badge: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35',
    iconColor: 'text-emerald-700 dark:text-emerald-300',
  },
];

const AUDIENCE_ICONS = [Briefcase, Scale, Landmark, GraduationCap];

const CHAIN_DEMO = [
  {
    seq: 101,
    action: COPY.auditActions.upload,
    who: 'Alice uploaded',
    what: 'Budget.pdf',
    when: 'Today, 3:10 PM',
    prev: '000000',
    entry: '9f4a21c8',
    badge: 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border-cyan-500/35',
  },
  {
    seq: 102,
    action: COPY.auditActions.share,
    who: 'Alice shared',
    what: 'Bob (Can view only)',
    when: 'Today, 3:12 PM',
    prev: '9f4a21',
    entry: '3e8b77d2',
    badge: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35',
  },
  {
    seq: 103,
    action: COPY.auditActions.view,
    who: 'Bob viewed',
    what: 'Budget.pdf',
    when: 'Today, 3:18 PM',
    prev: '3e8b77',
    entry: '71c0e4a9',
    badge: 'bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border-indigo-500/35',
  },
  {
    seq: 104,
    action: COPY.auditActions.revoke,
    who: 'Alice removed',
    what: "Bob's access",
    when: 'Today, 3:40 PM',
    prev: '71c0e4',
    entry: 'd9bfb183',
    badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/35',
  },
  {
    seq: 105,
    action: COPY.auditActions.access_denied,
    who: 'Blocked Bob',
    what: 'Old link stopped',
    when: 'Today, 3:42 PM',
    prev: 'd9bfb1',
    entry: '5ac3e544',
    badge: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35',
  },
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
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string | null>(null);

  const [activeBlockIdx, setActiveBlockIdx] = useState(0);
  const [simulateTamper, setSimulateTamper] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const videoRef = useRef<HTMLVideoElement>(null);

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

  // Pause hero video when tab is hidden or reduced motion is requested
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const sync = () => {
      if (reducedMotion || document.visibilityState === 'hidden') {
        v.pause();
      } else {
        v.play().catch(() => {});
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [reducedMotion]);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setPendingVerifyEmail(null);
  }, []);
  const closeMobileMenu = useCallback(() => setMobileMenuOpen(false), []);

  function openAuth(nextMode: 'login' | 'signup') {
    setMode(nextMode);
    setPendingVerifyEmail(null);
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
      setError('Please enter a valid email address.');
      return;
    }
    if (passwordTooShort) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await api.login({ email, password });
        toast.success(`Welcome back, ${res.user.name}`);
        setPendingVerifyEmail(null);
        setAuthModalOpen(false);
        onAuthenticated(res.user);
      } else {
        const res = await api.signup({ email, name, password });
        if (res.requiresVerification) {
          const targetEmail = res.email ?? email.trim().toLowerCase();
          setPendingVerifyEmail(targetEmail);
          toast.info(COPY.otp.title);
          return;
        }
        if (res.user) {
          toast.success('Your account is ready');
          setPendingVerifyEmail(null);
          setAuthModalOpen(false);
          onAuthenticated(res.user);
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && err.data?.requiresVerification) {
        const targetEmail =
          typeof err.data.email === 'string' ? err.data.email : email.trim().toLowerCase();
        setError(null);
        setPendingVerifyEmail(targetEmail);
        toast.info(COPY.otp.title);
        return;
      }
      const msg =
        err instanceof ApiError
          ? toPlainErrorMessage(err.message, err.status)
          : COPY.errors.generic;
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  const navLinks = [
    { href: '#services', label: 'Our 5 services' },
    { href: '#how-it-works', label: 'How it works' },
    { href: '#who-for', label: 'Who it is for' },
    { href: '#activity-history', label: 'Activity history' },
    { href: '#faq', label: 'Questions' },
  ];

  const stepIllustrations = [
    StepUploadIllustration,
    StepChooseIllustration,
    StepTakeBackIllustration,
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
            <span className="font-bold tracking-tight text-base sm:text-lg truncate">
              {COPY.brand.name}
            </span>
            <span className="hidden xl:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border border-indigo-500/30">
              <Sparkles className="w-3 h-3" />
              {COPY.brand.badge}
            </span>
          </a>

          <nav aria-label="Page sections" className="hidden lg:flex items-center gap-1">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="min-h-11 inline-flex items-center px-3 rounded-xl text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] transition"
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
              {COPY.nav.signIn}
            </button>
            <div className="hidden sm:block p-[1.5px] rounded-xl cta-gradient-border">
              <button
                type="button"
                onClick={() => openAuth('signup')}
                className="min-h-11 inline-flex items-center gap-1.5 px-4 rounded-[10.5px] bg-[#0b0d24] text-white text-sm font-medium cursor-pointer tv-btn-sheen"
              >
                {COPY.nav.getStarted}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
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
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            {/* Self-hosted hero video in dark mode with static poster & reduced-motion fallback */}
            {theme === 'dark' && !reducedMotion ? (
              <video
                ref={videoRef}
                src="/hero-bg.webm"
                poster="/hero-poster.svg"
                muted
                loop
                playsInline
                autoPlay
                className="hidden dark:block absolute inset-0 w-full h-full object-cover opacity-55"
              />
            ) : (
              theme === 'dark' && (
                <img
                  src="/hero-poster.svg"
                  alt=""
                  className="hidden dark:block absolute inset-0 w-full h-full object-cover opacity-55"
                />
              )
            )}
            <div className="aurora-blob absolute -top-28 -left-24 w-96 h-96 rounded-full bg-indigo-600/25 blur-[110px]" />
            <div className="aurora-blob absolute top-1/4 right-1/4 w-80 h-80 rounded-full bg-violet-600/20 blur-[110px]" />
            <div className="aurora-blob absolute bottom-0 right-0 w-96 h-96 rounded-full bg-cyan-500/20 blur-[110px]" />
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
                <span>{COPY.landing.pill}</span>
              </motion.div>

              <h1
                className="font-extrabold tracking-tight leading-[1.06]"
                style={{ fontSize: 'var(--text-hero)' }}
              >
                {COPY.landing.heroWordsLead.map((word, idx) => (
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
                  {COPY.landing.heroWordsAccent.map((word, idx) => (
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
                {COPY.landing.heroSubheading}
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
                    {COPY.nav.getStarted}
                    <ArrowRight className="w-4 h-4 text-cyan-300" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => openAuth('login')}
                  className="min-h-12 inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl vault-glass hover:border-indigo-500/45 text-sm sm:text-base font-semibold cursor-pointer transition tv-btn-sheen"
                >
                  <LogIn className="w-4 h-4 text-indigo-600 dark:text-cyan-300" />
                  {COPY.nav.signIn}
                </button>
              </motion.div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--text-muted)] pt-1">
                {COPY.landing.heroChecks.map((check) => (
                  <span key={check} className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    {check}
                  </span>
                ))}
              </div>
            </div>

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

        {/* TRUST STRIP */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 -mt-4 pb-12">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {COPY.landing.stats.map((item, idx) => {
              const toneCls =
                item.tone === 'rose'
                  ? 'text-rose-600 dark:text-rose-300'
                  : item.tone === 'cyan'
                    ? 'text-cyan-700 dark:text-cyan-300'
                    : item.tone === 'emerald'
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-violet-700 dark:text-violet-300';
              return (
                <motion.div
                  key={item.label}
                  initial={reducedMotion ? false : { opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.35, delay: idx * 0.06 }}
                  className="p-4 sm:p-5 rounded-2xl vault-glass"
                >
                  <div className={`text-xl sm:text-2xl font-extrabold tracking-tight ${toneCls}`}>
                    {item.metric}
                  </div>
                  <div className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1 leading-relaxed">
                    {item.label}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* OUR 5 SERVICES */}
        <section id="services" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            className="max-w-2xl space-y-2"
          >
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-cyan-300">
              Built-in Protection
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight">
              {COPY.landing.servicesHeading}
            </h2>
            <p className="text-sm sm:text-base text-[var(--text-secondary)]">
              {COPY.landing.servicesSubheading}
            </p>
          </motion.div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {COPY.landing.services.map((g, idx) => {
              const style = SERVICE_STYLES[idx]!;
              const Icon = style.icon;
              return (
                <motion.article
                  key={g.code}
                  initial={reducedMotion ? false : { opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.35, delay: idx * 0.06 }}
                  whileHover={reducedMotion ? undefined : { y: -4 }}
                  className={`group p-5 sm:p-6 rounded-3xl vault-glass vault-card-lift space-y-3 ${style.glow} ${
                    idx === 4 ? 'sm:col-span-2 lg:col-span-1' : ''
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <motion.div
                      whileHover={reducedMotion ? undefined : { rotate: [0, -8, 8, 0] }}
                      transition={{ duration: 0.45 }}
                      className={`w-11 h-11 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-subtle)] flex items-center justify-center ${style.iconColor}`}
                    >
                      <Icon className="w-5 h-5" />
                    </motion.div>
                    <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${style.badge}`}>
                      {g.code}
                    </span>
                  </div>
                  <h3 className="text-base sm:text-lg font-semibold">{g.title}</h3>
                  <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                    {g.desc}
                  </p>
                </motion.article>
              );
            })}
          </div>
        </section>

        {/* 3-STEP HOW IT WORKS WITH ILLUSTRATIONS */}
        <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            className="text-center max-w-2xl mx-auto space-y-2"
          >
            <span className="text-xs font-semibold uppercase tracking-wider text-violet-700 dark:text-violet-300">
              Simple Workflow
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight">
              {COPY.landing.howItWorksHeading}
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              {COPY.landing.howItWorksSubheading}
            </p>
          </motion.div>

          <div className="relative">
            <div
              aria-hidden="true"
              className="hidden lg:block absolute top-14 left-[16%] right-[16%] h-0.5 bg-[var(--border-subtle)] overflow-hidden"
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
              {COPY.landing.howItWorksSteps.map((item, idx) => {
                const Illustration = stepIllustrations[idx]!;
                return (
                  <motion.div
                    key={item.step}
                    initial={reducedMotion ? false : { opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ duration: 0.35, delay: idx * 0.1 }}
                    className="p-6 rounded-3xl vault-glass space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-800 dark:text-cyan-300 border border-indigo-500/30">
                        {item.step}
                      </span>
                      <Illustration />
                    </div>
                    <h3 className="text-lg font-semibold">{item.title}</h3>
                    <p className="text-sm text-[var(--text-muted)] leading-relaxed">{item.desc}</p>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </section>

        {/* WHO IS IT FOR */}
        <section id="who-for" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8">
          <div className="max-w-2xl space-y-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
              Real-World Uses
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight">
              {COPY.landing.whoIsItForHeading}
            </h2>
            <p className="text-sm sm:text-base text-[var(--text-secondary)]">
              {COPY.landing.whoIsItForSubheading}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {COPY.landing.audiences.map((aud, idx) => {
              const Icon = AUDIENCE_ICONS[idx]!;
              return (
                <motion.div
                  key={aud.role}
                  initial={reducedMotion ? false : { opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.3, delay: idx * 0.06 }}
                  whileHover={reducedMotion ? undefined : { y: -3 }}
                  className="p-5 rounded-3xl vault-glass vault-card-lift space-y-3"
                >
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500/20 to-cyan-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-600 dark:text-cyan-300">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="text-xs font-semibold text-indigo-700 dark:text-cyan-300">
                    {aud.role}
                  </div>
                  <h3 className="text-base font-bold">{aud.title}</h3>
                  <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                    {aud.desc}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* ACTIVITY HISTORY PREVIEW */}
        <section id="activity-history" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            className="rounded-3xl vault-glass p-5 sm:p-8 space-y-6"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Always Accurate
                </span>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  {COPY.landing.activityPreviewTitle}
                </h2>
                <p className="text-sm text-[var(--text-secondary)] max-w-2xl">
                  {COPY.landing.activityPreviewDesc}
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
                      {COPY.landing.restoreChainBtn}
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="w-4 h-4" />
                      {COPY.landing.simulateTamperBtn}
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
                      {COPY.landing.activityPreviewBroken}
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      {COPY.landing.activityPreviewOk}
                    </>
                  )}
                </span>
                <span className="text-[var(--text-muted)]">Protected against edits or deletion</span>
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-label="Interactive activity history chain"
                className="flex items-stretch gap-2 overflow-x-auto pb-2"
              >
                {CHAIN_DEMO.map((block, i) => {
                  const isActive = i === activeBlockIdx;
                  const isBroken = simulateTamper && i >= 2;
                  return (
                    <div key={block.seq} className="flex items-center gap-2 shrink-0">
                      <div
                        className={`min-w-[176px] p-3.5 rounded-2xl border text-xs transition-all ${
                          isBroken
                            ? 'bg-rose-500/15 border-rose-500/50 text-rose-900 dark:text-rose-100'
                            : isActive
                              ? 'bg-[var(--bg-elevated)] border-cyan-400 shadow-lg ring-2 ring-cyan-400/25'
                              : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold">#{block.seq}</span>
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${block.badge}`}>
                            {block.action}
                          </span>
                        </div>
                        <div className="font-semibold text-[var(--text-primary)] mt-2 truncate">
                          {block.who}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] truncate">
                          {block.what}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] mt-1">
                          {isBroken && i === 2 ? 'Record altered here' : block.when}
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

              <details className="mt-3 pt-3 border-t border-[var(--border-subtle)] text-xs">
                <summary className="cursor-pointer font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                  Show technical details
                </summary>
                <div className="mt-2 grid sm:grid-cols-5 gap-2 font-mono text-[11px] text-[var(--text-muted)]">
                  {CHAIN_DEMO.map((b) => (
                    <div key={b.seq} className="p-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                      <div>#{b.seq}</div>
                      <div>prev: {b.prev}…</div>
                      <div>hash: {b.entry}…</div>
                    </div>
                  ))}
                </div>
              </details>
            </div>
          </motion.div>
        </section>

        {/* MOCK DASHBOARD BROWSER PREVIEW */}
        <section id="preview" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-6">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
              Inside Your Vault
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight">
              Clear labels, one-click control
            </h2>
          </div>

          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            className="rounded-3xl vault-glass overflow-hidden border border-[var(--border-strong)] shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--surface-2)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span className="w-3 h-3 rounded-full bg-rose-400/80" />
                <span className="w-3 h-3 rounded-full bg-amber-400/80" />
                <span className="w-3 h-3 rounded-full bg-emerald-400/80" />
              </div>
              <div className="px-3 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] truncate">
                TrustVault — My Files
              </div>
              <span className="text-[11px] text-emerald-700 dark:text-emerald-300 hidden sm:inline">
                Private connection
              </span>
            </div>

            <div className="p-4 sm:p-6 grid md:grid-cols-12 gap-4 bg-[#080a1a]/95 text-slate-100">
              <div className="hidden md:flex md:col-span-3 flex-col gap-2 p-3 rounded-2xl bg-[#0e1130] border border-indigo-400/15">
                <div className="px-3 py-2 rounded-xl bg-indigo-500/20 border border-indigo-400/35 text-xs font-semibold text-white">
                  My Files
                </div>
                <div className="px-3 py-2 rounded-xl text-xs text-slate-400">Shared With Me</div>
                <div className="px-3 py-2 rounded-xl text-xs text-slate-400">Who Can See My Files</div>
                <div className="px-3 py-2 rounded-xl text-xs text-slate-400">Activity History</div>
              </div>
              <div className="md:col-span-9 space-y-3">
                {[
                  { name: 'Series-B-Cap-Table.pdf', type: 'PDF', badge: COPY.permissions.view, badgeCls: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35' },
                  { name: 'Q4-Security-Review.docx', type: 'DOCX', badge: COPY.permissions.download, badgeCls: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35' },
                  { name: 'Board-Strategy-2027.txt', type: 'TXT', badge: COPY.permissions.private, badgeCls: 'bg-slate-500/20 text-slate-300 border-slate-400/30' },
                ].map((row) => (
                  <div
                    key={row.name}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#0e1130] border border-indigo-400/15"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-indigo-500/20 text-indigo-200">
                        {row.type}
                      </span>
                      <FileText className="w-4 h-4 text-cyan-300 shrink-0" />
                      <span className="text-xs font-medium truncate">{row.name}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${row.badgeCls}`}>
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

        {/* FAQ ACCORDION */}
        <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-6">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-center">
            {COPY.landing.faqHeading}
          </h2>
          <div className="space-y-3">
            {COPY.landing.faqs.map((faq, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={faq.q} className="rounded-2xl vault-glass overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="w-full min-h-12 px-5 py-4 flex items-center justify-between gap-3 text-left text-sm sm:text-base font-semibold cursor-pointer hover:bg-[var(--surface-2)]/50 transition"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Collapsed Technical Reviewers Section */}
          <details className="rounded-2xl vault-glass border border-[var(--border-strong)] p-4 sm:p-5">
            <summary className="min-h-11 flex items-center justify-between gap-2 cursor-pointer text-sm font-semibold text-[var(--text-primary)] list-none">
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-cyan-300" />
                {COPY.technicalReviewers.heading}
              </span>
              <span className="text-xs text-[var(--text-muted)]">Click to expand</span>
            </summary>
            <div className="pt-3 mt-3 border-t border-[var(--border-subtle)] space-y-2">
              <p className="text-xs text-[var(--text-muted)]">{COPY.technicalReviewers.summary}</p>
              <ul className="list-disc pl-5 space-y-1.5 text-xs text-[var(--text-secondary)]">
                {COPY.technicalReviewers.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          </details>
        </section>

        {/* FINAL CTA */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="relative rounded-3xl vault-glass p-7 sm:p-12 overflow-hidden text-center space-y-5 border border-[var(--border-strong)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-48 rounded-full bg-indigo-500/25 blur-[90px]"
            />
            <h2 className="relative text-2xl sm:text-4xl font-bold tracking-tight">
              {COPY.landing.finalCtaTitle}
            </h2>
            <p className="relative text-sm sm:text-base text-[var(--text-secondary)] max-w-xl mx-auto">
              {COPY.landing.finalCtaDesc}
            </p>
            <div className="relative flex flex-wrap items-center justify-center gap-3 pt-2">
              <div className="p-[2px] rounded-2xl cta-gradient-border">
                <button
                  type="button"
                  onClick={() => openAuth('signup')}
                  className="min-h-12 inline-flex items-center gap-2 px-6 py-3 rounded-[14px] bg-[#090b1e] text-white text-sm font-semibold cursor-pointer tv-btn-sheen"
                >
                  <Play className="w-4 h-4 text-cyan-300" />
                  {COPY.nav.getStarted}
                </button>
              </div>
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="min-h-12 inline-flex items-center gap-2 px-6 py-3 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)] text-sm font-semibold cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                Sign in to your account
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* FRIENDLY FOOTER */}
      <footer className="relative z-10 border-t border-[var(--border-subtle)] bg-[var(--surface-1)] backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-cyan-400" />
            <span className="font-semibold text-[var(--text-primary)]">{COPY.brand.name}</span>
            <span>— {COPY.brand.footerTagline}</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <a href="#services" className="hover:text-[var(--text-primary)] py-2">Our 5 services</a>
            <a href="#how-it-works" className="hover:text-[var(--text-primary)] py-2">How it works</a>
            <a href="#faq" className="hover:text-[var(--text-primary)] py-2">Questions</a>
            <button
              type="button"
              onClick={() => openAuth('login')}
              className="hover:text-[var(--text-primary)] py-2 cursor-pointer"
            >
              {COPY.nav.signIn}
            </button>
          </div>
        </div>
      </footer>

      {/* MOBILE NAVIGATION SHEET */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <FocusDialog
            onClose={closeMobileMenu}
            labelledBy="mobile-nav-title"
            maxWidthClass="max-w-md"
          >
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 id="mobile-nav-title" className="text-base font-semibold">
                  {COPY.brand.name} Menu
                </h2>
                <button
                  type="button"
                  onClick={closeMobileMenu}
                  aria-label="Close menu"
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
                    onClick={closeMobileMenu}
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
                  {COPY.nav.signIn}
                </button>
                <button
                  type="button"
                  onClick={() => openAuth('signup')}
                  className="min-h-11 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 text-white text-sm font-medium cursor-pointer"
                >
                  {COPY.nav.getStarted}
                </button>
              </div>
            </div>
          </FocusDialog>
        )}
      </AnimatePresence>

      {/* SIGN IN / CREATE ACCOUNT MODAL */}
      <AnimatePresence>
        {authModalOpen && (
          <FocusDialog
            onClose={closeAuthModal}
            labelledBy="auth-dialog-title"
            maxWidthClass="max-w-md"
          >
            <div className="p-3.5 sm:p-7 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-500 flex items-center justify-center text-white shrink-0">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 id="auth-dialog-title" className="text-base font-semibold truncate">
                      {pendingVerifyEmail
                        ? COPY.otp.title
                        : mode === 'login'
                          ? 'Sign in to TrustVault'
                          : 'Create your private account'}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {COPY.brand.tagline}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeAuthModal}
                  aria-label="Close sign in window"
                  className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {pendingVerifyEmail ? (
                <OtpVerifyForm
                  email={pendingVerifyEmail}
                  onVerified={(user) => {
                    setPendingVerifyEmail(null);
                    setAuthModalOpen(false);
                    onAuthenticated(user);
                  }}
                  onUseDifferentEmail={() => {
                    setPendingVerifyEmail(null);
                    setError(null);
                  }}
                />
              ) : (
                <>

              <div
                role="tablist"
                aria-label="Account sign in or create account"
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
                      Your Name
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
                    Email Address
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
                      Please enter a valid email address.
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
                      placeholder={mode === 'signup' ? 'At least 8 characters' : '••••••••'}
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
                        Password strength:{' '}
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
                      ? 'Checking...'
                      : mode === 'login'
                        ? 'Sign In'
                        : 'Create Account'}
                  </motion.button>
                </div>
              </form>
              </>
              )}
            </div>
          </FocusDialog>
        )}
      </AnimatePresence>
    </div>
  );
}
export default AuthScreen;
