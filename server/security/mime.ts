/**
 * Magic-byte MIME sniffing so TrustVault never blindly trusts client-supplied
 * Content-Type headers on file uploads.
 */

const TEXT_SAFE_DECLARED_TYPES = new Set([
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
]);

function startsWithBytes(buf: Buffer, bytes: number[], offset = 0): boolean {
  if (buf.length < offset + bytes.length) return false;
  for (let i = 0; i < bytes.length; i++) {
    if (buf[offset + i] !== bytes[i]) return false;
  }
  return true;
}

function isLikelyUtf8Text(buf: Buffer): boolean {
  const sample = buf.subarray(0, Math.min(buf.length, 4096));
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i]!;
    // NUL bytes indicate binary content
    if (b === 0x00) return false;
    // Allow tab, LF, CR, and printable ASCII or UTF-8 continuation/leading bytes
    if (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d) {
      return false;
    }
  }
  return true;
}

export function sniffMimeType(buf: Buffer, declaredMime: string, filename: string): string {
  const normalizedDeclared = (declaredMime || '').split(';')[0]!.trim().toLowerCase();
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';

  if (buf.length === 0) {
    return TEXT_SAFE_DECLARED_TYPES.has(normalizedDeclared) ? normalizedDeclared : 'application/octet-stream';
  }

  // PDF: %PDF-
  if (startsWithBytes(buf, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return 'application/pdf';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (startsWithBytes(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (startsWithBytes(buf, [0xff, 0xd8, 0xff])) {
    return 'image/jpeg';
  }

  // GIF87a / GIF89a
  if (
    startsWithBytes(buf, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
    startsWithBytes(buf, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
  ) {
    return 'image/gif';
  }

  // WebP: RIFF....WEBP
  if (
    startsWithBytes(buf, [0x52, 0x49, 0x46, 0x46]) &&
    startsWithBytes(buf, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'image/webp';
  }

  // ZIP / OOXML
  if (
    startsWithBytes(buf, [0x50, 0x4b, 0x03, 0x04]) ||
    startsWithBytes(buf, [0x50, 0x4b, 0x05, 0x06])
  ) {
    if (ext === 'docx') {
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    }
    if (ext === 'xlsx') {
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    }
    if (ext === 'pptx') {
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    }
    return 'application/zip';
  }

  // GZIP
  if (startsWithBytes(buf, [0x1f, 0x8b])) {
    return 'application/gzip';
  }

  // Inspect textual prefix to detect spoofed HTML / SVG / XML / JS payloads
  if (isLikelyUtf8Text(buf)) {
    const headText = buf.subarray(0, Math.min(buf.length, 1024)).toString('utf8').trimStart().toLowerCase();

    if (headText.startsWith('<svg') || (headText.startsWith('<?xml') && headText.includes('<svg'))) {
      return 'image/svg+xml';
    }
    if (headText.startsWith('<!doctype html') || headText.startsWith('<html') || headText.includes('<script')) {
      return 'text/html';
    }
    if (headText.startsWith('<?xml')) {
      return 'application/xml';
    }
    if (normalizedDeclared === 'application/json' || ext === 'json') {
      try {
        JSON.parse(buf.toString('utf8'));
        return 'application/json';
      } catch {
        return 'text/plain';
      }
    }
    if (normalizedDeclared === 'text/csv' || ext === 'csv') {
      return 'text/csv';
    }
    if (ext === 'md' || normalizedDeclared === 'text/markdown') {
      return 'text/markdown';
    }
    return 'text/plain';
  }

  return 'application/octet-stream';
}
