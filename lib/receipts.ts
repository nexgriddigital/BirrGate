import type {
  CheckoutSessionRecord,
  MerchantActorRole,
  ReceiptRecord,
  TransactionRecord,
} from './types';

export const RECEIPT_DISCLAIMER =
  'INTERNAL USE ONLY — ISSUED BY AN UNREGISTERED ENTITY. This BirrGate document is an internal operational Telebirr payment verification receipt. It is not an official government tax invoice, fiscal receipt, or regulated financial instrument.';

const RECEIPT_NUMBER_PATTERN = /^BG-RCPT-[A-Z0-9]{6,24}$/;

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function deriveReceiptNumber(txRef: string): string {
  const cleanSuffix = txRef
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(-4)
    .padStart(4, '0');
  const hashPart = fnv1aHex(txRef);
  return `BG-RCPT-${hashPart}${cleanSuffix}`;
}

export function isValidReceiptNumber(receiptNumber: string): boolean {
  return RECEIPT_NUMBER_PATTERN.test(receiptNumber);
}

export function maskTelebirrPhone(phone: string): string {
  const cleaned = phone.replace(/[\s-]/g, '');
  if (cleaned.length <= 6) return cleaned;
  return `${cleaned.slice(0, 4)}****${cleaned.slice(-3)}`;
}

export function sanitizePublicText(value: string | undefined, maxLen = 120): string | undefined {
  if (!value) return undefined;
  const stripped = value
    .replace(/BG-SECK_(?:TEST|LIVE)-[a-f0-9]+/gi, '[REDACTED]')
    .replace(/BG-ANDR-[A-Z0-9]+/gi, '[REDACTED]')
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, '[REDACTED]')
    .trim();
  return stripped ? stripped.slice(0, maxLen) : undefined;
}

export function resolveMerchantActorRole(
  actorUid: string | null | undefined,
  resourceOwnerId: string
): MerchantActorRole | 'unauthorized' {
  if (actorUid) {
    return actorUid === resourceOwnerId ? 'merchant_owner' : 'unauthorized';
  }
  return resourceOwnerId === 'sandbox_merchant' ? 'sandbox_operator' : 'unauthorized';
}

export function canAccessReceipt(
  receipt: Pick<ReceiptRecord, 'ownerId'>,
  role: MerchantActorRole | 'unauthorized',
  actorUid?: string | null
): boolean {
  if (role === 'public_payer') return true;
  if (role === 'merchant_owner') return Boolean(actorUid && receipt.ownerId === actorUid);
  if (role === 'sandbox_operator') return receipt.ownerId === 'sandbox_merchant';
  return false;
}

export function issueVerifiedReceipt(
  tx: TransactionRecord,
  meta: {
    verifiedByDeviceId?: string;
    smsConfirmationId?: string;
    verificationSource?: 'android_sms' | 'sandbox_simulator' | 'api_sms';
    verifiedAt?: string;
    createdAt?: string;
  } = {}
): ReceiptRecord {
  if (tx.status !== 'paid') {
    throw new Error(
      `Cannot generate receipt for transaction ${tx.txRef}: status is "${tx.status}", expected "paid".`
    );
  }
  if (!Number.isFinite(tx.amount) || tx.amount <= 0) {
    throw new Error(`Invalid verified amount on transaction ${tx.txRef}.`);
  }
  const telebirrRef = (tx.telebirrRefNumber || '').trim();
  if (telebirrRef.length < 4) {
    throw new Error(
      `Cannot generate receipt for transaction ${tx.txRef}: verified Telebirr reference missing.`
    );
  }

  const nowIso = meta.createdAt || tx.confirmedAt || tx.updatedAt || new Date().toISOString();
  const verifiedAt = meta.verifiedAt || tx.confirmedAt || nowIso;

  return {
    id: tx.txRef,
    receiptNumber: deriveReceiptNumber(tx.txRef),
    txRef: tx.txRef,
    ownerId: tx.ownerId,
    projectId: tx.projectId,
    projectName: sanitizePublicText(tx.projectName, 80) || 'BirrGate Merchant',
    environment: tx.environment,
    amount: Math.round(tx.amount * 100) / 100,
    currency: 'ETB',
    paymentMethod: 'telebirr',
    telebirrRefNumber: telebirrRef.slice(0, 40),
    merchantTelebirrNumber: tx.telebirrPayToNumber.slice(0, 16),
    merchantTelebirrName: sanitizePublicText(tx.telebirrPayToName, 100) || 'Merchant',
    customerName: sanitizePublicText(tx.customerName, 100),
    description: sanitizePublicText(tx.description, 200),
    verifiedByDeviceId: sanitizePublicText(meta.verifiedByDeviceId, 80) || 'android-telebirr-verifier',
    smsConfirmationId: meta.smsConfirmationId ? meta.smsConfirmationId.slice(0, 128) : undefined,
    verificationSource: meta.verificationSource || 'android_sms',
    disclaimerText: RECEIPT_DISCLAIMER,
    verifiedAt,
    createdAt: nowIso,
  };
}

export function issueVerifiedPublicReceiptFromSession(
  session: CheckoutSessionRecord
): ReceiptRecord {
  if (session.status !== 'paid') {
    throw new Error(
      `Cannot generate public receipt for session ${session.txRef}: status is "${session.status}".`
    );
  }
  const telebirrRef = (session.telebirrRefNumber || '').trim() || 'VERIFIED';
  const nowIso = session.confirmedAt || session.updatedAt || new Date().toISOString();

  return {
    id: session.txRef,
    receiptNumber: deriveReceiptNumber(session.txRef),
    txRef: session.txRef,
    ownerId: session.ownerId,
    projectId: session.projectId,
    projectName: sanitizePublicText(session.projectName, 80) || 'BirrGate Merchant',
    environment: session.environment,
    amount: Math.round(session.amount * 100) / 100,
    currency: 'ETB',
    paymentMethod: 'telebirr',
    telebirrRefNumber: telebirrRef.slice(0, 40),
    merchantTelebirrNumber: session.merchantTelebirrNumber.slice(0, 16),
    merchantTelebirrName: sanitizePublicText(session.merchantTelebirrName, 100) || 'Merchant',
    description: sanitizePublicText(session.description, 200),
    verifiedByDeviceId: 'android-telebirr-verifier',
    verificationSource: 'android_sms',
    disclaimerText: RECEIPT_DISCLAIMER,
    verifiedAt: nowIso,
    createdAt: nowIso,
  };
}

export function ensureUniqueReceiptForTransaction(
  tx: TransactionRecord,
  existingReceipts: ReceiptRecord[],
  meta?: {
    verifiedByDeviceId?: string;
    smsConfirmationId?: string;
    verificationSource?: 'android_sms' | 'sandbox_simulator' | 'api_sms';
    verifiedAt?: string;
    createdAt?: string;
  }
): { receipt: ReceiptRecord; receipts: ReceiptRecord[]; created: boolean } {
  const existing = existingReceipts.find((r) => r.txRef === tx.txRef);
  if (existing) {
    return {
      receipt: {
        ...existing,
        disclaimerText: RECEIPT_DISCLAIMER,
      },
      receipts: existingReceipts,
      created: false,
    };
  }
  const createdReceipt = issueVerifiedReceipt(tx, meta);
  return {
    receipt: createdReceipt,
    receipts: [createdReceipt, ...existingReceipts],
    created: true,
  };
}

export function buildShareableReceiptText(
  receipt: ReceiptRecord,
  shareUrl?: string
): string {
  const lines = [
    'BirrGate Payment Gateway — Internal Telebirr Receipt',
    `Receipt No: ${receipt.receiptNumber}`,
    `Status: PAID (Verified via Telebirr SMS)`,
    `Amount: ${receipt.amount.toFixed(2)} ${receipt.currency}`,
    `Merchant: ${receipt.projectName} (${receipt.merchantTelebirrName})`,
    `Telebirr Ref: ${receipt.telebirrRefNumber}`,
    `Transaction Ref: ${receipt.txRef}`,
    `Verified At: ${new Date(receipt.verifiedAt).toLocaleString('en-US')}`,
  ];
  if (shareUrl) {
    lines.push(`Receipt Link: ${shareUrl}`);
  }
  lines.push('', `DISCLAIMER: ${RECEIPT_DISCLAIMER}`);
  return lines.join('\n');
}
