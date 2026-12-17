import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const blueprint = JSON.parse(
  fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8')
);
const rulesPath = fs.existsSync(path.resolve('firestore.rules'))
  ? path.resolve('firestore.rules')
  : path.resolve('DRAFT_firestore.rules');
const rulesText = fs.readFileSync(rulesPath, 'utf8');

test('Dirty Dozen & Eight Pillars: every blueprint collection has a hardened match block', () => {
  const collections = Object.keys(blueprint.firestore);
  assert.ok(collections.length >= 5);
  for (const colPath of collections) {
    const colName = colPath.split('/')[1];
    assert.ok(
      rulesText.includes(`match /${colName}/`),
      `Missing match block for collection /${colName}`
    );
  }
});

test('Dirty Dozen: global default-deny safety net is present', () => {
  assert.ok(rulesText.includes('match /{document=**}'));
  assert.ok(rulesText.includes('allow read, write: if false;'));
});

test('Dirty Dozen: no blanket list or open read/write leaks', () => {
  assert.equal(rulesText.includes('allow read: if true'), false);
  assert.equal(rulesText.includes('allow write: if true'), false);
  assert.equal(rulesText.includes('allow list: if isSignedIn();'), false);
  assert.equal(rulesText.includes('allow list: if isVerified();'), false);
});

test('Dirty Dozen: terminal state locking & PII isolation enforced on transactions & checkoutSessions', () => {
  assert.ok(rulesText.includes("!(existing().status in ['paid', 'failed', 'expired'])"));
  assert.equal(
    blueprint.entities.CheckoutSession.properties.customerEmail,
    undefined,
    'CheckoutSession must not expose customerEmail PII'
  );
  assert.equal(
    blueprint.entities.CheckoutSession.properties.payerPhone,
    undefined,
    'CheckoutSession must not expose payerPhone PII'
  );
});

test('Dirty Dozen: audit logs are append-only and timestamps enforce request.time', () => {
  assert.ok(rulesText.includes('incoming().createdAt == request.time'));
  assert.ok(rulesText.includes('incoming().updatedAt == request.time'));
  assert.ok(rulesText.includes('allow update, delete: if false;'));
});

test('Receipts: immutable, paid-only verification gate, and locked disclaimer enforced', () => {
  assert.ok(rulesText.includes('match /receipts/{txRef}'));
  assert.ok(rulesText.includes("getAfter(/databases/$(database)/documents/transactions/$(txRef)).data.status == 'paid'"));
  assert.ok(rulesText.includes('INTERNAL USE ONLY — ISSUED BY AN UNREGISTERED ENTITY.'));
  assert.equal(blueprint.entities.Receipt.properties.secretKeyHash, undefined);
  assert.equal(blueprint.entities.Receipt.properties.androidPairingCode, undefined);
});

test('Server-only KV store: birrgate_kv forbids all direct client reads and writes', () => {
  const kvBlockMatch = rulesText.match(/match \/birrgate_kv\/\{key\}\s*\{[\s\S]*?\}/);
  assert.ok(kvBlockMatch, 'Missing match /birrgate_kv/{key} block');
  const kvBlock = kvBlockMatch[0];
  assert.ok(kvBlock.includes('allow read, write: if false;'));
  assert.equal(kvBlock.includes('allow get'), false);
  assert.equal(kvBlock.includes('allow create'), false);
  assert.equal(kvBlock.includes('allow update'), false);
});


