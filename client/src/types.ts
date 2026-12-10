export type UserRole = 'user' | 'admin';
export type SharePermission = 'view' | 'download';
export type AccessLevel = 'owner' | SharePermission;

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface OwnedDocument {
  id: string;
  title: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
  active_shares_count: number;
}

export interface SharedDocument {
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

export interface DocumentDetail {
  id: string;
  title: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
  owner_id: string;
  owner_email: string;
  owner_name: string;
}

export interface DocumentShare {
  id: string;
  document_id: string;
  grantee_user_id: string;
  grantee_email: string;
  grantee_name: string;
  permission: SharePermission;
  share_token: string;
  created_at: string;
  updated_at: string;
  expires_at: string | null;
}

export interface AuditLogEntry {
  seq: number;
  id: string;
  occurred_at: string;
  actor_user_id: string | null;
  actor_email: string;
  action: string;
  document_id: string | null;
  document_title: string | null;
  target_user_id: string | null;
  target_email: string | null;
  permission: string | null;
  metadata_json: string;
  prev_hash: string;
  entry_hash: string;
}

export interface AuditVerification {
  valid: boolean;
  checkedCount: number;
  brokenAtSeq: number | null;
  reason: string | null;
}
