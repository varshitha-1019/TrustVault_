import { useState, type DragEvent, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, FileLock2, Sparkles, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api';
import type { OwnedDocument } from '../types';
import { FocusDialog } from './FocusDialog';
import { getFileTypeVisual } from './fileTypes';

interface UploadModalProps {
  onClose: () => void;
  onOptimisticAdd: (tempDoc: OwnedDocument) => void;
  onRollback: (tempId: string) => void;
  onSuccess: () => void;
}

const CONFETTI_DOTS = [
  { x: -34, y: -26, color: 'bg-indigo-400' },
  { x: 36, y: -22, color: 'bg-cyan-400' },
  { x: -24, y: 26, color: 'bg-violet-400' },
  { x: 28, y: 28, color: 'bg-emerald-400' },
  { x: 0, y: -36, color: 'bg-pink-400' },
];

export function UploadModal({
  onClose,
  onOptimisticAdd,
  onRollback,
  onSuccess,
}: UploadModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [doneBurst, setDoneBurst] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const radius = 28;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (progress / 100) * circumference;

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
    setProgress(12);
    try {
      await api.uploadDocument(file, title, (pct) => setProgress(pct));
      setProgress(100);
      setDoneBurst(true);
      toast.success(`"${title.trim() || file.name}" stored privately in your vault`);
      onSuccess();
      setTimeout(() => {
        onClose();
      }, 420);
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

  const fileVisual = file ? getFileTypeVisual(file.type, file.name) : null;

  return (
    <FocusDialog onClose={onClose} labelledBy="upload-dialog-title" maxWidthClass="max-w-lg">
      <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500/20 to-cyan-500/20 border border-indigo-400/35 flex items-center justify-center text-indigo-600 dark:text-cyan-300">
            <FileLock2 className="w-4 h-4" />
          </div>
          <h2 id="upload-dialog-title" className="text-base font-semibold">
            Upload Confidential File
          </h2>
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
        <div className="p-3 rounded-xl bg-violet-500/10 border border-violet-500/25 text-xs text-violet-800 dark:text-violet-200 flex items-center gap-2">
          <Sparkles className="w-4 h-4 shrink-0 text-violet-500" />
          <span>Private by default. Magic-byte MIME verification runs on the server (10 MB max).</span>
        </div>

        <label
          htmlFor="vault-upload-input"
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`relative flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-7 cursor-pointer transition ${
            dragging
              ? 'border-cyan-400 bg-cyan-500/15 scale-[1.01] animate-pulse'
              : 'border-[var(--border-strong)] bg-[var(--surface-2)] hover:border-indigo-500'
          }`}
        >
          {doneBurst ? (
            <div className="relative flex flex-col items-center gap-2 py-2">
              {CONFETTI_DOTS.map((dot, idx) => (
                <motion.span
                  key={idx}
                  initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
                  animate={{ x: dot.x, y: dot.y, scale: [0, 1.2, 0.8], opacity: [1, 1, 0] }}
                  transition={{ duration: 0.45 }}
                  className={`absolute w-2.5 h-2.5 rounded-full ${dot.color}`}
                />
              ))}
              <motion.div
                initial={{ scale: 0.5 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 360, damping: 18 }}
                className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-500"
              >
                <CheckCircle2 className="w-7 h-7" />
              </motion.div>
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                Sealed in Vault!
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
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500/20 to-cyan-500/20 border border-indigo-400/30 flex items-center justify-center mb-3 text-indigo-600 dark:text-cyan-300">
                <Upload className="w-5 h-5" />
              </div>
              <span className="text-sm font-semibold text-center">
                Drag &amp; drop a confidential file, or click to browse
              </span>
              <span className="text-xs text-[var(--text-muted)] text-center mt-1">
                PDF, PNG/JPEG/WebP, TXT/MD/JSON/CSV, Office docs • Up to 10 MB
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

        {/* File Preview Chip */}
        {file && fileVisual && !uploading && !doneBurst && (
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className={`px-2 py-0.5 rounded-lg text-[11px] font-mono font-semibold border ${fileVisual.badgeClass}`}>
                {fileVisual.label}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-medium truncate">{file.name}</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {(file.size / 1024).toFixed(1)} KB
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => selectFile(null)}
              aria-label="Clear selected file"
              className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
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
            className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-700 dark:text-rose-200 font-medium"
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
            disabled={uploading || !file || doneBurst}
            className="min-h-11 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 hover:brightness-110 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
          >
            {uploading ? 'Uploading...' : 'Upload to Vault'}
          </motion.button>
        </div>
      </form>
    </FocusDialog>
  );
}
