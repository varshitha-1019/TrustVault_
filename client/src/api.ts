import type {
  AccessLevel,
  AuditLogEntry,
  AuditVerification,
  DocumentDetail,
  DocumentShare,
  OwnedDocument,
  SharePermission,
  SharedDocument,
  User,
} from './types';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly data?: Record<string, unknown>
  ) {
    super(message);
  }
}

export interface AuditPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      'X-Requested-With': 'TrustVault',
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers ?? {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status,
      data
    );
  }
  return data as T;
}

export const api = {
  getSession() {
    return requestJson<{ user: User | null }>('/api/auth/session');
  },

  signup(payload: { email: string; name: string; password: string }) {
    return requestJson<{
      user?: User;
      requiresVerification?: boolean;
      email?: string;
      message?: string;
    }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  verifyEmail(payload: { email: string; code: string }) {
    return requestJson<{ user: User; verified: boolean }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  resendCode(payload: { email: string }) {
    return requestJson<{ ok: boolean; message: string; cooldownSeconds?: number }>(
      '/api/auth/resend-code',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  login(payload: { email: string; password: string }) {
    return requestJson<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  logout() {
    return requestJson<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    });
  },

  listOwnedDocuments() {
    return requestJson<{ documents: OwnedDocument[] }>('/api/documents/owned');
  },

  listSharedDocuments() {
    return requestJson<{ documents: SharedDocument[] }>('/api/documents/shared');
  },

  uploadDocument(
    file: File,
    title?: string,
    onProgress?: (percent: number) => void
  ): Promise<{ document: OwnedDocument }> {
    if (!onProgress) {
      const form = new FormData();
      form.append('file', file);
      if (title?.trim()) form.append('title', title.trim());
      return requestJson<{ document: OwnedDocument }>('/api/documents', {
        method: 'POST',
        body: form,
      });
    }

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/documents', true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-Requested-With', 'TrustVault');

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) {
          onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
          if (xhr.status >= 200 && xhr.status < 300) {
            onProgress(100);
            resolve(data as { document: OwnedDocument });
          } else {
            reject(
              new ApiError(
                typeof data.error === 'string' ? data.error : `Upload failed (${xhr.status})`,
                xhr.status
              )
            );
          }
        } catch {
          reject(new ApiError(`Upload failed (${xhr.status})`, xhr.status));
        }
      };

      xhr.onerror = () => reject(new ApiError('Network error during upload', 0));

      const form = new FormData();
      form.append('file', file);
      if (title?.trim()) form.append('title', title.trim());
      xhr.send(form);
    });
  },

  getDocument(id: string) {
    return requestJson<{ document: DocumentDetail; accessLevel: AccessLevel }>(
      `/api/documents/${encodeURIComponent(id)}`
    );
  },

  getDocumentByToken(token: string) {
    return requestJson<{ document: DocumentDetail; accessLevel: AccessLevel }>(
      `/api/shares/token/${encodeURIComponent(token)}`
    );
  },

  deleteDocument(id: string) {
    return requestJson<{ ok: boolean }>(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  listShares(docId: string) {
    return requestJson<{ shares: DocumentShare[] }>(
      `/api/documents/${encodeURIComponent(docId)}/shares`
    );
  },

  grantOrUpdateShare(
    docId: string,
    email: string,
    permission: SharePermission,
    expiresAt?: string | null
  ) {
    const payload: {
      email: string;
      permission: SharePermission;
      expiresAt?: string | null;
    } = { email, permission };
    if (expiresAt !== undefined) {
      payload.expiresAt = expiresAt;
    }
    return requestJson<{ share: DocumentShare }>(
      `/api/documents/${encodeURIComponent(docId)}/shares`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  revokeShare(docId: string, targetUserId: string) {
    return requestJson<{ ok: boolean; revokedAt: string }>(
      `/api/documents/${encodeURIComponent(docId)}/shares/${encodeURIComponent(targetUserId)}`,
      { method: 'DELETE' }
    );
  },

  listMyAuditLogs(filters?: {
    action?: string;
    user?: string;
    from?: string;
    to?: string;
    documentId?: string;
    page?: number;
    limit?: number;
  }) {
    const params = new URLSearchParams();
    if (filters?.action) params.set('action', filters.action);
    if (filters?.user) params.set('user', filters.user);
    if (filters?.from) params.set('from', filters.from);
    if (filters?.to) params.set('to', filters.to);
    if (filters?.documentId) params.set('documentId', filters.documentId);
    if (filters?.page) params.set('page', String(filters.page));
    if (filters?.limit) params.set('limit', String(filters.limit));
    const qs = params.toString();
    return requestJson<{
      logs: AuditLogEntry[];
      pagination: AuditPagination;
      verification: AuditVerification;
    }>(`/api/audit/mine${qs ? `?${qs}` : ''}`);
  },

  listAdminAuditLogs(filters?: {
    action?: string;
    user?: string;
    from?: string;
    to?: string;
    documentId?: string;
    page?: number;
    limit?: number;
  }) {
    const params = new URLSearchParams();
    if (filters?.action) params.set('action', filters.action);
    if (filters?.user) params.set('user', filters.user);
    if (filters?.from) params.set('from', filters.from);
    if (filters?.to) params.set('to', filters.to);
    if (filters?.documentId) params.set('documentId', filters.documentId);
    if (filters?.page) params.set('page', String(filters.page));
    if (filters?.limit) params.set('limit', String(filters.limit));
    const qs = params.toString();
    return requestJson<{
      logs: AuditLogEntry[];
      pagination: AuditPagination;
      verification: AuditVerification;
    }>(`/api/audit${qs ? `?${qs}` : ''}`);
  },

  auditCsvExportUrl(admin: boolean, filters?: { action?: string; user?: string; from?: string; to?: string }) {
    const params = new URLSearchParams();
    if (filters?.action) params.set('action', filters.action);
    if (filters?.user) params.set('user', filters.user);
    if (filters?.from) params.set('from', filters.from);
    if (filters?.to) params.set('to', filters.to);
    const qs = params.toString();
    const base = admin ? '/api/audit/export' : '/api/audit/mine/export';
    return `${base}${qs ? `?${qs}` : ''}`;
  },

  getDocumentAudit(docId: string) {
    return requestJson<{
      document: { id: string; title: string; deleted_at: string | null };
      logs: AuditLogEntry[];
      verification: AuditVerification;
    }>(`/api/documents/${encodeURIComponent(docId)}/audit`);
  },

  viewUrl(docId: string, shareToken?: string) {
    return shareToken
      ? `/api/shares/token/${encodeURIComponent(shareToken)}/view`
      : `/api/documents/${encodeURIComponent(docId)}/view`;
  },

  downloadUrl(docId: string, shareToken?: string) {
    return shareToken
      ? `/api/shares/token/${encodeURIComponent(shareToken)}/download`
      : `/api/documents/${encodeURIComponent(docId)}/download`;
  },
};
