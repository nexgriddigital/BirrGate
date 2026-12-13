import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTelebirrSms,
  matchPaymentWithSms,
  normalizeTelebirrRef,
} from './telebirr-parser';

test('parses standard English Telebirr incoming SMS with comma amount', () => {
  const sms =
    'Dear Customer, You have received ETB 1,250.00 from Abebe Bikila (251911223344) on 12/12/2026 14:32:10. Your transaction number is BJU89K2L1M. Your current balance is ETB 15,400.50.';
  const parsed = parseTelebirrSms(sms);

  assert.equal(parsed.ok, true);
  assert.equal(parsed.isIncomingPayment, true);
  assert.equal(parsed.amount, 1250.0);
  assert.equal(parsed.referenceNumber, 'BJU89K2L1M');
  assert.equal(parsed.senderName, 'Abebe Bikila');
  assert.equal(parsed.senderPhone, '251911223344');
  assert.equal(parsed.balanceAfter, 15400.5);
  assert.equal(parsed.confidence, 'high');
});

test('parses alternative Birr / Ref No Telebirr SMS format', () => {
  const sms =
    'Payment received: 499.50 Birr from Sara Kebede (0922334455). Ref No: TB99812345. Date: 2026-12-12';
  const parsed = parseTelebirrSms(sms);

  assert.equal(parsed.ok, true);
  assert.equal(parsed.amount, 499.5);
  assert.equal(parsed.referenceNumber, 'TB99812345');
  assert.equal(parsed.senderPhone, '0922334455');
});

test('rejects outgoing transfer SMS', () => {
  const sms =
    'Dear Customer, You have transferred ETB 300.00 to Dawit Haile on 12/12/2026. Transaction ID: OUT1234567.';
  const parsed = parseTelebirrSms(sms);

  assert.equal(parsed.ok, false);
  assert.equal(parsed.isIncomingPayment, false);
});

test('matches SMS with pending transaction when amount and reference match', () => {
  const sms =
    'Dear Customer, You have received ETB 1,250.00 from Dawit Tadesse (251922334455) on 12/12/2026 15:10:00. Your transaction number is BJU89K2L1M. Your current balance is ETB 18,200.00.';
  const parsed = parseTelebirrSms(sms);
  const result = matchPaymentWithSms(parsed, [
    {
      txRef: 'bg_tx_demo_001',
      projectId: 'proj_addis',
      amount: 1250.0,
      status: 'submitted_for_confirmation',
      telebirrRefNumber: 'bju89k2l1m',
    },
  ]);

  assert.equal(result.matchStatus, 'matched');
  assert.equal(result.matchedTxRef, 'bg_tx_demo_001');
  assert.equal(result.amountDelta, 0);
});

test('detects amount mismatch when reference matches but paid ETB differs', () => {
  const sms =
    'You have received ETB 1,000.00 from Dawit Tadesse (251922334455). Your transaction number is BJU89K2L1M.';
  const parsed = parseTelebirrSms(sms);
  const result = matchPaymentWithSms(parsed, [
    {
      txRef: 'bg_tx_demo_001',
      projectId: 'proj_addis',
      amount: 1250.0,
      status: 'submitted_for_confirmation',
      telebirrRefNumber: 'BJU89K2L1M',
    },
  ]);

  assert.equal(result.matchStatus, 'amount_mismatch');
  assert.equal(result.amountDelta, -250);
});

test('detects duplicate confirmation on already paid reference', () => {
  const sms =
    'You have received ETB 1,250.00 from Dawit Tadesse (251922334455). Your transaction number is BJU89K2L1M.';
  const parsed = parseTelebirrSms(sms);
  const result = matchPaymentWithSms(parsed, [
    {
      txRef: 'bg_tx_demo_001',
      projectId: 'proj_addis',
      amount: 1250.0,
      status: 'paid',
      telebirrRefNumber: 'BJU89K2L1M',
    },
  ]);

  assert.equal(result.matchStatus, 'duplicate');
  assert.equal(normalizeTelebirrRef(' bju-89k2 l1m '), 'BJU89K2L1M');
});
