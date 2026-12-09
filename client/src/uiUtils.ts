import type { AccessLevel } from './types';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export type FileVisualKind = 'pdf' | 'doc' | 'image' | 'text' | 'other';

export interface FileTypeVisual {
  kind: FileVisualKind;
  shortLabel: string;
  chipClass: string;
  iconBoxClass: string;
}

export function getFileTypeVisual(mimeType: string, filename: string): FileTypeVisual {
  const mime = mimeType.toLowerCase();
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';

  if (mime === 'application/pdf' || ext === 'pdf') {
    return {
      kind: 'pdf',
      shortLabel: 'PDF',
      chipClass: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35',
      iconBoxClass: 'bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-300',
    };
  }

  if (
    mime.includes('word') ||
    mime.includes('officedocument') ||
    mime.includes('msword') ||
    ['doc', 'docx', 'rtf', 'odt', 'xlsx', 'pptx'].includes(ext)
  ) {
    return {
      kind: 'doc',
      shortLabel: ext ? ext.toUpperCase().slice(0, 4) : 'DOC',
      chipClass: 'bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border-indigo-500/35',
      iconBoxClass: 'bg-indigo-500/15 border-indigo-500/30 text-indigo-600 dark:text-indigo-300',
    };
  }

  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
    return {
      kind: 'image',
      shortLabel: ext ? ext.toUpperCase().slice(0, 4) : 'IMG',
      chipClass: 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border-cyan-500/35',
      iconBoxClass: 'bg-cyan-500/15 border-cyan-500/30 text-cyan-700 dark:text-cyan-300',
    };
  }

  if (
    mime.startsWith('text/') ||
    mime.includes('json') ||
    mime.includes('csv') ||
    mime.includes('xml') ||
    ['txt', 'md', 'json', 'csv', 'log', 'yaml', 'yml'].includes(ext)
  ) {
    return {
      kind: 'text',
      shortLabel: ext ? ext.toUpperCase().slice(0, 4) : 'TXT',
      chipClass: 'bg-violet-500/15 text-violet-800 dark:text-violet-200 border-violet-500/35',
      iconBoxClass: 'bg-violet-500/15 border-violet-500/30 text-violet-700 dark:text-violet-300',
    };
  }

  return {
    kind: 'other',
    shortLabel: ext ? ext.toUpperCase().slice(0, 4) : 'FILE',
    chipClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
    iconBoxClass: 'bg-slate-500/15 border-slate-500/30 text-slate-600 dark:text-slate-300',
  };
}

export const SEMANTIC_BADGE = {
  view: 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border-cyan-500/35',
  download: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35',
  owner: 'bg-violet-500/15 text-violet-800 dark:text-violet-200 border-violet-500/35',
  private: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
  revoked: 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35',
} as const;

export function accessLevelBadgeClass(level: AccessLevel): string {
  return SEMANTIC_BADGE[level];
}

const AVATAR_GRADIENTS = [
  'from-indigo-500 to-cyan-500',
  'from-violet-500 to-pink-500',
  'from-cyan-500 to-emerald-500',
  'from-amber-500 to-rose-500',
  'from-indigo-600 to-violet-500',
];

export function getAvatarGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length]!;
}

export function getInitials(name: string, email: string): string {
  const clean = name.trim();
  if (clean) {
    const parts = clean.split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }
  return email.slice(0, 2).toUpperCase();
}
