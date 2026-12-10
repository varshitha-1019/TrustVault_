import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Eye, KeyRound, Lock, Pause, Play, ShieldAlert, ShieldCheck, ZapOff } from 'lucide-react';

type VaultStage = 0 | 1 | 2 | 3;

const STAGES: { id: VaultStage; label: string; badge: string; tone: string }[] = [
  { id: 0, label: '1. Upload', badge: 'PRIVATE TO YOU', tone: 'text-indigo-700 dark:text-indigo-300' },
  { id: 1, label: '2. Lock File', badge: 'ONLY YOU CAN SEE IT', tone: 'text-violet-700 dark:text-violet-300' },
  { id: 2, label: '3. Share', badge: 'CAN VIEW ONLY', tone: 'text-cyan-700 dark:text-cyan-300' },
  { id: 3, label: '4. Remove', badge: 'ACCESS REMOVED', tone: 'text-rose-700 dark:text-rose-300' },
];

export function VaultHeroIllustration() {
  const reducedMotion = useReducedMotion();
  const [stage, setStage] = useState<VaultStage>(2);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (reducedMotion || paused) return;

    const tick = () => {
      if (document.visibilityState === 'hidden') return;
      setStage((prev) => ((prev + 1) % 4) as VaultStage);
    };

    const timer = window.setInterval(tick, 2400);
    return () => window.clearInterval(timer);
  }, [reducedMotion, paused]);

  const isSealed = stage >= 1;
  const isShared = stage === 2;
  const isRemoved = stage === 3;

  return (
    <div
      className="relative w-full max-w-lg mx-auto"
      style={{ perspective: '1100px' }}
      aria-label="Interactive preview of uploading, sharing, and removing access"
    >
      <div
        aria-hidden="true"
        className={`absolute -inset-4 rounded-[2rem] blur-2xl transition-colors duration-700 -z-10 ${
          isRemoved
            ? 'bg-rose-500/20'
            : isShared
              ? 'bg-cyan-500/25'
              : 'bg-indigo-500/25'
        }`}
      />

      <motion.div
        animate={reducedMotion ? undefined : { rotateY: [-2, 2, -2], rotateX: [1.5, -1.5, 1.5] }}
        transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
        className="rounded-3xl vault-glass p-4 sm:p-6 space-y-4 border border-[var(--border-strong)]"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isRemoved ? 'bg-rose-500' : isShared ? 'bg-cyan-400' : 'bg-emerald-400'
              }`}
            />
            <span className="text-xs font-semibold truncate">
              Q4-Board-Memo.pdf
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                isRemoved
                  ? 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35'
                  : isShared
                    ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border-cyan-500/35'
                    : 'bg-violet-500/15 text-violet-800 dark:text-violet-200 border-violet-500/35'
              }`}
            >
              {STAGES[stage]!.badge}
            </span>
            {!reducedMotion && (
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Play file sharing preview' : 'Pause file sharing preview'}
                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] cursor-pointer"
              >
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>
        </div>

        <div className="relative rounded-2xl bg-[#070812]/90 dark:bg-[#060711] border border-indigo-500/25 p-3 sm:p-5 overflow-hidden">
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-35 vault-grid-bg pointer-events-none"
          />

          <div className="relative grid grid-cols-12 items-center gap-1.5 sm:gap-2 min-h-[156px] sm:min-h-[170px]">
            {/* Left: Flying Document */}
            <div className="col-span-4 flex flex-col items-center justify-center">
              <motion.div
                animate={
                  stage === 0
                    ? { x: [0, 24, 0], scale: [1, 0.92, 1], opacity: 1 }
                    : { x: 14, scale: 0.78, opacity: 0.25 }
                }
                transition={{ duration: 0.7 }}
                className="w-16 h-20 sm:w-20 sm:h-24 rounded-xl bg-gradient-to-br from-indigo-500/25 to-violet-500/25 border border-indigo-400/50 p-2 sm:p-2.5 flex flex-col justify-between shadow-lg"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-rose-300">PDF</span>
                  <span className="w-2 h-2 rounded-full bg-cyan-400" />
                </div>
                <div className="space-y-1.5">
                  <div className="h-1.5 w-full rounded bg-white/30" />
                  <div className="h-1.5 w-4/5 rounded bg-white/20" />
                  <div className="h-1.5 w-3/5 rounded bg-white/20" />
                </div>
                <div className="text-[9px] text-indigo-200 truncate">Private copy</div>
              </motion.div>
              <span className="mt-2 text-[10px] text-slate-300">
                {stage === 0 ? 'Uploading…' : 'Stored safely'}
              </span>
            </div>

            {/* Center: Vault Lock */}
            <div className="col-span-4 flex flex-col items-center justify-center relative">
              <motion.div
                animate={{
                  scale: isSealed ? 1.04 : 0.98,
                  borderColor: isRemoved
                    ? 'rgba(244, 63, 94, 0.7)'
                    : isShared
                      ? 'rgba(34, 211, 238, 0.7)'
                      : 'rgba(129, 140, 248, 0.65)',
                }}
                transition={{ duration: 0.4 }}
                className="relative w-16 h-16 sm:w-24 sm:h-24 rounded-2xl bg-gradient-to-br from-[#14173a] to-[#0a0c22] border-2 flex items-center justify-center shadow-2xl"
              >
                <svg viewBox="0 0 80 80" className="absolute inset-0 w-full h-full" aria-hidden="true">
                  <circle
                    cx="40"
                    cy="40"
                    r="32"
                    fill="none"
                    stroke={isRemoved ? '#f43f5e' : isShared ? '#22d3ee' : '#818cf8'}
                    strokeOpacity="0.45"
                    strokeWidth="2"
                    strokeDasharray="10 6"
                  />
                </svg>

                {isRemoved ? (
                  <ShieldAlert className="w-7 h-7 sm:w-9 sm:h-9 text-rose-400 relative z-10" />
                ) : isSealed ? (
                  <Lock className="w-6 h-6 sm:w-8 sm:h-8 text-cyan-300 relative z-10" />
                ) : (
                  <ShieldCheck className="w-6 h-6 sm:w-8 sm:h-8 text-indigo-300 relative z-10" />
                )}
              </motion.div>
              <span className="mt-2 text-[10px] text-slate-300">
                {isRemoved ? 'Access cut off' : isSealed ? 'Locked' : 'Receiving…'}
              </span>
            </div>

            {/* Right: Share Beam & Key / Removed */}
            <div className="col-span-4 flex flex-col items-center justify-center relative">
              <div className="absolute -left-3 sm:-left-5 top-8 sm:top-10 w-6 sm:w-10 flex items-center justify-center">
                {isShared ? (
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    className="h-1 w-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 origin-left"
                  />
                ) : isRemoved ? (
                  <motion.div
                    initial={{ scale: 0.7 }}
                    animate={{ scale: 1 }}
                    className="px-1 py-0.5 rounded bg-rose-500/25 border border-rose-400 text-rose-200 text-[8px] sm:text-[9px] font-bold flex items-center gap-0.5"
                  >
                    <ZapOff className="w-2.5 h-2.5" />
                    STOP
                  </motion.div>
                ) : (
                  <div className="h-0.5 w-full border-t border-dashed border-slate-600" />
                )}
              </div>

              <motion.div
                animate={{
                  opacity: isShared || isRemoved ? 1 : 0.45,
                  scale: isShared ? 1.02 : 0.96,
                }}
                className={`w-16 sm:w-24 rounded-xl border p-1.5 sm:p-2.5 text-center space-y-1 sm:space-y-1.5 ${
                  isRemoved
                    ? 'bg-rose-950/50 border-rose-500/50'
                    : isShared
                      ? 'bg-cyan-950/50 border-cyan-400/60'
                      : 'bg-slate-900/60 border-slate-700'
                }`}
              >
                <div className="flex items-center justify-center gap-1">
                  {isRemoved ? (
                    <ZapOff className="w-4 h-4 text-rose-400" />
                  ) : isShared ? (
                    <KeyRound className="w-4 h-4 text-cyan-300" />
                  ) : (
                    <Eye className="w-4 h-4 text-slate-400" />
                  )}
                </div>
                <div className="text-[10px] font-semibold text-white">
                  {isRemoved ? 'OFFLINE' : isShared ? 'SHARED' : 'PRIVATE'}
                </div>
                <div className="text-[10px] text-slate-300 truncate">
                  {isRemoved ? 'Link stopped' : isShared ? 'Bob (view only)' : 'Only you'}
                </div>
              </motion.div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="group" aria-label="Sharing preview steps">
          {STAGES.map((s) => {
            const active = stage === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStage(s.id)}
                className={`min-h-11 px-2 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                  active
                    ? 'bg-[var(--bg-elevated)] border-indigo-500/45 shadow-sm ' + s.tone
                    : 'bg-[var(--surface-2)] border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}

export default VaultHeroIllustration;
