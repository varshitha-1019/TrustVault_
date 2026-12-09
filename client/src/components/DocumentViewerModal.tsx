import { useEffect, useState } from 'react';
import { Download, Eye, Lock, X, AlertTriangle } from 'lucide-react';
import { api } from '../api';
import type { AccessLevel, DocumentDetail } from '../types';

interface DocumentViewerModalProps {
  document: DocumentDetail;
  accessLevel: AccessLevel;
  shareToken?: string;
  viewerEmail: string;
  onClose: () => void;
}

export function DocumentViewerModal({
  document,
  accessLevel,
  shareToken,
  viewerEmail,
  onClose,
}: DocumentViewerModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [contentType, setContentType] = useState<string>(document.mime_type);

  const canDownload = accessLevel === 'owner' || accessLevel === 'download';

  useEffect(() => {
    const controller = new AbortController();
    let createdUrl: string | null = null;

    async function fetchPreview() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(api.viewUrl(document.id, shareToken), {
          credentials: 'include',
          signal: controller.signal,
        });

        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errBody.error || `Access refused (${res.status})`);
        }

        const respType = res.headers.get('content-type') || document.mime_type;
        setContentType(respType);

        if (
          respType.startsWith('text/') ||
          respType.includes('json') ||
          respType.includes('xml') ||
          respType.includes('csv')
        ) {
          const text = await res.text();
          setTextContent(text);
        } else {
          const blob = await res.blob();
          createdUrl = URL.createObjectURL(blob);
          setObjectUrl(createdUrl);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to open document');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchPreview();

    return () => {
      controller.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [document.id, document.mime_type, shareToken]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl h-[85vh] flex flex-col bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-800 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-semibold text-white truncate">{document.title}</h2>
              {accessLevel === 'view' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  <Eye className="w-3 h-3" />
                  View Only
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  {accessLevel === 'owner' ? 'Owner' : 'Can Download'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 truncate mt-0.5">
              {document.original_filename} • {(document.size_bytes / 1024).toFixed(1)} KB • Owner:{' '}
              {document.owner_email}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canDownload && (
              <a
                href={api.downloadUrl(document.id, shareToken)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {accessLevel === 'view' && (
          <div className="px-6 py-2 bg-amber-500/10 border-b border-amber-500/20 flex items-center justify-between text-xs text-amber-300 shrink-0">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              View-only session for {viewerEmail}. Server-side download endpoints are blocked.
            </span>
            <span className="font-mono text-[11px] opacity-80">SHA-256: {document.sha256.slice(0, 12)}…</span>
          </div>
        )}

        <div className="flex-1 overflow-auto p-6 bg-slate-950/60 select-none">
          {loading ? (
            <div className="h-full flex items-center justify-center text-sm text-slate-400">
              Verifying server authorization &amp; loading document...
            </div>
          ) : error ? (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-3">
              <AlertTriangle className="w-10 h-10 text-rose-400" />
              <p className="text-base font-medium text-white">Access Refused</p>
              <p className="text-sm text-rose-300 max-w-md">{error}</p>
            </div>
          ) : textContent !== null ? (
            <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-slate-200 bg-slate-900 border border-slate-800 rounded-xl p-5">
              {textContent}
            </pre>
          ) : objectUrl && contentType.startsWith('image/') ? (
            <div className="h-full flex items-center justify-center">
              <img
                src={objectUrl}
                alt={document.title}
                className="max-h-full max-w-full rounded-lg border border-slate-800 object-contain"
              />
            </div>
          ) : objectUrl && contentType === 'application/pdf' ? (
            <iframe
              title={document.title}
              src={`${objectUrl}${canDownload ? '' : '#toolbar=0&navpanes=0'}`}
              className="w-full h-full rounded-xl border border-slate-800 bg-white"
            />
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-3">
              <p className="text-sm text-slate-300">
                Inline preview is not available for <span className="font-mono">{contentType}</span>.
              </p>
              {canDownload ? (
                <a
                  href={api.downloadUrl(document.id, shareToken)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium"
                >
                  <Download className="w-4 h-4" />
                  Download File
                </a>
              ) : (
                <p className="text-xs text-amber-300">
                  Your permission is View Only — download is disabled by the document owner.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
