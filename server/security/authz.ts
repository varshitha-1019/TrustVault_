import type { DbAdapter, DocumentWithOwnerRow, SharePermission, ShareRow } from '../db/types.js';
import type { AuthenticatedUser } from './auth.js';

export type AccessLevel = 'owner' | SharePermission;

export type AccessResult =
  | {
      allowed: true;
      document: DocumentWithOwnerRow;
      accessLevel: AccessLevel;
      shareId: string | null;
    }
  | {
      allowed: false;
      status: 403 | 404;
      reason: 'not_found' | 'insufficient_permission';
      document?: DocumentWithOwnerRow;
    };

/**
 * Authoritative server-side authorization check for document access.
 *
 * Security invariant:
 * - Non-owner, non-shared, nonexistent, and deleted documents all return the
 *   EXACT same 404 outcome to prevent document existence enumeration.
 * - Only an active grantee with 'view' permission attempting 'download'
 *   receives 403 Forbidden.
 * - Only the document owner or an admin can perform 'manage' or 'audit'.
 */
function isShareExpired(expiresAt: string | null | undefined): boolean {
  if (!expiresAt) return false;
  const ms = Date.parse(expiresAt);
  if (Number.isNaN(ms)) return true;
  return ms <= Date.now();
}

export async function authorizeDocumentAccess(
  db: DbAdapter,
  user: AuthenticatedUser,
  documentId: string,
  requiredCapability: 'view' | 'download' | 'manage' | 'audit',
  options?: { includeDeleted?: boolean }
): Promise<AccessResult> {
  const doc = await db.get<DocumentWithOwnerRow>(
    `SELECT d.*, u.email AS owner_email, u.name AS owner_name
     FROM documents d
     JOIN users u ON u.id = d.owner_id
     WHERE d.id = ?${options?.includeDeleted ? '' : ' AND d.deleted_at IS NULL'}`,
    [documentId]
  );

  if (!doc) {
    return { allowed: false, status: 404, reason: 'not_found' };
  }

  if (doc.owner_id === user.id) {
    return {
      allowed: true,
      document: doc,
      accessLevel: 'owner',
      shareId: null,
    };
  }

  if (requiredCapability === 'manage' || requiredCapability === 'audit') {
    if (user.role === 'admin') {
      return {
        allowed: true,
        document: doc,
        accessLevel: 'owner',
        shareId: null,
      };
    }
    // Identical 404 to prevent non-owners from probing document existence
    return { allowed: false, status: 404, reason: 'not_found', document: doc };
  }

  const share = await db.get<{ id: string; permission: SharePermission; expires_at: string | null }>(
    `SELECT id, permission, expires_at
     FROM document_shares
     WHERE document_id = ? AND grantee_user_id = ? AND revoked_at IS NULL`,
    [documentId, user.id]
  );

  if (!share || isShareExpired(share.expires_at)) {
    return { allowed: false, status: 404, reason: 'not_found', document: doc };
  }

  if (requiredCapability === 'download' && share.permission !== 'download') {
    return {
      allowed: false,
      status: 403,
      reason: 'insufficient_permission',
      document: doc,
    };
  }

  return {
    allowed: true,
    document: doc,
    accessLevel: share.permission,
    shareId: share.id,
  };
}

/**
 * Resolves a share token into a document ID, validates token ownership/revocation,
 * and delegates final authorization to authorizeDocumentAccess.
 */
export async function authorizeShareTokenAccess(
  db: DbAdapter,
  user: AuthenticatedUser,
  token: string,
  requiredCapability: 'view' | 'download'
): Promise<AccessResult> {
  const share = await db.get<ShareRow>(
    'SELECT * FROM document_shares WHERE share_token = ?',
    [token]
  );

  if (!share || share.revoked_at !== null) {
    return { allowed: false, status: 404, reason: 'not_found' };
  }

  // Share tokens are bound to the specific grantee (or owner)
  if (share.grantee_user_id !== user.id) {
    const docCheck = await db.get<{ owner_id: string }>(
      'SELECT owner_id FROM documents WHERE id = ?',
      [share.document_id]
    );
    if (!docCheck || docCheck.owner_id !== user.id) {
      return { allowed: false, status: 404, reason: 'not_found' };
    }
  }

  return authorizeDocumentAccess(db, user, share.document_id, requiredCapability);
}
