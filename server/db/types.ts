export type UserRole = 'user' | 'admin';
export type SharePermission = 'view' | 'download';

export type AuditAction =
  | 'signup'
  | 'login'
  | 'login_failed'
  | 'logout'
  | 'upload'
  | 'share'
  | 'share_updated'
  | 'revoke'
  | 'view'
  | 'download'
  | 'delete'
  | 'access_denied';

export interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: UserRole;
  email_verified: boolean | number;
  created_at: string;
}

export interface EmailOtpRow {
  id: string;
  user_id: string;
  code_hash: string;
  expires_at: string;
  attempts: number;
  last_sent_at: string;
  created_at: string;
}

export interface SessionRow {
  id: string;
  user_id: string;
  token_hash: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
}

export interface DocumentRow {
  id: string;
  owner_id: string;
  title: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
  deleted_at: string | null;
}

export interface DocumentWithOwnerRow extends DocumentRow {
  owner_email: string;
  owner_name: string;
}

export interface ShareRow {
  id: string;
  document_id: string;
  grantee_user_id: string;
  permission: SharePermission;
  share_token: string;
  granted_by: string;
  created_at: string;
  updated_at: string;
  expires_at: string | null;
  revoked_at: string | null;
}

export interface ShareWithUserRow extends ShareRow {
  grantee_email: string;
  grantee_name: string;
}

export interface SharedDocumentSummary {
  document_id: string;
  title: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
  owner_id: string;
  owner_email: string;
  owner_name: string;
  share_id: string;
  permission: SharePermission;
  share_token: string;
  shared_at: string;
  expires_at: string | null;
}

export interface OwnedDocumentSummary {
  id: string;
  title: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
  active_shares_count: number;
}

export interface AuditLogRow {
  seq: number;
  id: string;
  occurred_at: string;
  actor_user_id: string | null;
  actor_email: string;
  action: AuditAction;
  document_id: string | null;
  document_title: string | null;
  target_user_id: string | null;
  target_email: string | null;
  permission: string | null;
  metadata_json: string;
  prev_hash: string;
  entry_hash: string;
}

export interface AuditEventInput {
  actorUserId: string | null;
  actorEmail: string;
  action: AuditAction;
  documentId?: string | null;
  documentTitle?: string | null;
  targetUserId?: string | null;
  targetEmail?: string | null;
  permission?: string | null;
  metadata?: Record<string, unknown>;
}

export interface DbQueryExecutor {
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  run(sql: string, params?: unknown[]): Promise<{ changes: number; lastInsertRowid?: number | bigint }>;
}

export interface DbAdapter extends DbQueryExecutor {
  init(): Promise<void>;
  close(): Promise<void>;
  transaction<T>(fn: (tx: DbQueryExecutor) => Promise<T>): Promise<T>;
  /** For tests only: verifies DB triggers reject mutations on audit_logs */
  readonly dialect: 'sqlite' | 'postgres';
}
