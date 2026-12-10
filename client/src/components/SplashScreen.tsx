import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { COPY } from '../copy';

interface SplashScreenProps {
  onComplete: () => void;
}

export function shouldShowSplash(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('nosplash') === '1') {
      sessionStorage.setItem('tv_splash_seen', '1');
      return false;
    }
    if (sessionStorage.getItem('tv_splash_seen') === '1') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function SplashScreen({ onComplete }: SplashScreenProps) {
  const reducedMotion = useReducedMotion();
  const [skippable, setSkippable] = useState(false);
  const [exiting, setExiting] = useState(false);

  const finish = () => {
    if (exiting) return;
    setExiting(true);
    try {
      sessionStorage.setItem('tv_splash_seen', '1');
    } catch {
      // ignore storage errors
    }
    window.setTimeout(onComplete, reducedMotion ? 160 : 320);
  };

  useEffect(() => {
    const totalMs = reducedMotion ? 450 : 3500;
    const skipMs = reducedMotion ? 100 : 1500;

    const skipTimer = window.setTimeout(() => setSkippable(true), skipMs);
    const doneTimer = window.setTimeout(finish, totalMs);

    return () => {
      window.clearTimeout(skipTimer);
      window.clearTimeout(doneTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && skippable) {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skippable]);

  return (
    <motion.div
      data-testid="splash-screen"
      initial={{ opacity: 1 }}
      animate={{ opacity: exiting ? 0 : 1 }}
      transition={{ duration: reducedMotion ? 0.16 : 0.32 }}
      onClick={() => {
        if (skippable) finish();
      }}
      role="status"
      aria-label={`${COPY.splash.title} — ${COPY.splash.tagline}`}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center tv-mesh-bg text-white px-6 select-none"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="aurora-blob absolute -top-24 -left-24 w-96 h-96 rounded-full bg-indigo-600/30 blur-[110px]" />
        <div className="aurora-blob absolute bottom-0 right-0 w-96 h-96 rounded-full bg-cyan-500/25 blur-[110px]" />
      </div>

      <div className="relative z-10 flex flex-col items-center text-center max-w-sm w-full space-y-6">
        {/* Animated Shield + Lock SVG stroke */}
        <div className="w-24 h-24 rounded-3xl bg-white/5 border border-indigo-400/30 backdrop-blur-xl flex items-center justify-center shadow-2xl">
          <svg viewBox="0 0 64 64" fill="none" className="w-14 h-14" aria-hidden="true">
            <defs>
              <linearGradient id="splash-grad" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#818cf8" />
                <stop offset="50%" stopColor="#a78bfa" />
                <stop offset="100%" stopColor="#22d3ee" />
              </linearGradient>
            </defs>
            <motion.path
              d="M32 8L52 17V31C52 44.5 43.2 54.6 32 58C20.8 54.6 12 44.5 12 31V17L32 8Z"
              stroke="url(#splash-grad)"
              strokeWidth="3.2"
              strokeLinejoin="round"
              initial={reducedMotion ? false : { pathLength: 0, opacity: 0.3 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 1.2, ease: 'easeInOut' }}
            />
            <motion.rect
              x="23"
              y="30"
              width="18"
              height="14"
              rx="3.5"
              stroke="#22d3ee"
              strokeWidth="2.6"
              initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.7, delay: 0.6 }}
            />
            <motion.path
              d="M27 30V25.5C27 22.7 29.2 20.5 32 20.5C34.8 20.5 37 22.7 37 25.5V30"
              stroke="#a5b4fc"
              strokeWidth="2.6"
              strokeLinecap="round"
              initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.6, delay: 0.9 }}
            />
          </svg>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight hero-gradient-text">
            {COPY.splash.title}
          </h1>
          <p className="text-sm sm:text-base text-slate-200 font-medium">
            {COPY.splash.tagline}
          </p>
        </div>

        {/* Smooth Progress Bar */}
        <div className="w-56 h-1.5 rounded-full bg-white/15 overflow-hidden">
          <motion.div
            initial={{ width: reducedMotion ? '100%' : '0%' }}
            animate={{ width: '100%' }}
            transition={{ duration: reducedMotion ? 0.2 : 3.2, ease: 'easeInOut' }}
            className="h-full rounded-full bg-gradient-to-r from-indigo-400 via-violet-400 to-cyan-400"
          />
        </div>

        <div className="min-h-11 flex items-center justify-center">
          {skippable && (
            <button
              type="button"
              onClick={finish}
              className="min-h-11 px-4 py-2 rounded-xl text-xs font-medium text-slate-200 hover:text-white bg-white/10 hover:bg-white/15 border border-white/15 transition cursor-pointer"
            >
              {COPY.splash.skipHint}
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
}
export default SplashScreen;
