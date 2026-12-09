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
    public readonly status: number
  ) {
    super(message);
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers ?? {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status
    );
  }
  return data as T;
}

export const api = {
  getSession() {
    return requestJson<{ user: User | null }>('/api/auth/session');
  },

  signup(payload: { email: string; name: string; password: string }) {
    return requestJson<{ user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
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

  uploadDocument(file: File, title?: string) {
    const form = new FormData();
    form.append('file', file);
    if (title?.trim()) {
      form.append('title', title.trim());
    }
    return requestJson<{ document: OwnedDocument }>('/api/documents', {
      method: 'POST',
      body: form,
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

  grantOrUpdateShare(docId: string, email: string, permission: SharePermission) {
    return requestJson<{ share: DocumentShare }>(
      `/api/documents/${encodeURIComponent(docId)}/shares`,
      {
        method: 'POST',
        body: JSON.stringify({ email, permission }),
      }
    );
  },

  revokeShare(docId: string, targetUserId: string) {
    return requestJson<{ ok: boolean; revokedAt: string }>(
      `/api/documents/${encodeURIComponent(docId)}/shares/${encodeURIComponent(targetUserId)}`,
      { method: 'DELETE' }
    );
  },

  listAuditLogs(filters?: { action?: string; documentId?: string }) {
    const params = new URLSearchParams();
    if (filters?.action) params.set('action', filters.action);
    if (filters?.documentId) params.set('documentId', filters.documentId);
    const qs = params.toString();
    return requestJson<{ logs: AuditLogEntry[]; verification: AuditVerification }>(
      `/api/audit${qs ? `?${qs}` : ''}`
    );
  },

  getDocumentAudit(docId: string) {
    return requestJson<{
      document: { id: string; title: string; deleted_at: string | null };
      logs: AuditLogEntry[];
      verification: AuditVerification;
    }>(`/api/audit/document/${encodeURIComponent(docId)}`);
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
