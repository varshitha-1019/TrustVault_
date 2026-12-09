import { motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Link2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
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
  upload: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border-cyan-500/30',
  share: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
  share_updated: 'bg-teal-500/15 text-teal-600 dark:text-teal-300 border-teal-500/30',
  revoke: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30',
  view: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
  download: 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/30',
  delete: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30',
  login: 'bg-slate-500/15 text-slate-700 dark:text-slate-200 border-slate-500/30',
  signup: 'bg-slate-500/15 text-slate-700 dark:text-slate-200 border-slate-500/30',
  logout: 'bg-slate-500/10 text-slate-500 dark:text-slate-400 border-slate-500/20',
  login_failed: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30',
  access_denied: 'bg-rose-600/20 text-rose-600 dark:text-rose-300 border-rose-500/40',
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
  const recentBlocks = [...logs].slice(0, 6).reverse();

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{title}</h2>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25">
              <Lock className="w-3 h-3" />
              Append-Only Ledger
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            SHA-256 hash-chained events guarded by database triggers &amp; 405 mutation blocks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={api.auditCsvExportUrl(isAdminView, {
              action: actionFilter || undefined,
              user: userFilter || undefined,
              from: fromDate || undefined,
              to: toDate || undefined,
            })}
            className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/10 bg-white/80 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </a>
          <button
            type="button"
            onClick={onRefresh}
            className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/10 bg-white/80 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-medium cursor-pointer"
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
              ? 'bg-emerald-500/10 border-emerald-500/30'
              : 'bg-rose-500/15 border-rose-500/40'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-medium">
              {verification.valid ? (
                <ShieldCheck className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />
              )}
              <span
                className={
                  verification.valid
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-rose-700 dark:text-rose-200'
                }
              >
                {verification.valid
                  ? `Chain verified ✓ (${verification.checkedCount} sequential SHA-256 blocks intact)`
                  : `Broken at #${verification.brokenAtSeq} — ${verification.reason}`}
              </span>
            </div>
            <span className="font-mono text-[11px] opacity-75">
              {verification.checkedCount} entries
            </span>
          </div>

          {recentBlocks.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {recentBlocks.map((block, i) => {
                const isBroken = !verification.valid && verification.brokenAtSeq === block.seq;
                return (
                  <div key={block.id} className="flex items-center gap-2 shrink-0">
                    <motion.div
                      initial={{ opacity: 0, scale: 0.92 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.25, delay: i * 0.04 }}
                      className={`px-3 py-2 rounded-xl border text-[11px] font-mono ${
                        isBroken
                          ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                          : 'bg-white/70 dark:bg-black/40 border-slate-200 dark:border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-semibold">#{block.seq}</span>
                        <span className="text-[10px] opacity-75">{block.action}</span>
                      </div>
                      <div className="text-[10px] opacity-70 mt-0.5">
                        {block.entry_hash.slice(0, 10)}…
                      </div>
                    </motion.div>
                    {i < recentBlocks.length - 1 && (
                      <Link2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" aria-hidden="true" />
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 p-3.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white/75 dark:bg-[#11131C]/75 backdrop-blur-xl">
          <select
            aria-label="Filter by action"
            value={actionFilter}
            onChange={(e) => onActionFilterChange?.(e.target.value)}
            className="min-h-11 px-3 py-2 rounded-xl bg-white dark:bg-black/40 border border-slate-300 dark:border-white/10 text-xs"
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
            className="min-h-11 px-3 py-2 rounded-xl bg-white dark:bg-black/40 border border-slate-300 dark:border-white/10 text-xs"
          />

          <input
            type="date"
            aria-label="From date"
            value={fromDate}
            onChange={(e) => onFromDateChange?.(e.target.value)}
            className="min-h-11 px-3 py-2 rounded-xl bg-white dark:bg-black/40 border border-slate-300 dark:border-white/10 text-xs"
          />

          <input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(e) => onToDateChange?.(e.target.value)}
            className="min-h-11 px-3 py-2 rounded-xl bg-white dark:bg-black/40 border border-slate-300 dark:border-white/10 text-xs"
          />
        </div>
      )}

      {/* Desktop Table */}
      <div className="hidden md:block rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#11131C]/80 backdrop-blur-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Seq</th>
                <th className="py-3 px-4">Timestamp (UTC)</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Document</th>
                <th className="py-3 px-4">Target / Level</th>
                <th className="py-3 px-4">Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/5 text-xs">
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Loading audit timeline...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No matching audit entries.
                  </td>
                </tr>
              ) : (
                logs.map((entry, idx) => (
                  <motion.tr
                    key={entry.id}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.18, delay: Math.min(idx * 0.02, 0.25) }}
                    className="hover:bg-slate-50 dark:hover:bg-white/[0.03]"
                  >
                    <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400">
                      #{entry.seq}
                    </td>
                    <td className="py-3 px-4 font-mono whitespace-nowrap">
                      {entry.occurred_at.replace('T', ' ').replace('Z', '')}
                    </td>
                    <td className="py-3 px-4">{entry.actor_email}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                          ACTION_STYLES[entry.action] ??
                          'bg-slate-500/10 text-slate-400 border-slate-500/20'
                        }`}
                      >
                        {entry.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 max-w-[180px] truncate">
                      {entry.document_title || <span className="text-slate-400">—</span>}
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
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td
                      className="py-3 px-4 font-mono text-[11px] text-slate-500 dark:text-slate-400"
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
          <div className="p-8 rounded-2xl border border-slate-200 dark:border-white/10 text-center text-xs text-slate-400">
            {loading ? 'Loading audit timeline...' : 'No matching audit entries.'}
          </div>
        ) : (
          logs.map((entry) => (
            <div
              key={entry.id}
              className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#11131C]/80 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-slate-500">#{entry.seq}</span>
                <span
                  className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                    ACTION_STYLES[entry.action] ??
                    'bg-slate-500/10 text-slate-400 border-slate-500/20'
                  }`}
                >
                  {entry.action}
                </span>
              </div>
              <div className="font-medium break-all">{entry.actor_email}</div>
              {entry.document_title && (
                <div className="text-slate-600 dark:text-slate-300 truncate">
                  Doc: {entry.document_title}
                </div>
              )}
              {entry.target_email && (
                <div className="text-slate-500 dark:text-slate-400 break-all">
                  Target: {entry.target_email} {entry.permission ? `(${entry.permission})` : ''}
                </div>
              )}
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1">
                <span>{entry.occurred_at.slice(0, 19).replace('T', ' ')}</span>
                <span>{entry.entry_hash.slice(0, 10)}…</span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Pagination */}
      {pagination && pagination.totalPages > 1 && onPageChange && (
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} events)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => onPageChange(pagination.page - 1)}
              className="min-h-11 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-white/10 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              Prev
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => onPageChange(pagination.page + 1)}
              className="min-h-11 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-white/10 disabled:opacity-40 cursor-pointer"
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
