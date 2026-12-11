import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  KeyRound,
  Link2,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlink,
  Upload,
  UserPlus,
  ZapOff,
} from 'lucide-react';
import { api, type AuditPagination } from '../api';
import type { AuditLogEntry, AuditVerification } from '../types';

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

const ACTION_META: Record<
  string,
  { badge: string; Icon: typeof Upload }
> = {
  upload: {
    badge: 'bg-violet-500/15 text-violet-800 dark:text-violet-200 border-violet-500/35',
    Icon: Upload,
  },
  share: {
    badge: 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border-cyan-500/35',
    Icon: KeyRound,
  },
  share_updated: {
    badge: 'bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border-indigo-500/35',
    Icon: KeyRound,
  },
  revoke: {
    badge: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35',
    Icon: ZapOff,
  },
  view: {
    badge: 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border-cyan-500/35',
    Icon: Eye,
  },
  download: {
    badge: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35',
    Icon: Download,
  },
  delete: {
    badge: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35',
    Icon: Trash2,
  },
  login: {
    badge: 'bg-slate-500/15 text-slate-800 dark:text-slate-200 border-slate-500/35',
    Icon: LogIn,
  },
  signup: {
    badge: 'bg-slate-500/15 text-slate-800 dark:text-slate-200 border-slate-500/35',
    Icon: UserPlus,
  },
  logout: {
    badge: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/25',
    Icon: LogOut,
  },
  login_failed: {
    badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/35',
    Icon: ShieldAlert,
  },
  access_denied: {
    badge: 'bg-rose-600/20 text-rose-800 dark:text-rose-200 border-rose-500/40',
    Icon: ShieldAlert,
  },
};

const QUICK_FILTER_CHIPS = [
  { id: '', label: 'All' },
  { id: 'upload', label: 'Upload' },
  { id: 'share', label: 'Share' },
  { id: 'view', label: 'View' },
  { id: 'download', label: 'Download' },
  { id: 'revoke', label: 'Revoke' },
  { id: 'access_denied', label: 'Denied' },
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
  title = 'Immutable Audit Trail',
}: AuditTrailViewProps) {
  const recentBlocks = [...logs].slice(0, 5).reverse();

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{title}</h2>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border border-indigo-500/30">
              <Lock className="w-3 h-3" />
              Append-Only Ledger
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            SHA-256 hash-chained events guarded by database triggers &amp; 405 mutation blocks.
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
            Export CSV
          </a>
          <button
            type="button"
            onClick={onRefresh}
            className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)] text-xs font-medium cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Verify &amp; Refresh
          </button>
        </div>
      </div>

      {/* Glowing Linked-Blocks Hash-Chain Header */}
      {verification && (
        <div
          className={`rounded-2xl border p-4 sm:p-5 space-y-3.5 backdrop-blur-xl transition ${
            verification.valid
              ? 'bg-emerald-500/10 border-emerald-500/35 shadow-[0_0_28px_rgba(16,185,129,0.12)]'
              : 'bg-rose-500/15 border-rose-500/45 shadow-[0_0_28px_rgba(244,63,94,0.18)]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-semibold">
              {verification.valid ? (
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-rose-700 dark:text-rose-300 shrink-0" />
              )}
              <span
                className={
                  verification.valid
                    ? 'text-emerald-800 dark:text-emerald-200'
                    : 'text-rose-800 dark:text-rose-200'
                }
              >
                {verification.valid
                  ? `Chain verified ✓ (${verification.checkedCount} sequential SHA-256 blocks intact)`
                  : `Broken at #${verification.brokenAtSeq} — ${verification.reason}`}
              </span>
            </div>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {verification.checkedCount} entries
            </span>
          </div>

          {recentBlocks.length > 0 && (
            <div
              tabIndex={0}
              role="region"
              aria-label="Recent audit hash-chain blocks"
              className="flex items-stretch gap-2 overflow-x-auto pb-1.5 pt-1 rounded-xl"
            >
              {recentBlocks.map((block, i) => {
                const isBrokenBlock = !verification.valid && verification.brokenAtSeq === block.seq;
                const isAfterBreak =
                  !verification.valid &&
                  verification.brokenAtSeq !== null &&
                  block.seq >= verification.brokenAtSeq;
                return (
                  <div key={block.id} className="flex items-center gap-2 shrink-0">
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.22, delay: i * 0.04 }}
                      className={`min-w-[144px] px-3.5 py-2.5 rounded-2xl border text-xs font-mono shadow-sm transition ${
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
                        <span className="text-[11px] font-sans font-medium px-1.5 py-0.5 rounded bg-[var(--surface-2)] text-[var(--text-secondary)]">
                          {block.action}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-1.5">
                        prev: {block.prev_hash.slice(0, 6)}…
                      </div>
                      <div className="text-[11px] font-medium mt-0.5">
                        hash: {block.entry_hash.slice(0, 8)}…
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

      {/* Filter Chips + User/Date Inputs */}
      {(onActionFilterChange || onUserFilterChange) && (
        <div className="p-3.5 rounded-2xl vault-glass space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_FILTER_CHIPS.map((chip) => {
              const active = actionFilter === chip.id;
              return (
                <button
                  key={chip.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onActionFilterChange?.(chip.id)}
                  className={`min-h-11 px-3 rounded-xl text-xs font-medium border transition cursor-pointer ${
                    active
                      ? 'bg-indigo-500/20 border-indigo-500/45 text-indigo-800 dark:text-indigo-200'
                      : 'bg-[var(--surface-1)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <select
              aria-label="Filter by action"
              value={actionFilter}
              onChange={(e) => onActionFilterChange?.(e.target.value)}
              className="min-h-11 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)]"
            >
              <option value="">All Actions</option>
              <option value="upload">upload</option>
              <option value="share">share</option>
              <option value="share_updated">share_updated</option>
              <option value="revoke">revoke</option>
              <option value="view">view</option>
              <option value="download">download</option>
              <option value="delete">delete</option>
              <option value="login">login</option>
              <option value="login_failed">login_failed</option>
              <option value="logout">logout</option>
              <option value="access_denied">access_denied</option>
            </select>

            <input
              type="text"
              aria-label="Filter by actor or target user"
              value={userFilter}
              onChange={(e) => onUserFilterChange?.(e.target.value)}
              placeholder="Filter by email or user ID..."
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

      {/* Vertical Timeline */}
      <div className="rounded-2xl vault-glass p-4 sm:p-6">
        {loading && logs.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--text-muted)]">
            Loading audit timeline...
          </div>
        ) : logs.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--text-muted)]">
            No matching audit entries.
          </div>
        ) : (
          <ol className="relative space-y-3 border-l-2 border-[var(--border-strong)] ml-3 pl-5">
            {logs.map((entry, idx) => {
              const meta = ACTION_META[entry.action] ?? {
                badge: 'bg-slate-500/15 text-[var(--text-secondary)] border-[var(--border-subtle)]',
                Icon: Lock,
              };
              const ActionIcon = meta.Icon;
              return (
                <motion.li
                  key={entry.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.18, delay: Math.min(idx * 0.02, 0.25) }}
                  className="relative rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-3.5 sm:p-4 hover:border-indigo-500/35 transition"
                >
                  <span
                    aria-hidden="true"
                    className={`absolute -left-[33px] top-4 w-6 h-6 rounded-full border flex items-center justify-center bg-[var(--bg-elevated)] ${meta.badge}`}
                  >
                    <ActionIcon className="w-3 h-3" />
                  </span>

                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-mono text-xs text-[var(--text-muted)]">#{entry.seq}</span>
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${meta.badge}`}>
                        {entry.action}
                      </span>
                      <span className="text-xs font-medium break-all">{entry.actor_email}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[var(--text-muted)]">
                      <span>{entry.occurred_at.replace('T', ' ').replace('Z', '')}</span>
                      <span title={`prev: ${entry.prev_hash}\nentry: ${entry.entry_hash}`}>
                        {entry.entry_hash.slice(0, 10)}…
                      </span>
                    </div>
                  </div>

                  {(entry.document_title || entry.target_email || entry.permission) && (
                    <div className="mt-2 pt-2 border-t border-[var(--border-subtle)] flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
                      {entry.document_title && (
                        <span>
                          Document: <strong className="font-medium">{entry.document_title}</strong>
                        </span>
                      )}
                      {entry.target_email && (
                        <span>
                          Target: <strong className="font-medium">{entry.target_email}</strong>
                        </span>
                      )}
                      {entry.permission && (
                        <span className="font-mono">level: {entry.permission}</span>
                      )}
                    </div>
                  )}
                </motion.li>
              );
            })}
          </ol>
        )}
      </div>

      {/* Pagination */}
      {pagination && pagination.totalPages > 1 && onPageChange && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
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
