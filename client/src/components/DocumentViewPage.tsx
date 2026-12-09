import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Download,
  Eye,
  FileWarning,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type { AccessLevel, DocumentDetail } from '../types';

interface DocumentViewPageProps {
  docId?: string;
  shareToken?: string;
  viewerEmail: string;
  onBack: () => void;
}

const SAFE_TEXT_TYPES = ['text/', 'application/json', 'application/xml'];

export function DocumentViewPage({
  docId,
  shareToken,
  viewerEmail,
  onBack,
}: DocumentViewPageProps) {
  const [loading, setLoading] = useState(true);
  const [notFoundOrDenied, setNotFoundOrDenied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [accessLevel, setAccessLevel] = useState<AccessLevel>('view');
  const [textContent, setTextContent] = useState<string | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [servedMime, setServedMime] = useState<string>('application/octet-stream');

  useEffect(() => {
    const controller = new AbortController();
    let createdUrl: string | null = null;

    async function load() {
      setLoading(true);
      setNotFoundOrDenied(false);
      setErrorMsg(null);
      setTextContent(null);
      setObjectUrl(null);

      try {
        const meta = shareToken
          ? await api.getDocumentByToken(shareToken)
          : await api.getDocument(docId!);

        if (controller.signal.aborted) return;
        setDoc(meta.document);
        setAccessLevel(meta.accessLevel);

        const viewEndpoint = api.viewUrl(meta.document.id, shareToken);
        const res = await fetch(viewEndpoint, {
          credentials: 'include',
          signal: controller.signal,
        });

        if (!res.ok) {
          if (res.status === 404 || res.status === 403) {
            setNotFoundOrDenied(true);
          }
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error || 'Access removed or document unavailable');
        }

        const ct = (res.headers.get('content-type') || meta.document.mime_type).toLowerCase();
        setServedMime(ct);

        if (SAFE_TEXT_TYPES.some((p) => ct.startsWith(p)) || ct.includes('csv')) {
          const text = await res.text();
          if (!controller.signal.aborted) setTextContent(text);
        } else if (
          (ct.startsWith('image/') && !ct.includes('svg')) ||
          ct === 'application/pdf'
        ) {
          const blob = await res.blob();
          createdUrl = URL.createObjectURL(blob);
          if (!controller.signal.aborted) setObjectUrl(createdUrl);
        } else {
          // Consume response cleanly; preview unavailable for binary formats
          await res.arrayBuffer();
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && (err.status === 404 || err.status === 403)) {
          setNotFoundOrDenied(true);
        }
        setErrorMsg(err instanceof Error ? err.message : 'Access removed or document unavailable');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();

    return () => {
      controller.abort();
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [docId, shareToken]);

  const canDownload = accessLevel === 'owner' || accessLevel === 'download';

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-11 w-40 rounded-xl bg-slate-200 dark:bg-white/5 animate-pulse" />
        <div className="h-28 rounded-2xl bg-slate-200 dark:bg-white/5 animate-pulse" />
        <div className="h-80 rounded-2xl bg-slate-200 dark:bg-white/5 animate-pulse" />
      </div>
    );
  }

  if (notFoundOrDenied || !doc) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl border border-rose-500/25 bg-white/80 dark:bg-[#11131C]/80 backdrop-blur-xl p-10 text-center space-y-4"
      >
        <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto text-rose-500 dark:text-rose-400">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-semibold">Access removed or document unavailable</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          {errorMsg ||
            'This document does not exist, was deleted by its owner, or your access was revoked.'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-11 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white/10 hover:bg-slate-800 dark:hover:bg-white/15 text-white text-sm font-medium cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Vault
        </button>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 dark:border-white/10 bg-white/75 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 text-sm font-medium cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </button>

        {canDownload && (
          <a
            href={api.downloadUrl(doc.id, shareToken)}
            className="min-h-11 inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 hover:brightness-110 text-white text-sm font-medium shadow-lg shadow-indigo-500/20"
          >
            <Download className="w-4 h-4" />
            Download File
          </a>
        )}
      </div>

      {/* Metadata card */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#11131C]/80 backdrop-blur-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-semibold">{doc.title}</h1>
              {accessLevel === 'view' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                  <Eye className="w-3.5 h-3.5" />
                  VIEW ONLY
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {accessLevel === 'owner' ? 'OWNER' : 'CAN DOWNLOAD'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {doc.original_filename} • {(doc.size_bytes / 1024).toFixed(1)} KB • Sniffed MIME:{' '}
              <span className="font-mono">{doc.mime_type}</span>
            </p>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 sm:text-right">
            <div>Owner: {doc.owner_email}</div>
            <div className="font-mono text-[11px] mt-0.5">ID: {doc.id}</div>
          </div>
        </div>

        <div className="text-[11px] font-mono px-3 py-2 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 break-all">
          SHA-256: {doc.sha256}
        </div>

        {accessLevel === 'view' && (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              Viewing as {viewerEmail}. Server-side download endpoints return 403 Forbidden for VIEW-only access.
            </span>
          </div>
        )}
      </div>

      {/* Preview pane */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#11131C]/80 backdrop-blur-xl p-4 sm:p-6 min-h-[420px]">
        {textContent !== null ? (
          <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed p-4 rounded-xl bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/10 max-h-[60vh] overflow-auto">
            {textContent}
          </pre>
        ) : objectUrl && servedMime.startsWith('image/') ? (
          <div className="flex items-center justify-center min-h-[380px]">
            <img
              src={objectUrl}
              alt={doc.title}
              className="max-h-[60vh] max-w-full rounded-xl border border-slate-200 dark:border-white/10 object-contain"
            />
          </div>
        ) : objectUrl && servedMime === 'application/pdf' ? (
          <iframe
            title={doc.title}
            src={`${objectUrl}${canDownload ? '' : '#toolbar=0&navpanes=0'}`}
            className="w-full h-[65vh] rounded-xl border border-slate-200 dark:border-white/10 bg-white"
          />
        ) : (
          <div className="h-[360px] flex flex-col items-center justify-center text-center space-y-3">
            <FileWarning className="w-10 h-10 text-slate-400" />
            <p className="text-base font-medium">Preview unavailable for this file type</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
              MIME type <span className="font-mono">{doc.mime_type}</span> cannot be safely rendered
              inline in the browser.
            </p>
            {canDownload && (
              <a
                href={api.downloadUrl(doc.id, shareToken)}
                className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium"
              >
                <Download className="w-4 h-4" />
                Download Instead
              </a>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}
