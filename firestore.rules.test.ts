/**
 * Security Rule Assertion Matrix for LumenWatch (PIR + LDR + n8n AI Workflow).
 * Documents the 12 adversarial ("Dirty Dozen") payloads evaluated against DRAFT_firestore.rules
 * and final firestore.rules. Can be run against the Firebase Local Emulator Suite when available.
 */

export interface RuleTestCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
  payloadSummary: string;
}

export const dirtyDozenAssertions: RuleTestCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on Device Create',
    collection: 'devices',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'ownerId set to "victim_uid" instead of request.auth.uid',
  },
  {
    id: 2,
    name: 'Shadow Field Injection on Profile Update',
    collection: 'users',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'Includes unauthorized key isAdmin: true blocked by hasOnly()',
  },
  {
    id: 3,
    name: 'Unverified Email Write',
    collection: 'devices',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'request.auth.token.email_verified == false rejected by isVerifiedUser()',
  },
  {
    id: 4,
    name: 'Oversized / Malformed Document ID',
    collection: 'devices',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payloadSummary: '150-char document ID with invalid symbols rejected by isValidId()',
  },
  {
    id: 5,
    name: 'Orphaned Telemetry Reading',
    collection: 'readings',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'deviceId points to non-existent or foreign-owned device',
  },
  {
    id: 6,
    name: 'Out-of-Bounds Lux Value',
    collection: 'readings',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'lux = -50 or lux = 999999 rejected by numeric range guard',
  },
  {
    id: 7,
    name: 'Post-Create Reading Tampering',
    collection: 'readings',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'All updates to readings denied (append-only telemetry)',
  },
  {
    id: 8,
    name: 'Forged Client Timestamp',
    collection: 'readings',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'createdAt does not equal server request.time',
  },
  {
    id: 9,
    name: 'Blanket List Query Scraping',
    collection: 'alerts',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'Query missing ownerId == request.auth.uid constraint',
  },
  {
    id: 10,
    name: 'Cross-User PII Read',
    collection: 'workflows',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'Attempting to read another user workflow emailRecipient/webhookUrl',
  },
  {
    id: 11,
    name: 'Terminal State Reversal on Alert',
    collection: 'alerts',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'Transitioning status from resolved back to open blocked',
  },
  {
    id: 12,
    name: 'Insecure Webhook Scheme Injection',
    collection: 'workflows',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payloadSummary: 'webhookUrl set to http://127.0.0.1:5678 or javascript: scheme',
  },
];
