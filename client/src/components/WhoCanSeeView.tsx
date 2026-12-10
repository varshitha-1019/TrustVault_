import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { FileText, Search, ShieldAlert, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api';
import { COPY, formatExpiryStatus, toPlainErrorMessage } from '../copy';
import type { DocumentShare, OwnedDocument } from '../types';
import { getAvatarGradient, getInitials, SEMANTIC_BADGE } from '../uiUtils';
import { FocusDialog } from './FocusDialog';
import { SharedEmptyIllustration } from './Illustrations';

interface PersonAccessGroup {
  userId: string;
  email: string;
  name: string;
  items: {
    doc: OwnedDocument;
    share: DocumentShare;
  }[];
}

interface WhoCanSeeViewProps {
  ownedDocs: OwnedDocument[];
  onOpenDocument: (docId: string) => void;
  onChanged: () => void;
}

export function WhoCanSeeView({ ownedDocs, onOpenDocument, onChanged }: WhoCanSeeViewProps) {
  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<PersonAccessGroup[]>([]);
  const [query, setQuery] = useState('');
  const [confirmPerson, setConfirmPerson] = useState<PersonAccessGroup | null>(null);
  const [removing, setRemoving] = useState(false);

  const loadAllShares = useCallback(async () => {
    setLoading(true);
    try {
      const sharePairs = await Promise.all(
        ownedDocs.map(async (doc) => {
          const res = await api.listShares(doc.id);
          return { doc, shares: res.shares };
        })
      );

      const map = new Map<string, PersonAccessGroup>();
      for (const { doc, shares } of sharePairs) {
        for (const share of shares) {
          const existing = map.get(share.grantee_user_id);
          if (existing) {
            existing.items.push({ doc, share });
          } else {
            map.set(share.grantee_user_id, {
              userId: share.grantee_user_id,
              email: share.grantee_email,
              name: share.grantee_name,
              items: [{ doc, share }],
            });
          }
        }
      }

      setGroups(
        Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
      );
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? toPlainErrorMessage(err.message, err.status)
          : COPY.errors.generic
      );
    } finally {
      setLoading(false);
    }
  }, [ownedDocs]);

  useEffect(() => {
    void loadAllShares();
  }, [loadAllShares]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.email.toLowerCase().includes(q) ||
        g.items.some((item) => item.doc.title.toLowerCase().includes(q))
    );
  }, [groups, query]);

  const uniqueSharedFileCount = useMemo(() => {
    const ids = new Set<string>();
    for (const g of groups) {
      for (const item of g.items) {
        ids.add(item.doc.id);
      }
    }
    return ids.size;
  }, [groups]);

  async function handleRemoveAllForPerson() {
    if (!confirmPerson) return;
    const person = confirmPerson;
    setRemoving(true);
    try {
      for (const item of person.items) {
        await api.revokeShare(item.doc.id, person.userId);
      }
      toast.success(`Removed all access for ${person.name} (${person.items.length} files)`);
      setConfirmPerson(null);
      await loadAllShares();
      onChanged();
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? toPlainErrorMessage(err.message, err.status)
          : COPY.errors.generic
      );
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-600 dark:text-cyan-300" />
            {COPY.nav.people}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
            {groups.length === 0
              ? 'All of your files are private right now.'
              : `${groups.length} ${groups.length === 1 ? 'person' : 'people'} can see ${uniqueSharedFileCount} of your ${uniqueSharedFileCount === 1 ? 'file' : 'files'}`}
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Search people or files"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by person or file name..."
            className="w-full min-h-11 pl-10 pr-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs sm:text-sm text-[var(--text-primary)]"
          />
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          <div className="h-28 rounded-2xl bg-slate-200 dark:bg-white/5 animate-pulse" />
          <div className="h-28 rounded-2xl bg-slate-200 dark:bg-white/5 animate-pulse" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[var(--border-strong)] vault-glass p-10 text-center space-y-2">
          <SharedEmptyIllustration />
          <h3 className="text-base font-semibold">
            {query ? 'No matching people found' : COPY.emptyStates.peopleTitle}
          </h3>
          <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
            {query ? 'Try a different name, email, or file title.' : COPY.emptyStates.peopleDesc}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filtered.map((person, idx) => (
            <motion.div
              key={person.userId}
              data-person={person.email}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: idx * 0.03 }}
              className="rounded-2xl vault-glass p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    aria-hidden="true"
                    className={`w-11 h-11 rounded-xl bg-gradient-to-br ${getAvatarGradient(
                      person.email
                    )} flex items-center justify-center text-sm font-bold text-white shrink-0`}
                  >
                    {getInitials(person.name, person.email)}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-sm sm:text-base truncate">{person.name}</div>
                    <div className="text-xs text-[var(--text-muted)] truncate">
                      {person.email} • Can access {person.items.length}{' '}
                      {person.items.length === 1 ? 'file' : 'files'}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setConfirmPerson(person)}
                  className="min-h-11 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-xs font-semibold text-rose-800 dark:text-rose-200 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove all access
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                {person.items.map(({ doc, share }) => {
                  const expiry = formatExpiryStatus(share.expires_at);
                  return (
                    <div
                      key={share.id}
                      className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)] flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenDocument(doc.id)}
                        className="min-h-11 flex items-center gap-2 min-w-0 text-left hover:underline cursor-pointer"
                      >
                        <FileText className="w-4 h-4 text-indigo-500 shrink-0" />
                        <span className="text-xs font-medium truncate">{doc.title}</span>
                      </button>

                      <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                            share.permission === 'view'
                              ? SEMANTIC_BADGE.view
                              : SEMANTIC_BADGE.download
                          }`}
                        >
                          {COPY.permissions[share.permission]}
                        </span>
                        {expiry.hasExpiry && (
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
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
                  );
                })}
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {confirmPerson && (
        <FocusDialog
          onClose={() => setConfirmPerson(null)}
          labelledBy="remove-all-person-title"
          maxWidthClass="max-w-md"
        >
          <div className="p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-600 dark:text-rose-300 shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h3 id="remove-all-person-title" className="text-base font-semibold">
                  Remove all access for {confirmPerson.name}?
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  They will immediately lose access to {confirmPerson.items.length}{' '}
                  {confirmPerson.items.length === 1 ? 'file' : 'files'}, and every old link will stop working.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmPerson(null)}
                className="min-h-11 px-4 rounded-xl border border-[var(--border-strong)] text-sm cursor-pointer"
              >
                Keep access
              </button>
              <button
                type="button"
                disabled={removing}
                onClick={handleRemoveAllForPerson}
                className="min-h-11 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
              >
                {removing ? 'Removing...' : 'Remove all access'}
              </button>
            </div>
          </div>
        </FocusDialog>
      )}
    </div>
  );
}
export default WhoCanSeeView;
