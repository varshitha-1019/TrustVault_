import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BookOpen,
  Download,
  Eye,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderLock,
  Lock,
  LogOut,
  MoreVertical,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ScrollText,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { api, ApiError, type AuditPagination } from './api';
import { AnimatedCounter } from './components/AnimatedCounter';
import { FocusDialog } from './components/FocusDialog';
import { HelpTip } from './components/HelpTip';
import {
  ForbiddenIllustration,
  NotFoundIllustration,
  SharedEmptyIllustration,
  VaultEmptyIllustration,
} from './components/Illustrations';
import { SplashScreen, shouldShowSplash } from './components/SplashScreen';
import { ThemeToggle } from './components/ThemeToggle';
import { GuidedTour, shouldStartTourAutomatically } from './components/GuidedTour';
import {
  COPY,
  formatAuditSentence,
  formatExpiryStatus,
  formatFriendlyDateTime,
  toPlainErrorMessage,
} from './copy';
import type { AuditLogEntry, AuditVerification, OwnedDocument, SharedDocument, User } from './types';
import { formatBytes, getFileTypeVisual, SEMANTIC_BADGE, type FileVisualKind } from './uiUtils';

// Lazy-load heavy screens and modals to keep initial bundle lean
const AuthScreen = lazy(() =>
  import('./components/AuthScreen').then((m) => ({ default: m.AuthScreen }))
);
const AuditTrailView = lazy(() =>
  import('./components/AuditTrailView').then((m) => ({ default: m.AuditTrailView }))
);
const DocumentViewPage = lazy(() =>
  import('./components/DocumentViewPage').then((m) => ({ default: m.DocumentViewPage }))
);
const WhoCanSeeView = lazy(() =>
  import('./components/WhoCanSeeView').then((m) => ({ default: m.WhoCanSeeView }))
);
const HelpGlossaryView = lazy(() =>
  import('./components/HelpGlossaryView').then((m) => ({ default: m.HelpGlossaryView }))
);
const ShareModal = lazy(() =>
  import('./components/ShareModal').then((m) => ({ default: m.ShareModal }))
);
const UploadModal = lazy(() =>
  import('./components/UploadModal').then((m) => ({ default: m.UploadModal }))
);

type RouteView =
  | { kind: 'owned' }
  | { kind: 'shared' }
  | { kind: 'people' }
  | { kind: 'audit' }
  | { kind: 'adminAudit' }
  | { kind: 'help' }
  | { kind: 'document'; id: string }
  | { kind: 'shareToken'; token: string }
  | { kind: 'notFound' };

type SortColumn = 'title' | 'size' | 'access' | 'date';
type SortDir = 'asc' | 'desc';

function parseRoute(pathname: string): RouteView {
  if (pathname === '/' || pathname === '/owned') return { kind: 'owned' };
  if (pathname === '/shared') return { kind: 'shared' };
  if (pathname === '/people') return { kind: 'people' };
  if (pathname === '/audit') return { kind: 'audit' };
  if (pathname === '/admin/audit') return { kind: 'adminAudit' };
  if (pathname === '/help') return { kind: 'help' };
  const docMatch = /^\/documents\/([^/]+)$/.exec(pathname);
  if (docMatch?.[1]) return { kind: 'document', id: decodeURIComponent(docMatch[1]) };
  const tokenMatch = /^\/shared\/([^/]+)$/.exec(pathname);
  if (tokenMatch?.[1]) return { kind: 'shareToken', token: decodeURIComponent(tokenMatch[1]) };
  return { kind: 'notFound' };
}

function renderKindIcon(kind: FileVisualKind) {
  if (kind === 'image') return <FileImage className="w-4 h-4" />;
  if (kind === 'text') return <FileCode2 className="w-4 h-4" />;
  if (kind === 'doc') return <FileSpreadsheet className="w-4 h-4" />;
  return <FileText className="w-4 h-4" />;
}

function StatSparkline({ colorClass }: { colorClass: string }) {
  return (
    <svg viewBox="0 0 64 22" fill="none" className={`w-14 h-5 ${colorClass}`} aria-hidden="true">
      <path
        d="M2 18C10 18 13 9 22 11C31 13 35 4 44 7C51 9 56 3 62 2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function RouteFallback() {
  return (
    <div className="space-y-4 py-4" role="status" aria-label="Loading page">
      <div className="h-12 w-1/3 rounded-xl bg-slate-200 dark:bg-white/5 animate-pulse" />
      <div className="h-32 rounded-2xl bg-slate-200 dark:bg-white/5 animate-pulse" />
      <div className="h-48 rounded-2xl bg-slate-200 dark:bg-white/5 animate-pulse" />
    </div>
  );
}

export function App() {
  const [showSplash, setShowSplash] = useState<boolean>(() => shouldShowSplash());
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('tv_theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('tv_theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#070812' : '#eef2ff');
  }, [theme]);

  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [route, setRoute] = useState<RouteView>(() => parseRoute(window.location.pathname));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);

  const [ownedDocs, setOwnedDocs] = useState<OwnedDocument[]>([]);
  const [sharedDocs, setSharedDocs] = useState<SharedDocument[]>([]);
  const [recentActivity, setRecentActivity] = useState<AuditLogEntry[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterChip, setFilterChip] = useState<string>('all');
  const [sortCol, setSortCol] = useState<SortColumn>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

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
    setOpenMenuId(null);
    setFilterChip('all');
    setRoute(parseRoute(to));
  }, []);

  useEffect(() => {
    const onPop = () => {
      setOpenMenuId(null);
      setRoute(parseRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (!openMenuId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [openMenuId]);

  useEffect(() => {
    api
      .getSession()
      .then((res) => {
        setUser(res.user);
        if (res.user && shouldStartTourAutomatically()) {
          setTourOpen(true);
        }
      })
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, []);

  const refreshDocuments = useCallback(async () => {
    if (!user) return;
    setDocsLoading(true);
    try {
      const [ownedRes, sharedRes, activityRes] = await Promise.all([
        api.listOwnedDocuments(),
        api.listSharedDocuments(),
        api.listMyAuditLogs({ limit: 10, page: 1 }),
      ]);
      setOwnedDocs(ownedRes.documents);
      setSharedDocs(sharedRes.documents);
      setRecentActivity(activityRes.logs.slice(0, 10));
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? toPlainErrorMessage(err.message, err.status)
          : COPY.errors.generic
      );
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
      toast.error(
        err instanceof ApiError
          ? toPlainErrorMessage(err.message, err.status)
          : COPY.errors.generic
      );
    } finally {
      setAuditLoading(false);
    }
  }, [user, route.kind, auditAction, auditUserFilter, auditFrom, auditTo, auditPage]);

  useEffect(() => {
    if (!user) return;
    if (route.kind === 'owned' || route.kind === 'shared' || route.kind === 'people') {
      void refreshDocuments();
    }
  }, [user, route.kind, refreshDocuments]);

  useEffect(() => {
    if (!user) return;
    if (route.kind === 'audit' || route.kind === 'adminAudit') {
      void refreshAudit();
    }
  }, [user, route.kind, refreshAudit]);

  function toggleSort(col: SortColumn) {
    if (sortCol === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(col);
      setSortDir(col === 'title' ? 'asc' : 'desc');
    }
  }

  function renderSortIcon(col: SortColumn) {
    if (sortCol !== col) return <ArrowUpDown className="w-3 h-3 opacity-45" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-indigo-500" />
    ) : (
      <ArrowDown className="w-3 h-3 text-indigo-500" />
    );
  }

  const filteredOwned = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = ownedDocs.filter((d) => {
      if (filterChip === 'private' && d.active_shares_count !== 0) return false;
      if (filterChip === 'shared' && d.active_shares_count === 0) return false;
      return (
        !q ||
        d.title.toLowerCase().includes(q) ||
        d.original_filename.toLowerCase().includes(q)
      );
    });
    const mult = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortCol === 'title') return mult * a.title.localeCompare(b.title);
      if (sortCol === 'size') return mult * (a.size_bytes - b.size_bytes);
      if (sortCol === 'access') return mult * (a.active_shares_count - b.active_shares_count);
      return mult * a.created_at.localeCompare(b.created_at);
    });
  }, [ownedDocs, searchQuery, filterChip, sortCol, sortDir]);

  const filteredShared = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = sharedDocs.filter((d) => {
      if (filterChip === 'view' && d.permission !== 'view') return false;
      if (filterChip === 'download' && d.permission !== 'download') return false;
      return (
        !q ||
        d.title.toLowerCase().includes(q) ||
        d.owner_email.toLowerCase().includes(q) ||
        d.original_filename.toLowerCase().includes(q)
      );
    });
    const mult = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortCol === 'title') return mult * a.title.localeCompare(b.title);
      if (sortCol === 'size') return mult * (a.size_bytes - b.size_bytes);
      if (sortCol === 'access') return mult * a.permission.localeCompare(b.permission);
      return mult * a.shared_at.localeCompare(b.shared_at);
    });
  }, [sharedDocs, searchQuery, filterChip, sortCol, sortDir]);

  const totalActiveShares = useMemo(
    () => ownedDocs.reduce((sum, d) => sum + d.active_shares_count, 0),
    [ownedDocs]
  );

  async function handleOpenDocActivity(doc: OwnedDocument) {
    try {
      const res = await api.getDocumentAudit(doc.id);
      setDocAuditModal({
        title: `Activity History — ${doc.title}`,
        logs: res.logs,
        verification: res.verification,
      });
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? toPlainErrorMessage(err.message, err.status)
          : COPY.errors.generic
      );
    }
  }

  async function confirmDeleteDocument() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await api.deleteDocument(target.id);
      toast.success(`Deleted "${target.title}" and removed all shared access`);
      await refreshDocuments();
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? toPlainErrorMessage(err.message, err.status)
          : COPY.errors.generic
      );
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
      setRecentActivity([]);
      setTourOpen(false);
      toast.success('Signed out safely');
    }
  }

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const navItems = user
    ? [
        { kind: 'owned', path: '/', label: COPY.nav.owned, short: COPY.nav.ownedShort, icon: FolderLock, count: ownedDocs.length },
        { kind: 'shared', path: '/shared', label: COPY.nav.shared, short: COPY.nav.sharedShort, icon: Users, count: sharedDocs.length },
        { kind: 'people', path: '/people', label: COPY.nav.people, short: COPY.nav.peopleShort, icon: UserCheck },
        { kind: 'audit', path: '/audit', label: COPY.nav.audit, short: COPY.nav.auditShort, icon: ScrollText },
        ...(user.role === 'admin'
          ? [{ kind: 'adminAudit', path: '/admin/audit', label: COPY.nav.adminAudit, short: COPY.nav.adminAuditShort, icon: ShieldAlert }]
          : []),
        { kind: 'help', path: '/help', label: COPY.nav.help, short: COPY.nav.helpShort, icon: BookOpen },
      ]
    : [];

  return (
    <MotionConfig reducedMotion="user">
      {showSplash && <SplashScreen onComplete={() => setShowSplash(false)} />}

      <Toaster
        position="bottom-right"
        richColors
        theme={theme}
        mobileOffset={{ bottom: '148px', right: '16px', left: '16px' }}
        toastOptions={{
          classNames: {
            toast:
              '!bg-white !text-slate-900 !border-slate-300 dark:!bg-[#0d122e] dark:!text-slate-100 dark:!border-indigo-500/40 shadow-xl',
            info:
              '!bg-indigo-50 !text-indigo-950 !border-indigo-300 dark:!bg-indigo-950 dark:!text-indigo-100 dark:!border-indigo-700',
            success:
              '!bg-emerald-50 !text-emerald-950 !border-emerald-300 dark:!bg-emerald-950 dark:!text-emerald-100 dark:!border-emerald-700',
            error:
              '!bg-rose-50 !text-rose-950 !border-rose-300 dark:!bg-rose-950 dark:!text-rose-100 dark:!border-rose-700',
          },
        }}
      />
      {!authChecked ? (
        <div className="min-h-[100dvh] flex items-center justify-center tv-mesh-bg text-sm text-[var(--text-muted)]">
          Checking your session...
        </div>
      ) : !user ? (
        <Suspense fallback={<div className="min-h-[100dvh] tv-mesh-bg" />}>
          <AuthScreen
            onAuthenticated={(u) => {
              setUser(u);
              if (shouldStartTourAutomatically()) {
                setTourOpen(true);
              }
            }}
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        </Suspense>
      ) : (
        <div className="min-h-[100dvh] flex flex-col md:flex-row tv-mesh-bg vault-grid-bg text-[var(--text-primary)] pb-24 md:pb-0 relative overflow-x-clip">
          <div aria-hidden="true" className="pointer-events-none fixed inset-0 tv-noise-overlay z-0" />
          <a href="#main-content" className="skip-link">
            Skip to main content
          </a>

          {/* Tablet (icon rail) & Desktop Sidebar */}
          <aside
            aria-label="Primary navigation"
            className={`relative z-20 hidden md:flex md:sticky md:top-0 md:h-[100dvh] flex-col shrink-0 border-r border-[var(--border-subtle)] bg-[var(--surface-1)] backdrop-blur-xl transition-all duration-200 ${
              sidebarCollapsed ? 'w-20' : 'md:w-20 lg:w-64'
            }`}
          >
            <div className="h-16 px-3 lg:px-4 flex items-center justify-between border-b border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => navigate('/')}
                aria-label="TrustVault Home"
                className="flex items-center gap-2.5 min-w-0 min-h-11 cursor-pointer"
              >
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-500 p-[1.5px] shrink-0 shadow-md">
                  <div className="w-full h-full rounded-[10.5px] bg-[var(--bg-elevated)] flex items-center justify-center">
                    <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-cyan-300" />
                  </div>
                </div>
                {!sidebarCollapsed && (
                  <span className="hidden lg:inline font-bold tracking-tight truncate">
                    {COPY.brand.name}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setSidebarCollapsed((c) => !c)}
                aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="hidden lg:inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--surface-2)] cursor-pointer"
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
            </div>

            <nav className="flex-1 p-2.5 lg:p-3 space-y-1.5 overflow-y-auto" aria-label="App pages">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = route.kind === item.kind;
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => navigate(item.path)}
                    title={item.label}
                    className={`relative w-full min-h-11 flex items-center justify-center lg:justify-between gap-2 px-2.5 lg:px-3 rounded-xl text-sm font-medium transition cursor-pointer ${
                      active
                        ? 'text-indigo-800 dark:text-white'
                        : 'text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-active-pill"
                        className="absolute inset-0 rounded-xl bg-gradient-to-r from-indigo-500/20 via-violet-500/15 to-cyan-500/15 border border-indigo-500/40"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-3 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span
                        className={
                          sidebarCollapsed
                            ? 'sr-only'
                            : 'sr-only lg:not-sr-only truncate'
                        }
                      >
                        {item.label}
                      </span>
                    </span>
                    {!sidebarCollapsed && item.count !== undefined && (
                      <span
                        aria-hidden="true"
                        className="relative z-10 hidden lg:inline text-xs font-mono px-2 py-0.5 rounded-md bg-[var(--surface-2)] tabular-nums"
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="p-2.5 lg:p-3 border-t border-[var(--border-subtle)] space-y-2">
              {!sidebarCollapsed && (
                <div className="hidden lg:block px-3 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)] text-xs">
                  <div className="font-semibold truncate">{user.name}</div>
                  <div className="text-[var(--text-muted)] truncate">{user.email}</div>
                  {user.role === 'admin' && (
                    <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/35">
                      Admin
                    </span>
                  )}
                </div>
              )}

              <div className="flex flex-col lg:flex-row items-center gap-2">
                <ThemeToggle theme={theme} onToggle={toggleTheme} />
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label={COPY.nav.signOut}
                  title={COPY.nav.signOut}
                  className="min-h-11 w-full lg:flex-1 inline-flex items-center justify-center gap-2 px-3 rounded-xl border border-[var(--border-strong)] hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-300 text-xs font-medium cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span className="hidden lg:inline">{COPY.nav.signOut}</span>}
                </button>
              </div>
            </div>
          </aside>

          {/* Main Area */}
          <div className="relative z-10 flex-1 min-w-0 flex flex-col">
            <header className="sticky top-0 z-30 h-16 px-3 sm:px-6 border-b border-[var(--border-subtle)] bg-[var(--surface-1)] backdrop-blur-xl flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="md:hidden w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center text-white shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-sm sm:text-base font-bold truncate">
                    {route.kind === 'owned' && COPY.nav.owned}
                    {route.kind === 'shared' && COPY.nav.shared}
                    {route.kind === 'people' && COPY.nav.people}
                    {route.kind === 'audit' && COPY.nav.audit}
                    {route.kind === 'adminAudit' && COPY.nav.adminAudit}
                    {route.kind === 'help' && COPY.nav.help}
                    {(route.kind === 'document' || route.kind === 'shareToken') && 'File Preview'}
                    {route.kind === 'notFound' && 'Page Not Found'}
                  </h1>
                  <p className="text-xs text-[var(--text-muted)] truncate md:hidden">{user.email}</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <div className="md:hidden">
                  <ThemeToggle theme={theme} onToggle={toggleTheme} />
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out mobile"
                  className="md:hidden min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-[var(--border-strong)] text-[var(--text-secondary)] cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
                <div className="hidden md:block p-[1.5px] rounded-xl cta-gradient-border overflow-hidden shadow-md">
                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    onClick={() => setShowUpload(true)}
                    className="min-h-11 inline-flex items-center gap-2 px-4 rounded-[10.5px] bg-[#090b1e] hover:bg-[#101436] text-white text-sm font-medium cursor-pointer tv-btn-sheen"
                  >
                    <Upload className="w-4 h-4 text-cyan-400" />
                    {COPY.nav.upload}
                  </motion.button>
                </div>
              </div>
            </header>

            <main
              id="main-content"
              className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-5"
            >
              {(route.kind === 'owned' || route.kind === 'shared') && (
                <>
                  {/* Friendly Greeting Header */}
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-cyan-300 flex items-center gap-1.5">
                        <span>{route.kind === 'owned' ? 'Private by default' : 'Shared with you'}</span>
                        <HelpTip
                          label="What private by default means"
                          text={COPY.tooltips.privateByDefault}
                        />
                      </div>
                      <h2 className="text-2xl sm:text-3xl font-bold tracking-tight mt-0.5 break-words">
                        Welcome back, <span className="hero-gradient-text">{user.name}</span>
                      </h2>
                      <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
                        {route.kind === 'owned'
                          ? 'Your files stay completely private until you choose someone to share them with.'
                          : 'Files others shared with you appear here with the exact access they chose.'}
                      </p>
                    </div>
                  </div>

                  {/* Stat Cards */}
                  <section aria-label="Your file overview" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    {[
                      {
                        label: 'My Files',
                        value: ownedDocs.length,
                        cls: 'text-indigo-700 dark:text-indigo-300',
                        iconBg: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
                        icon: FolderLock,
                      },
                      {
                        label: 'Active Shares',
                        value: totalActiveShares,
                        cls: 'text-emerald-700 dark:text-emerald-300',
                        iconBg: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
                        icon: Share2,
                      },
                      {
                        label: 'Shared With Me',
                        value: sharedDocs.length,
                        cls: 'text-cyan-700 dark:text-cyan-300',
                        iconBg: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
                        icon: Users,
                      },
                      {
                        label: 'Private Files',
                        value: ownedDocs.filter((d) => d.active_shares_count === 0).length,
                        cls: 'text-violet-700 dark:text-violet-300',
                        iconBg: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30',
                        icon: Lock,
                      },
                    ].map((stat, idx) => {
                      const StatIcon = stat.icon;
                      return (
                        <motion.div
                          key={stat.label}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.24, delay: idx * 0.04 }}
                          className="p-4 rounded-2xl vault-glass vault-card-lift flex flex-col justify-between gap-2"
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <span className="text-xs font-medium text-[var(--text-muted)] leading-tight">
                              {stat.label}
                            </span>
                            <span className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl border flex items-center justify-center shrink-0 ${stat.iconBg}`}>
                              <StatIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </span>
                          </div>
                          <div className="flex items-end justify-between gap-2">
                            <div className={`text-2xl sm:text-3xl font-bold ${stat.cls}`}>
                              <AnimatedCounter value={stat.value} />
                            </div>
                            <StatSparkline colorClass={stat.cls} />
                          </div>
                        </motion.div>
                      );
                    })}
                  </section>
                </>
              )}

              <AnimatePresence mode="wait">
                {(route.kind === 'owned' || route.kind === 'shared') && (
                  <motion.div
                    key={route.kind}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.18 }}
                    className="space-y-5"
                  >
                    {/* Search + Filter Chips + Sort */}
                    <div className="flex flex-col lg:flex-row gap-2.5 lg:items-center justify-between">
                      <div className="relative flex-1 max-w-md">
                        <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          aria-label="Search files"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search files..."
                          className="w-full min-h-11 pl-10 pr-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {(route.kind === 'owned'
                          ? [
                              { id: 'all', label: 'All' },
                              { id: 'private', label: 'Private' },
                              { id: 'shared', label: 'Shared' },
                            ]
                          : [
                              { id: 'all', label: 'All' },
                              { id: 'view', label: COPY.permissions.view },
                              { id: 'download', label: COPY.permissions.download },
                            ]
                        ).map((chip) => {
                          const active = filterChip === chip.id;
                          return (
                            <button
                              key={chip.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setFilterChip(chip.id)}
                              className={`min-h-11 px-3.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                                active
                                  ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-800 dark:text-indigo-200'
                                  : 'bg-[var(--surface-1)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {chip.label}
                            </button>
                          );
                        })}

                        <select
                          aria-label="Sort files"
                          value={`${sortCol}:${sortDir}`}
                          onChange={(e) => {
                            const [col, dir] = e.target.value.split(':') as [SortColumn, SortDir];
                            setSortCol(col);
                            setSortDir(dir);
                          }}
                          className="min-h-11 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)]"
                        >
                          <option value="date:desc">Sort: Newest</option>
                          <option value="date:asc">Sort: Oldest</option>
                          <option value="title:asc">Sort: Name (A–Z)</option>
                          <option value="size:desc">Sort: Largest</option>
                        </select>
                      </div>
                    </div>

                    {docsLoading && ownedDocs.length === 0 && sharedDocs.length === 0 ? (
                      <div className="space-y-3">
                        <div className="h-20 rounded-2xl bg-slate-200 dark:bg-white/5 animate-pulse" />
                        <div className="h-20 rounded-2xl bg-slate-200 dark:bg-white/5 animate-pulse" />
                      </div>
                    ) : route.kind === 'owned' ? (
                      filteredOwned.length === 0 ? (
                        <div className="rounded-3xl border border-dashed border-[var(--border-strong)] vault-glass p-10 text-center space-y-3">
                          <VaultEmptyIllustration />
                          <h3 className="text-base font-semibold">
                            {searchQuery || filterChip !== 'all'
                              ? COPY.emptyStates.ownedFilterTitle
                              : COPY.emptyStates.ownedTitle}
                          </h3>
                          <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
                            {searchQuery || filterChip !== 'all'
                              ? COPY.emptyStates.ownedFilterDesc
                              : COPY.emptyStates.ownedDesc}
                          </p>
                          {!searchQuery && filterChip === 'all' && (
                            <button
                              type="button"
                              onClick={() => setShowUpload(true)}
                              className="min-h-11 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:brightness-110 text-white text-xs font-medium cursor-pointer"
                            >
                              {COPY.nav.upload}
                            </button>
                          )}
                        </div>
                      ) : (
                        <>
                          {/* Desktop Table (>=1024px) */}
                          <div ref={menuContainerRef} className="hidden lg:block rounded-2xl vault-glass">
                            <table className="w-full text-left border-collapse">
                              <thead>
                                <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-2)] text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                                  <th className="py-2.5 px-3 xl:px-4 rounded-tl-2xl">
                                    <button
                                      type="button"
                                      onClick={() => toggleSort('title')}
                                      className="min-h-11 inline-flex items-center gap-1.5 cursor-pointer hover:text-[var(--text-primary)]"
                                    >
                                      File {renderSortIcon('title')}
                                    </button>
                                  </th>
                                  <th className="py-2.5 px-3 xl:px-4">
                                    <button
                                      type="button"
                                      onClick={() => toggleSort('size')}
                                      className="min-h-11 inline-flex items-center gap-1.5 cursor-pointer hover:text-[var(--text-primary)]"
                                    >
                                      Size {renderSortIcon('size')}
                                    </button>
                                  </th>
                                  <th className="py-2.5 px-3 xl:px-4">
                                    <button
                                      type="button"
                                      onClick={() => toggleSort('access')}
                                      className="min-h-11 inline-flex items-center gap-1.5 cursor-pointer hover:text-[var(--text-primary)]"
                                    >
                                      Sharing {renderSortIcon('access')}
                                    </button>
                                  </th>
                                  <th className="py-2.5 px-3 xl:px-4">
                                    <button
                                      type="button"
                                      onClick={() => toggleSort('date')}
                                      className="min-h-11 inline-flex items-center gap-1.5 cursor-pointer hover:text-[var(--text-primary)]"
                                    >
                                      Added {renderSortIcon('date')}
                                    </button>
                                  </th>
                                  <th className="py-3 px-3 xl:px-4 text-right rounded-tr-2xl">Actions</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                                {filteredOwned.map((doc, idx) => {
                                  const fileVisual = getFileTypeVisual(
                                    doc.mime_type,
                                    doc.original_filename
                                  );
                                  const menuOpen = openMenuId === doc.id;
                                  const openUpward =
                                    filteredOwned.length > 2 && idx >= filteredOwned.length - 2;

                                  return (
                                    <tr key={doc.id} className="hover:bg-[var(--surface-2)]/65 transition">
                                      <td className="py-3.5 px-3 xl:px-4">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                          <div
                                            className={`w-9 h-9 xl:w-10 xl:h-10 rounded-xl border flex items-center justify-center shrink-0 ${fileVisual.iconBoxClass}`}
                                          >
                                            {renderKindIcon(fileVisual.kind)}
                                          </div>
                                          <div className="min-w-0">
                                            <div className="flex items-center gap-1.5">
                                              <span className="font-semibold truncate max-w-[140px] xl:max-w-[240px]">
                                                {doc.title}
                                              </span>
                                              <span
                                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${fileVisual.chipClass}`}
                                              >
                                                {fileVisual.shortLabel}
                                              </span>
                                            </div>
                                            <div className="text-xs text-[var(--text-muted)] truncate max-w-[175px] xl:max-w-[280px]">
                                              {doc.original_filename}
                                            </div>
                                          </div>
                                        </div>
                                      </td>
                                      <td className="py-3.5 px-3 xl:px-4 text-xs whitespace-nowrap">
                                        {formatBytes(doc.size_bytes)}
                                      </td>
                                      <td className="py-3.5 px-3 xl:px-4 whitespace-nowrap">
                                        {doc.active_shares_count === 0 ? (
                                          <span
                                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${SEMANTIC_BADGE.private}`}
                                          >
                                            Private
                                          </span>
                                        ) : (
                                          <span
                                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${SEMANTIC_BADGE.download}`}
                                          >
                                            Shared ({doc.active_shares_count})
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-3.5 px-3 xl:px-4 text-xs text-[var(--text-muted)] whitespace-nowrap">
                                        {new Date(doc.created_at).toLocaleDateString()}
                                      </td>
                                      <td className="py-3.5 px-3 xl:px-4">
                                        <div className="relative flex items-center justify-end gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() => navigate(`/documents/${doc.id}`)}
                                            className="min-h-11 inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-semibold cursor-pointer"
                                          >
                                            <Eye className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-300" />
                                            Open
                                          </button>

                                          <button
                                            type="button"
                                            aria-haspopup="menu"
                                            aria-expanded={menuOpen}
                                            aria-label={`More actions for ${doc.title}`}
                                            onClick={() =>
                                              setOpenMenuId((cur) => (cur === doc.id ? null : doc.id))
                                            }
                                            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)] cursor-pointer"
                                          >
                                            <MoreVertical className="w-4 h-4" />
                                          </button>

                                          {menuOpen && (
                                            <div
                                              role="menu"
                                              aria-label={`Actions for ${doc.title}`}
                                              className={`absolute right-0 ${
                                                openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                                              } z-50 w-48 rounded-2xl vault-glass border border-[var(--border-strong)] p-1.5 shadow-2xl space-y-0.5`}
                                            >
                                              <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                  setOpenMenuId(null);
                                                  navigate(`/documents/${doc.id}`);
                                                }}
                                                className="w-full min-h-11 px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium hover:bg-[var(--surface-2)] cursor-pointer"
                                              >
                                                <Eye className="w-4 h-4 text-cyan-500" />
                                                Open file
                                              </button>
                                              <a
                                                role="menuitem"
                                                href={api.downloadUrl(doc.id)}
                                                onClick={() => setOpenMenuId(null)}
                                                className="w-full min-h-11 px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium hover:bg-[var(--surface-2)]"
                                              >
                                                <Download className="w-4 h-4 text-emerald-500" />
                                                Download
                                              </a>
                                              <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                  setOpenMenuId(null);
                                                  setShareTarget(doc);
                                                }}
                                                className="w-full min-h-11 px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium hover:bg-[var(--surface-2)] cursor-pointer"
                                              >
                                                <Share2 className="w-4 h-4 text-indigo-500" />
                                                Share &amp; permissions
                                              </button>
                                              <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                  setOpenMenuId(null);
                                                  void handleOpenDocActivity(doc);
                                                }}
                                                className="w-full min-h-11 px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium hover:bg-[var(--surface-2)] cursor-pointer"
                                              >
                                                <ScrollText className="w-4 h-4 text-violet-500" />
                                                Activity history
                                              </button>
                                              <div className="my-1 border-t border-[var(--border-subtle)]" />
                                              <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                  setOpenMenuId(null);
                                                  setDeleteTarget(doc);
                                                }}
                                                className="w-full min-h-11 px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                                              >
                                                <Trash2 className="w-4 h-4" />
                                                Delete permanently
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>

                          {/* Mobile & Tablet Cards (<1024px) */}
                          <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3">
                            {filteredOwned.map((doc, idx) => {
                              const fileVisual = getFileTypeVisual(
                                doc.mime_type,
                                doc.original_filename
                              );
                              return (
                                <motion.div
                                  key={doc.id}
                                  initial={{ opacity: 0, y: 10 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ duration: 0.2, delay: idx * 0.03 }}
                                  className="p-4 rounded-2xl vault-glass vault-card-lift space-y-3"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-start gap-2.5 min-w-0">
                                      <div
                                        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${fileVisual.iconBoxClass}`}
                                      >
                                        {renderKindIcon(fileVisual.kind)}
                                      </div>
                                      <div className="min-w-0">
                                        <div className="font-semibold text-sm truncate">{doc.title}</div>
                                        <div className="text-xs text-[var(--text-muted)] truncate">
                                          {formatBytes(doc.size_bytes)} • {doc.original_filename}
                                        </div>
                                      </div>
                                    </div>
                                    <span
                                      className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                        doc.active_shares_count === 0
                                          ? SEMANTIC_BADGE.private
                                          : SEMANTIC_BADGE.download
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
                                      className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--surface-2)] text-xs font-medium cursor-pointer"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      Open
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setShareTarget(doc)}
                                      className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border border-indigo-500/30 text-xs font-medium cursor-pointer"
                                    >
                                      <Share2 className="w-3.5 h-3.5" />
                                      Share
                                    </button>
                                    <a
                                      href={api.downloadUrl(doc.id)}
                                      className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] text-xs font-medium"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      Download
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenDocActivity(doc)}
                                      className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] text-xs cursor-pointer"
                                    >
                                      <ScrollText className="w-3.5 h-3.5" />
                                      Activity
                                    </button>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(doc)}
                                    className="w-full min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-500/15 text-rose-800 dark:text-rose-200 border border-rose-500/30 text-xs font-medium cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Delete File
                                  </button>
                                </motion.div>
                              );
                            })}
                          </div>
                        </>
                      )
                    ) : filteredShared.length === 0 ? (
                      <div className="rounded-3xl border border-dashed border-[var(--border-strong)] vault-glass p-10 text-center space-y-2">
                        <SharedEmptyIllustration />
                        <h3 className="text-base font-semibold">{COPY.emptyStates.sharedTitle}</h3>
                        <p className="text-xs text-[var(--text-muted)]">
                          {COPY.emptyStates.sharedDesc}
                        </p>
                      </div>
                    ) : (
                      <div className="grid sm:grid-cols-2 gap-3.5">
                        {filteredShared.map((doc, idx) => {
                          const fileVisual = getFileTypeVisual(
                            doc.mime_type,
                            doc.original_filename
                          );
                          const expiry = formatExpiryStatus(doc.expires_at);
                          return (
                            <motion.div
                              key={doc.share_id}
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.2, delay: idx * 0.03 }}
                              whileHover={{ y: -2 }}
                              className="p-4 sm:p-5 rounded-2xl vault-glass vault-card-lift space-y-3"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-3 min-w-0">
                                  <div
                                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${fileVisual.iconBoxClass}`}
                                  >
                                    {renderKindIcon(fileVisual.kind)}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="font-semibold text-sm truncate">{doc.title}</div>
                                    <div className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                                      From {doc.owner_name} ({doc.owner_email})
                                    </div>
                                  </div>
                                </div>
                                <div className="flex flex-col items-end gap-1 shrink-0">
                                  <span
                                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                                      doc.permission === 'view'
                                        ? SEMANTIC_BADGE.view
                                        : SEMANTIC_BADGE.download
                                    }`}
                                  >
                                    {COPY.permissions[doc.permission]}
                                  </span>
                                  {expiry.hasExpiry && (
                                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/35 font-medium">
                                      {expiry.label}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="text-xs text-[var(--text-muted)] flex items-center gap-2">
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${fileVisual.chipClass}`}
                                >
                                  {fileVisual.shortLabel}
                                </span>
                                <span className="truncate">
                                  {doc.original_filename} • {formatBytes(doc.size_bytes)}
                                </span>
                              </div>

                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => navigate(`/documents/${doc.document_id}`)}
                                  className="min-h-11 flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-medium cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-300" />
                                  Open File
                                </button>
                                {doc.permission === 'download' && (
                                  <a
                                    href={api.downloadUrl(doc.document_id)}
                                    className="min-h-11 flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 text-white text-xs font-medium tv-btn-sheen"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    Download
                                  </a>
                                )}
                              </div>
                            </motion.div>
                          );
                        })}
                      </div>
                    )}

                    {/* Friendly Activity Feed Widget (Feature 4C) */}
                    {route.kind === 'owned' && (
                      <section
                        aria-label="Recent activity"
                        className="rounded-3xl vault-glass p-4 sm:p-6 space-y-4"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <h3 className="text-base sm:text-lg font-bold flex items-center gap-2">
                              <Activity className="w-4 h-4 text-cyan-500" />
                              Recent activity
                            </h3>
                            <p className="text-xs text-[var(--text-muted)]">
                              The latest 10 updates across your files.
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <a
                              href={api.auditCsvExportUrl(false)}
                              className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)] text-xs font-medium"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download my activity report (CSV)
                            </a>
                            <button
                              type="button"
                              onClick={() => navigate('/audit')}
                              className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--bg-elevated)] text-xs font-medium cursor-pointer"
                            >
                              See all activity
                            </button>
                          </div>
                        </div>

                        {recentActivity.length === 0 ? (
                          <p className="text-xs text-[var(--text-muted)] py-2">
                            No activity yet—upload or share a file to see updates here.
                          </p>
                        ) : (
                          <ul className="divide-y divide-[var(--border-subtle)]">
                            {recentActivity.map((entry) => (
                              <li
                                key={entry.id}
                                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs sm:text-sm"
                              >
                                <span className="text-[var(--text-primary)]">
                                  {formatAuditSentence(entry)}
                                </span>
                                <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                                  {formatFriendlyDateTime(entry.occurred_at)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </section>
                    )}
                  </motion.div>
                )}

                {route.kind === 'people' && (
                  <motion.div
                    key="people"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                  >
                    <Suspense fallback={<RouteFallback />}>
                      <WhoCanSeeView
                        ownedDocs={ownedDocs}
                        onOpenDocument={(id) => navigate(`/documents/${id}`)}
                        onChanged={() => {
                          void refreshDocuments();
                        }}
                      />
                    </Suspense>
                  </motion.div>
                )}

                {route.kind === 'audit' && (
                  <motion.div
                    key="audit"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                  >
                    <Suspense fallback={<RouteFallback />}>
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
                        title={COPY.landing.activityPreviewTitle}
                      />
                    </Suspense>
                  </motion.div>
                )}

                {route.kind === 'adminAudit' && (
                  <motion.div
                    key="adminAudit"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                  >
                    {user.role !== 'admin' ? (
                      <div className="rounded-3xl vault-glass border-rose-500/35 p-8 sm:p-12 text-center space-y-4">
                        <ForbiddenIllustration />
                        <span className={`inline-flex px-3 py-1 rounded-full text-xs font-semibold border ${SEMANTIC_BADGE.revoked}`}>
                          Admin Only
                        </span>
                        <h2 className="text-xl sm:text-2xl font-bold">{COPY.errors.noPermission}</h2>
                        <p className="text-sm text-[var(--text-muted)] max-w-md mx-auto">
                          {COPY.errors.adminOnly}
                        </p>
                        <button
                          type="button"
                          onClick={() => navigate('/')}
                          className="min-h-11 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-110 text-white text-sm font-medium cursor-pointer"
                        >
                          Back to My Files
                        </button>
                        <details className="max-w-sm mx-auto pt-2 text-xs text-[var(--text-muted)]">
                          <summary className="cursor-pointer font-medium hover:text-[var(--text-primary)]">
                            Show technical details
                          </summary>
                          <p className="mt-2 p-2.5 rounded-xl bg-[var(--surface-2)] font-mono text-[11px]">
                            HTTP 403 Forbidden — Admin role required for /admin/audit.
                          </p>
                        </details>
                      </div>
                    ) : (
                      <Suspense fallback={<RouteFallback />}>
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
                          title="All Activity Across TrustVault (Admin)"
                        />
                      </Suspense>
                    )}
                  </motion.div>
                )}

                {route.kind === 'help' && (
                  <motion.div
                    key="help"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                  >
                    <Suspense fallback={<RouteFallback />}>
                      <HelpGlossaryView
                        onReplayTour={() => {
                          navigate('/');
                          setTourOpen(true);
                        }}
                      />
                    </Suspense>
                  </motion.div>
                )}

                {(route.kind === 'document' || route.kind === 'shareToken') && (
                  <Suspense fallback={<RouteFallback />}>
                    <DocumentViewPage
                      key={route.kind === 'document' ? route.id : route.token}
                      docId={route.kind === 'document' ? route.id : undefined}
                      shareToken={route.kind === 'shareToken' ? route.token : undefined}
                      viewerEmail={user.email}
                      onBack={() => navigate('/')}
                    />
                  </Suspense>
                )}

                {route.kind === 'notFound' && (
                  <div className="rounded-3xl vault-glass p-8 sm:p-12 text-center space-y-4">
                    <NotFoundIllustration />
                    <span className="inline-flex px-3 py-1 rounded-full text-xs font-semibold bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border border-indigo-500/30">
                      Not Found
                    </span>
                    <h2 className="text-xl sm:text-2xl font-bold">{COPY.errors.pageNotFound}</h2>
                    <p className="text-sm text-[var(--text-muted)] max-w-md mx-auto">
                      That page does not exist or may have moved.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('/')}
                      className="min-h-11 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:brightness-110 text-white text-sm font-medium cursor-pointer"
                    >
                      Go to My Files
                    </button>
                    <details className="max-w-sm mx-auto pt-2 text-xs text-[var(--text-muted)]">
                      <summary className="cursor-pointer font-medium hover:text-[var(--text-primary)]">
                        Show technical details
                      </summary>
                      <p className="mt-2 p-2.5 rounded-xl bg-[var(--surface-2)] font-mono text-[11px]">
                        HTTP 404 — Unmatched client route.
                      </p>
                    </details>
                  </div>
                )}
              </AnimatePresence>
            </main>
          </div>

          {/* Mobile Floating Action Button (FAB) for Upload */}
          <motion.button
            whileTap={{ scale: 0.94 }}
            type="button"
            onClick={() => setShowUpload(true)}
            aria-label={COPY.nav.upload}
            className="md:hidden fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 w-14 h-14 rounded-2xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 text-white shadow-xl flex items-center justify-center cursor-pointer"
          >
            <Plus className="w-6 h-6" />
          </motion.button>

          {/* Mobile Bottom Navigation Bar */}
          <nav
            aria-label="Mobile navigation"
            className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--border-subtle)] bg-[var(--surface-1)] backdrop-blur-xl px-1.5 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] flex items-center justify-around"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = route.kind === item.kind;
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className={`relative min-h-11 min-w-11 flex-1 flex flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium cursor-pointer ${
                    active ? 'text-indigo-700 dark:text-cyan-300' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="mobile-active-pill"
                      className="absolute inset-x-1 inset-y-0.5 rounded-xl bg-indigo-500/15 border border-indigo-500/30"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    />
                  )}
                  <Icon className="w-4 h-4 relative z-10" />
                  <span className="relative z-10 truncate max-w-full px-0.5">{item.short}</span>
                </button>
              );
            })}
          </nav>

          {/* Interactive 5-Step Guided Tour */}
          <GuidedTour open={tourOpen} onClose={() => setTourOpen(false)} />

          {/* Lazy Modals */}
          {showUpload && (
            <Suspense fallback={null}>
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
            </Suspense>
          )}

          {shareTarget && (
            <Suspense fallback={null}>
              <ShareModal
                document={shareTarget}
                onClose={() => setShareTarget(null)}
                onChanged={() => {
                  void refreshDocuments();
                }}
              />
            </Suspense>
          )}

          {deleteTarget && (
            <FocusDialog
              onClose={() => setDeleteTarget(null)}
              labelledBy="delete-confirm-title"
              maxWidthClass="max-w-md"
            >
              <div className="p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <motion.div
                    initial={{ scale: 0.85 }}
                    animate={{ scale: [1, 1.08, 1] }}
                    transition={{ duration: 0.45 }}
                    className="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-600 dark:text-rose-300 shrink-0"
                  >
                    <Trash2 className="w-5 h-5" />
                  </motion.div>
                  <div>
                    <h2 id="delete-confirm-title" className="text-base font-semibold">
                      Delete this file permanently?
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      The file will be deleted right away and everyone you shared it with will lose access. Your activity history stays saved.
                    </p>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)] text-xs font-medium truncate">
                  {deleteTarget.title}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(null)}
                    className="min-h-11 px-4 rounded-xl border border-[var(--border-strong)] text-sm cursor-pointer"
                  >
                    Keep file
                  </button>
                  <button
                    type="button"
                    onClick={confirmDeleteDocument}
                    className="min-h-11 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-medium cursor-pointer"
                  >
                    Delete permanently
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
              <div className="p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="doc-audit-modal-title" className="text-base font-semibold truncate">
                    {docAuditModal.title}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setDocAuditModal(null)}
                    aria-label="Close activity window"
                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl hover:bg-[var(--surface-2)] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <Suspense fallback={<RouteFallback />}>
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
                </Suspense>
              </div>
            </FocusDialog>
          )}
        </div>
      )}
    </MotionConfig>
  );
}

export default App;
