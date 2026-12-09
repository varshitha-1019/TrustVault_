import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  Download,
  Eye,
  FileText,
  FolderLock,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { api, ApiError, type AuditPagination } from './api';
import { AnimatedCounter } from './components/AnimatedCounter';
import { AuditTrailView } from './components/AuditTrailView';
import { AuthScreen } from './components/AuthScreen';
import { DocumentViewPage } from './components/DocumentViewPage';
import { FocusDialog } from './components/FocusDialog';
import { ShareModal } from './components/ShareModal';
import { ThemeToggle } from './components/ThemeToggle';
import { UploadModal } from './components/UploadModal';
import type { AuditLogEntry, AuditVerification, OwnedDocument, SharedDocument, User } from './types';

type RouteView =
  | { kind: 'owned' }
  | { kind: 'shared' }
  | { kind: 'audit' }
  | { kind: 'adminAudit' }
  | { kind: 'document'; id: string }
  | { kind: 'shareToken'; token: string }
  | { kind: 'notFound' };

type SortMode = 'newest' | 'oldest' | 'title' | 'size';

function parseRoute(pathname: string): RouteView {
  if (pathname === '/' || pathname === '/owned') return { kind: 'owned' };
  if (pathname === '/shared') return { kind: 'shared' };
  if (pathname === '/audit') return { kind: 'audit' };
  if (pathname === '/admin/audit') return { kind: 'adminAudit' };
  const docMatch = /^\/documents\/([^/]+)$/.exec(pathname);
  if (docMatch?.[1]) return { kind: 'document', id: decodeURIComponent(docMatch[1]) };
  const tokenMatch = /^\/shared\/([^/]+)$/.exec(pathname);
  if (tokenMatch?.[1]) return { kind: 'shareToken', token: decodeURIComponent(tokenMatch[1]) };
  return { kind: 'notFound' };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('tv_theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('tv_theme', theme);
  }, [theme]);

  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [route, setRoute] = useState<RouteView>(() => parseRoute(window.location.pathname));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [ownedDocs, setOwnedDocs] = useState<OwnedDocument[]>([]);
  const [sharedDocs, setSharedDocs] = useState<SharedDocument[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('newest');

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditVerification, setAuditVerification] = useState<AuditVerification | null>(null);
  const [auditPagination, setAuditPagination] = useState<AuditPagination | undefined>(undefined);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditAction, setAuditAction] = useState('');
  const [auditUserFilter, setAuditUserFilter] = useState('');
  const [auditFrom, setAuditFrom] = useState('');
  const [auditTo, setAuditTo] = useState('');
  const [auditPage, setAuditPage] = useState(1);

  const [showUpload, setShowUpload] = useState(false);
  const [shareTarget, setShareTarget] = useState<OwnedDocument | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OwnedDocument | null>(null);
  const [docAuditModal, setDocAuditModal] = useState<{
    title: string;
    logs: AuditLogEntry[];
    verification: AuditVerification;
  } | null>(null);

  const navigate = useCallback((to: string) => {
    if (window.location.pathname !== to) {
      window.history.pushState({}, '', to);
    }
    setRoute(parseRoute(to));
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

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
      toast.error(err instanceof ApiError ? err.message : 'Failed to load documents');
    } finally {
      setDocsLoading(false);
    }
  }, [user]);

  const refreshAudit = useCallback(async () => {
    if (!user) return;
    const isAdminRoute = route.kind === 'adminAudit';
    if (isAdminRoute && user.role !== 'admin') return;

    setAuditLoading(true);
    try {
      const filters = {
        action: auditAction || undefined,
        user: auditUserFilter || undefined,
        from: auditFrom ? new Date(`${auditFrom}T00:00:00.000Z`).toISOString() : undefined,
        to: auditTo ? new Date(`${auditTo}T23:59:59.999Z`).toISOString() : undefined,
        page: auditPage,
        limit: 25,
      };
      const res = isAdminRoute
        ? await api.listAdminAuditLogs(filters)
        : await api.listMyAuditLogs(filters);
      setAuditLogs(res.logs);
      setAuditPagination(res.pagination);
      setAuditVerification(res.verification);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to load audit log');
    } finally {
      setAuditLoading(false);
    }
  }, [user, route.kind, auditAction, auditUserFilter, auditFrom, auditTo, auditPage]);

  useEffect(() => {
    if (!user) return;
    if (route.kind === 'owned' || route.kind === 'shared') {
      void refreshDocuments();
    }
  }, [user, route.kind, refreshDocuments]);

  useEffect(() => {
    if (!user) return;
    if (route.kind === 'audit' || route.kind === 'adminAudit') {
      void refreshAudit();
    }
  }, [user, route.kind, refreshAudit]);

  const filteredOwned = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = ownedDocs.filter(
      (d) =>
        !q ||
        d.title.toLowerCase().includes(q) ||
        d.original_filename.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q)
    );
    return [...list].sort((a, b) => {
      if (sortMode === 'oldest') return a.created_at.localeCompare(b.created_at);
      if (sortMode === 'title') return a.title.localeCompare(b.title);
      if (sortMode === 'size') return b.size_bytes - a.size_bytes;
      return b.created_at.localeCompare(a.created_at);
    });
  }, [ownedDocs, searchQuery, sortMode]);

  const filteredShared = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = sharedDocs.filter(
      (d) =>
        !q ||
        d.title.toLowerCase().includes(q) ||
        d.owner_email.toLowerCase().includes(q) ||
        d.original_filename.toLowerCase().includes(q)
    );
    return [...list].sort((a, b) => {
      if (sortMode === 'oldest') return a.shared_at.localeCompare(b.shared_at);
      if (sortMode === 'title') return a.title.localeCompare(b.title);
      if (sortMode === 'size') return b.size_bytes - a.size_bytes;
      return b.shared_at.localeCompare(a.shared_at);
    });
  }, [sharedDocs, searchQuery, sortMode]);

  const totalActiveShares = useMemo(
    () => ownedDocs.reduce((sum, d) => sum + d.active_shares_count, 0),
    [ownedDocs]
  );

  async function handleOpenDocAudit(doc: OwnedDocument) {
    try {
      const res = await api.getDocumentAudit(doc.id);
      setDocAuditModal({
        title: `Audit Trail — ${doc.title}`,
        logs: res.logs,
        verification: res.verification,
      });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to load document audit');
    }
  }

  async function confirmDeleteDocument() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await api.deleteDocument(target.id);
      toast.success(`Deleted "${target.title}" and purged stored bytes`);
      await refreshDocuments();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Delete failed');
    }
  }

  async function handleLogout() {
    try {
      await api.logout();
    } finally {
      setUser(null);
      setOwnedDocs([]);
      setSharedDocs([]);
      setAuditLogs([]);
      toast.success('Signed out securely');
    }
  }

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const content = !authChecked ? (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0A0B10] text-sm text-slate-500 dark:text-slate-400">
      Verifying server session...
    </div>
  ) : !user ? (
    <AuthScreen
      onAuthenticated={(u) => setUser(u)}
      theme={theme}
      onToggleTheme={toggleTheme}
    />
  ) : (
    <div className="min-h-screen flex flex-col md:flex-row vault-grid-bg bg-slate-50 dark:bg-[#0A0B10] text-slate-900 dark:text-slate-100 pb-20 md:pb-0">
      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-label="Primary navigation"
        className={`hidden md:flex flex-col shrink-0 border-r border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#0E1018]/90 backdrop-blur-xl transition-all duration-200 ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-white/10">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-500 p-[1px] shrink-0">
              <div className="w-full h-full rounded-[11px] bg-white dark:bg-[#0E1018] flex items-center justify-center">
                <ShieldCheck className="w-4 h-4 text-indigo-500 dark:text-cyan-400" />
              </div>
            </div>
            {!sidebarCollapsed && <span className="font-semibold tracking-tight truncate">TrustVault</span>}
          </button>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1.5">
          {[
            { kind: 'owned', path: '/', label: 'My Documents', icon: FolderLock, count: ownedDocs.length },
            { kind: 'shared', path: '/shared', label: 'Shared With Me', icon: Users, count: sharedDocs.length },
            { kind: 'audit', path: '/audit', label: 'Audit Trail', icon: ScrollText },
            ...(user.role === 'admin'
              ? [{ kind: 'adminAudit', path: '/admin/audit', label: 'Admin Audit', icon: ShieldAlert }]
              : []),
          ].map((item) => {
            const Icon = item.icon;
            const active = route.kind === item.kind;
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full min-h-11 flex items-center justify-between gap-2 px-3 rounded-xl text-sm font-medium transition cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-indigo-500/15 via-violet-500/15 to-cyan-500/10 text-indigo-600 dark:text-white border border-indigo-500/30'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!sidebarCollapsed && item.count !== undefined && (
                  <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-white/10">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-white/10 space-y-2">
          {!sidebarCollapsed && (
            <div className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-white/5 text-xs">
              <div className="font-medium truncate">{user.name}</div>
              <div className="text-slate-500 dark:text-slate-400 truncate">{user.email}</div>
              {user.role === 'admin' && (
                <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                  Admin
                </span>
              )}
            </div>
          )}

          <div className={`flex items-center ${sidebarCollapsed ? 'flex-col gap-2' : 'justify-between gap-2'}`}>
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              className="min-h-11 flex-1 inline-flex items-center justify-center gap-2 px-3 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-rose-500/10 hover:text-rose-500 text-xs font-medium cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              {!sidebarCollapsed && 'Sign Out'}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar (Mobile + Desktop Action Header) */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 border-b border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#0A0B10]/85 backdrop-blur-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="md:hidden w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center text-white shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-semibold truncate">
                {route.kind === 'owned' && 'My Confidential Documents'}
                {route.kind === 'shared' && 'Shared With Me'}
                {route.kind === 'audit' && 'My Audit Trail'}
                {route.kind === 'adminAudit' && 'Admin Global Audit'}
                {(route.kind === 'document' || route.kind === 'shareToken') && 'Document Viewer'}
                {route.kind === 'notFound' && 'Page Not Found'}
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate md:hidden">
                {user.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="md:hidden">
              <ThemeToggle theme={theme} onToggle={toggleTheme} />
            </div>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out mobile"
              className="md:hidden min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
            <div className="p-[1.5px] rounded-xl cta-gradient-border shadow-md shadow-indigo-500/20">
              <button
                type="button"
                onClick={() => setShowUpload(true)}
                className="min-h-11 inline-flex items-center gap-2 px-3.5 sm:px-4 rounded-[10.5px] bg-slate-950 dark:bg-[#11131C] hover:bg-slate-900 text-white text-xs sm:text-sm font-medium cursor-pointer"
              >
                <Upload className="w-4 h-4 text-cyan-400" />
                <span className="hidden sm:inline">Upload Document</span>
                <span className="sm:hidden">Upload</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          {/* Stat cards on dashboard tabs */}
          {(route.kind === 'owned' || route.kind === 'shared') && (
            <section aria-label="Vault statistics" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { label: 'Owned Files', value: ownedDocs.length, accent: 'text-indigo-500 dark:text-indigo-400' },
                { label: 'Active Grants', value: totalActiveShares, accent: 'text-emerald-500 dark:text-emerald-400' },
                { label: 'Shared With Me', value: sharedDocs.length, accent: 'text-cyan-500 dark:text-cyan-400' },
                {
                  label: 'Private Files',
                  value: ownedDocs.filter((d) => d.active_shares_count === 0).length,
                  accent: 'text-violet-500 dark:text-violet-400',
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#11131C]/80 backdrop-blur-xl"
                >
                  <div className="text-xs text-slate-500 dark:text-slate-400">{stat.label}</div>
                  <div className={`text-2xl font-bold mt-1 ${stat.accent}`}>
                    <AnimatedCounter value={stat.value} />
                  </div>
                </div>
              ))}
            </section>
          )}

          <AnimatePresence mode="wait">
            {(route.kind === 'owned' || route.kind === 'shared') && (
              <motion.div
                key={route.kind}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="space-y-4"
              >
                {/* Search & Sort Toolbar */}
                <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      aria-label="Search documents"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search by title, filename, or owner..."
                      className="w-full min-h-11 pl-10 pr-3.5 py-2 rounded-xl bg-white/85 dark:bg-[#11131C]/85 border border-slate-200 dark:border-white/10 text-sm"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Sort documents"
                      value={sortMode}
                      onChange={(e) => setSortMode(e.target.value as SortMode)}
                      className="min-h-11 px-3 py-2 rounded-xl bg-white/85 dark:bg-[#11131C]/85 border border-slate-200 dark:border-white/10 text-xs font-medium"
                    >
                      <option value="newest">Sort: Newest</option>
                      <option value="oldest">Sort: Oldest</option>
                      <option value="title">Sort: Title (A–Z)</option>
                      <option value="size">Sort: Size</option>
                    </select>
                  </div>
                </div>

                {docsLoading && ownedDocs.length === 0 && sharedDocs.length === 0 ? (
                  <div className="space-y-3">
                    <div className="h-20 rounded-2xl bg-slate-200 dark:bg-white/5 animate-pulse" />
                    <div className="h-20 rounded-2xl bg-slate-200 dark:bg-white/5 animate-pulse" />
                    <div className="h-20 rounded-2xl bg-slate-200 dark:bg-white/5 animate-pulse" />
                  </div>
                ) : route.kind === 'owned' ? (
                  filteredOwned.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-white/60 dark:bg-[#11131C]/60 p-12 text-center space-y-3">
                      <div className="w-14 h-14 rounded-2xl bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center mx-auto text-indigo-500 dark:text-cyan-400">
                        <FolderLock className="w-7 h-7" />
                      </div>
                      <h2 className="text-base font-semibold">
                        {searchQuery ? 'No matching documents' : 'Your vault is empty'}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                        {searchQuery
                          ? 'Try clearing your search filter.'
                          : 'Upload a confidential document. It remains strictly private until you share it.'}
                      </p>
                      {!searchQuery && (
                        <button
                          type="button"
                          onClick={() => setShowUpload(true)}
                          className="min-h-11 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium cursor-pointer"
                        >
                          Upload First File
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      {/* Desktop Table */}
                      <div className="hidden md:block rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#11131C]/80 backdrop-blur-xl overflow-hidden">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              <th className="py-3.5 px-5">Document</th>
                              <th className="py-3.5 px-4">Size</th>
                              <th className="py-3.5 px-4">Access</th>
                              <th className="py-3.5 px-4">Uploaded</th>
                              <th className="py-3.5 px-5 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70 dark:divide-white/5 text-sm">
                            {filteredOwned.map((doc) => (
                              <tr
                                key={doc.id}
                                className="hover:bg-slate-50 dark:hover:bg-white/[0.03] transition"
                              >
                                <td className="py-3.5 px-5">
                                  <div className="flex items-center gap-3">
                                    <FileText className="w-5 h-5 text-indigo-500 dark:text-cyan-400 shrink-0" />
                                    <div className="min-w-0">
                                      <div className="font-medium truncate max-w-xs">{doc.title}</div>
                                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                                        {doc.original_filename} •{' '}
                                        <span className="font-mono">{doc.id.slice(0, 8)}</span>
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 text-xs">{formatBytes(doc.size_bytes)}</td>
                                <td className="py-3.5 px-4">
                                  {doc.active_shares_count === 0 ? (
                                    <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-300">
                                      Private
                                    </span>
                                  ) : (
                                    <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
                                      Shared ({doc.active_shares_count})
                                    </span>
                                  )}
                                </td>
                                <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                  {new Date(doc.created_at).toLocaleDateString()}
                                </td>
                                <td className="py-3.5 px-5">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => navigate(`/documents/${doc.id}`)}
                                      className="min-h-11 inline-flex items-center gap-1 px-3 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-xs font-medium cursor-pointer"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      Open
                                    </button>
                                    <a
                                      href={api.downloadUrl(doc.id)}
                                      className="min-h-11 inline-flex items-center gap-1 px-3 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-xs font-medium"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      Download
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => setShareTarget(doc)}
                                      className="min-h-11 inline-flex items-center gap-1 px-3 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-xs font-medium text-indigo-600 dark:text-indigo-300 cursor-pointer"
                                    >
                                      <Share2 className="w-3.5 h-3.5" />
                                      Share
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenDocAudit(doc)}
                                      className="min-h-11 inline-flex items-center gap-1 px-3 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10 text-xs cursor-pointer"
                                    >
                                      <ScrollText className="w-3.5 h-3.5" />
                                      Audit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeleteTarget(doc)}
                                      aria-label={`Delete ${doc.title}`}
                                      className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-rose-500 hover:bg-rose-500/15 cursor-pointer"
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

                      {/* Mobile Cards */}
                      <div className="md:hidden grid gap-3">
                        {filteredOwned.map((doc, idx) => (
                          <motion.div
                            key={doc.id}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.2, delay: idx * 0.03 }}
                            className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white/85 dark:bg-[#11131C]/85 space-y-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-medium text-sm truncate">{doc.title}</div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                  {formatBytes(doc.size_bytes)} • {doc.original_filename}
                                </div>
                              </div>
                              <span
                                className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                  doc.active_shares_count === 0
                                    ? 'bg-slate-200/80 dark:bg-white/10'
                                    : 'bg-emerald-500/15 text-emerald-500'
                                }`}
                              >
                                {doc.active_shares_count === 0
                                  ? 'Private'
                                  : `Shared (${doc.active_shares_count})`}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => navigate(`/documents/${doc.id}`)}
                                className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 dark:bg-white/5 text-xs font-medium cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Open
                              </button>
                              <button
                                type="button"
                                onClick={() => setShareTarget(doc)}
                                className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-xs font-medium cursor-pointer"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                                Share
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenDocAudit(doc)}
                                className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs cursor-pointer"
                              >
                                <ScrollText className="w-3.5 h-3.5" />
                                Audit
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(doc)}
                                className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-500/10 text-rose-500 text-xs cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete
                              </button>
                            </div>
                          </motion.div>
                        ))}
                      </div>
                    </>
                  )
                ) : filteredShared.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-white/60 dark:bg-[#11131C]/60 p-12 text-center space-y-2">
                    <Users className="w-10 h-10 text-slate-400 mx-auto" />
                    <h2 className="text-base font-semibold">Nothing shared with you</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Documents shared with {user.email} appear here immediately.
                    </p>
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-3">
                    {filteredShared.map((doc, idx) => (
                      <motion.div
                        key={doc.share_id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22, delay: idx * 0.04 }}
                        whileHover={{ y: -2 }}
                        className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white/85 dark:bg-[#11131C]/85 backdrop-blur-xl space-y-3 hover:border-indigo-500/40 transition"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-sm truncate">{doc.title}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              From {doc.owner_name} ({doc.owner_email})
                            </div>
                          </div>
                          <span
                            className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                              doc.permission === 'view'
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
                                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                            }`}
                          >
                            {doc.permission === 'view' ? 'VIEW ONLY' : 'DOWNLOAD'}
                          </span>
                        </div>

                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {doc.original_filename} • {formatBytes(doc.size_bytes)}
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => navigate(`/documents/${doc.document_id}`)}
                            className="min-h-11 flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-xs font-medium cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View Document
                          </button>
                          {doc.permission === 'download' && (
                            <a
                              href={api.downloadUrl(doc.document_id)}
                              className="min-h-11 flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 text-white text-xs font-medium"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download
                            </a>
                          )}
                        </div>
                      </motion.div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}

            {route.kind === 'audit' && (
              <motion.div
                key="audit"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
              >
                <AuditTrailView
                  logs={auditLogs}
                  verification={auditVerification}
                  pagination={auditPagination}
                  loading={auditLoading}
                  isAdminView={false}
                  actionFilter={auditAction}
                  userFilter={auditUserFilter}
                  fromDate={auditFrom}
                  toDate={auditTo}
                  onActionFilterChange={(v) => {
                    setAuditPage(1);
                    setAuditAction(v);
                  }}
                  onUserFilterChange={(v) => {
                    setAuditPage(1);
                    setAuditUserFilter(v);
                  }}
                  onFromDateChange={(v) => {
                    setAuditPage(1);
                    setAuditFrom(v);
                  }}
                  onToDateChange={(v) => {
                    setAuditPage(1);
                    setAuditTo(v);
                  }}
                  onPageChange={setAuditPage}
                  onRefresh={refreshAudit}
                  title="My Documents Audit Trail"
                />
              </motion.div>
            )}

            {route.kind === 'adminAudit' && (
              <motion.div
                key="adminAudit"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
              >
                {user.role !== 'admin' ? (
                  <div className="rounded-2xl border border-rose-500/30 bg-white/80 dark:bg-[#11131C]/80 p-10 text-center space-y-3">
                    <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto" />
                    <h2 className="text-xl font-semibold">403 — Admin Access Required</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Only administrators can inspect the global system-wide audit ledger.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('/')}
                      className="min-h-11 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium cursor-pointer"
                    >
                      Return to My Documents
                    </button>
                  </div>
                ) : (
                  <AuditTrailView
                    logs={auditLogs}
                    verification={auditVerification}
                    pagination={auditPagination}
                    loading={auditLoading}
                    isAdminView={true}
                    actionFilter={auditAction}
                    userFilter={auditUserFilter}
                    fromDate={auditFrom}
                    toDate={auditTo}
                    onActionFilterChange={(v) => {
                      setAuditPage(1);
                      setAuditAction(v);
                    }}
                    onUserFilterChange={(v) => {
                      setAuditPage(1);
                      setAuditUserFilter(v);
                    }}
                    onFromDateChange={(v) => {
                      setAuditPage(1);
                      setAuditFrom(v);
                    }}
                    onToDateChange={(v) => {
                      setAuditPage(1);
                      setAuditTo(v);
                    }}
                    onPageChange={setAuditPage}
                    onRefresh={refreshAudit}
                    title="System-Wide Admin Audit Ledger"
                  />
                )}
              </motion.div>
            )}

            {(route.kind === 'document' || route.kind === 'shareToken') && (
              <DocumentViewPage
                key={route.kind === 'document' ? route.id : route.token}
                docId={route.kind === 'document' ? route.id : undefined}
                shareToken={route.kind === 'shareToken' ? route.token : undefined}
                viewerEmail={user.email}
                onBack={() => navigate('/')}
              />
            )}

            {route.kind === 'notFound' && (
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#11131C]/80 p-10 text-center space-y-3">
                <Menu className="w-10 h-10 text-slate-400 mx-auto" />
                <h2 className="text-xl font-semibold">404 — Page Not Found</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  The requested vault route does not exist.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/')}
                  className="min-h-11 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium cursor-pointer"
                >
                  Go Home
                </button>
              </div>
            )}
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#0E1018]/95 backdrop-blur-xl px-2 py-1.5 flex items-center justify-around"
      >
        {[
          { kind: 'owned', path: '/', label: 'Owned', icon: FolderLock },
          { kind: 'shared', path: '/shared', label: 'Shared', icon: Users },
          { kind: 'audit', path: '/audit', label: 'Audit', icon: ScrollText },
          ...(user.role === 'admin'
            ? [{ kind: 'adminAudit', path: '/admin/audit', label: 'Admin', icon: ShieldAlert }]
            : []),
        ].map((item) => {
          const Icon = item.icon;
          const active = route.kind === item.kind;
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => navigate(item.path)}
              className={`min-h-11 min-w-11 flex-1 flex flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium cursor-pointer ${
                active ? 'text-indigo-500 dark:text-cyan-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      {showUpload && (
        <UploadModal
          onClose={() => setShowUpload(false)}
          onOptimisticAdd={(tempDoc) => setOwnedDocs((prev) => [tempDoc, ...prev])}
          onRollback={(tempId) =>
            setOwnedDocs((prev) => prev.filter((doc) => doc.id !== tempId))
          }
          onSuccess={() => {
            void refreshDocuments();
          }}
        />
      )}

      {shareTarget && (
        <ShareModal
          document={shareTarget}
          onClose={() => setShareTarget(null)}
          onChanged={() => {
            void refreshDocuments();
          }}
        />
      )}

      {deleteTarget && (
        <FocusDialog
          onClose={() => setDeleteTarget(null)}
          labelledBy="delete-confirm-title"
          maxWidthClass="max-w-md"
        >
          <div className="p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-500 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h2 id="delete-confirm-title" className="text-base font-semibold">
                  Delete Document Permanently?
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  File bytes are purged immediately and all active shares terminate. Audit logs remain intact.
                </p>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-100 dark:bg-black/40 text-xs font-medium truncate">
              {deleteTarget.title}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-11 px-4 rounded-xl border border-slate-300 dark:border-white/15 text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteDocument}
                className="min-h-11 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-medium cursor-pointer"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </FocusDialog>
      )}

      {docAuditModal && (
        <FocusDialog
          onClose={() => setDocAuditModal(null)}
          labelledBy="doc-audit-modal-title"
          maxWidthClass="max-w-5xl"
        >
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 id="doc-audit-modal-title" className="text-base font-semibold">
                {docAuditModal.title}
              </h2>
              <button
                type="button"
                onClick={() => setDocAuditModal(null)}
                aria-label="Close document audit modal"
                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <AuditTrailView
              logs={docAuditModal.logs}
              verification={docAuditModal.verification}
              loading={false}
              isAdminView={false}
              actionFilter=""
              userFilter=""
              fromDate=""
              toDate=""
              onRefresh={() => {}}
              title={docAuditModal.title}
            />
          </div>
        </FocusDialog>
      )}
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
      <Toaster position="bottom-right" richColors theme={theme} />
      {content}
    </MotionConfig>
  );
}

export default App;
