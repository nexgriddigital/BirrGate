import type { SmsMatchStatus, TransactionStatus } from './types';

export interface ParsedTelebirrSms {
  ok: boolean;
  isIncomingPayment: boolean;
  amount: number | null;
  currency: 'ETB';
  referenceNumber: string | null;
  senderName: string | null;
  senderPhone: string | null;
  balanceAfter: number | null;
  timestampText: string | null;
  confidence: 'high' | 'medium' | 'low';
  reason?: string;
}

export interface MatchCandidateTransaction {
  txRef: string;
  projectId: string;
  amount: number;
  status: TransactionStatus;
  telebirrRefNumber?: string;
  customerName?: string;
}

export interface SmsMatchResult {
  matchStatus: SmsMatchStatus;
  matchedTxRef?: string;
  expectedAmount?: number;
  parsedAmount?: number;
  amountDelta?: number;
  reason: string;
}

export function normalizeTelebirrRef(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function parseNumericAmount(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  const value = Number.parseFloat(cleaned);
  if (!Number.isFinite(value) || value <= 0 || value > 100_000_000) {
    return null;
  }
  return Math.round(value * 100) / 100;
}

export function parseTelebirrSms(smsText: string): ParsedTelebirrSms {
  const text = (smsText || '').replace(/\s+/g, ' ').trim();
  if (text.length < 10) {
    return {
      ok: false,
      isIncomingPayment: false,
      amount: null,
      currency: 'ETB',
      referenceNumber: null,
      senderName: null,
      senderPhone: null,
      balanceAfter: null,
      timestampText: null,
      confidence: 'low',
      reason: 'SMS text is too short to be a Telebirr receipt.',
    };
  }

  const lower = text.toLowerCase();
  const looksOutgoing =
    /\b(transferred|sent|paid to|debited|withdrawn)\b/i.test(text) &&
    !/\breceived\b/i.test(text);

  if (looksOutgoing) {
    return {
      ok: false,
      isIncomingPayment: false,
      amount: null,
      currency: 'ETB',
      referenceNumber: null,
      senderName: null,
      senderPhone: null,
      balanceAfter: null,
      timestampText: null,
      confidence: 'low',
      reason: 'SMS describes an outgoing transfer rather than an incoming payment.',
    };
  }

  const isIncoming =
    /\b(received|credited|payment\s+received)\b/i.test(text) ||
    lower.includes('telebirr');

  // Extract received amount (prioritize phrase near "received" / before "balance")
  let amount: number | null = null;
  const receivedSegment = text.split(/current\s+balance|balance\s*(?:is|:)/i)[0] ?? text;

  const amountPatterns: RegExp[] = [
    /(?:received|credited|payment(?:\s+received)?(?:\s+of)?)\s*:?\s*(?:ETB|Birr)\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/i,
    /(?:received|credited|payment(?:\s+received)?(?:\s+of)?)\s*:?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)\s*(?:ETB|Birr)/i,
    /(?:ETB|Birr)\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/i,
    /([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)\s*(?:ETB|Birr)/i,
  ];

  for (const pattern of amountPatterns) {
    const match = receivedSegment.match(pattern);
    if (match?.[1]) {
      amount = parseNumericAmount(match[1]);
      if (amount !== null) break;
    }
  }

  // Extract trailing account balance if present
  let balanceAfter: number | null = null;
  const balanceMatch = text.match(
    /(?:current\s+balance|balance)\s*(?:is|:)?\s*(?:ETB|Birr)?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/i
  );
  if (balanceMatch?.[1]) {
    balanceAfter = parseNumericAmount(balanceMatch[1]);
  }

  // Extract Telebirr transaction / reference number
  let referenceNumber: string | null = null;
  const refPatterns: RegExp[] = [
    /(?:transaction\s*(?:number|no\.?|id)|txn\s*(?:id|no\.?)|ref(?:erence)?\s*(?:number|no\.?|id)?)\s*(?:is|:|#)?\s*([A-Za-z0-9]{6,24})/i,
    /\b([A-Z]{2,4}[A-Z0-9]{5,14})\b/,
  ];
  for (const pattern of refPatterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      const normalized = normalizeTelebirrRef(match[1]);
      if (normalized.length >= 6 && normalized !== 'TELEBIRR' && !/^(ETB|BIRR)/.test(normalized)) {
        referenceNumber = normalized;
        break;
      }
    }
  }

  // Extract sender name & phone
  let senderName: string | null = null;
  let senderPhone: string | null = null;
  const senderMatch = text.match(
    /\bfrom\s+([A-Za-z][A-Za-z\s.'-]{1,60}?)\s*(?:\((\+?251[79][0-9]{8}|0[79][0-9]{8})\)|on\s+\d|\.|,|$)/i
  );
  if (senderMatch?.[1]) {
    senderName = senderMatch[1].trim();
  }
  const phoneMatch = text.match(/\b(\+?251[79][0-9]{8}|0[79][0-9]{8})\b/);
  if (phoneMatch?.[1]) {
    senderPhone = phoneMatch[1];
  }

  // Extract timestamp text
  let timestampText: string | null = null;
  const timeMatch = text.match(
    /\b(\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?|\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2})?)?)\b/
  );
  if (timeMatch?.[1]) {
    timestampText = timeMatch[1];
  }

  if (amount === null || referenceNumber === null) {
    return {
      ok: false,
      isIncomingPayment: isIncoming,
      amount,
      currency: 'ETB',
      referenceNumber,
      senderName,
      senderPhone,
      balanceAfter,
      timestampText,
      confidence: 'low',
      reason:
        amount === null && referenceNumber === null
          ? 'Could not detect ETB amount or Telebirr reference number in SMS.'
          : amount === null
            ? 'Could not detect valid ETB amount in SMS.'
            : 'Could not detect Telebirr transaction reference number in SMS.',
    };
  }

  const confidence: 'high' | 'medium' =
    isIncoming && (senderName !== null || senderPhone !== null) ? 'high' : 'medium';

  return {
    ok: true,
    isIncomingPayment: isIncoming,
    amount,
    currency: 'ETB',
    referenceNumber,
    senderName,
    senderPhone,
    balanceAfter,
    timestampText,
    confidence,
  };
}

export function matchPaymentWithSms(
  parsed: ParsedTelebirrSms,
  candidates: MatchCandidateTransaction[]
): SmsMatchResult {
  if (!parsed.ok || parsed.amount === null || !parsed.referenceNumber) {
    return {
      matchStatus: 'parse_error',
      reason: parsed.reason ?? 'SMS could not be parsed as a valid Telebirr payment receipt.',
    };
  }

  const normalizedSmsRef = normalizeTelebirrRef(parsed.referenceNumber);

  // Check if any already-paid transaction used this Telebirr reference number
  const existingPaid = candidates.find(
    (tx) =>
      tx.status === 'paid' &&
      tx.telebirrRefNumber &&
      normalizeTelebirrRef(tx.telebirrRefNumber) === normalizedSmsRef
  );
  if (existingPaid) {
    return {
      matchStatus: 'duplicate',
      matchedTxRef: existingPaid.txRef,
      expectedAmount: existingPaid.amount,
      parsedAmount: parsed.amount,
      amountDelta: 0,
      reason: `Telebirr reference ${normalizedSmsRef} was already confirmed on ${existingPaid.txRef}.`,
    };
  }

  // Prioritize transactions waiting for confirmation with matching ref number
  const target = candidates.find(
    (tx) =>
      (tx.status === 'submitted_for_confirmation' ||
        tx.status === 'awaiting_payment' ||
        tx.status === 'amount_mismatch') &&
      tx.telebirrRefNumber &&
      normalizeTelebirrRef(tx.telebirrRefNumber) === normalizedSmsRef
  );

  if (!target) {
    return {
      matchStatus: 'ref_not_found',
      parsedAmount: parsed.amount,
      reason: `No pending customer payment found with Telebirr reference ${normalizedSmsRef}.`,
    };
  }

  const delta = Math.round((parsed.amount - target.amount) * 100) / 100;
  if (Math.abs(delta) <= 0.01) {
    return {
      matchStatus: 'matched',
      matchedTxRef: target.txRef,
      expectedAmount: target.amount,
      parsedAmount: parsed.amount,
      amountDelta: 0,
      reason: `Confirmed ETB ${parsed.amount.toFixed(2)} matching reference ${normalizedSmsRef}.`,
    };
  }

  return {
    matchStatus: 'amount_mismatch',
    matchedTxRef: target.txRef,
    expectedAmount: target.amount,
    parsedAmount: parsed.amount,
    amountDelta: delta,
    reason: `Reference ${normalizedSmsRef} matched ${target.txRef}, but SMS amount (${parsed.amount.toFixed(2)} ETB) differs from expected (${target.amount.toFixed(2)} ETB).`,
  };
}
