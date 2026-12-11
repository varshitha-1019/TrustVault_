import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Download,
  Eye,
  FileWarning,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type { AccessLevel, DocumentDetail } from '../types';
import { getFileTypeVisual } from './fileTypes';

interface DocumentViewPageProps {
  docId?: string;
  shareToken?: string;
  viewerEmail: string;
  onBack: () => void;
}

const SAFE_TEXT_TYPES = ['text/', 'application/json', 'application/xml'];

function BrokenLinkIllustration() {
  return (
    <svg viewBox="0 0 140 100" fill="none" className="w-32 h-24 mx-auto" aria-hidden="true">
      <rect
        x="16"
        y="34"
        width="40"
        height="32"
        rx="16"
        className="stroke-rose-500/70 fill-rose-500/10"
        strokeWidth="3"
      />
      <rect
        x="84"
        y="34"
        width="40"
        height="32"
        rx="16"
        className="stroke-rose-500/70 fill-rose-500/10"
        strokeWidth="3"
      />
      <path d="M62 24L78 76" className="stroke-rose-500" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="70" cy="50" r="6" className="fill-rose-500" />
    </svg>
  );
}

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
        <div className="h-32 rounded-2xl bg-slate-200 dark:bg-white/5 animate-pulse" />
        <div className="h-80 rounded-2xl bg-slate-200 dark:bg-white/5 animate-pulse" />
      </div>
    );
  }

  if (notFoundOrDenied || !doc) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="rounded-3xl vault-glass border-rose-500/35 p-8 sm:p-12 text-center space-y-4"
      >
        <BrokenLinkIllustration />
        <div>
          <span className="inline-flex px-3 py-1 rounded-full font-mono text-xs font-semibold bg-rose-500/15 text-rose-800 dark:text-rose-200 border border-rose-500/35">
            REVOKED • HTTP 404
          </span>
        </div>
        <h2 className="text-xl sm:text-2xl font-bold">Access removed or document unavailable</h2>
        <p className="text-sm text-[var(--text-muted)] max-w-md mx-auto">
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

  const fileVisual = getFileTypeVisual(doc.mime_type, doc.original_filename);
  const FileIcon = fileVisual.Icon;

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
          className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)] text-sm font-medium cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </button>

        {canDownload && (
          <a
            href={api.downloadUrl(doc.id, shareToken)}
            className="min-h-11 inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 hover:brightness-110 text-white text-sm font-medium shadow-lg"
          >
            <Download className="w-4 h-4" />
            Download File
          </a>
        )}
      </div>

      {/* Big Permission & Metadata Cards */}
      <div className="rounded-2xl vault-glass p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${fileVisual.badgeClass}`}>
              <FileIcon className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold break-words">{doc.title}</h2>
              <p className="text-xs text-[var(--text-muted)] mt-1 break-all">
                {doc.original_filename} • {(doc.size_bytes / 1024).toFixed(1)} KB • Sniffed MIME:{' '}
                <span className="font-mono">{doc.mime_type}</span>
              </p>
            </div>
          </div>

          {/* Big Semantic Permission Badge */}
          <div className="shrink-0">
            {accessLevel === 'view' ? (
              <span className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold tracking-wide bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border border-cyan-500/40">
                <Eye className="w-4 h-4" />
                VIEW ONLY
              </span>
            ) : accessLevel === 'owner' ? (
              <span className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold tracking-wide bg-violet-500/15 text-violet-800 dark:text-violet-200 border border-violet-500/40">
                <ShieldCheck className="w-4 h-4" />
                OWNER
              </span>
            ) : (
              <span className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold tracking-wide bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/40">
                <Download className="w-4 h-4" />
                CAN DOWNLOAD
              </span>
            )}
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)]">
            <div className="text-[var(--text-muted)]">Owner</div>
            <div className="font-medium mt-0.5 truncate">{doc.owner_email}</div>
          </div>
          <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)]">
            <div className="text-[var(--text-muted)]">Document ID</div>
            <div className="font-mono mt-0.5 truncate">{doc.id}</div>
          </div>
          <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)]">
            <div className="text-[var(--text-muted)]">SHA-256 Digest</div>
            <div className="font-mono mt-0.5 truncate" title={doc.sha256}>
              {doc.sha256}
            </div>
          </div>
        </div>

        {accessLevel === 'view' && (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-800 dark:text-cyan-200">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              Viewing as {viewerEmail}. Server-side download endpoints return 403 Forbidden for VIEW-only access.
            </span>
          </div>
        )}
      </div>

      {/* Preview Frame */}
      <div className="rounded-2xl vault-glass overflow-hidden border border-[var(--border-strong)]">
        <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--surface-2)] flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span className="font-mono">{doc.original_filename}</span>
          <span className="font-mono">{servedMime}</span>
        </div>

        <div className="p-4 sm:p-6 min-h-[340px]">
          {textContent !== null ? (
            <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed p-4 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)] max-h-[60vh] overflow-auto">
              {textContent}
            </pre>
          ) : objectUrl && servedMime.startsWith('image/') ? (
            <div className="flex items-center justify-center min-h-[320px]">
              <img
                src={objectUrl}
                alt={doc.title}
                className="max-h-[60vh] max-w-full rounded-xl border border-[var(--border-subtle)] object-contain"
              />
            </div>
          ) : objectUrl && servedMime === 'application/pdf' ? (
            <iframe
              title={doc.title}
              src={`${objectUrl}${canDownload ? '' : '#toolbar=0&navpanes=0'}`}
              className="w-full h-[65vh] rounded-xl border border-[var(--border-subtle)] bg-white"
            />
          ) : (
            <div className="h-[300px] flex flex-col items-center justify-center text-center space-y-3">
              <FileWarning className="w-10 h-10 text-[var(--text-muted)]" />
              <p className="text-base font-medium">Preview unavailable for this file type</p>
              <p className="text-xs text-[var(--text-muted)] max-w-sm">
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
      </div>
    </motion.div>
  );
}
export default DocumentViewPage;
