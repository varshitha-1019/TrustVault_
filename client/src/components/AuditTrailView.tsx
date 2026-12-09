import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  Link2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlink,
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

const ACTION_STYLES: Record<string, string> = {
  upload: 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border-cyan-500/35',
  share: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35',
  share_updated: 'bg-teal-500/15 text-teal-800 dark:text-teal-200 border-teal-500/35',
  revoke: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/35',
  view: 'bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border-indigo-500/35',
  download: 'bg-violet-500/15 text-violet-800 dark:text-violet-200 border-violet-500/35',
  delete: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35',
  login: 'bg-slate-500/15 text-slate-800 dark:text-slate-200 border-slate-500/35',
  signup: 'bg-slate-500/15 text-slate-800 dark:text-slate-200 border-slate-500/35',
  logout: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/25',
  login_failed: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35',
  access_denied: 'bg-rose-600/20 text-rose-800 dark:text-rose-200 border-rose-500/40',
};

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

      {/* Hash-Chain Verification Status + Visual Linked Blocks */}
      {verification && (
        <div
          className={`rounded-2xl border p-4 space-y-3 backdrop-blur-xl ${
            verification.valid
              ? 'bg-emerald-500/10 border-emerald-500/35'
              : 'bg-rose-500/15 border-rose-500/40'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-medium">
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
                      className={`min-w-[148px] px-3.5 py-2.5 rounded-2xl border text-xs font-mono shadow-sm transition ${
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

      {/* Filter Bar */}
      {(onActionFilterChange || onUserFilterChange) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 p-3.5 rounded-2xl vault-glass">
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
      )}

      {/* Desktop Table */}
      <div className="hidden md:block rounded-2xl vault-glass overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-2)] text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <th className="py-3 px-4">Seq</th>
                <th className="py-3 px-4">Timestamp (UTC)</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Document</th>
                <th className="py-3 px-4">Target / Level</th>
                <th className="py-3 px-4">Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[var(--text-muted)]">
                    Loading audit timeline...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[var(--text-muted)]">
                    No matching audit entries.
                  </td>
                </tr>
              ) : (
                logs.map((entry, idx) => (
                  <motion.tr
                    key={entry.id}
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.16, delay: Math.min(idx * 0.015, 0.2) }}
                    className="hover:bg-[var(--surface-2)] transition"
                  >
                    <td className="py-3 px-4 font-mono text-[var(--text-muted)]">#{entry.seq}</td>
                    <td className="py-3 px-4 font-mono whitespace-nowrap">
                      {entry.occurred_at.replace('T', ' ').replace('Z', '')}
                    </td>
                    <td className="py-3 px-4">{entry.actor_email}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${
                          ACTION_STYLES[entry.action] ??
                          'bg-slate-500/15 text-[var(--text-secondary)] border-[var(--border-subtle)]'
                        }`}
                      >
                        {entry.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 max-w-[180px] truncate">
                      {entry.document_title || <span className="text-[var(--text-muted)]">—</span>}
                    </td>
                    <td className="py-3 px-4">
                      {entry.target_email ? (
                        <span>
                          {entry.target_email}
                          {entry.permission ? ` (${entry.permission})` : ''}
                        </span>
                      ) : entry.permission ? (
                        <span className="font-mono">{entry.permission}</span>
                      ) : (
                        <span className="text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                    <td
                      className="py-3 px-4 font-mono text-xs text-[var(--text-muted)]"
                      title={`prev: ${entry.prev_hash}\nentry: ${entry.entry_hash}`}
                    >
                      {entry.entry_hash.slice(0, 10)}…
                    </td>
                  </motion.tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards (< 768px) */}
      <div className="md:hidden space-y-2.5">
        {logs.length === 0 ? (
          <div className="p-8 rounded-2xl vault-glass text-center text-xs text-[var(--text-muted)]">
            {loading ? 'Loading audit timeline...' : 'No matching audit entries.'}
          </div>
        ) : (
          logs.map((entry) => (
            <div key={entry.id} className="p-4 rounded-2xl vault-glass space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[var(--text-muted)]">#{entry.seq}</span>
                <span
                  className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${
                    ACTION_STYLES[entry.action] ??
                    'bg-slate-500/15 text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  {entry.action}
                </span>
              </div>
              <div className="font-medium break-all">{entry.actor_email}</div>
              {entry.document_title && (
                <div className="text-[var(--text-secondary)] truncate">
                  Doc: {entry.document_title}
                </div>
              )}
              {entry.target_email && (
                <div className="text-[var(--text-muted)] break-all">
                  Target: {entry.target_email} {entry.permission ? `(${entry.permission})` : ''}
                </div>
              )}
              <div className="flex items-center justify-between text-xs font-mono text-[var(--text-muted)] pt-1">
                <span>{entry.occurred_at.slice(0, 19).replace('T', ' ')}</span>
                <span>{entry.entry_hash.slice(0, 10)}…</span>
              </div>
            </div>
          ))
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
