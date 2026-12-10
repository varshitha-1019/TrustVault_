export function VaultEmptyIllustration() {
  return (
    <svg viewBox="0 0 180 128" fill="none" className="w-40 h-28 mx-auto" aria-hidden="true">
      <defs>
        <linearGradient id="tv-empty-glow" x1="20" y1="16" x2="160" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6366f1" stopOpacity="0.32" />
          <stop offset="50%" stopColor="#8b5cf6" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.32" />
        </linearGradient>
      </defs>
      <ellipse cx="90" cy="112" rx="62" ry="9" fill="url(#tv-empty-glow)" />
      <rect x="30" y="20" width="120" height="82" rx="18" className="fill-indigo-500/10 stroke-indigo-500/40" strokeWidth="2" />
      <rect x="44" y="34" width="92" height="54" rx="11" className="fill-[var(--bg-elevated)] stroke-[var(--border-strong)]" strokeWidth="1.5" />
      <circle cx="90" cy="61" r="16" className="fill-indigo-500/15 stroke-cyan-500" strokeWidth="2" />
      <circle cx="90" cy="61" r="24" className="stroke-indigo-500/30" strokeWidth="1.25" strokeDasharray="4 4" />
      <path d="M84 61L88 65L97 56" className="stroke-cyan-500" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="144" cy="24" r="7" className="fill-violet-500/30 stroke-violet-400" strokeWidth="1.5" />
    </svg>
  );
}

export function SharedEmptyIllustration() {
  return (
    <svg viewBox="0 0 180 128" fill="none" className="w-40 h-28 mx-auto" aria-hidden="true">
      <ellipse cx="90" cy="112" rx="62" ry="9" className="fill-cyan-500/15" />
      <circle cx="58" cy="60" r="24" className="fill-indigo-500/12 stroke-indigo-500/45" strokeWidth="2" />
      <circle cx="122" cy="60" r="24" className="fill-cyan-500/12 stroke-cyan-500/45" strokeWidth="2" />
      <path d="M82 60H98" className="stroke-violet-500" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="3 4" />
      <circle cx="90" cy="60" r="6" className="fill-violet-500" />
      <rect x="48" y="50" width="20" height="20" rx="5" className="fill-[var(--bg-elevated)] stroke-indigo-400/50" strokeWidth="1.5" />
      <path d="M54 60H62M58 56V64" className="stroke-indigo-400" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="112" y="50" width="20" height="20" rx="5" className="fill-[var(--bg-elevated)] stroke-cyan-400/50" strokeWidth="1.5" />
      <path d="M117 60L120 63L127 56" className="stroke-cyan-400" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function BrokenLinkIllustration() {
  return (
    <svg viewBox="0 0 200 130" fill="none" className="w-44 h-28 mx-auto" aria-hidden="true">
      <ellipse cx="100" cy="114" rx="68" ry="9" className="fill-rose-500/20" />
      <g className="stroke-rose-500">
        <rect x="26" y="42" width="52" height="36" rx="18" strokeWidth="3" className="fill-rose-500/10" />
        <rect x="122" y="42" width="52" height="36" rx="18" strokeWidth="3" className="fill-rose-500/10" />
      </g>
      <path d="M86 52L94 42M114 52L106 42M86 68L94 78M114 68L106 78" className="stroke-amber-400" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="100" cy="60" r="14" className="fill-[var(--bg-elevated)] stroke-rose-500" strokeWidth="2.5" />
      <path d="M95 55L105 65M105 55L95 65" className="stroke-rose-500" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function ForbiddenIllustration() {
  return (
    <svg viewBox="0 0 180 128" fill="none" className="w-40 h-28 mx-auto" aria-hidden="true">
      <ellipse cx="90" cy="112" rx="58" ry="8" className="fill-rose-500/18" />
      <path
        d="M90 18L134 34V62C134 86 115 102 90 110C65 102 46 86 46 62V34L90 18Z"
        className="fill-rose-500/12 stroke-rose-500/60"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <rect x="74" y="58" width="32" height="24" rx="6" className="fill-[var(--bg-elevated)] stroke-rose-500" strokeWidth="2" />
      <path d="M80 58V50C80 44.5 84.5 40 90 40C95.5 40 100 44.5 100 50V58" className="stroke-rose-500" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="90" cy="70" r="3" className="fill-rose-500" />
    </svg>
  );
}

export function NotFoundIllustration() {
  return (
    <svg viewBox="0 0 180 128" fill="none" className="w-40 h-28 mx-auto" aria-hidden="true">
      <ellipse cx="90" cy="112" rx="58" ry="8" className="fill-indigo-500/20" />
      <circle cx="90" cy="60" r="38" className="fill-indigo-500/10 stroke-indigo-500/45" strokeWidth="2" strokeDasharray="5 4" />
      <circle cx="90" cy="60" r="24" className="fill-[var(--bg-elevated)] stroke-cyan-500/60" strokeWidth="2" />
      <path d="M81 52L99 68M99 52L81 68" className="stroke-violet-400" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="42" cy="36" r="5" className="fill-pink-500/50" />
      <circle cx="140" cy="84" r="6" className="fill-cyan-500/45" />
    </svg>
  );
}

export function StepUploadIllustration() {
  return (
    <svg viewBox="0 0 120 76" fill="none" className="w-24 h-16" aria-hidden="true">
      <rect x="18" y="16" width="54" height="48" rx="10" className="fill-indigo-500/15 stroke-indigo-400" strokeWidth="2" />
      <path d="M45 50V28M45 28L37 36M45 28L53 36" className="stroke-cyan-400" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="76" y="24" width="28" height="34" rx="7" className="fill-[var(--bg-elevated)] stroke-violet-400/70" strokeWidth="1.8" />
      <circle cx="90" cy="41" r="6" className="fill-emerald-500/25 stroke-emerald-400" strokeWidth="1.8" />
    </svg>
  );
}

export function StepChooseIllustration() {
  return (
    <svg viewBox="0 0 120 76" fill="none" className="w-24 h-16" aria-hidden="true">
      <circle cx="34" cy="38" r="16" className="fill-cyan-500/15 stroke-cyan-400" strokeWidth="2" />
      <circle cx="34" cy="34" r="5" className="stroke-cyan-300" strokeWidth="1.8" />
      <path d="M24 47C26 43 30 41 34 41C38 41 42 43 44 47" className="stroke-cyan-300" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="60" y="20" width="44" height="14" rx="7" className="fill-cyan-500/20 stroke-cyan-400" strokeWidth="1.5" />
      <rect x="60" y="42" width="44" height="14" rx="7" className="fill-emerald-500/20 stroke-emerald-400" strokeWidth="1.5" />
    </svg>
  );
}

export function StepTakeBackIllustration() {
  return (
    <svg viewBox="0 0 120 76" fill="none" className="w-24 h-16" aria-hidden="true">
      <rect x="16" y="26" width="32" height="22" rx="11" className="fill-rose-500/15 stroke-rose-400" strokeWidth="2" />
      <rect x="72" y="26" width="32" height="22" rx="11" className="fill-emerald-500/15 stroke-emerald-400" strokeWidth="2" />
      <path d="M54 31L66 43M66 31L54 43" className="stroke-rose-400" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="92" cy="18" r="8" className="fill-emerald-500/20 stroke-emerald-400" strokeWidth="1.6" />
      <path d="M89 18L91 20L95 16" className="stroke-emerald-400" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
