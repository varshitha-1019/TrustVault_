import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Copy,
  Download,
  Eye,
  Lock,
  ShieldAlert,
  Trash2,
  Unlock,
  UserPlus,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api';
import type { DocumentShare, OwnedDocument, SharePermission } from '../types';
import { getAvatarGradient, getInitials, SEMANTIC_BADGE } from '../uiUtils';
import { FocusDialog } from './FocusDialog';

interface ShareModalProps {
  document: OwnedDocument;
  onClose: () => void;
  onChanged: () => void;
}

export function ShareModal({ document, onClose, onChanged }: ShareModalProps) {
  const [shares, setShares] = useState<DocumentShare[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [permission, setPermission] = useState<SharePermission>('view');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [lockState, setLockState] = useState<'locked' | 'unlocked'>('locked');

  const loadShares = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listShares(document.id);
      setShares(res.shares);
      setLockState(res.shares.length > 0 ? 'unlocked' : 'locked');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load shares');
    } finally {
      setLoading(false);
    }
  }, [document.id]);

  useEffect(() => {
    void loadShares();
  }, [loadShares]);

  async function handleGrant(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.grantOrUpdateShare(document.id, email, permission);
      setLockState('unlocked');
      toast.success(`Granted ${permission.toUpperCase()} access to ${email}`);
      setEmail('');
      await loadShares();
      onChanged();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to share document';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePermissionChange(share: DocumentShare, nextPerm: SharePermission) {
    setError(null);
    try {
      await api.grantOrUpdateShare(document.id, share.grantee_email, nextPerm);
      toast.success(`Updated ${share.grantee_email} to ${nextPerm.toUpperCase()}`);
      await loadShares();
      onChanged();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to update permission';
      setError(msg);
      toast.error(msg);
    }
  }

  async function handleRevoke(share: DocumentShare) {
    setError(null);
    try {
      await api.revokeShare(document.id, share.grantee_user_id);
      setConfirmRevokeId(null);
      setLockState('locked');
      toast.success(`Revoked access for ${share.grantee_email} immediately`);
      await loadShares();
      onChanged();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to revoke access';
      setError(msg);
      toast.error(msg);
    }
  }

  async function copyShareLink(share: DocumentShare) {
    const url = `${window.location.origin}/shared/${share.share_token}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(share.id);
    toast.success('Colleague share link copied');
    setTimeout(() => setCopiedId(null), 2000);
  }

  return (
    <FocusDialog onClose={onClose} labelledBy="share-dialog-title" maxWidthClass="max-w-2xl">
      <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-3 min-w-0">
          <motion.div
            key={lockState}
            initial={{ scale: 0.78, rotate: -14 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 20 }}
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
              lockState === 'unlocked'
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                : 'bg-indigo-500/15 border-indigo-500/35 text-indigo-700 dark:text-cyan-300'
            }`}
          >
            {lockState === 'unlocked' ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
          </motion.div>
          <div className="min-w-0">
            <h2 id="share-dialog-title" className="text-base font-semibold truncate">
              Share &amp; Access — {document.title}
            </h2>
            <p className="text-xs font-mono text-[var(--text-muted)] truncate">{document.id}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close share dialog"
          className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-5 sm:p-6 space-y-6">
        <form onSubmit={handleGrant} className="space-y-3">
          <label
            htmlFor="share-colleague-email"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Grant Colleague Access
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="share-colleague-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="colleague@company.com"
              className="flex-1 min-h-11 px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)]"
            />

            {/* VIEW / DOWNLOAD segmented control */}
            <div
              role="radiogroup"
              aria-label="Permission level"
              className="grid grid-cols-2 p-1 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)] shrink-0"
            >
              {(['view', 'download'] as const).map((level) => {
                const selected = permission === level;
                return (
                  <button
                    key={level}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setPermission(level)}
                    className={`min-h-11 px-3.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      selected
                        ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow border border-[var(--border-subtle)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {level === 'view' ? (
                      <Eye className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-300" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-300" />
                    )}
                    {level.toUpperCase()}
                  </button>
                );
              })}
            </div>

            <motion.button
              whileTap={{ scale: 0.98 }}
              type="submit"
              disabled={submitting}
              className="min-h-11 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-110 disabled:opacity-50 text-white text-sm font-medium cursor-pointer tv-btn-sheen"
            >
              <UserPlus className="w-4 h-4" />
              {submitting ? 'Granting...' : 'Grant'}
            </motion.button>
          </div>
        </form>

        {error && (
          <div
            role="alert"
            aria-live="polite"
            className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200 font-medium"
          >
            {error}
          </div>
        )}

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Active Grants ({shares.length})
            </h3>
            <span className="text-xs text-[var(--text-muted)]">
              Revoking kills all direct URLs &amp; share tokens immediately
            </span>
          </div>

          {loading ? (
            <div className="space-y-2">
              <div className="h-14 rounded-xl bg-slate-200 dark:bg-white/5 animate-pulse" />
              <div className="h-14 rounded-xl bg-slate-200 dark:bg-white/5 animate-pulse" />
            </div>
          ) : shares.length === 0 ? (
            <div className="p-5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] text-center">
              Document is private — nobody else can reach it.
            </div>
          ) : (
            <div className="space-y-2.5">
              <AnimatePresence initial={false}>
                {shares.map((share) => (
                  <motion.div
                    key={share.id}
                    layout
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, x: -20, scale: 0.96 }}
                    transition={{ duration: 0.2 }}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)] p-3.5 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          aria-hidden="true"
                          className={`w-10 h-10 rounded-xl bg-gradient-to-br ${getAvatarGradient(
                            share.grantee_email
                          )} flex items-center justify-center text-xs font-bold text-white shadow-sm shrink-0`}
                        >
                          {getInitials(share.grantee_name, share.grantee_email)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium truncate">
                              {share.grantee_name}
                            </span>
                            <span
                              className={`font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                share.permission === 'view'
                                  ? SEMANTIC_BADGE.view
                                  : SEMANTIC_BADGE.download
                              }`}
                            >
                              {share.permission.toUpperCase()}
                            </span>
                          </div>
                          <div className="text-xs text-[var(--text-muted)] truncate">
                            {share.grantee_email}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                          aria-label={`Permission for ${share.grantee_email}`}
                          value={share.permission}
                          onChange={(e) =>
                            handlePermissionChange(share, e.target.value as SharePermission)
                          }
                          className="min-h-11 px-2.5 py-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)]"
                        >
                          <option value="view">VIEW</option>
                          <option value="download">DOWNLOAD</option>
                        </select>

                        <button
                          type="button"
                          onClick={() => copyShareLink(share)}
                          className="min-h-11 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-strong)] text-xs hover:bg-[var(--bg-elevated)] cursor-pointer"
                        >
                          {copiedId === share.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy Link
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => setConfirmRevokeId(share.id)}
                          className="min-h-11 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200 font-medium cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Revoke
                        </button>
                      </div>
                    </div>

                    {confirmRevokeId === share.id && (
                      <motion.div
                        initial={{ opacity: 0, x: -4 }}
                        animate={{ opacity: 1, x: [0, -3, 3, -2, 0] }}
                        transition={{ duration: 0.28 }}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs"
                      >
                        <span className="inline-flex items-center gap-1.5 text-rose-800 dark:text-rose-200 font-medium">
                          <ShieldAlert className="w-4 h-4 shrink-0" />
                          Immediately revoke {share.grantee_email}?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeId(null)}
                            className="min-h-11 px-3 py-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] cursor-pointer"
                          >
                            Keep
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevoke(share)}
                            className="min-h-11 px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-medium cursor-pointer"
                          >
                            Confirm Revoke
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>
    </FocusDialog>
  );
}
export default ShareModal;
