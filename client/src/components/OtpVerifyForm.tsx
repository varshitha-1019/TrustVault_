import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, MailCheck, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api';
import { COPY, toPlainErrorMessage } from '../copy';
import type { User } from '../types';

interface OtpVerifyFormProps {
  email: string;
  initialCooldown?: number;
  onVerified: (user: User) => void;
  onUseDifferentEmail: () => void;
}

const BOX_INDICES = [0, 1, 2, 3, 4, 5] as const;

export function maskEmailAddress(email: string): string {
  const atIdx = email.indexOf('@');
  if (atIdx <= 0) return email;
  const local = email.slice(0, atIdx);
  const domain = email.slice(atIdx);
  return `${local[0]}****${domain}`;
}

export function OtpVerifyForm({
  email,
  initialCooldown = 60,
  onVerified,
  onUseDifferentEmail,
}: OtpVerifyFormProps) {
  const reducedMotion = useReducedMotion();
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(initialCooldown);
  const [error, setError] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const formRef = useRef<HTMLFormElement>(null);

  // Focus first box once on mount without interfering with typing or parent FocusDialog
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (formRef.current && !formRef.current.contains(document.activeElement)) {
        inputRefs.current[0]?.focus();
      }
    }, 30);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  function focusBox(idx: number) {
    const clamped = Math.max(0, Math.min(5, idx));
    inputRefs.current[clamped]?.focus();
    inputRefs.current[clamped]?.select();
  }

  function applyDigitSequence(startIdx: number, raw: string) {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) return;
    setError(null);
    const next = [...digits];
    const begin = cleaned.length >= 6 ? 0 : startIdx;
    let cursor = begin;
    for (let i = 0; i < cleaned.length && cursor < 6; i += 1) {
      next[cursor] = cleaned[i]!;
      cursor += 1;
    }
    setDigits(next);
    focusBox(cursor < 6 ? cursor : 5);
  }

  function handleChange(idx: number, rawValue: string) {
    const cleaned = rawValue.replace(/\D/g, '');
    if (cleaned.length > 1) {
      applyDigitSequence(idx, cleaned);
      return;
    }
    setError(null);
    const next = [...digits];
    next[idx] = cleaned;
    setDigits(next);
    if (cleaned && idx < 5) {
      focusBox(idx + 1);
    }
  }

  function handleKeyDown(idx: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      setError(null);
      if (digits[idx]) {
        e.preventDefault();
        const next = [...digits];
        next[idx] = '';
        setDigits(next);
      } else if (idx > 0) {
        e.preventDefault();
        const next = [...digits];
        next[idx - 1] = '';
        setDigits(next);
        focusBox(idx - 1);
      }
      return;
    }
    if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      focusBox(idx - 1);
    } else if (e.key === 'ArrowRight' && idx < 5) {
      e.preventDefault();
      focusBox(idx + 1);
    }
  }

  function handlePaste(idx: number, e: ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData('text');
    const cleaned = text.replace(/\D/g, '');
    if (!cleaned) return;
    e.preventDefault();
    applyDigitSequence(idx, cleaned);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const code = digits.join('');
    if (code.length !== 6) {
      setError(COPY.otp.incompleteCode);
      const firstEmpty = digits.findIndex((d) => !d);
      focusBox(firstEmpty >= 0 ? firstEmpty : 0);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await api.verifyEmail({ email, code });
      setVerified(true);
      toast.success(`Welcome, ${res.user.name}`);
      if (reducedMotion) {
        onVerified(res.user);
      } else {
        window.setTimeout(() => onVerified(res.user), 650);
      }
    } catch (err) {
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

  async function handleResend() {
    if (cooldown > 0 || resending) return;
    setResending(true);
    setError(null);
    try {
      const res = await api.resendCode({ email });
      setCooldown(res.cooldownSeconds ?? 60);
      setDigits(['', '', '', '', '', '']);
      toast.success(COPY.otp.resentToast);
      focusBox(0);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? toPlainErrorMessage(err.message, err.status)
          : COPY.errors.generic;
      setError(msg);
      toast.error(msg);
    } finally {
      setResending(false);
    }
  }

  if (verified) {
    return (
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="py-6 text-center space-y-3"
      >
        <motion.div
          initial={reducedMotion ? false : { scale: 0.6 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 320, damping: 20 }}
          className="w-16 h-16 mx-auto rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-600 dark:text-emerald-300"
        >
          <CheckCircle2 className="w-8 h-8" />
        </motion.div>
        <h3 className="text-lg font-bold text-[var(--text-primary)]">{COPY.otp.verifiedHeading}</h3>
        <p className="text-xs text-[var(--text-muted)]">{COPY.otp.verifiedSub}</p>
      </motion.div>
    );
  }

  const masked = maskEmailAddress(email);
  const fullCodeReady = digits.every((d) => d.length === 1);

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-subtle)] space-y-1">
        <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-cyan-300">
          <MailCheck className="w-4 h-4 shrink-0" />
          <span>{COPY.otp.title}</span>
        </div>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          {COPY.otp.subtitlePrefix}{' '}
          <span className="font-mono font-semibold text-[var(--text-primary)]">{masked}</span>.{' '}
          {COPY.otp.expiresNote}
        </p>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-[var(--text-secondary)]">
          6-digit verification code
        </legend>
        <div className="flex items-center justify-between gap-1 sm:gap-2">
          {BOX_INDICES.map((idx) => (
            <input
              key={idx}
              ref={(el) => {
                inputRefs.current[idx] = el;
              }}
              id={`otp-digit-${idx + 1}`}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={idx === 0 ? 6 : 1}
              autoComplete={idx === 0 ? 'one-time-code' : 'off'}
              aria-label={`Digit ${idx + 1} of 6`}
              value={digits[idx]}
              onChange={(e) => handleChange(idx, e.target.value)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              onPaste={(e) => handlePaste(idx, e)}
              className="min-h-11 min-w-11 w-11 h-12 sm:w-12 sm:h-13 text-center font-mono text-lg font-bold rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          ))}
        </div>
      </fieldset>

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
          <MailCheck className="w-4 h-4 text-cyan-400" />
          {submitting
            ? COPY.otp.verifyingButton
            : fullCodeReady
              ? COPY.otp.verifyButton
              : COPY.otp.verifyButton}
        </motion.button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
        <button
          type="button"
          onClick={handleResend}
          disabled={cooldown > 0 || resending}
          className="min-h-11 px-3 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
          {resending
            ? COPY.otp.sendingButton
            : cooldown > 0
              ? `${COPY.otp.resendCooldownPrefix} ${cooldown}s`
              : COPY.otp.resendButton}
        </button>

        <button
          type="button"
          onClick={onUseDifferentEmail}
          className="min-h-11 px-3 inline-flex items-center gap-1.5 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {COPY.otp.differentEmail}
        </button>
      </div>
    </form>
  );
}
export default OtpVerifyForm;
