import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Link2,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlink,
  Upload,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { api, type AuditPagination } from '../api';
import { COPY, formatAuditSentence, formatFriendlyDateTime } from '../copy';
import type { AuditLogEntry, AuditVerification } from '../types';
import { HelpTip } from './HelpTip';

interface AuditTrailViewProps {
  logs: AuditLogEntry[];
  verification: AuditVerification | null;
  pagination?: AuditPagination;
  loading: boolean;
  isAdminView: boolean;
  actionFilter: string;
  userFilter: string;
  fromDate: string;
  toDate: string;
  onActionFilterChange?: (action: string) => void;
  onUserFilterChange?: (user: string) => void;
  onFromDateChange?: (from: string) => void;
  onToDateChange?: (to: string) => void;
  onPageChange?: (page: number) => void;
  onRefresh: () => void;
  title?: string;
}

const ACTION_META: Record<string, { badge: string; iconBg: string; icon: LucideIcon }> = {
  upload: {
    badge: 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border-cyan-500/35',
    iconBg: 'bg-cyan-500/15 border-cyan-500/35 text-cyan-700 dark:text-cyan-300',
    icon: Upload,
  },
  share: {
    badge: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35',
    iconBg: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300',
    icon: Share2,
  },
  share_updated: {
    badge: 'bg-teal-500/15 text-teal-800 dark:text-teal-200 border-teal-500/35',
    iconBg: 'bg-teal-500/15 border-teal-500/35 text-teal-700 dark:text-teal-300',
    icon: Share2,
  },
  revoke: {
    badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/35',
    iconBg: 'bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300',
    icon: Unlink,
  },
  view: {
    badge: 'bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border-indigo-500/35',
    iconBg: 'bg-indigo-500/15 border-indigo-500/35 text-indigo-700 dark:text-indigo-300',
    icon: Eye,
  },
  download: {
    badge: 'bg-violet-500/15 text-violet-800 dark:text-violet-200 border-violet-500/35',
    iconBg: 'bg-violet-500/15 border-violet-500/35 text-violet-700 dark:text-violet-300',
    icon: Download,
  },
  delete: {
    badge: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35',
    iconBg: 'bg-rose-500/15 border-rose-500/35 text-rose-700 dark:text-rose-300',
    icon: Trash2,
  },
  login: {
    badge: 'bg-slate-500/15 text-slate-800 dark:text-slate-200 border-slate-500/35',
    iconBg: 'bg-slate-500/15 border-slate-500/30 text-slate-700 dark:text-slate-300',
    icon: LogIn,
  },
  signup: {
    badge: 'bg-slate-500/15 text-slate-800 dark:text-slate-200 border-slate-500/35',
    iconBg: 'bg-slate-500/15 border-slate-500/30 text-slate-700 dark:text-slate-300',
    icon: UserPlus,
  },
  logout: {
    badge: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/25',
    iconBg: 'bg-slate-500/10 border-slate-500/25 text-slate-600 dark:text-slate-300',
    icon: LogOut,
  },
  login_failed: {
    badge: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35',
    iconBg: 'bg-rose-500/15 border-rose-500/35 text-rose-700 dark:text-rose-300',
    icon: ShieldAlert,
  },
  access_denied: {
    badge: 'bg-rose-600/20 text-rose-800 dark:text-rose-200 border-rose-500/40',
    iconBg: 'bg-rose-500/20 border-rose-500/40 text-rose-700 dark:text-rose-300',
    icon: ShieldAlert,
  },
};

const QUICK_FILTER_CHIPS = [
  { id: '', label: 'All' },
  { id: 'upload', label: COPY.auditActions.upload },
  { id: 'share', label: COPY.auditActions.share },
  { id: 'view', label: COPY.auditActions.view },
  { id: 'download', label: COPY.auditActions.download },
  { id: 'revoke', label: COPY.auditActions.revoke },
  { id: 'access_denied', label: COPY.auditActions.access_denied },
];

export function AuditTrailView({
  logs,
  verification,
  pagination,
  loading,
  isAdminView,
  actionFilter,
  userFilter,
  fromDate,
  toDate,
  onActionFilterChange,
  onUserFilterChange,
  onFromDateChange,
  onToDateChange,
  onPageChange,
  onRefresh,
  title = COPY.landing.activityPreviewTitle,
}: AuditTrailViewProps) {
  const recentBlocks = [...logs].slice(0, 5).reverse();

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg sm:text-xl font-bold">{title}</h2>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border border-indigo-500/30">
              <Lock className="w-3 h-3" />
              Tamper-proof
            </span>
            <HelpTip label="About tamper-proof activity history" text={COPY.tooltips.tamperProof} />
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Every share, open, download, and blocked attempt is saved permanently and can never be edited.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={api.auditCsvExportUrl(isAdminView, {
              action: actionFilter || undefined,
              user: userFilter || undefined,
              from: fromDate || undefined,
              to: toDate || undefined,
            })}
            className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)] text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV report
          </a>
          <button
            type="button"
            onClick={onRefresh}
            className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)] text-xs font-medium cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Check &amp; Refresh
          </button>
        </div>
      </div>

      {/* Integrity Check Header + Friendly Linked Blocks */}
      {verification && (
        <div
          className={`rounded-3xl border p-4 sm:p-5 space-y-3.5 backdrop-blur-xl shadow-lg ${
            verification.valid
              ? 'bg-emerald-500/10 border-emerald-500/35 shadow-emerald-500/10'
              : 'bg-rose-500/15 border-rose-500/45 shadow-rose-500/15'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-semibold">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border ${
                  verification.valid
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-900 dark:text-emerald-100'
                    : 'bg-rose-500/20 border-rose-500/40 text-rose-900 dark:text-rose-100'
                }`}
              >
                {verification.valid ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-rose-700 dark:text-rose-300 shrink-0" />
                )}
                {verification.valid
                  ? `History checked: nothing has been changed (${verification.checkedCount} entries checked)`
                  : `Warning: a record was changed. Problem found at entry number ${verification.brokenAtSeq}`}
              </span>
            </div>
            <span className="text-xs text-[var(--text-muted)]">
              {verification.checkedCount} entries
            </span>
          </div>

          {recentBlocks.length > 0 && (
            <div
              tabIndex={0}
              role="region"
              aria-label="Recent activity blocks"
              className="flex items-stretch gap-2 overflow-x-auto pb-1.5 pt-1 rounded-xl"
            >
              {recentBlocks.map((block, i) => {
                const isBrokenBlock = !verification.valid && verification.brokenAtSeq === block.seq;
                const isAfterBreak =
                  !verification.valid &&
                  verification.brokenAtSeq !== null &&
                  block.seq >= verification.brokenAtSeq;
                const friendlyAction = COPY.auditActions[block.action] ?? block.action;
                const actorShort = block.actor_email.split('@')[0] || block.actor_email;

                return (
                  <div key={block.id} className="flex items-center gap-2 shrink-0">
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.22, delay: i * 0.04 }}
                      className={`min-w-[164px] px-3.5 py-2.5 rounded-2xl border text-xs shadow-sm transition ${
                        isBrokenBlock
                          ? 'bg-rose-500/20 border-rose-500 text-rose-900 dark:text-rose-100 ring-2 ring-rose-500/35'
                          : isAfterBreak
                            ? 'bg-rose-500/10 border-rose-500/40 text-rose-800 dark:text-rose-200'
                            : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <span
                            aria-hidden="true"
                            className={`w-2 h-2 rounded-full ${
                              isAfterBreak ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                          />
                          #{block.seq}
                        </span>
                        <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--surface-2)] text-[var(--text-secondary)]">
                          {friendlyAction}
                        </span>
                      </div>
                      <div className="text-xs font-medium mt-1.5 truncate">
                        {actorShort}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                        {block.document_title || formatFriendlyDateTime(block.occurred_at)}
                      </div>
                    </motion.div>

                    {i < recentBlocks.length - 1 && (
                      <div className="flex items-center gap-0.5 shrink-0" aria-hidden="true">
                        <span
                          className={`w-3 h-0.5 rounded-full ${
                            !verification.valid &&
                            verification.brokenAtSeq !== null &&
                            recentBlocks[i + 1]!.seq >= verification.brokenAtSeq
                              ? 'bg-rose-500/70'
                              : 'bg-emerald-500/60'
                          }`}
                        />
                        {!verification.valid &&
                        verification.brokenAtSeq !== null &&
                        recentBlocks[i + 1]!.seq === verification.brokenAtSeq ? (
                          <span className="p-1 rounded-full bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/40">
                            <Unlink className="w-3.5 h-3.5" />
                          </span>
                        ) : !verification.valid &&
                          verification.brokenAtSeq !== null &&
                          recentBlocks[i + 1]!.seq > verification.brokenAtSeq ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                        ) : (
                          <span className="p-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                            <Link2 className="w-3 h-3" />
                          </span>
                        )}
                        <span
                          className={`w-3 h-0.5 rounded-full ${
                            !verification.valid &&
                            verification.brokenAtSeq !== null &&
                            recentBlocks[i + 1]!.seq >= verification.brokenAtSeq
                              ? 'bg-rose-500/70'
                              : 'bg-emerald-500/60'
                          }`}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Filter Chips + Inputs */}
      {(onActionFilterChange || onUserFilterChange) && (
        <div className="p-4 rounded-2xl vault-glass space-y-3">
          {onActionFilterChange && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Quick activity filters">
              {QUICK_FILTER_CHIPS.map((chip) => {
                const active = actionFilter === chip.id;
                return (
                  <button
                    key={chip.id || 'all'}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onActionFilterChange(chip.id)}
                    className={`min-h-11 px-3 rounded-xl text-xs font-medium border transition cursor-pointer ${
                      active
                        ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-800 dark:text-indigo-200'
                        : 'bg-[var(--surface-2)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <select
              aria-label="Filter by event type"
              value={actionFilter}
              onChange={(e) => onActionFilterChange?.(e.target.value)}
              className="min-h-11 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)]"
            >
              <option value="">All events</option>
              <option value="upload">{COPY.auditActions.upload}</option>
              <option value="share">{COPY.auditActions.share}</option>
              <option value="share_updated">{COPY.auditActions.share_updated}</option>
              <option value="revoke">{COPY.auditActions.revoke}</option>
              <option value="view">{COPY.auditActions.view}</option>
              <option value="download">{COPY.auditActions.download}</option>
              <option value="delete">{COPY.auditActions.delete}</option>
              <option value="login">{COPY.auditActions.login}</option>
              <option value="login_failed">{COPY.auditActions.login_failed}</option>
              <option value="logout">{COPY.auditActions.logout}</option>
              <option value="access_denied">{COPY.auditActions.access_denied}</option>
            </select>

            <input
              type="text"
              aria-label="Filter by person email"
              value={userFilter}
              onChange={(e) => onUserFilterChange?.(e.target.value)}
              placeholder="Filter by email..."
              className="min-h-11 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)]"
            />

            <input
              type="date"
              aria-label="From date"
              value={fromDate}
              onChange={(e) => onFromDateChange?.(e.target.value)}
              className="min-h-11 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)]"
            />

            <input
              type="date"
              aria-label="To date"
              value={toDate}
              onChange={(e) => onToDateChange?.(e.target.value)}
              className="min-h-11 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)]"
            />
          </div>
        </div>
      )}

      {/* Vertical Timeline with Friendly Sentences + Collapsed Technical Details */}
      {loading && logs.length === 0 ? (
        <div className="space-y-3">
          <div className="h-20 rounded-2xl bg-slate-200 dark:bg-white/5 animate-pulse" />
          <div className="h-20 rounded-2xl bg-slate-200 dark:bg-white/5 animate-pulse" />
        </div>
      ) : logs.length === 0 ? (
        <div className="p-10 rounded-2xl vault-glass text-center text-sm text-[var(--text-muted)]">
          {COPY.emptyStates.activityTitle}
        </div>
      ) : (
        <div className="relative pl-5 sm:pl-7 space-y-3">
          <div
            aria-hidden="true"
            className="absolute left-5 sm:left-7 top-4 bottom-4 w-px bg-gradient-to-b from-indigo-500/50 via-violet-500/35 to-cyan-500/20"
          />

          {logs.map((entry, idx) => {
            const meta = ACTION_META[entry.action] ?? {
              badge: 'bg-slate-500/15 text-[var(--text-secondary)] border-[var(--border-subtle)]',
              iconBg: 'bg-slate-500/15 border-slate-500/30 text-[var(--text-secondary)]',
              icon: Lock,
            };
            const Icon = meta.icon;
            const actionLabel = COPY.auditActions[entry.action] ?? entry.action;

            return (
              <motion.article
                key={entry.id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.18, delay: Math.min(idx * 0.02, 0.24) }}
                className="relative pl-7 sm:pl-9"
              >
                <div
                  aria-hidden="true"
                  className={`absolute left-0 -translate-x-1/2 top-4 w-8 h-8 rounded-xl border flex items-center justify-center shadow-sm ${meta.iconBg}`}
                >
                  <Icon className="w-4 h-4" />
                </div>

                <div className="p-3.5 sm:p-4 rounded-2xl vault-glass vault-card-lift space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-semibold text-[var(--text-muted)]">
                        #{entry.seq}
                      </span>
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${meta.badge}`}
                      >
                        {actionLabel}
                      </span>
                    </div>

                    <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                      {formatFriendlyDateTime(entry.occurred_at)}
                    </span>
                  </div>

                  <p className="text-sm font-medium text-[var(--text-primary)] leading-snug">
                    {formatAuditSentence(entry)}
                  </p>

                  <details className="text-[11px] text-[var(--text-muted)]">
                    <summary className="cursor-pointer font-medium hover:text-[var(--text-primary)]">
                      Show technical details
                    </summary>
                    <div className="mt-2 p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)] font-mono space-y-1 break-all">
                      <div>Actor: {entry.actor_email}</div>
                      <div>Timestamp (UTC): {entry.occurred_at}</div>
                      <div>prev_hash: {entry.prev_hash}</div>
                      <div>entry_hash: {entry.entry_hash}</div>
                    </div>
                  </details>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {pagination && pagination.totalPages > 1 && onPageChange && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
          <span className="text-[var(--text-muted)]">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} events)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => onPageChange(pagination.page - 1)}
              className="min-h-11 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--border-strong)] disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              Prev
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => onPageChange(pagination.page + 1)}
              className="min-h-11 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--border-strong)] disabled:opacity-40 cursor-pointer"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
export default AuditTrailView;
