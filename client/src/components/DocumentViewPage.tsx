import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Eye,
  FileText,
  FileWarning,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { api, ApiError } from '../api';
import { COPY } from '../copy';
import type { AccessLevel, DocumentDetail } from '../types';
import { accessLevelBadgeClass, formatBytes, getFileTypeVisual, SEMANTIC_BADGE } from '../uiUtils';
import { BrokenLinkIllustration } from './Illustrations';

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
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [accessLevel, setAccessLevel] = useState<AccessLevel>('view');
  const [textContent, setTextContent] = useState<string | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [servedMime, setServedMime] = useState<string>('application/octet-stream');
  const [copiedFingerprint, setCopiedFingerprint] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let createdUrl: string | null = null;

    async function load() {
      setLoading(true);
      setNotFoundOrDenied(false);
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
          throw new Error(COPY.errors.accessRemoved);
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
        } else {
          setNotFoundOrDenied(true);
        }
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
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-3xl vault-glass border-rose-500/35 p-8 sm:p-12 text-center space-y-4"
      >
        <BrokenLinkIllustration />
        <span className={`inline-flex px-3 py-1 rounded-full text-xs font-semibold border ${SEMANTIC_BADGE.revoked}`}>
          {COPY.permissions.removed}
        </span>
        <h2 className="text-xl sm:text-2xl font-bold">{COPY.errors.accessRemoved}</h2>
        <p className="text-sm text-[var(--text-muted)] max-w-md mx-auto">
          The owner may have removed your access, your access end date passed, or the file was deleted.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-11 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-110 text-white text-sm font-medium cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to My Files
        </button>

        <details className="max-w-md mx-auto text-left pt-2 text-xs text-[var(--text-muted)]">
          <summary className="cursor-pointer font-medium text-center hover:text-[var(--text-primary)]">
            Show technical details
          </summary>
          <p className="mt-2 p-3 rounded-xl bg-[var(--surface-2)] font-mono text-[11px]">
            Server returned uniform 404 Not Found with Cache-Control: no-store to prevent probing.
          </p>
        </details>
      </motion.div>
    );
  }

  const fileVisual = getFileTypeVisual(doc.mime_type, doc.original_filename);

  async function copyFingerprint() {
    if (!doc) return;
    await navigator.clipboard.writeText(doc.sha256);
    setCopiedFingerprint(true);
    setTimeout(() => setCopiedFingerprint(false), 1800);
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
          className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)] text-sm font-medium cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to My Files
        </button>

        {canDownload && (
          <a
            href={api.downloadUrl(doc.id, shareToken)}
            className="min-h-11 inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 hover:brightness-110 text-white text-sm font-medium shadow-lg tv-btn-sheen"
          >
            <Download className="w-4 h-4" />
            Download File
          </a>
        )}
      </div>

      {/* Metadata & Permission Card */}
      <div className="rounded-3xl vault-glass p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${fileVisual.iconBoxClass}`}
            >
              <FileText className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold break-words">{doc.title}</h2>
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg border ${fileVisual.chipClass}`}>
                  {fileVisual.shortLabel}
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-1 break-all">
                {doc.original_filename} • {formatBytes(doc.size_bytes)}
              </p>
            </div>
          </div>

          <div
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs font-bold border shrink-0 self-start sm:self-center ${accessLevelBadgeClass(
              accessLevel
            )}`}
          >
            {accessLevel === 'view' ? (
              <Eye className="w-4 h-4" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
            {COPY.permissions[accessLevel]}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)]">
            <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Shared by</div>
            <div className="text-xs font-medium mt-0.5 truncate">
              {doc.owner_name} ({doc.owner_email})
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)]">
            <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Added on</div>
            <div className="text-xs font-medium mt-0.5">
              {new Date(doc.created_at).toLocaleDateString()}
            </div>
          </div>
        </div>

        {accessLevel === 'view' && (
          <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-900 dark:text-cyan-200">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              Signed in as {viewerEmail}. Downloads are turned off for this file—you can read it here on screen.
            </span>
          </div>
        )}

        <details className="text-xs text-[var(--text-muted)]">
          <summary className="cursor-pointer font-medium hover:text-[var(--text-primary)]">
            Show technical details
          </summary>
          <div className="mt-2 p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)] space-y-1 font-mono text-[11px]">
            <div>Document ID: {doc.id}</div>
            <div>Detected MIME: {doc.mime_type}</div>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">SHA-256: {doc.sha256}</span>
              <button
                type="button"
                onClick={copyFingerprint}
                aria-label="Copy SHA-256 fingerprint"
                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
              >
                {copiedFingerprint ? (
                  <Check className="w-4 h-4 text-emerald-500" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </details>
      </div>

      {/* Preview Frame */}
      <div className="rounded-3xl vault-glass overflow-hidden border border-[var(--border-strong)]">
        <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--surface-2)] flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-[var(--text-secondary)] truncate">
            {doc.original_filename}
          </span>
          <span className="text-[11px] text-[var(--text-muted)] shrink-0">
            {fileVisual.shortLabel} preview
          </span>
        </div>

        <div className="p-4 sm:p-6 min-h-[340px]">
          {textContent !== null ? (
            <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-subtle)] max-h-[60vh] overflow-auto">
              {textContent}
            </pre>
          ) : objectUrl && servedMime.startsWith('image/') ? (
            <div className="flex items-center justify-center min-h-[320px]">
              <img
                src={objectUrl}
                alt={doc.title}
                className="max-h-[60vh] max-w-full rounded-2xl border border-[var(--border-subtle)] object-contain shadow-lg"
              />
            </div>
          ) : objectUrl && servedMime === 'application/pdf' ? (
            <iframe
              title={doc.title}
              src={`${objectUrl}${canDownload ? '' : '#toolbar=0&navpanes=0'}`}
              className="w-full h-[65vh] rounded-2xl border border-[var(--border-subtle)] bg-white"
            />
          ) : (
            <div className="h-[300px] flex flex-col items-center justify-center text-center space-y-3">
              <FileWarning className="w-10 h-10 text-[var(--text-muted)]" />
              <p className="text-base font-medium">Preview unavailable for this file type</p>
              <p className="text-xs text-[var(--text-muted)] max-w-sm">
                This file type cannot be shown safely inside a browser window.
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
