import { useState, type DragEvent, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, FileLock2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api';
import type { OwnedDocument } from '../types';
import { FocusDialog } from './FocusDialog';

interface UploadModalProps {
  onClose: () => void;
  onOptimisticAdd: (tempDoc: OwnedDocument) => void;
  onRollback: (tempId: string) => void;
  onSuccess: () => void;
}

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
  const [error, setError] = useState<string | null>(null);

  const radius = 26;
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
    setProgress(8);
    try {
      await api.uploadDocument(file, title, (pct) => setProgress(pct));
      toast.success(`"${title.trim() || file.name}" stored privately in your vault`);
      onSuccess();
      onClose();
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
          <FileLock2 className="w-5 h-5 text-indigo-600 dark:text-cyan-400" />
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
        <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/25 text-xs text-indigo-700 dark:text-indigo-200">
          Private by default. Magic-byte MIME verification runs on the server (10 MB max).
        </div>

        <label
          htmlFor="vault-upload-input"
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-6 cursor-pointer transition ${
            dragging
              ? 'border-cyan-500 bg-cyan-500/10'
              : 'border-[var(--border-strong)] bg-[var(--surface-2)] hover:border-indigo-500'
          }`}
        >
          {uploading ? (
            <div className="flex flex-col items-center gap-2">
              <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64" aria-hidden="true">
                <circle
                  cx="32"
                  cy="32"
                  r={radius}
                  strokeWidth="5"
                  fill="none"
                  className="stroke-slate-300 dark:stroke-white/15"
                />
                <circle
                  cx="32"
                  cy="32"
                  r={radius}
                  strokeWidth="5"
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="stroke-cyan-500 transition-all duration-150"
                />
              </svg>
              <span className="text-sm font-mono font-semibold text-cyan-600 dark:text-cyan-400">
                {progress}%
              </span>
            </div>
          ) : (
            <>
              <div className="w-11 h-11 rounded-xl bg-indigo-500/15 flex items-center justify-center mb-2 text-indigo-600 dark:text-cyan-400">
                {file ? <CheckCircle2 className="w-6 h-6" /> : <Upload className="w-5 h-5" />}
              </div>
              <span className="text-sm font-medium text-center break-all">
                {file ? file.name : 'Drag & drop a file here, or click to browse'}
              </span>
              <span className="text-xs text-[var(--text-muted)] text-center mt-1">
                {file
                  ? `${(file.size / 1024).toFixed(1)} KB • ${file.type || 'sniffed on server'}`
                  : 'PDF, PNG/JPEG/WebP, TXT/MD/JSON/CSV, Office docs • Max 10 MB'}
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
            disabled={uploading || !file}
            className="min-h-11 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 hover:brightness-110 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
          >
            {uploading ? 'Uploading...' : 'Upload to Vault'}
          </motion.button>
        </div>
      </form>
    </FocusDialog>
  );
}
