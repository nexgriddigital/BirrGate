import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RECEIPT_DISCLAIMER,
  buildShareableReceiptText,
  canAccessReceipt,
  deriveReceiptNumber,
  ensureUniqueReceiptForTransaction,
  isValidReceiptNumber,
  issueVerifiedReceipt,
  resolveMerchantActorRole,
  sanitizePublicText,
} from './receipts';
import type { TransactionRecord } from './types';

function makeTx(overrides: Partial<TransactionRecord> = {}): TransactionRecord {
  return {
    txRef: 'coffee_shop_m4x8a1_9f2a11c3d4e5f607',
    ownerId: 'user_merchant_1',
    projectId: 'proj_coffee_shop_123',
    projectName: 'Buna Roasters',
    environment: 'live',
    amount: 450.5,
    currency: 'ETB',
    telebirrPayToNumber: '0911223344',
    telebirrPayToName: 'Buna Roasters PLC',
    customerName: 'Abebe Bikila',
    telebirrRefNumber: 'BJU89K2L1M',
    status: 'paid',
    webhookStatus: 'delivered',
    createdAt: '2026-12-13T10:00:00.000Z',
    updatedAt: '2026-12-13T10:02:00.000Z',
    confirmedAt: '2026-12-13T10:02:00.000Z',
    ...overrides,
  };
}

test('receipt generation succeeds only for verified paid transactions and stamps immutable disclaimer', () => {
  const tx = makeTx({ status: 'paid' });
  const receipt = issueVerifiedReceipt(tx, {
    verifiedByDeviceId: 'pixel-pos-01',
    smsConfirmationId: 'sms_1234',
  });

  assert.equal(receipt.id, tx.txRef);
  assert.equal(receipt.txRef, tx.txRef);
  assert.equal(isValidReceiptNumber(receipt.receiptNumber), true);
  assert.equal(receipt.amount, 450.5);
  assert.equal(receipt.currency, 'ETB');
  assert.equal(receipt.disclaimerText, RECEIPT_DISCLAIMER);
  assert.ok(receipt.disclaimerText.toLowerCase().includes('internal use only'));
  assert.ok(receipt.disclaimerText.toLowerCase().includes('unregistered entity'));
});

test('receipt generation blocks pending, mismatch, failed, and expired transactions', () => {
  for (const status of [
    'awaiting_payment',
    'submitted_for_confirmation',
    'amount_mismatch',
    'failed',
    'expired',
  ] as const) {
    assert.throws(() => issueVerifiedReceipt(makeTx({ status })), /Cannot generate receipt/);
  }
});

test('duplicate receipt generation is prevented and receipt numbers are deterministic & unique', () => {
  const tx1 = makeTx({ txRef: 'order_one_m4x8a1_1111222233334444' });
  const tx2 = makeTx({ txRef: 'order_two_m4x8a1_5555666677778888' });

  const first = ensureUniqueReceiptForTransaction(tx1, []);
  assert.equal(first.created, true);
  assert.equal(first.receipts.length, 1);

  const duplicateAttempt = ensureUniqueReceiptForTransaction(tx1, first.receipts);
  assert.equal(duplicateAttempt.created, false);
  assert.equal(duplicateAttempt.receipts.length, 1);
  assert.equal(duplicateAttempt.receipt.receiptNumber, first.receipt.receiptNumber);

  assert.notEqual(deriveReceiptNumber(tx1.txRef), deriveReceiptNumber(tx2.txRef));
});

test('RBAC & credential sanitization enforce owner isolation and redact secrets/cards', () => {
  const tx = makeTx({ ownerId: 'merchant_a' });
  const receipt = issueVerifiedReceipt(tx);

  const ownerRole = resolveMerchantActorRole('merchant_a', 'merchant_a');
  const otherRole = resolveMerchantActorRole('merchant_b', 'merchant_a');

  assert.equal(ownerRole, 'merchant_owner');
  assert.equal(otherRole, 'unauthorized');
  assert.equal(canAccessReceipt(receipt, ownerRole, 'merchant_a'), true);
  assert.equal(canAccessReceipt(receipt, otherRole, 'merchant_b'), false);

  const sanitized = sanitizePublicText(
    'Paid with BG-SECK_LIVE-0123456789abcdef0123456789abcdef and 4111 1111 1111 1111'
  );
  assert.equal(sanitized?.includes('BG-SECK_LIVE'), false);
  assert.equal(sanitized?.includes('4111 1111'), false);
});

test('shareable receipt text always includes the immutable disclaimer', () => {
  const receipt = issueVerifiedReceipt(makeTx());
  const shared = buildShareableReceiptText(receipt, 'https://birrgate.example/pay/tx_123');
  assert.ok(shared.includes(receipt.receiptNumber));
  assert.ok(shared.includes(RECEIPT_DISCLAIMER));
});
