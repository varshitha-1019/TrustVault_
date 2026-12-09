import { useCallback, useEffect, useState } from 'react';
import {
  FileText,
  FolderLock,
  Share2,
  ScrollText,
  Upload,
  LogOut,
  Eye,
  Download,
  Trash2,
  ShieldCheck,
  Users,
  X,
  AlertTriangle,
} from 'lucide-react';
import { api, ApiError } from './api';
import { AuditTrailView } from './components/AuditTrailView';
import { AuthScreen } from './components/AuthScreen';
import { DocumentViewerModal } from './components/DocumentViewerModal';
import { ShareModal } from './components/ShareModal';
import { UploadModal } from './components/UploadModal';
import type {
  AccessLevel,
  AuditLogEntry,
  AuditVerification,
  DocumentDetail,
  OwnedDocument,
  SharedDocument,
  User,
} from './types';

type Tab = 'owned' | 'shared' | 'audit';

interface ViewerState {
  document: DocumentDetail;
  accessLevel: AccessLevel;
  shareToken?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parseDeepLink(): { kind: 'document' | 'shareToken'; value: string } | null {
  const path = window.location.pathname;
  const docMatch = /^\/documents\/([^/]+)$/.exec(path);
  if (docMatch?.[1]) {
    return { kind: 'document', value: decodeURIComponent(docMatch[1]) };
  }
  const shareMatch = /^\/shared\/([^/]+)$/.exec(path);
  if (shareMatch?.[1]) {
    return { kind: 'shareToken', value: decodeURIComponent(shareMatch[1]) };
  }
  return null;
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [tab, setTab] = useState<Tab>('owned');
  const [ownedDocs, setOwnedDocs] = useState<OwnedDocument[]>([]);
  const [sharedDocs, setSharedDocs] = useState<SharedDocument[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditVerification, setAuditVerification] = useState<AuditVerification | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditFilter, setAuditFilter] = useState('');

  const [showUpload, setShowUpload] = useState(false);
  const [shareTarget, setShareTarget] = useState<OwnedDocument | null>(null);
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [docAuditModal, setDocAuditModal] = useState<{
    title: string;
    logs: AuditLogEntry[];
    verification: AuditVerification;
  } | null>(null);

  const [bannerError, setBannerError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getSession()
      .then((res) => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, []);

  const refreshDocuments = useCallback(async () => {
    if (!user) return;
    setDocsLoading(true);
    try {
      const [ownedRes, sharedRes] = await Promise.all([
        api.listOwnedDocuments(),
        api.listSharedDocuments(),
      ]);
      setOwnedDocs(ownedRes.documents);
      setSharedDocs(sharedRes.documents);
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Failed to load documents');
    } finally {
      setDocsLoading(false);
    }
  }, [user]);

  const refreshAudit = useCallback(async () => {
    if (!user) return;
    setAuditLoading(true);
    try {
      const res = await api.listAuditLogs(auditFilter ? { action: auditFilter } : undefined);
      setAuditLogs(res.logs);
      setAuditVerification(res.verification);
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Failed to load audit log');
    } finally {
      setAuditLoading(false);
    }
  }, [user, auditFilter]);

  useEffect(() => {
    if (!user) return;
    void refreshDocuments();
  }, [user, refreshDocuments]);

  useEffect(() => {
    if (!user || tab !== 'audit') return;
    void refreshAudit();
  }, [user, tab, refreshAudit]);

  // Handle deep links like /documents/:id or /shared/:token after auth
  useEffect(() => {
    if (!user) return;
    const link = parseDeepLink();
    if (!link) return;

    const openLink = async () => {
      try {
        if (link.kind === 'document') {
          const res = await api.getDocument(link.value);
          setViewer({ document: res.document, accessLevel: res.accessLevel });
        } else {
          const res = await api.getDocumentByToken(link.value);
          setViewer({
            document: res.document,
            accessLevel: res.accessLevel,
            shareToken: link.value,
          });
        }
      } catch (err) {
        setBannerError(
          err instanceof ApiError
            ? `Deep link refused: ${err.message}`
            : 'Unable to open shared link'
        );
      } finally {
        window.history.replaceState({}, '', '/');
      }
    };

    void openLink();
  }, [user]);

  async function handleOpenDocument(docId: string, shareToken?: string) {
    setBannerError(null);
    try {
      const res = shareToken
        ? await api.getDocumentByToken(shareToken)
        : await api.getDocument(docId);
      setViewer({
        document: res.document,
        accessLevel: res.accessLevel,
        shareToken,
      });
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Access denied');
      void refreshDocuments();
    }
  }

  async function handleOpenDocAudit(doc: OwnedDocument) {
    setBannerError(null);
    try {
      const res = await api.getDocumentAudit(doc.id);
      setDocAuditModal({
        title: `Audit Trail — ${doc.title}`,
        logs: res.logs,
        verification: res.verification,
      });
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Failed to load document audit');
    }
  }

  async function handleDeleteDocument(doc: OwnedDocument) {
    if (!window.confirm(`Permanently delete "${doc.title}"? All active shares will stop immediately.`)) {
      return;
    }
    setBannerError(null);
    try {
      await api.deleteDocument(doc.id);
      await refreshDocuments();
      if (tab === 'audit') await refreshAudit();
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Delete failed');
    }
  }

  async function handleLogout() {
    await api.logout();
    setUser(null);
    setOwnedDocs([]);
    setSharedDocs([]);
    setAuditLogs([]);
    setViewer(null);
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-sm text-slate-400">
        Verifying session...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={(u) => setUser(u)} />;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800 bg-slate-900/70 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-white tracking-tight">TrustVault</span>
                {user.role === 'admin' && (
                  <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    Admin
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Zero-Trust Document Sharing &amp; Append-Only Audit Ledger
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <div className="text-xs font-medium text-white">{user.name}</div>
              <div className="text-[11px] text-slate-400">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs text-slate-200 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <nav className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800 self-start">
            <button
              type="button"
              onClick={() => setTab('owned')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                tab === 'owned' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              <FolderLock className="w-4 h-4" />
              My Documents
              <span className="text-xs px-1.5 py-0.5 rounded-md bg-slate-950 text-slate-300">
                {ownedDocs.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTab('shared')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                tab === 'shared' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-4 h-4" />
              Shared With Me
              <span className="text-xs px-1.5 py-0.5 rounded-md bg-slate-950 text-slate-300">
                {sharedDocs.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                tab === 'audit' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              <ScrollText className="w-4 h-4" />
              Audit Trail
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setShowUpload(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium shadow-lg shadow-emerald-950/50 transition cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Upload Document
          </button>
        </div>

        {bannerError && (
          <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-sm text-rose-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{bannerError}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="text-rose-300 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {tab === 'owned' && (
          <div className="border border-slate-800 rounded-2xl bg-slate-900/60 overflow-hidden">
            {docsLoading && ownedDocs.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-400">Loading your vault...</div>
            ) : ownedDocs.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <FolderLock className="w-10 h-10 text-slate-600 mx-auto" />
                <p className="text-base font-medium text-white">No documents uploaded yet</p>
                <p className="text-sm text-slate-400 max-w-md mx-auto">
                  Upload a confidential document to store it privately and control exactly who can view or download it.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <th className="py-3.5 px-5">Document</th>
                      <th className="py-3.5 px-4">Size</th>
                      <th className="py-3.5 px-4">Visibility</th>
                      <th className="py-3.5 px-4">Uploaded</th>
                      <th className="py-3.5 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-sm">
                    {ownedDocs.map((doc) => (
                      <tr key={doc.id} className="hover:bg-slate-800/30 transition">
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3">
                            <FileText className="w-5 h-5 text-emerald-400 shrink-0" />
                            <div className="min-w-0">
                              <div className="font-medium text-white truncate max-w-xs">
                                {doc.title}
                              </div>
                              <div className="text-xs text-slate-400 truncate max-w-xs">
                                {doc.original_filename} • <span className="font-mono">{doc.id.slice(0, 8)}</span>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-300">
                          {formatBytes(doc.size_bytes)}
                        </td>
                        <td className="py-3.5 px-4">
                          {doc.active_shares_count === 0 ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700">
                              Private
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              Shared ({doc.active_shares_count})
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-400 whitespace-nowrap">
                          {new Date(doc.created_at).toLocaleString()}
                        </td>
                        <td className="py-3.5 px-5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenDocument(doc.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              View
                            </button>
                            <a
                              href={api.downloadUrl(doc.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download
                            </a>
                            <button
                              type="button"
                              onClick={() => setShareTarget(doc)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-xs text-emerald-300 cursor-pointer"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                              Share
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenDocAudit(doc)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs text-slate-300 cursor-pointer"
                            >
                              <ScrollText className="w-3.5 h-3.5" />
                              Audit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDocument(doc)}
                              title="Delete document"
                              className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === 'shared' && (
          <div className="border border-slate-800 rounded-2xl bg-slate-900/60 overflow-hidden">
            {sharedDocs.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <Users className="w-10 h-10 text-slate-600 mx-auto" />
                <p className="text-base font-medium text-white">Nothing shared with you</p>
                <p className="text-sm text-slate-400">
                  Documents shared with {user.email} will appear here immediately.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <th className="py-3.5 px-5">Document</th>
                      <th className="py-3.5 px-4">Owner</th>
                      <th className="py-3.5 px-4">Your Permission</th>
                      <th className="py-3.5 px-4">Shared At</th>
                      <th className="py-3.5 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-sm">
                    {sharedDocs.map((doc) => (
                      <tr key={doc.share_id} className="hover:bg-slate-800/30 transition">
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3">
                            <FileText className="w-5 h-5 text-sky-400 shrink-0" />
                            <div className="min-w-0">
                              <div className="font-medium text-white truncate max-w-xs">
                                {doc.title}
                              </div>
                              <div className="text-xs text-slate-400 truncate max-w-xs">
                                {doc.original_filename} • {formatBytes(doc.size_bytes)}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          <div className="text-slate-200">{doc.owner_name}</div>
                          <div className="text-slate-400">{doc.owner_email}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          {doc.permission === 'view' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              <Eye className="w-3 h-3" />
                              View Only
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              <Download className="w-3 h-3" />
                              View &amp; Download
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-400 whitespace-nowrap">
                          {new Date(doc.shared_at).toLocaleString()}
                        </td>
                        <td className="py-3.5 px-5">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleOpenDocument(doc.document_id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Open
                            </button>
                            {doc.permission === 'download' && (
                              <a
                                href={api.downloadUrl(doc.document_id)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs text-white"
                              >
                                <Download className="w-3.5 h-3.5" />
                                Download
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === 'audit' && (
          <AuditTrailView
            logs={auditLogs}
            verification={auditVerification}
            loading={auditLoading}
            actionFilter={auditFilter}
            onActionFilterChange={setAuditFilter}
            onRefresh={refreshAudit}
            title={user.role === 'admin' ? 'System-Wide Audit Trail' : 'My Documents Audit Trail'}
          />
        )}
      </main>

      {showUpload && (
        <UploadModal
          onClose={() => setShowUpload(false)}
          onUploaded={() => {
            void refreshDocuments();
            if (tab === 'audit') void refreshAudit();
          }}
        />
      )}

      {shareTarget && (
        <ShareModal
          document={shareTarget}
          onClose={() => setShareTarget(null)}
          onChanged={() => {
            void refreshDocuments();
            if (tab === 'audit') void refreshAudit();
          }}
        />
      )}

      {viewer && (
        <DocumentViewerModal
          document={viewer.document}
          accessLevel={viewer.accessLevel}
          shareToken={viewer.shareToken}
          viewerEmail={user.email}
          onClose={() => {
            setViewer(null);
            if (tab === 'audit') void refreshAudit();
          }}
        />
      )}

      {docAuditModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDocAuditModal(null);
          }}
        >
          <div className="w-full max-w-5xl max-h-[85vh] overflow-auto bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setDocAuditModal(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <AuditTrailView
              logs={docAuditModal.logs}
              verification={docAuditModal.verification}
              loading={false}
              actionFilter=""
              onRefresh={() => {}}
              title={docAuditModal.title}
            />
          </div>
        </div>
      )}
    </div>
  );
}
export default App;
