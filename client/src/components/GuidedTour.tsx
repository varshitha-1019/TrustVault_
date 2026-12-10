import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react';
import { COPY } from '../copy';

interface GuidedTourProps {
  open: boolean;
  onClose: () => void;
}

export function shouldStartTourAutomatically(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('notour') === '1' || params.get('nosplash') === '1') {
      return false;
    }
    return localStorage.getItem('tv_tour_seen') !== '1';
  } catch {
    return false;
  }
}

export function GuidedTour({ open, onClose }: GuidedTourProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const steps = COPY.tourSteps;
  const current = steps[stepIdx]!;

  useEffect(() => {
    if (!open) return;
    setStepIdx(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finishTour();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function finishTour() {
    try {
      localStorage.setItem('tv_tour_seen', '1');
    } catch {
      // ignore storage errors
    }
    onClose();
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="guided-tour-title"
      className="fixed bottom-24 md:bottom-6 right-4 left-4 sm:left-auto sm:w-96 z-50"
    >
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="rounded-2xl vault-glass border-2 border-indigo-500/50 p-4 sm:p-5 shadow-2xl space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white flex items-center justify-center shrink-0">
              <Compass className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-indigo-700 dark:text-cyan-300 uppercase tracking-wider">
                Quick Tour • {stepIdx + 1} of {steps.length}
              </div>
              <h2 id="guided-tour-title" className="text-sm font-bold truncate">
                {current.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={finishTour}
            aria-label="Skip guided tour"
            className="min-h-11 min-w-11 -mt-2 -mr-2 inline-flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
          {current.body}
        </p>

        {/* Progress dots */}
        <div className="flex items-center gap-1.5" aria-hidden="true">
          {steps.map((s, i) => (
            <span
              key={s.id}
              className={`h-1.5 rounded-full transition-all ${
                i === stepIdx
                  ? 'w-6 bg-cyan-400'
                  : i < stepIdx
                    ? 'w-2 bg-indigo-400'
                    : 'w-2 bg-slate-400/35'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={finishTour}
            className="min-h-11 px-3 rounded-xl text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Dismiss
          </button>

          <div className="flex items-center gap-2">
            {stepIdx > 0 && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="min-h-11 inline-flex items-center gap-1 px-3 rounded-xl border border-[var(--border-strong)] text-xs font-medium cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </button>
            )}
            {stepIdx < steps.length - 1 ? (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                className="min-h-11 inline-flex items-center gap-1 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 text-white text-xs font-semibold cursor-pointer"
              >
                Next
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={finishTour}
                className="min-h-11 inline-flex items-center gap-1 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
              >
                Finish Tour
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
export default GuidedTour;
