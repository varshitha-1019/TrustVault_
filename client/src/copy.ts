import type { AccessLevel, AuditLogEntry } from './types';

export const COPY = {
  brand: {
    name: 'TrustVault',
    tagline: 'Your files. Your rules.',
    badge: 'Private File Sharing',
    footerTagline: 'Private by default • Remove access anytime • Tamper-proof activity history',
  },

  splash: {
    title: 'TrustVault',
    tagline: 'Your files. Your rules.',
    skipHint: 'Click or press Esc to continue',
  },

  nav: {
    owned: 'My Files',
    ownedShort: 'My Files',
    shared: 'Shared With Me',
    sharedShort: 'Shared',
    people: 'Who Can See My Files',
    peopleShort: 'People',
    audit: 'Activity History',
    auditShort: 'Activity',
    adminAudit: 'All Activity (Admin)',
    adminAuditShort: 'Admin',
    help: 'Help & Glossary',
    helpShort: 'Help',
    upload: 'Upload File',
    signOut: 'Sign Out',
    signIn: 'Sign in',
    getStarted: 'Get started free',
  },

  landing: {
    pill: 'Private by default • Remove access in one click',
    heroWordsLead: ['Share', 'private', 'files', 'without'],
    heroWordsAccent: ['losing', 'control.'],
    heroSubheading:
      'Share files with only the people you choose, pick view-only or download access, take access back in one click, and see exactly who opened what and when.',
    heroChecks: [
      'Files stay private until you share them',
      'Remove someone and every old link stops working',
      'Tamper-proof history of every open and download',
    ],
    stats: [
      { metric: 'Private', label: "People without permission can't even tell the file exists", tone: 'rose' as const },
      { metric: 'Instant', label: "Remove someone's access and every old link stops working instantly", tone: 'cyan' as const },
      { metric: 'Locked', label: 'A tamper-proof activity history that can never be edited or deleted', tone: 'emerald' as const },
      { metric: '5', label: 'Our 5 core services protecting every single file', tone: 'violet' as const },
    ],
    servicesHeading: 'Our 5 services',
    servicesSubheading:
      'Every rule is enforced by the server, not hidden in your browser. Even if someone guesses a web address, they cannot bypass these five services.',
    services: [
      {
        code: 'Service 1',
        title: 'Private file storage',
        desc: "Every file starts completely private. People without permission can't even tell the file exists.",
      },
      {
        code: 'Service 2',
        title: 'Choose who can view or download',
        desc: 'Let people read a file on screen without allowing downloads, or let them save a copy when needed.',
      },
      {
        code: 'Service 3',
        title: 'Instant access removal',
        desc: "Remove someone's access and every old link stops working instantly—even if they bookmarked it.",
      },
      {
        code: 'Service 4',
        title: 'Activity history you can trust',
        desc: 'A tamper-proof activity history that can never be edited or deleted records every share, view, and blocked attempt.',
      },
      {
        code: 'Service 5',
        title: 'Secure sign-in with email verification',
        desc: 'New accounts confirm a real email address with a 6-digit code so nobody can register with a fake email.',
      },
    ],
    howItWorksHeading: 'How it works in 3 simple steps',
    howItWorksSubheading: 'Simple enough for anyone, strict enough for sensitive work.',
    howItWorksSteps: [
      {
        step: 'Step 1',
        title: 'Upload a file',
        desc: 'Drop any document in. It stays locked to you until you decide to share it.',
      },
      {
        step: 'Step 2',
        title: 'Choose who can see it',
        desc: 'Pick view-only or download, and optionally set an automatic end date.',
      },
      {
        step: 'Step 3',
        title: 'Take access back anytime & see who opened it',
        desc: 'Remove access in one click and check your activity history whenever you want.',
      },
    ],
    whoIsItForHeading: 'Who is TrustVault for?',
    whoIsItForSubheading: 'Built for anyone sharing sensitive files outside a public link.',
    audiences: [
      {
        role: 'HR & People Teams',
        title: 'Offer letters & pay reviews',
        desc: 'Share compensation sheets as view-only, then remove access once a candidate signs.',
      },
      {
        role: 'Legal & Advisors',
        title: 'Contracts & case files',
        desc: 'Give clients temporary access with an end date and keep proof of every view.',
      },
      {
        role: 'Finance & Founders',
        title: 'Board decks & budgets',
        desc: 'Know which investor opened the memo and shut off stale links in one click.',
      },
      {
        role: 'Students & Creators',
        title: 'Drafts, portfolios & research',
        desc: 'Let reviewers read your work without handing out downloadable copies.',
      },
    ],
    activityPreviewTitle: 'Activity History (tamper-proof)',
    activityPreviewDesc:
      'Every event links to the one before it like a sealed chain. If anyone ever tried to alter an old entry, the check spots it right away.',
    activityPreviewOk: 'History checked: nothing has been changed',
    activityPreviewBroken: 'Warning: a record was changed. Problem found at entry number 103',
    simulateTamperBtn: 'See what happens if someone edits a record',
    restoreChainBtn: 'Restore normal verified history',
    faqHeading: 'Common questions',
    faqs: [
      {
        q: 'What happens when I remove someone’s access?',
        a: "They lose access right away. Any saved link or bookmark they have stops working immediately, and they can no longer see the file in their list.",
      },
      {
        q: 'What is the difference between “Can view only” and “Can view and download”?',
        a: '“Can view only” lets them read the file inside TrustVault while blocking file downloads on the server. “Can view and download” lets them view it and save a copy.',
      },
      {
        q: 'Can I share a file for just a few days?',
        a: 'Yes! When sharing, pick an end date like 1 day, 7 days, 30 days, or a custom date and time. As soon as that time passes, access ends automatically.',
      },
      {
        q: 'Can anyone edit or delete the activity history?',
        a: 'No. Every entry is locked in an append-only chain so nobody—not even the file owner—can erase or alter past events.',
      },
    ],
    finalCtaTitle: 'Ready to share files on your terms?',
    finalCtaDesc: 'Keep files private by default, set end dates, and take access back anytime.',
  },

  permissions: {
    view: 'Can view only',
    download: 'Can view and download',
    owner: 'You own this',
    private: 'Private (only you)',
    removed: 'Access removed',
  } as Record<AccessLevel | 'private' | 'removed', string>,

  auditActions: {
    upload: 'Uploaded',
    share: 'Shared',
    share_updated: 'Changed permission',
    revoke: 'Removed access',
    view: 'Viewed',
    download: 'Downloaded',
    delete: 'Deleted',
    login: 'Signed in',
    login_failed: 'Failed sign-in',
    access_denied: 'Blocked attempt',
    signup: 'Account created',
    logout: 'Signed out',
  } as Record<string, string>,

  errors: {
    signInFirst: 'Please sign in first',
    noPermission: "You don't have permission to do that",
    fileNotFound: "We couldn't find that file",
    accessRemoved: "You no longer have access to this file, or it doesn't exist",
    pageNotFound: "We couldn't find that page",
    adminOnly: 'Only an administrator can open this system-wide activity log.',
    generic: 'Something went wrong. Please try again.',
  },

  emptyStates: {
    ownedTitle: "You haven't uploaded anything yet",
    ownedDesc: 'Drag a file here or click Upload File to store it privately in your vault.',
    ownedFilterTitle: 'No matching files',
    ownedFilterDesc: 'Try clearing your search or choosing another filter.',
    sharedTitle: 'Nothing has been shared with you yet',
    sharedDesc: 'When someone shares a file with you, it appears here automatically.',
    peopleTitle: 'No one else can see your files yet',
    peopleDesc: 'All of your files are completely private. Share any file to see people listed here.',
    activityTitle: 'No activity matches those filters',
  },

  tooltips: {
    privateByDefault: 'Private by default means nobody else can open or even detect your file until you share it.',
    permissionLevels: 'Choose "Can view only" to let someone read in the browser without downloading, or "Can view and download" to allow saving a copy.',
    accessEndDate: 'When an access end date passes, the person automatically loses access just like when you remove them manually.',
    tamperProof: 'Every activity entry is sealed to the entry before it so silent edits or deletions are impossible.',
    privateLink: 'A private link only works when the exact person you shared with is signed in.',
  },

  glossary: [
    {
      term: 'Private by default',
      plain: 'Every uploaded file can only be seen by you until you choose someone to share it with.',
    },
    {
      term: 'Can view only',
      plain: 'Lets a person read the file inside TrustVault while blocking downloads.',
    },
    {
      term: 'Can view and download',
      plain: 'Lets a person view the file and save a copy to their device.',
    },
    {
      term: 'Remove access',
      plain: 'Cuts off someone’s access immediately so every old link stops working right away.',
    },
    {
      term: 'Access end date',
      plain: 'An optional expiration time after which a share automatically stops working.',
    },
    {
      term: 'Private link',
      plain: 'A special web address that only works for the exact person you shared with while they are signed in.',
    },
    {
      term: 'Activity History (tamper-proof)',
      plain: 'A permanent log of uploads, shares, views, downloads, and blocked attempts that cannot be edited.',
    },
  ],

  tourSteps: [
    {
      id: 'upload',
      title: '1. Upload a private file',
      body: 'Click Upload File anytime to store a document privately. Nobody else knows it exists until you share it.',
    },
    {
      id: 'share',
      title: '2. Share with specific people',
      body: 'Use the Share option on any file to invite a colleague by email and optionally set an access end date.',
    },
    {
      id: 'permissions',
      title: '3. Pick view-only or download',
      body: 'Choose "Can view only" to block downloads, or "Can view and download" when they need a copy.',
    },
    {
      id: 'people',
      title: '4. Remove access in one click',
      body: 'Open "Who Can See My Files" to view everyone with access and remove all of their access in one click.',
    },
    {
      id: 'activity',
      title: '5. Check your activity history',
      body: 'See plain-English updates of who viewed, downloaded, or got blocked—and download a CSV report anytime.',
    },
  ],

  // Technical details strictly isolated inside collapsed expanders for technical reviewers
  technicalReviewers: {
    heading: 'For technical reviewers',
    summary: 'Inspect the underlying security controls, database guarantees, and HTTP behavior.',
    bullets: [
      'Signed JWT session cookie, checked against a server-side session on every request; email verification by one-time code.',
      'Anti-enumeration 404 policy: non-owner, non-shared, expired, revoked, nonexistent, and deleted document requests return identical 404 responses on every /api/documents/* and /api/shares/token/* route.',
      'Server-enforced RBAC/ABAC: VIEW-only grantees receive 403 Forbidden on /download and 404 on owner management routes (/shares, DELETE, /audit).',
      'Instant revocation & live expiry: every request checks revoked_at IS NULL and expires_at > now with Cache-Control: no-store and disabled ETags.',
      'Tamper-evident audit ledger: every event is appended inside a serialized transaction with a SHA-256 hash chain (prev_hash -> entry_hash), protected by BEFORE UPDATE / BEFORE DELETE / BEFORE TRUNCATE DB triggers and 405 rejections.',
      'Upload hardening: 10 MB cap, magic-byte MIME sniffing, database blob storage outside webroot, and sandboxed CSP for inline HTML/SVG previews.',
    ],
  },

  otp: {
    title: 'Check your email',
    subtitlePrefix: 'We sent a 6-digit code to',
    expiresNote: 'Enter the code within 10 minutes to verify your account and sign in.',
    verifyButton: 'Verify & Sign In',
    verifyingButton: 'Checking code...',
    verifiedHeading: 'Email verified!',
    verifiedSub: 'Taking you to your private vault...',
    resendButton: 'Resend code',
    sendingButton: 'Sending...',
    resendCooldownPrefix: 'Resend available in',
    resentToast: 'If your account needs verification, a fresh 6-digit code is on its way.',
    differentEmail: 'Use a different email',
    incompleteCode: 'Please enter all 6 digits from your email.',
  },
} as const;

export function toPlainErrorMessage(raw: string | undefined, status?: number): string {
  const lower = (raw ?? '').toLowerCase();
  if (lower.includes('invalid email or password')) {
    return 'Incorrect email or password.';
  }
  if (lower.includes('please verify your email')) {
    return 'Please verify your email first. We sent a 6-digit code to your inbox.';
  }
  if (
    lower.includes('verification code') ||
    lower.includes('wrong attempts') ||
    lower.includes('request another code') ||
    lower.includes('request a new code') ||
    lower.includes('6-digit')
  ) {
    return raw!;
  }
  if (status === 401) return COPY.errors.signInFirst;
  if (status === 403) return COPY.errors.noPermission;
  if (status === 404) return COPY.errors.fileNotFound;
  if (!raw) return COPY.errors.generic;
  if (lower.includes('not found') || lower.includes('revoked') || lower.includes('expired')) {
    return COPY.errors.accessRemoved;
  }
  if (lower.includes('permission') || lower.includes('forbidden')) {
    return COPY.errors.noPermission;
  }
  if (lower.includes('unauthorized') || lower.includes('session')) {
    return COPY.errors.signInFirst;
  }
  // Strip raw technical words if any slip through
  if (/(404|403|401|token|hash|ledger|sha-256|revoke)/i.test(raw)) {
    return COPY.errors.generic;
  }
  return raw;
}

export function formatFriendlyDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();

  const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return `Today, ${timeStr}`;
  if (isYesterday) return `Yesterday, ${timeStr}`;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeStr}`;
}

export function formatExpiryStatus(expiresAt: string | null | undefined): {
  label: string;
  expired: boolean;
  hasExpiry: boolean;
} {
  if (!expiresAt) {
    return { label: 'Never expires', expired: false, hasExpiry: false };
  }
  const ms = Date.parse(expiresAt);
  if (Number.isNaN(ms)) {
    return { label: 'Access ended', expired: true, hasExpiry: true };
  }
  const diffMs = ms - Date.now();
  if (diffMs <= 0) {
    return { label: 'Access ended', expired: true, hasExpiry: true };
  }
  const hours = Math.ceil(diffMs / (1000 * 60 * 60));
  if (hours < 24) {
    return {
      label: hours === 1 ? 'Access ends in 1 hour' : `Access ends in ${hours} hours`,
      expired: false,
      hasExpiry: true,
    };
  }
  const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  return {
    label: days === 1 ? 'Access ends in 1 day' : `Access ends in ${days} days`,
    expired: false,
    hasExpiry: true,
  };
}

export function formatAuditSentence(entry: AuditLogEntry): string {
  const actor = entry.actor_email.split('@')[0] || entry.actor_email;
  const docPart = entry.document_title ? `'${entry.document_title}'` : 'a file';
  const target = entry.target_email ? entry.target_email.split('@')[0] || entry.target_email : '';
  const permLabel =
    entry.permission === 'view'
      ? 'can view only'
      : entry.permission === 'download'
        ? 'can view and download'
        : '';
  const when = formatFriendlyDateTime(entry.occurred_at);

  let body = '';
  switch (entry.action) {
    case 'upload':
      body = `${actor} uploaded ${docPart}`;
      break;
    case 'share':
      body = `${actor} shared ${docPart}${target ? ` with ${target}` : ''}${permLabel ? ` (${permLabel})` : ''}`;
      break;
    case 'share_updated':
      body = `${actor} changed ${target ? `${target}'s` : ''} access on ${docPart}${permLabel ? ` to ${permLabel}` : ''}`;
      break;
    case 'revoke':
      body = `${actor} removed ${target ? `${target}'s` : ''} access to ${docPart}`;
      break;
    case 'view':
      body = `${actor} viewed ${docPart}`;
      break;
    case 'download':
      body = `${actor} downloaded ${docPart}`;
      break;
    case 'delete':
      body = `${actor} deleted ${docPart}`;
      break;
    case 'access_denied':
      body = `Blocked ${actor} from opening ${docPart} without permission`;
      break;
    case 'login':
      body = `${actor} signed in`;
      break;
    case 'login_failed':
      body = `Failed sign-in attempt for ${entry.actor_email}`;
      break;
    case 'signup':
      body = `${actor} created an account`;
      break;
    case 'logout':
      body = `${actor} signed out`;
      break;
    default:
      body = `${actor} performed ${COPY.auditActions[entry.action] ?? entry.action}`;
  }

  return `${body} — ${when}`;
}
