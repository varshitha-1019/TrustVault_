import { useState, type DragEvent, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { CheckCircle2, FileLock2, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api';
import type { OwnedDocument } from '../types';
import { formatBytes, getFileTypeVisual } from '../uiUtils';
import { FocusDialog } from './FocusDialog';

interface UploadModalProps {
  onClose: () => void;
  onOptimisticAdd: (tempDoc: OwnedDocument) => void;
  onRollback: (tempId: string) => void;
  onSuccess: () => void;
}

const CONFETTI_PIECES = [
  { x: -46, y: -32, color: 'bg-indigo-400', delay: 0 },
  { x: 48, y: -28, color: 'bg-cyan-400', delay: 0.04 },
  { x: -34, y: 24, color: 'bg-violet-400', delay: 0.06 },
  { x: 38, y: 28, color: 'bg-emerald-400', delay: 0.02 },
  { x: 0, y: -44, color: 'bg-pink-400', delay: 0.05 },
  { x: -56, y: 2, color: 'bg-amber-400', delay: 0.03 },
  { x: 56, y: 4, color: 'bg-cyan-300', delay: 0.07 },
];

export function UploadModal({
  onClose,
  onOptimisticAdd,
  onRollback,
  onSuccess,
}: UploadModalProps) {
  const reducedMotion = useReducedMotion();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadedDone, setUploadedDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const radius = 28;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (progress / 100) * circumference;

  const fileVisual = file ? getFileTypeVisual(file.type, file.name) : null;

  function selectFile(chosen: File | null) {
    setError(null);
    setFile(chosen);
    if (chosen && !title) {
      setTitle(chosen.name);
    }
  }

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0] ?? null;
    if (dropped) selectFile(dropped);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!file) {
      setError('Please select a file to upload.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      const msg = 'File exceeds the 10 MB maximum upload limit.';
      setError(msg);
      toast.error(msg);
      return;
    }

    const tempId = `optimistic-${Date.now()}`;
    onOptimisticAdd({
      id: tempId,
      title: title.trim() || file.name,
      original_filename: file.name,
      mime_type: file.type || 'application/octet-stream',
      size_bytes: file.size,
      sha256: 'uploading...',
      created_at: new Date().toISOString(),
      active_shares_count: 0,
    });

    setError(null);
    setUploading(true);
    setProgress(8);
    try {
      await api.uploadDocument(file, title, (pct) => setProgress(pct));
      setUploadedDone(true);
      toast.success(`"${title.trim() || file.name}" stored privately in your vault`);
      onSuccess();
      if (reducedMotion) {
        onClose();
      } else {
        window.setTimeout(() => onClose(), 520);
      }
    } catch (err) {
      onRollback(tempId);
      const msg = err instanceof ApiError ? err.message : 'Upload failed';
      setError(msg);
      toast.error(msg);
      setProgress(0);
    } finally {
      setUploading(false);
    }
  }

  return (
    <FocusDialog onClose={onClose} labelledBy="upload-dialog-title" maxWidthClass="max-w-lg">
      <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500/20 to-cyan-500/20 border border-indigo-500/35 flex items-center justify-center text-indigo-600 dark:text-cyan-300">
            <FileLock2 className="w-4 h-4" />
          </div>
          <div>
            <h2 id="upload-dialog-title" className="text-base font-semibold">
              Upload Confidential File
            </h2>
            <p className="text-xs text-[var(--text-muted)]">Private by default • Max 10 MB</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close upload dialog"
          className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
        <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/25 text-xs text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
          <Sparkles className="w-4 h-4 shrink-0 text-cyan-500" />
          <span>Magic-byte MIME verification runs on the server before sealing into blob storage.</span>
        </div>

        <label
          htmlFor="vault-upload-input"
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`relative flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-7 cursor-pointer transition upload-zone-pulse ${
            uploadedDone
              ? 'border-emerald-500 bg-emerald-500/10'
              : dragging
                ? 'border-cyan-400 bg-cyan-500/15 scale-[1.01]'
                : 'border-[var(--border-strong)] bg-[var(--surface-2)] hover:border-indigo-500'
          }`}
        >
          {uploadedDone ? (
            <div className="relative flex flex-col items-center gap-2 py-2">
              {!reducedMotion &&
                CONFETTI_PIECES.map((c, idx) => (
                  <motion.span
                    key={idx}
                    aria-hidden="true"
                    initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
                    animate={{ x: c.x, y: c.y, scale: [0, 1.2, 0.7], opacity: [1, 1, 0] }}
                    transition={{ duration: 0.55, delay: c.delay }}
                    className={`absolute w-2.5 h-2.5 rounded-full ${c.color}`}
                  />
                ))}
              <motion.div
                initial={{ scale: 0.6 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 360, damping: 18 }}
                className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-500"
              >
                <CheckCircle2 className="w-8 h-8" />
              </motion.div>
              <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-200">
                Encrypted &amp; Sealed!
              </span>
            </div>
          ) : uploading ? (
            <div className="flex flex-col items-center gap-2">
              <svg className="w-16 h-16 -rotate-90" viewBox="0 0 68 68" aria-hidden="true">
                <circle
                  cx="34"
                  cy="34"
                  r={radius}
                  strokeWidth="5"
                  fill="none"
                  className="stroke-slate-300 dark:stroke-white/15"
                />
                <circle
                  cx="34"
                  cy="34"
                  r={radius}
                  strokeWidth="5"
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="stroke-cyan-500 transition-all duration-150"
                />
              </svg>
              <span className="text-sm font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                {progress}%
              </span>
            </div>
          ) : (
            <>
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500/20 to-cyan-500/20 border border-indigo-500/30 flex items-center justify-center mb-3 text-indigo-600 dark:text-cyan-300">
                <Upload className="w-5 h-5" />
              </div>
              <span className="text-sm font-semibold text-center">
                Drag &amp; drop your document here, or click to browse
              </span>
              <span className="text-xs text-[var(--text-muted)] text-center mt-1">
                PDF, PNG/JPEG/WebP, TXT/MD/JSON/CSV, Office docs • Max 10 MB
              </span>
            </>
          )}
          <input
            id="vault-upload-input"
            type="file"
            className="hidden"
            onChange={(e) => selectFile(e.target.files?.[0] ?? null)}
          />
        </label>

        {/* Selected File Preview Chip */}
        {file && fileVisual && !uploadedDone && (
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`font-mono text-[11px] font-bold px-2 py-1 rounded-lg border shrink-0 ${fileVisual.chipClass}`}
              >
                {fileVisual.shortLabel}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-medium truncate">{file.name}</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {formatBytes(file.size)} • {file.type || 'Sniffed on server'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFile(null)}
              aria-label="Remove selected file"
              className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}

        <div>
          <label
            className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
            htmlFor="vault-upload-title"
          >
            Display Title
          </label>
          <input
            id="vault-upload-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Q4 Compensation Architecture"
            className="w-full min-h-11 px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)]"
          />
        </div>

        {error && (
          <div
            role="alert"
            aria-live="polite"
            className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200 font-medium"
          >
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-4 py-2 rounded-xl border border-[var(--border-strong)] text-sm hover:bg-[var(--surface-2)] cursor-pointer"
          >
            Cancel
          </button>
          <motion.button
            whileTap={{ scale: 0.98 }}
            type="submit"
            disabled={uploading || uploadedDone || !file}
            className="min-h-11 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 hover:brightness-110 disabled:opacity-50 text-white text-sm font-medium cursor-pointer tv-btn-sheen"
          >
            {uploading ? 'Uploading...' : uploadedDone ? 'Done' : 'Upload to Vault'}
          </motion.button>
        </div>
      </form>
    </FocusDialog>
  );
}
export default UploadModal;
