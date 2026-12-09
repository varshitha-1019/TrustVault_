import type { DbAdapter, DocumentWithOwnerRow, SharePermission } from '../db/types.js';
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
      reason: 'not_found' | 'forbidden';
      document?: DocumentWithOwnerRow;
    };

/**
 * Authoritative server-side authorization check for document access.
 * Never trusts client-supplied roles, query flags, or cached state.
 */
export async function authorizeDocumentAccess(
  db: DbAdapter,
  user: AuthenticatedUser,
  documentId: string,
  requiredCapability: 'view' | 'download' | 'manage'
): Promise<AccessResult> {
  const doc = await db.get<DocumentWithOwnerRow>(
    `SELECT d.*, u.email AS owner_email, u.name AS owner_name
     FROM documents d
     JOIN users u ON u.id = d.owner_id
     WHERE d.id = ? AND d.deleted_at IS NULL`,
    [documentId]
  );

  if (!doc) {
    return { allowed: false, reason: 'not_found' };
  }

  if (doc.owner_id === user.id) {
    return {
      allowed: true,
      document: doc,
      accessLevel: 'owner',
      shareId: null,
    };
  }

  if (requiredCapability === 'manage') {
    // G4: Only owner or admin can share, revoke, or delete a document
    if (user.role === 'admin') {
      return {
        allowed: true,
        document: doc,
        accessLevel: 'owner',
        shareId: null,
      };
    }
    return { allowed: false, reason: 'forbidden', document: doc };
  }

  const share = await db.get<{ id: string; permission: SharePermission }>(
    `SELECT id, permission
     FROM document_shares
     WHERE document_id = ? AND grantee_user_id = ? AND revoked_at IS NULL`,
    [documentId, user.id]
  );

  if (!share) {
    return { allowed: false, reason: 'forbidden', document: doc };
  }

  if (requiredCapability === 'download' && share.permission !== 'download') {
    return { allowed: false, reason: 'forbidden', document: doc };
  }

  return {
    allowed: true,
    document: doc,
    accessLevel: share.permission,
    shareId: share.id,
  };
}
