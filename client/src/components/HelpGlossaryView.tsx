import { BookOpen, Compass, ShieldCheck } from 'lucide-react';
import { COPY } from '../copy';

interface HelpGlossaryViewProps {
  onReplayTour: () => void;
}

export function HelpGlossaryView({ onReplayTour }: HelpGlossaryViewProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-indigo-600 dark:text-cyan-300" />
            {COPY.nav.help}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
            Plain-language explanations of how TrustVault keeps your files private.
          </p>
        </div>

        <button
          type="button"
          onClick={onReplayTour}
          className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:brightness-110 text-white text-xs sm:text-sm font-medium cursor-pointer shrink-0"
        >
          <Compass className="w-4 h-4" />
          Replay Guided Tour
        </button>
      </div>

      {/* Plain-Language Glossary */}
      <div className="grid sm:grid-cols-2 gap-3.5">
        {COPY.glossary.map((item) => (
          <div key={item.term} className="p-4 sm:p-5 rounded-2xl vault-glass space-y-1.5">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">{item.term}</h3>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              {item.plain}
            </p>
          </div>
        ))}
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
    </div>
  );
}
export default HelpGlossaryView;
