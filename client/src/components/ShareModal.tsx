import { useEffect, useState, type FormEvent } from 'react';
import { Copy, Check, Share2, Trash2, UserPlus, X } from 'lucide-react';
import { api, ApiError } from '../api';
import type { DocumentShare, OwnedDocument, SharePermission } from '../types';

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

  async function loadShares() {
    setLoading(true);
    try {
      const res = await api.listShares(document.id);
      setShares(res.shares);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load shares');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadShares();
  }, [document.id]);

  async function handleGrant(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.grantOrUpdateShare(document.id, email, permission);
      setEmail('');
      await loadShares();
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to share document');
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePermissionChange(share: DocumentShare, nextPerm: SharePermission) {
    setError(null);
    try {
      await api.grantOrUpdateShare(document.id, share.grantee_email, nextPerm);
      await loadShares();
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update permission');
    }
  }

  async function handleRevoke(targetUserId: string) {
    setError(null);
    try {
      await api.revokeShare(document.id, targetUserId);
      await loadShares();
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to revoke access');
    }
  }

  async function copyShareLink(share: DocumentShare) {
    const url = `${window.location.origin}/shared/${share.share_token}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(share.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <Share2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-white truncate">
                Manage Access — {document.title}
              </h2>
              <p className="text-xs text-slate-400 truncate">ID: {document.id}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <form onSubmit={handleGrant} className="space-y-3">
            <label className="block text-xs font-medium text-slate-300">
              Grant Access to a Colleague
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="colleague@company.com"
                className="flex-1 px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
              />
              <select
                value={permission}
                onChange={(e) => setPermission(e.target.value as SharePermission)}
                className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
              >
                <option value="view">View only</option>
                <option value="download">View &amp; Download</option>
              </select>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                {submitting ? 'Sharing...' : 'Share'}
              </button>
            </div>
          </form>

          {error && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Active Access Grants ({shares.length})
              </h3>
              <span className="text-xs text-slate-500">
                Revoking takes effect immediately on all URLs &amp; tokens
              </span>
            </div>

            {loading ? (
              <p className="text-sm text-slate-400 py-4">Loading access list...</p>
            ) : shares.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 text-sm text-slate-400 text-center">
                Private — not shared with anyone yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl bg-slate-950/50">
                {shares.map((share) => (
                  <div
                    key={share.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white truncate">
                        {share.grantee_name}
                      </div>
                      <div className="text-xs text-slate-400 truncate">{share.grantee_email}</div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        aria-label={`Permission for ${share.grantee_email}`}
                        value={share.permission}
                        onChange={(e) =>
                          handlePermissionChange(share, e.target.value as SharePermission)
                        }
                        className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-200"
                      >
                        <option value="view">View only</option>
                        <option value="download">View &amp; Download</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => copyShareLink(share)}
                        title="Copy colleague's personal share link"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                      >
                        {copiedId === share.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Link
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRevoke(share.grantee_user_id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Revoke
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
