import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateProjectKeys,
  generateTxRef,
  generateProjectId,
  generateWebhookSecret,
  isValidEthiopianPhone,
  isValidGatewaySecretKeyFormat,
} from './api-keys';

test('generates valid Chapa-style test and live Telebirr key bundles', async () => {
  const testKeys = await generateProjectKeys('test');
  assert.ok(testKeys.publicKey.startsWith('BG-PUBK_TEST-'));
  assert.ok(testKeys.secretKey.startsWith('BG-SECK_TEST-'));
  assert.equal(isValidGatewaySecretKeyFormat(testKeys.secretKey), true);
  assert.equal(testKeys.secretKeyHash.length, 64);
  assert.ok(testKeys.androidPairingCode.startsWith('BG-ANDR-'));
  assert.match(testKeys.webhookSecret, /^BG-WHSEC-[a-f0-9]{32}$/);

  const liveKeys = await generateProjectKeys('live');
  assert.ok(liveKeys.publicKey.startsWith('BG-PUBK_LIVE-'));
  assert.ok(liveKeys.secretKey.startsWith('BG-SECK_LIVE-'));
  assert.equal(isValidGatewaySecretKeyFormat(liveKeys.secretKey), true);
  assert.match(liveKeys.webhookSecret, /^BG-WHSEC-[a-f0-9]{32}$/);

  const standaloneWh = generateWebhookSecret();
  assert.match(standaloneWh, /^BG-WHSEC-[a-f0-9]{32}$/);
  assert.notEqual(standaloneWh, liveKeys.webhookSecret);
});

test('generates unique valid txRefs and project slugs', () => {
  const tx1 = generateTxRef('addis_mart');
  const tx2 = generateTxRef('addis_mart');
  assert.notEqual(tx1, tx2);
  assert.ok(tx1.length >= 16);
  assert.match(tx1, /^[a-zA-Z0-9_\-]+$/);

  const proj = generateProjectId('Addis Mart Store!');
  assert.match(proj.id, /^proj_addis_mart_store_[a-f0-9]{6}$/);
  assert.match(proj.slug, /^addis-mart-store-[a-f0-9]{6}$/);
});

test('validates Ethiopian Telebirr phone numbers', () => {
  assert.equal(isValidEthiopianPhone('0911223344'), true);
  assert.equal(isValidEthiopianPhone('0711223344'), true);
  assert.equal(isValidEthiopianPhone('+251911223344'), true);
  assert.equal(isValidEthiopianPhone('251911223344'), true);
  assert.equal(isValidEthiopianPhone('12345'), false);
  assert.equal(isValidEthiopianPhone('0811223344'), false);
});
