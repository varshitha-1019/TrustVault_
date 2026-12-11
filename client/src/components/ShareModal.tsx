import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  CalendarClock,
  Check,
  CheckCircle2,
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
import { COPY, formatExpiryStatus, toPlainErrorMessage } from '../copy';
import type { DocumentShare, OwnedDocument, SharePermission } from '../types';
import { getAvatarGradient, getInitials, SEMANTIC_BADGE } from '../uiUtils';
import { FocusDialog } from './FocusDialog';
import { HelpTip } from './HelpTip';

interface ShareModalProps {
  document: OwnedDocument;
  onClose: () => void;
  onChanged: () => void;
}

type ExpiryPreset = 'never' | '1d' | '7d' | '30d' | 'custom';

function presetToIso(preset: ExpiryPreset, customValue: string): string | null {
  if (preset === 'never') return null;
  if (preset === 'custom') {
    if (!customValue) return null;
    const d = new Date(customValue);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const days = preset === '1d' ? 1 : preset === '7d' ? 7 : 30;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export function ShareModal({ document, onClose, onChanged }: ShareModalProps) {
  const reducedMotion = useReducedMotion();
  const [shares, setShares] = useState<DocumentShare[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [permission, setPermission] = useState<SharePermission>('view');
  const [expiryPreset, setExpiryPreset] = useState<ExpiryPreset>('never');
  const [customExpiry, setCustomExpiry] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [justGranted, setJustGranted] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [editingExpiryId, setEditingExpiryId] = useState<string | null>(null);
  const [editPreset, setEditPreset] = useState<ExpiryPreset>('7d');
  const [editCustom, setEditCustom] = useState('');
  const [lockState, setLockState] = useState<'locked' | 'unlocked'>('locked');

  const loadShares = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listShares(document.id);
      setShares(res.shares);
      setLockState(res.shares.length > 0 ? 'unlocked' : 'locked');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? toPlainErrorMessage(err.message, err.status)
          : COPY.errors.generic
      );
    } finally {
      setLoading(false);
    }
  }, [document.id]);

  useEffect(() => {
    void loadShares();
  }, [loadShares]);

  async function handleGrant(e: FormEvent) {
    e.preventDefault();
    if (expiryPreset === 'custom' && !customExpiry) {
      setError('Please pick a date and time for when access should end.');
      return;
    }
    const expiresAt = presetToIso(expiryPreset, customExpiry);
    if (expiresAt && Date.parse(expiresAt) <= Date.now()) {
      setError('Please choose an end date in the future.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await api.grantOrUpdateShare(document.id, email, permission, expiresAt);
      setLockState('unlocked');
      setJustGranted(true);
      window.setTimeout(() => setJustGranted(false), 1200);
      toast.success(`Shared "${document.title}" with ${email} (${COPY.permissions[permission]})`);
      setEmail('');
      setExpiryPreset('never');
      setCustomExpiry('');
      await loadShares();
      onChanged();
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? toPlainErrorMessage(err.message, err.status)
          : COPY.errors.generic;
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
      toast.success(`Updated ${share.grantee_email} to ${COPY.permissions[nextPerm]}`);
      await loadShares();
      onChanged();
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? toPlainErrorMessage(err.message, err.status)
          : COPY.errors.generic;
      setError(msg);
      toast.error(msg);
    }
  }

  async function handleSaveExpiry(share: DocumentShare) {
    if (editPreset === 'custom' && !editCustom) {
      setError('Please pick a date and time for when access should end.');
      return;
    }
    const nextExpiresAt = presetToIso(editPreset, editCustom);
    if (nextExpiresAt && Date.parse(nextExpiresAt) <= Date.now()) {
      setError('Please choose an end date in the future.');
      return;
    }

    setError(null);
    try {
      await api.grantOrUpdateShare(
        document.id,
        share.grantee_email,
        share.permission,
        nextExpiresAt
      );
      setEditingExpiryId(null);
      toast.success(
        nextExpiresAt
          ? `Updated access end date for ${share.grantee_email}`
          : `Set ${share.grantee_email}'s access to never expire`
      );
      await loadShares();
      onChanged();
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? toPlainErrorMessage(err.message, err.status)
          : COPY.errors.generic;
      setError(msg);
      toast.error(msg);
    }
  }

  async function handleRemoveAccess(share: DocumentShare) {
    setError(null);
    try {
      await api.revokeShare(document.id, share.grantee_user_id);
      setConfirmRemoveId(null);
      setLockState('locked');
      toast.success(`Removed access for ${share.grantee_email}`);
      await loadShares();
      onChanged();
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? toPlainErrorMessage(err.message, err.status)
          : COPY.errors.generic;
      setError(msg);
      toast.error(msg);
    }
  }

  async function copyPrivateLink(share: DocumentShare) {
    const url = `${window.location.origin}/shared/${share.share_token}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(share.id);
    toast.success('Copied private link (only works for people you shared with)');
    setTimeout(() => setCopiedId(null), 2000);
  }

  return (
    <FocusDialog onClose={onClose} labelledBy="share-dialog-title" maxWidthClass="max-w-2xl">
      <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-3 min-w-0">
          <motion.div
            key={lockState}
            initial={reducedMotion ? false : { scale: 0.78, rotate: -14 }}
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
              Share — {document.title}
            </h2>
            <p className="text-xs text-[var(--text-muted)] truncate">
              Choose who can see this file and when access ends
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close share window"
          className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-5 sm:p-6 space-y-6">
        <form onSubmit={handleGrant} className="space-y-3">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="share-colleague-email"
              className="text-xs font-semibold text-[var(--text-secondary)]"
            >
              Share with a person
            </label>
            <HelpTip label="About permission levels" text={COPY.tooltips.permissionLevels} />
          </div>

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
                    className={`min-h-11 px-3 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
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
                    {level === 'view' ? 'View only' : 'View & download'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Access ends on... */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                <CalendarClock className="w-3.5 h-3.5 text-indigo-500" />
                Access ends on:
                <HelpTip label="About access end dates" text={COPY.tooltips.accessEndDate} />
              </span>
              <select
                aria-label="Access ends on"
                value={expiryPreset}
                onChange={(e) => setExpiryPreset(e.target.value as ExpiryPreset)}
                className="min-h-11 px-3 py-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)]"
              >
                <option value="never">Never</option>
                <option value="1d">In 1 day</option>
                <option value="7d">In 7 days</option>
                <option value="30d">In 30 days</option>
                <option value="custom">Custom date &amp; time</option>
              </select>

              {expiryPreset === 'custom' && (
                <input
                  type="datetime-local"
                  aria-label="Custom end date and time"
                  value={customExpiry}
                  onChange={(e) => setCustomExpiry(e.target.value)}
                  className="min-h-11 px-3 py-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)]"
                />
              )}
            </div>

            <motion.button
              whileTap={{ scale: 0.98 }}
              type="submit"
              disabled={submitting}
              className="min-h-11 inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-110 disabled:opacity-50 text-white text-sm font-medium cursor-pointer tv-btn-sheen shrink-0"
            >
              {justGranted ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                  Shared!
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  {submitting ? 'Sharing...' : 'Share'}
                </>
              )}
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
              People with access ({shares.length})
            </h3>
            <span className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1">
              {COPY.tooltips.privateLink}
              <HelpTip label="About private links" text={COPY.tooltips.privateLink} />
            </span>
          </div>

          {loading ? (
            <div className="space-y-2">
              <div className="h-14 rounded-xl bg-slate-200 dark:bg-white/5 animate-pulse" />
              <div className="h-14 rounded-xl bg-slate-200 dark:bg-white/5 animate-pulse" />
            </div>
          ) : shares.length === 0 ? (
            <div className="p-5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] text-center">
              Only you can see this file right now.
            </div>
          ) : (
            <div className="space-y-2.5">
              <AnimatePresence initial={false}>
                {shares.map((share) => {
                  const expiry = formatExpiryStatus(share.expires_at);
                  const isEditingExpiry = editingExpiryId === share.id;

                  return (
                    <motion.div
                      key={share.id}
                      layout
                      initial={{ opacity: 0, y: 8, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, x: -20, scale: 0.96 }}
                      transition={{ duration: 0.2 }}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)] p-3.5 space-y-3"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div
                              aria-hidden="true"
                              className={`w-10 h-10 rounded-xl bg-gradient-to-br ${getAvatarGradient(
                                share.grantee_email
                              )} flex items-center justify-center text-xs font-bold text-white shadow-sm shrink-0`}
                            >
                              {getInitials(share.grantee_name, share.grantee_email)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold truncate">
                                {share.grantee_name}
                              </div>
                              <div className="text-xs text-[var(--text-muted)] truncate">
                                {share.grantee_email}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <span
                              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                                share.permission === 'view'
                                  ? SEMANTIC_BADGE.view
                                  : SEMANTIC_BADGE.download
                              }`}
                            >
                              {COPY.permissions[share.permission]}
                            </span>
                            {expiry.hasExpiry && (
                              <span
                                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                                  expiry.expired
                                    ? SEMANTIC_BADGE.revoked
                                    : 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/35'
                                }`}
                              >
                                {expiry.label}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Permission for ${share.grantee_email}`}
                            value={share.permission}
                            onChange={(e) =>
                              handlePermissionChange(share, e.target.value as SharePermission)
                            }
                            className="min-h-11 px-2.5 py-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)]"
                          >
                            <option value="view">{COPY.permissions.view}</option>
                            <option value="download">{COPY.permissions.download}</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingExpiryId(isEditingExpiry ? null : share.id);
                              setEditPreset('7d');
                            }}
                            className="min-h-11 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-strong)] text-xs hover:bg-[var(--bg-elevated)] cursor-pointer"
                          >
                            <CalendarClock className="w-3.5 h-3.5" />
                            Change end date
                          </button>

                          <button
                            type="button"
                            onClick={() => copyPrivateLink(share)}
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
                                Copy private link
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(share.id)}
                            className="min-h-11 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200 font-medium cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove access
                          </button>
                        </div>
                      </div>

                      {isEditingExpiry && (
                        <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs">
                          <select
                            aria-label={`New end date for ${share.grantee_email}`}
                            value={editPreset}
                            onChange={(e) => setEditPreset(e.target.value as ExpiryPreset)}
                            className="min-h-11 px-2.5 py-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs"
                          >
                            <option value="never">Never expires</option>
                            <option value="1d">Ends in 1 day</option>
                            <option value="7d">Ends in 7 days</option>
                            <option value="30d">Ends in 30 days</option>
                            <option value="custom">Custom date &amp; time</option>
                          </select>
                          {editPreset === 'custom' && (
                            <input
                              type="datetime-local"
                              aria-label="Custom end date"
                              value={editCustom}
                              onChange={(e) => setEditCustom(e.target.value)}
                              className="min-h-11 px-2.5 py-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border-strong)] text-xs"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => handleSaveExpiry(share)}
                            className="min-h-11 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium cursor-pointer"
                          >
                            Save end date
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingExpiryId(null)}
                            className="min-h-11 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                      {confirmRemoveId === share.id && (
                        <motion.div
                          initial={{ opacity: 0, x: -4 }}
                          animate={{ opacity: 1, x: [0, -3, 3, -2, 0] }}
                          transition={{ duration: 0.28 }}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs"
                        >
                          <span className="inline-flex items-center gap-1.5 text-rose-800 dark:text-rose-200 font-medium">
                            <ShieldAlert className="w-4 h-4 shrink-0" />
                            Remove access for {share.grantee_email} right now?
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveId(null)}
                              className="min-h-11 px-3 py-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] cursor-pointer"
                            >
                              Keep access
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveAccess(share)}
                              className="min-h-11 px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-medium cursor-pointer"
                            >
                              Yes, remove access
                            </button>
                          </div>
                        </motion.div>
                      )}
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>
    </FocusDialog>
  );
}
export default ShareModal;
