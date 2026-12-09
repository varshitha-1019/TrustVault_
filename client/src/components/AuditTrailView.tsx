import { ShieldCheck, ShieldAlert, RefreshCw, Lock } from 'lucide-react';
import type { AuditLogEntry, AuditVerification } from '../types';

interface AuditTrailViewProps {
  logs: AuditLogEntry[];
  verification: AuditVerification | null;
  loading: boolean;
  actionFilter: string;
  onActionFilterChange?: (action: string) => void;
  onRefresh: () => void;
  title?: string;
}

const ACTION_STYLES: Record<string, string> = {
  upload: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  share: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  share_updated: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
  revoke: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  view: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  download: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  delete: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  login: 'bg-slate-500/20 text-slate-200 border-slate-600/40',
  signup: 'bg-slate-500/20 text-slate-200 border-slate-600/40',
  logout: 'bg-slate-500/15 text-slate-400 border-slate-700',
  login_failed: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  access_denied: 'bg-rose-600/20 text-rose-300 border-rose-500/40',
};

export function AuditTrailView({
  logs,
  verification,
  loading,
  actionFilter,
  onActionFilterChange,
  onRefresh,
  title = 'Immutable Audit Trail',
}: AuditTrailViewProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-white">{title}</h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-800 text-slate-300 border border-slate-700">
              <Lock className="w-3 h-3 text-emerald-400" />
              Append-Only
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Every security event is cryptographically hash-chained and protected against updates or deletions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {onActionFilterChange && (
            <select
              value={actionFilter}
              onChange={(e) => onActionFilterChange(e.target.value)}
              className="px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-200"
            >
              <option value="">All Actions</option>
              <option value="upload">Upload</option>
              <option value="share">Share</option>
              <option value="share_updated">Share Updated</option>
              <option value="revoke">Revoke</option>
              <option value="view">View</option>
              <option value="download">Download</option>
              <option value="delete">Delete</option>
              <option value="login">Login</option>
              <option value="access_denied">Access Denied</option>
            </select>
          )}
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {verification && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
            verification.valid
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {verification.valid ? (
              <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" />
            )}
            <span>
              {verification.valid
                ? `SHA-256 Hash Chain Verified: all ${verification.checkedCount} ledger entries intact with zero gaps.`
                : `Ledger Integrity Alert: ${verification.reason}`}
            </span>
          </div>
          <span className="font-mono text-[11px] opacity-75">
            {verification.checkedCount} total events
          </span>
        </div>
      )}

      <div className="border border-slate-800 rounded-xl bg-slate-900/60 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="py-3 px-4">Seq</th>
                <th className="py-3 px-4">Timestamp (UTC)</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Document</th>
                <th className="py-3 px-4">Target / Details</th>
                <th className="py-3 px-4">Entry Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs">
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Loading audit trail...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No audit events recorded for this filter.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-800/30 transition">
                    <td className="py-3 px-4 font-mono text-slate-400">#{entry.seq}</td>
                    <td className="py-3 px-4 font-mono text-slate-300 whitespace-nowrap">
                      {entry.occurred_at.replace('T', ' ').replace('Z', '')}
                    </td>
                    <td className="py-3 px-4 text-slate-200">{entry.actor_email}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                          ACTION_STYLES[entry.action] ??
                          'bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        {entry.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-200 max-w-[200px] truncate">
                      {entry.document_title ? (
                        <span title={entry.document_id ?? undefined}>{entry.document_title}</span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-300">
                      {entry.target_email ? (
                        <span>
                          {entry.target_email}
                          {entry.permission ? ` (${entry.permission})` : ''}
                        </span>
                      ) : entry.permission ? (
                        <span>level: {entry.permission}</span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td
                      className="py-3 px-4 font-mono text-[11px] text-slate-400"
                      title={`prev: ${entry.prev_hash}\nhash: ${entry.entry_hash}`}
                    >
                      {entry.entry_hash.slice(0, 12)}…
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
