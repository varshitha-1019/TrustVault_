import { useState, type DragEvent, type FormEvent } from 'react';
import { Upload, X, FileLock2, CheckCircle2 } from 'lucide-react';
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
    setProgress(5);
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
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <FileLock2 className="w-5 h-5 text-indigo-500 dark:text-cyan-400" />
          <h2 id="upload-dialog-title" className="text-base font-semibold">
            Upload Confidential File
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close upload dialog"
          className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-xs text-indigo-700 dark:text-indigo-300">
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
              ? 'border-cyan-400 bg-cyan-500/10'
              : 'border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 hover:border-indigo-400'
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
                  className="stroke-slate-200 dark:stroke-white/10"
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
                  className="stroke-cyan-400 transition-all duration-150"
                />
              </svg>
              <span className="text-sm font-mono font-semibold text-cyan-400">{progress}%</span>
            </div>
          ) : (
            <>
              <div className="w-11 h-11 rounded-xl bg-indigo-500/15 flex items-center justify-center mb-2 text-indigo-500 dark:text-cyan-400">
                {file ? <CheckCircle2 className="w-6 h-6" /> : <Upload className="w-5 h-5" />}
              </div>
              <span className="text-sm font-medium text-center break-all">
                {file ? file.name : 'Drag & drop a file here, or click to browse'}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {file
                  ? `${(file.size / 1024).toFixed(1)} KB • ${file.type || 'sniffed on server'}`
                  : 'PDF, images, text, Markdown, JSON, Office docs up to 10 MB'}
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
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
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
            className="w-full min-h-11 px-3.5 py-2 rounded-xl bg-white dark:bg-black/40 border border-slate-300 dark:border-white/10 text-sm"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300"
          >
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-4 py-2 rounded-xl border border-slate-300 dark:border-white/10 text-sm hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={uploading || !file}
            className="min-h-11 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 hover:brightness-110 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
          >
            {uploading ? 'Uploading...' : 'Upload to Vault'}
          </button>
        </div>
      </form>
    </FocusDialog>
  );
}
