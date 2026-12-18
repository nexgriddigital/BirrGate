import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  MASTER_NAME,
  MASTER_ORGANIZATION,
  MASTER_USERNAME,
  authenticateWithCredentials,
  changeOwnPassword,
  checkLoginRateLimit,
  clearLoginRateLimit,
  createUserByMaster,
  deleteUserByMaster,
  getGatewaySettings,
  getGatewaySettingsForActor,
  isMasterUser,
  listAllUsersForMaster,
  recordLoginFailure,
  resetAuthStoreCacheForTests,
  resetGatewaySettingsByMaster,
  resetLoginRateLimitsForTests,
  resetNonMasterUsersByMaster,
  revokeUserTokens,
  toPublicUser,
  updateGatewaySettingsByMaster,
  updateUserByMaster,
  verifySessionToken,
} from './auth-server';
import {
  approveWorkspaceProject,
  claimWorkspaceProjectSecret,
  confirmExternalSms,
  confirmWorkspaceSms,
  createWorkspacePayment,
  createWorkspaceProject,
  deleteWorkspaceProject,
  ensureWorkspaceReceipt,
  findWorkspaceProjectByPairingCode,
  findWorkspaceProjectBySecretKey,
  findWorkspaceProjectsByDeviceId,
  getWorkspaceSnapshotForUser,
  loadWorkspaceState,
  persistIncomingSmsQueue,
  reconcilePendingIncomingSmsForTx,
  registerApiInitializedTransaction,
  rejectWorkspaceProject,
  resetWorkspaceState,
  resetWorkspaceStoreCacheForTests,
  rotateWorkspaceProjectKeys,
  sanitizeAllowedDeviceIds,
  sanitizeProjectForActor,
  syncPublicCheckoutSubmission,
  toggleWorkspaceProjectStatus,
  updateProjectAllowedDeviceIds,
  updateWorkspaceProjectWebhook,
} from './workspace-server';
import {
  getMemoryStore,
  getPublicRequestOrigin,
  isSafePublicHttpUrl,
  isSafePublicIpAddress,
} from './server-gateway';
import {
  classifyMongoConnectionError,
  classifyMongoOperationError,
  closeMongoClientForTests,
  getPersistenceBackend,
  isDatabasePersistenceEnabled,
  isStrictExternalDatabase,
  isValidKvKey,
  isValidMongoUri,
  readKvJson,
  resolveMongoDbName,
  sanitizeDbError,
  stripOuterQuotes,
} from './db-persistence';

function setupIsolatedDataDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'birrgate-auth-test-'));
  process.env.BIRRGATE_DATA_DIR = dir;
  resetAuthStoreCacheForTests();
  return dir;
}

test('master user Amanueal_G authenticates with exact credentials and rejects wrong password', () => {
  const dir = setupIsolatedDataDir();
  try {
    const okLogin = authenticateWithCredentials('Amanueal_G', 'Amanueal8@eth');
    assert.equal(okLogin.ok, true);
    if (!okLogin.ok) return;

    assert.equal(okLogin.user.username, MASTER_USERNAME);
    assert.equal(okLogin.user.name, MASTER_NAME);
    assert.equal(okLogin.user.organization, MASTER_ORGANIZATION);
    assert.equal(okLogin.user.role, 'master');
    assert.equal(isMasterUser(okLogin.user), true);

    const verified = verifySessionToken(okLogin.token);
    assert.ok(verified);
    assert.equal(verified?.username, 'Amanueal_G');

    const badPass = authenticateWithCredentials('Amanueal_G', 'WrongPass123');
    assert.equal(badPass.ok, false);

    const badUser = authenticateWithCredentials('unknown_user', 'Amanueal8@eth');
    assert.equal(badUser.ok, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.BIRRGATE_DATA_DIR;
    resetAuthStoreCacheForTests();
  }
});

test('only master user Amanueal_G can create, manage, or delete other users', () => {
  const dir = setupIsolatedDataDir();
  try {
    const masterLogin = authenticateWithCredentials('Amanueal_G', 'Amanueal8@eth');
    assert.equal(masterLogin.ok, true);
    if (!masterLogin.ok) return;

    const masterRecord = verifySessionToken(masterLogin.token);
    assert.ok(masterRecord);
    if (!masterRecord) return;

    const created = createUserByMaster(masterRecord, {
      name: 'Abebe Tadesse',
      username: 'abebe_t',
      password: 'OperatorPass!99',
      organization: 'Nexgrid Digital Systems',
      role: 'admin',
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.equal(created.user.role, 'admin');

    const dup = createUserByMaster(masterRecord, {
      name: 'Duplicate',
      username: 'abebe_t',
      password: 'OperatorPass!99',
    });
    assert.equal(dup.ok, false);
    if (!dup.ok) assert.equal(dup.status, 409);

    const secondaryLogin = authenticateWithCredentials('abebe_t', 'OperatorPass!99');
    assert.equal(secondaryLogin.ok, true);
    if (!secondaryLogin.ok) return;

    const secondaryRecord = verifySessionToken(secondaryLogin.token);
    assert.ok(secondaryRecord);
    if (!secondaryRecord) return;
    assert.equal(isMasterUser(secondaryRecord), false);

    const forbiddenCreate = createUserByMaster(secondaryRecord, {
      name: 'Unauthorized User',
      username: 'unauth_u',
      password: 'Password123!',
    });
    assert.equal(forbiddenCreate.ok, false);
    if (!forbiddenCreate.ok) assert.equal(forbiddenCreate.status, 403);

    assert.throws(() => listAllUsersForMaster(secondaryRecord), /FORBIDDEN_MASTER_ONLY/);

    const forbiddenSettings = updateGatewaySettingsByMaster(secondaryRecord, {
      organizationName: 'Hijacked Org',
    });
    assert.equal(forbiddenSettings.ok, false);
    if (!forbiddenSettings.ok) assert.equal(forbiddenSettings.status, 403);

    const deleteMaster = deleteUserByMaster(masterRecord, masterRecord.id);
    assert.equal(deleteMaster.ok, false);

    const disabled = updateUserByMaster(masterRecord, created.user.id, {
      status: 'disabled',
    });
    assert.equal(disabled.ok, true);
    assert.equal(verifySessionToken(secondaryLogin.token), null);

    const deleted = deleteUserByMaster(masterRecord, created.user.id);
    assert.equal(deleted.ok, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.BIRRGATE_DATA_DIR;
    resetAuthStoreCacheForTests();
  }
});

test('password change and logout revoke prior session tokens', () => {
  const dir = setupIsolatedDataDir();
  try {
    const masterLogin = authenticateWithCredentials('Amanueal_G', 'Amanueal8@eth');
    assert.equal(masterLogin.ok, true);
    if (!masterLogin.ok) return;

    const masterRecord = verifySessionToken(masterLogin.token);
    assert.ok(masterRecord);
    if (!masterRecord) return;

    const created = createUserByMaster(masterRecord, {
      name: 'Hanna Mekonnen',
      username: 'hanna_m',
      password: 'InitialPass#1',
      role: 'operator',
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;

    const login1 = authenticateWithCredentials('hanna_m', 'InitialPass#1');
    assert.equal(login1.ok, true);
    if (!login1.ok) return;

    const rec1 = verifySessionToken(login1.token);
    assert.ok(rec1);
    if (!rec1) return;

    const changed = changeOwnPassword(rec1, 'InitialPass#1', 'UpdatedPass#2');
    assert.equal(changed.ok, true);
    if (!changed.ok) return;

    assert.equal(verifySessionToken(login1.token), null);
    assert.ok(verifySessionToken(changed.token));

    revokeUserTokens(rec1.id);
    assert.equal(verifySessionToken(changed.token), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.BIRRGATE_DATA_DIR;
    resetAuthStoreCacheForTests();
  }
});

test('only master user Amanueal_G can reset gateway settings, users, and workspace data', async () => {
  const dir = setupIsolatedDataDir();
  try {
    resetWorkspaceState();
    const masterLogin = authenticateWithCredentials('Amanueal_G', 'Amanueal8@eth');
    assert.equal(masterLogin.ok, true);
    if (!masterLogin.ok) return;

    const masterRecord = verifySessionToken(masterLogin.token);
    assert.ok(masterRecord);
    if (!masterRecord) return;

    const opRes = createUserByMaster(masterRecord, {
      name: 'Selamawit Tesfaye',
      username: 'selam_t',
      password: 'OperatorPass!12',
      role: 'operator',
    });
    assert.equal(opRes.ok, true);
    if (!opRes.ok) return;

    const opLogin = authenticateWithCredentials('selam_t', 'OperatorPass!12');
    assert.equal(opLogin.ok, true);
    if (!opLogin.ok) return;
    const opRecord = verifySessionToken(opLogin.token);
    assert.ok(opRecord);
    if (!opRecord) return;

    // Non-master cannot reset settings or users
    const deniedSettingsReset = resetGatewaySettingsByMaster(opRecord);
    assert.equal(deniedSettingsReset.ok, false);
    if (!deniedSettingsReset.ok) assert.equal(deniedSettingsReset.status, 403);

    const deniedUsersReset = resetNonMasterUsersByMaster(opRecord);
    assert.equal(deniedUsersReset.ok, false);
    if (!deniedUsersReset.ok) assert.equal(deniedUsersReset.status, 403);

    // Master customizes gateway settings and creates a project
    const updated = updateGatewaySettingsByMaster(masterRecord, {
      organizationName: 'Custom Org PLC',
      defaultReturnUrl: 'https://custom.example/return',
      autoIssueReceiptOnSmsMatch: false,
      strictAmountMatch: false,
    });
    assert.equal(updated.ok, true);

    await createWorkspaceProject(opRes.user, {
      name: 'Reset Test Store',
      environment: 'test',
      telebirrNumber: '0911223344',
      telebirrAccountName: 'Reset Test PLC',
    });
    assert.equal(loadWorkspaceState().projects.length, 1);

    // Master resets gateway settings back to defaults
    const resetSettings = resetGatewaySettingsByMaster(masterRecord);
    assert.equal(resetSettings.ok, true);
    if (resetSettings.ok) {
      assert.equal(resetSettings.settings.organizationName, MASTER_ORGANIZATION);
      assert.equal(resetSettings.settings.defaultReturnUrl, undefined);
      assert.equal(resetSettings.settings.autoIssueReceiptOnSmsMatch, true);
      assert.equal(resetSettings.settings.strictAmountMatch, true);
    }

    // Master resets workspace & non-master users while keeping master intact
    const clearedWorkspace = resetWorkspaceState();
    assert.equal(clearedWorkspace.projects.length, 0);
    assert.equal(loadWorkspaceState().projects.length, 0);

    const resetUsers = resetNonMasterUsersByMaster(masterRecord);
    assert.equal(resetUsers.ok, true);
    if (resetUsers.ok) {
      assert.equal(resetUsers.removedCount, 1);
      assert.equal(resetUsers.users.length, 1);
      assert.equal(resetUsers.users[0]?.username, MASTER_USERNAME);
    }
  } finally {
    resetWorkspaceState();
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.BIRRGATE_DATA_DIR;
    resetAuthStoreCacheForTests();
  }
});

test('operator-created projects require Master User (Amanueal_G) approval and survive store restarts', async () => {
  const dir = setupIsolatedDataDir();
  try {
    resetWorkspaceStoreCacheForTests();
    resetWorkspaceState();

    const masterLogin = authenticateWithCredentials('Amanueal_G', 'Amanueal8@eth');
    assert.equal(masterLogin.ok, true);
    if (!masterLogin.ok) return;
    const masterRecord = verifySessionToken(masterLogin.token);
    assert.ok(masterRecord);
    if (!masterRecord) return;

    const opCreated = createUserByMaster(masterRecord, {
      name: 'Dawit Bekele',
      username: 'dawit_op',
      password: 'OperatorPass!88',
      role: 'operator',
    });
    assert.equal(opCreated.ok, true);
    if (!opCreated.ok) return;

    const opLogin = authenticateWithCredentials('dawit_op', 'OperatorPass!88');
    assert.equal(opLogin.ok, true);
    if (!opLogin.ok) return;
    const opRecord = verifySessionToken(opLogin.token);
    assert.ok(opRecord);
    if (!opRecord) return;

    // Operator creates a project -> must start in pending_approval with no rawSecretKey
    const createdProj = await createWorkspaceProject(opCreated.user, {
      name: 'Dawit Electronics',
      environment: 'live',
      telebirrNumber: '0911223344',
      telebirrAccountName: 'Dawit Electronics PLC',
    });
    assert.equal(createdProj.requiresMasterApproval, true);
    assert.equal(createdProj.rawSecretKey, null);
    assert.equal(createdProj.project.status, 'pending_approval');
    assert.equal(createdProj.project.createdByUsername, 'dawit_op');

    // Payments, SMS verification, key rotation, and manual activation must be blocked while pending
    assert.throws(
      () =>
        createWorkspacePayment(opCreated.user, {
          projectId: createdProj.project.id,
          amount: 250,
          customerName: 'Abebe',
        }),
      /awaiting Master User/
    );
    assert.throws(
      () =>
        confirmWorkspaceSms(opCreated.user, {
          projectId: createdProj.project.id,
          smsText:
            'Dear Customer, You have received ETB 250.00 from Abebe on 15/12/2026 12:00:00. Your transaction number is ABC12345.',
        }),
      /approved and active/
    );
    await assert.rejects(
      () => rotateWorkspaceProjectKeys(toPublicUser(masterRecord), createdProj.project.id),
      /approved by the Master User/
    );
    await assert.rejects(
      () => rotateWorkspaceProjectKeys(opCreated.user, createdProj.project.id),
      /Only the Master User/
    );
    assert.throws(
      () => toggleWorkspaceProjectStatus(toPublicUser(masterRecord), createdProj.project.id, 'active'),
      /requires Master User/
    );
    assert.throws(
      () => toggleWorkspaceProjectStatus(opCreated.user, createdProj.project.id, 'active'),
      /Only the Master User/
    );

    // Non-master operator cannot approve or reject their own or others' projects
    await assert.rejects(
      () => approveWorkspaceProject(opCreated.user, createdProj.project.id),
      /Only the Master User/
    );
    assert.throws(
      () => rejectWorkspaceProject(opCreated.user, createdProj.project.id, 'Self reject'),
      /Only the Master User/
    );

    // Simulate full server restart by clearing both in-memory store caches
    resetAuthStoreCacheForTests();
    resetWorkspaceStoreCacheForTests();

    // Operator session token, operator account, and pending project must all survive restart
    const verifiedAfterRestart = verifySessionToken(opLogin.token);
    assert.ok(verifiedAfterRestart);
    assert.equal(verifiedAfterRestart?.username, 'dawit_op');

    const opLoginAfterRestart = authenticateWithCredentials('dawit_op', 'OperatorPass!88');
    assert.equal(opLoginAfterRestart.ok, true);

    const workspaceAfterRestart = loadWorkspaceState();
    assert.equal(workspaceAfterRestart.projects.length, 1);
    assert.equal(workspaceAfterRestart.projects[0]?.id, createdProj.project.id);
    assert.equal(workspaceAfterRestart.projects[0]?.status, 'pending_approval');

    // Master approves project -> becomes active, returns rawSecretKey, unlocks payment creation & one-time creator claim
    const approved = await approveWorkspaceProject(
      toPublicUser(masterRecord),
      createdProj.project.id
    );
    assert.equal(approved.updated.status, 'active');
    assert.equal(approved.updated.approvedBy, MASTER_USERNAME);
    assert.ok(approved.rawSecretKey.startsWith('BG-SECK_LIVE-'));

    // Operator sees secretRevealAvailable=true and can claim their one-time secret key once
    const opSnapshot = getWorkspaceSnapshotForUser(opCreated.user);
    assert.equal(opSnapshot.projects[0]?.secretRevealAvailable, true);
    const claimed = claimWorkspaceProjectSecret(opCreated.user, createdProj.project.id);
    assert.equal(claimed.secretKey, approved.rawSecretKey);
    assert.equal(
      getWorkspaceSnapshotForUser(opCreated.user).projects[0]?.secretRevealAvailable,
      false
    );
    assert.throws(
      () => claimWorkspaceProjectSecret(opCreated.user, createdProj.project.id),
      /already been revealed/
    );

    // Operator still cannot rotate keys, pause/activate, or delete approved projects without Master permission
    await assert.rejects(
      () => rotateWorkspaceProjectKeys(opCreated.user, createdProj.project.id),
      /Only the Master User/
    );
    assert.throws(
      () => toggleWorkspaceProjectStatus(opCreated.user, createdProj.project.id, 'paused'),
      /Only the Master User/
    );
    assert.throws(
      () => deleteWorkspaceProject(opCreated.user, createdProj.project.id),
      /Master User \(Amanueal_G\) permission is required/
    );

    const payment = createWorkspacePayment(opCreated.user, {
      projectId: createdProj.project.id,
      amount: 450,
      customerName: 'Meron Kebede',
    });
    assert.equal(payment.status, 'awaiting_payment');

    // Operator creates a second project and Master rejects it
    const secondProj = await createWorkspaceProject(opCreated.user, {
      name: 'Unverified Kiosk',
      environment: 'test',
      telebirrNumber: '0922334455',
      telebirrAccountName: 'Kiosk',
    });
    const rejected = rejectWorkspaceProject(
      toPublicUser(masterRecord),
      secondProj.project.id,
      'Missing merchant verification'
    );
    assert.equal(rejected.status, 'rejected');
    assert.equal(rejected.rejectionReason, 'Missing merchant verification');
  } finally {
    resetWorkspaceState();
    resetWorkspaceStoreCacheForTests();
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.BIRRGATE_DATA_DIR;
    resetAuthStoreCacheForTests();
  }
});

test('webhook secrets, project webhook configuration, and API-initialized transactions work end-to-end', async () => {
  const dir = setupIsolatedDataDir();
  try {
    resetWorkspaceStoreCacheForTests();
    resetWorkspaceState();

    const masterLogin = authenticateWithCredentials('Amanueal_G', 'Amanueal8@eth');
    assert.equal(masterLogin.ok, true);
    if (!masterLogin.ok) return;
    const masterRecord = verifySessionToken(masterLogin.token);
    assert.ok(masterRecord);
    if (!masterRecord) return;

    // Default gateway settings should automatically include BG-WHSEC- secret
    const initialSettings = getGatewaySettings();
    assert.match(initialSettings.defaultWebhookSecret || '', /^BG-WHSEC-[a-f0-9]{32}$/);

    // Master can regenerate organization webhook secret
    const rotatedSettings = updateGatewaySettingsByMaster(masterRecord, {
      defaultWebhookUrl: 'https://tradevault.example/api/payments/webhook',
      regenerateWebhookSecret: true,
    });
    assert.equal(rotatedSettings.ok, true);
    if (!rotatedSettings.ok) return;
    assert.match(rotatedSettings.settings.defaultWebhookSecret || '', /^BG-WHSEC-[a-f0-9]{32}$/);
    assert.notEqual(
      rotatedSettings.settings.defaultWebhookSecret,
      initialSettings.defaultWebhookSecret
    );

    // Master creates an active project -> receives secret key & webhookSecret
    const createdProj = await createWorkspaceProject(toPublicUser(masterRecord), {
      name: 'TradeVault Journal',
      environment: 'live',
      telebirrNumber: '0911223344',
      telebirrAccountName: 'TradeVault PLC',
    });
    assert.ok(createdProj.rawSecretKey);
    assert.match(createdProj.project.webhookSecret || '', /^BG-WHSEC-[a-f0-9]{32}$/);

    // findWorkspaceProjectBySecretKey resolves the project by raw BG_SECRET_KEY
    const found = await findWorkspaceProjectBySecretKey(createdProj.rawSecretKey!);
    assert.ok(found);
    assert.equal(found?.id, createdProj.project.id);
    assert.equal(await findWorkspaceProjectBySecretKey('BG-SECK_LIVE-nonexistent00000000'), null);

    // Register webhook URL & rotate per-project webhook secret
    const updatedHook = updateWorkspaceProjectWebhook(
      toPublicUser(masterRecord),
      createdProj.project.id,
      {
        webhookUrl: 'https://journal.example/api/payments/webhook',
        regenerateSecret: true,
      }
    );
    assert.equal(updatedHook.webhookUrl, 'https://journal.example/api/payments/webhook');
    assert.match(updatedHook.webhookSecret || '', /^BG-WHSEC-[a-f0-9]{32}$/);
    assert.notEqual(updatedHook.webhookSecret, createdProj.project.webhookSecret);

    assert.throws(
      () =>
        updateWorkspaceProjectWebhook(
          toPublicUser(masterRecord),
          createdProj.project.id,
          {
            webhookUrl: 'http://127.0.0.1/internal',
          }
        ),
      /valid public http\/https URL/
    );

    // Pending operator project cannot configure webhooks until approved
    const opCreated = createUserByMaster(masterRecord, {
      name: 'Web Operator',
      username: 'web_op',
      password: 'OperatorPass!77',
      role: 'operator',
    });
    assert.equal(opCreated.ok, true);
    if (!opCreated.ok) return;
    const pendingProj = await createWorkspaceProject(opCreated.user, {
      name: 'Pending App',
      environment: 'test',
      telebirrNumber: '0922334455',
      telebirrAccountName: 'Pending PLC',
    });
    assert.throws(
      () =>
        updateWorkspaceProjectWebhook(
          toPublicUser(masterRecord),
          pendingProj.project.id,
          {
            webhookUrl: 'https://pending.example/webhook',
          }
        ),
      /approved by the Master User/
    );

    // API-initialized transaction is persisted and triggers webhook log on SMS confirmation
    const nowIso = new Date().toISOString();
    const apiTxRef = 'tv_order_1234567890123456';
    registerApiInitializedTransaction(
      {
        txRef: apiTxRef,
        ownerId: createdProj.project.ownerId,
        projectId: createdProj.project.id,
        projectName: createdProj.project.name,
        environment: 'live',
        amount: 1,
        currency: 'ETB',
        telebirrPayToNumber: createdProj.project.telebirrNumber,
        telebirrPayToName: createdProj.project.telebirrAccountName,
        customerName: 'Samuel Girma',
        status: 'awaiting_payment',
        webhookStatus: 'none',
        webhookTargetUrl: 'https://override.example/api/payments/webhook',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        txRef: apiTxRef,
        ownerId: createdProj.project.ownerId,
        projectId: createdProj.project.id,
        projectName: createdProj.project.name,
        environment: 'live',
        amount: 1,
        currency: 'ETB',
        merchantTelebirrNumber: createdProj.project.telebirrNumber,
        merchantTelebirrName: createdProj.project.telebirrAccountName,
        status: 'awaiting_payment',
        createdAt: nowIso,
        updatedAt: nowIso,
      }
    );

    // Customer submits Telebirr Ref on hosted checkout -> then Android SMS confirms it
    syncPublicCheckoutSubmission(apiTxRef, 'TV99887766', nowIso);

    const smsResult = confirmWorkspaceSms(toPublicUser(masterRecord), {
      projectId: createdProj.project.id,
      smsText:
        'Dear Customer, You have received ETB 1.00 from Samuel Girma on 16/12/2026 10:00:00. Your transaction number is TV99887766.',
    });
    assert.equal(smsResult.updatedTransaction?.status, 'paid');
    assert.ok(smsResult.webhookLog);
    assert.equal(
      smsResult.webhookLog?.targetUrl,
      'https://override.example/api/payments/webhook'
    );
    assert.equal(smsResult.webhookLog?.event, 'charge.success');
    assert.equal(smsResult.updatedTransaction?.webhookStatus, 'pending');
    assert.equal(smsResult.webhookLog?.httpStatus, 0);
  } finally {
    resetWorkspaceState();
    resetWorkspaceStoreCacheForTests();
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.BIRRGATE_DATA_DIR;
    resetAuthStoreCacheForTests();
  }
});

test('isSafePublicHttpUrl blocks private/IPv6/metadata URLs and getPublicRequestOrigin prefers forwarded headers', () => {
  assert.equal(isSafePublicHttpUrl('https://journal.example/webhook'), true);
  assert.equal(isSafePublicHttpUrl('https://fcm.googleapis.com/fcm/send'), true);
  assert.equal(isSafePublicHttpUrl('http://localhost:3000/hook'), false);
  assert.equal(isSafePublicHttpUrl('http://sub.localhost/hook'), false);
  assert.equal(isSafePublicHttpUrl('http://127.0.0.2/hook'), false);
  assert.equal(isSafePublicHttpUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafePublicHttpUrl('http://169.254.10.1/'), false);
  assert.equal(isSafePublicHttpUrl('http://100.64.0.1/'), false);
  assert.equal(isSafePublicHttpUrl('http://metadata.google.internal/'), false);
  assert.equal(isSafePublicHttpUrl('http://[::1]:8080/hook'), false);
  assert.equal(isSafePublicHttpUrl('http://[fe80::1]/hook'), false);
  assert.equal(isSafePublicHttpUrl('http://[fd12:3456::1]/hook'), false);
  assert.equal(isSafePublicHttpUrl('http://[::ffff:127.0.0.1]/hook'), false);
  assert.equal(isSafePublicHttpUrl('https://user:pass@journal.example/hook'), false);
  assert.equal(isSafePublicHttpUrl('javascript:alert(1)'), false);

  const prevAppUrl = process.env.APP_URL;
  try {
    process.env.APP_URL = 'https://gateway.example.com/some-path';
    const localHeaders = new Headers({ host: 'localhost:3000' });
    assert.equal(
      getPublicRequestOrigin(localHeaders, 'http://localhost:3000'),
      'https://gateway.example.com'
    );

    const ipv6LocalHeaders = new Headers({ host: '[::1]:3000' });
    assert.equal(
      getPublicRequestOrigin(ipv6LocalHeaders, 'http://localhost:3000'),
      'https://gateway.example.com'
    );

    const proxiedHeaders = new Headers({
      host: 'localhost:3000',
      'x-forwarded-host': 'pay.merchant.example',
      'x-forwarded-proto': 'https',
    });
    assert.equal(
      getPublicRequestOrigin(proxiedHeaders, 'http://localhost:3000'),
      'https://pay.merchant.example'
    );
  } finally {
    if (prevAppUrl === undefined) {
      delete process.env.APP_URL;
    } else {
      process.env.APP_URL = prevAppUrl;
    }
  }
});

test('confirmExternalSms persists, logs confirmation, respects autoIssueReceiptOnSmsMatch, enforces scoping, and reconciles out-of-order SMS', async () => {
  const dir = setupIsolatedDataDir();
  const prevMasterPw = process.env.MASTER_ADMIN_PASSWORD;
  process.env.MASTER_ADMIN_PASSWORD = 'IsolatedTestMaster!42';
  try {
    resetAuthStoreCacheForTests();
    resetWorkspaceStoreCacheForTests();
    resetWorkspaceState();

    const masterLogin = authenticateWithCredentials(
      MASTER_USERNAME,
      'IsolatedTestMaster!42'
    );
    assert.equal(masterLogin.ok, true);
    if (!masterLogin.ok) return;
    const masterRecord = verifySessionToken(masterLogin.token);
    assert.ok(masterRecord);
    if (!masterRecord) return;

    const projA = await createWorkspaceProject(toPublicUser(masterRecord), {
      name: 'Nocturne Events',
      environment: 'live',
      telebirrNumber: '0911000111',
      telebirrAccountName: 'Nocturne PLC',
      webhookUrl: 'https://nocturne.example/webhook',
    });

    // Separate operator project with different Telebirr number
    const opRes = createUserByMaster(masterRecord, {
      name: 'Other Op',
      username: 'other_op',
      password: 'OtherOpPassword!99',
      role: 'operator',
    });
    assert.equal(opRes.ok, true);
    if (!opRes.ok) return;
    const projBDraft = await createWorkspaceProject(opRes.user, {
      name: 'Other Store',
      environment: 'live',
      telebirrNumber: '0922999888',
      telebirrAccountName: 'Other PLC',
    });
    const projB = await approveWorkspaceProject(
      toPublicUser(masterRecord),
      projBDraft.project.id
    );

    // Pairing code lookup works and rejects unknown codes
    assert.equal(
      findWorkspaceProjectByPairingCode(projA.project.androidPairingCode)?.id,
      projA.project.id
    );
    assert.equal(findWorkspaceProjectByPairingCode('BG-ANDR-UNKNOWN12345'), null);

    // Disable auto-issue receipt
    const toggleOff = updateGatewaySettingsByMaster(masterRecord, {
      autoIssueReceiptOnSmsMatch: false,
    });
    assert.equal(toggleOff.ok, true);

    const tx1 = createWorkspacePayment(toPublicUser(masterRecord), {
      projectId: projA.project.id,
      amount: 50,
      customerName: 'Hana Tesfaye',
    });
    const nowIso = new Date().toISOString();
    syncPublicCheckoutSubmission(tx1.txRef, 'DLG6NG1A6K', nowIso);

    // Unrelated operator project cannot confirm projA's transaction
    const crossAttempt = await confirmExternalSms({
      authProject: projB.updated,
      smsText:
        'Dear Customer, You have received ETB 50.00 from Hana Tesfaye on 16/12/2026 10:00:00. Your transaction number is DLG6NG1A6K.',
      deviceId: 'rogue-device',
    });
    assert.equal(crossAttempt.match.matchStatus, 'ref_not_found');

    // Authorized project confirms tx1
    const okAttempt = await confirmExternalSms({
      authProject: projA.project,
      smsText:
        'Dear Customer, You have received ETB 50.00 from Hana Tesfaye on 16/12/2026 10:00:00. Your transaction number is DLG6NG1A6K.',
      deviceId: 'pixel-verifier-1',
    });
    assert.equal(okAttempt.match.matchStatus, 'matched');
    assert.equal(okAttempt.updatedTransaction?.status, 'paid');
    assert.equal(okAttempt.updatedTransaction?.webhookStatus, 'pending');
    assert.equal(okAttempt.webhookLog?.httpStatus, 0);
    assert.equal(okAttempt.receipt, undefined);

    // Reload from disk to verify persistence truly ran
    resetWorkspaceStoreCacheForTests();
    const reloaded = loadWorkspaceState();
    const persistedTx1 = reloaded.transactions.find((t) => t.txRef === tx1.txRef);
    assert.equal(persistedTx1?.status, 'paid');
    assert.ok(
      reloaded.smsConfirmations.some(
        (c) => c.txRef === tx1.txRef && c.matchStatus === 'matched'
      )
    );
    assert.ok(reloaded.webhookLogs.some((w) => w.txRef === tx1.txRef));
    assert.equal(reloaded.receipts.length, 0);

    // Re-enable auto-issue receipt and test out-of-order SMS arrival
    updateGatewaySettingsByMaster(masterRecord, {
      autoIssueReceiptOnSmsMatch: true,
    });
    const tx2 = createWorkspacePayment(toPublicUser(masterRecord), {
      projectId: projA.project.id,
      amount: 120,
      customerName: 'Mikiyas Bekele',
    });
    const sms2 =
      'Dear Customer, You have received ETB 120.00 from Mikiyas Bekele on 16/12/2026 11:00:00. Your transaction number is EARLYREF99.';
    const earlyAttempt = await confirmExternalSms({
      authProject: projA.project,
      smsText: sms2,
      deviceId: 'pixel-verifier-1',
    });
    assert.equal(earlyAttempt.match.matchStatus, 'ref_not_found');

    const store = getMemoryStore();
    store.incomingSms.set(projA.project.androidPairingCode, [
      {
        id: 'rcpt_early_1',
        pairingCode: projA.project.androidPairingCode,
        smsText: sms2,
        senderAddress: 'telebirr',
        deviceId: 'pixel-verifier-1',
        receivedAt: nowIso,
        processed: false,
        matchStatus: 'ref_not_found',
        parsedRefNumber: 'EARLYREF99',
      },
    ]);
    persistIncomingSmsQueue();

    // Customer submits reference AFTER SMS arrived
    syncPublicCheckoutSubmission(tx2.txRef, 'EARLYREF99', nowIso);
    const reconciled = await reconcilePendingIncomingSmsForTx(tx2.txRef);
    assert.equal(reconciled.matched, true);
    assert.ok(reconciled.receipt?.receiptNumber);

    const afterState = loadWorkspaceState();
    assert.equal(
      afterState.transactions.find((t) => t.txRef === tx2.txRef)?.status,
      'paid'
    );
    assert.equal(
      store.incomingSms.get(projA.project.androidPairingCode)?.[0]?.processed,
      true
    );
  } finally {
    if (prevMasterPw === undefined) {
      delete process.env.MASTER_ADMIN_PASSWORD;
    } else {
      process.env.MASTER_ADMIN_PASSWORD = prevMasterPw;
    }
    resetWorkspaceState();
    resetWorkspaceStoreCacheForTests();
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.BIRRGATE_DATA_DIR;
    resetAuthStoreCacheForTests();
  }
});

test('db-persistence validates KV keys and selects backend by env precedence', async () => {
  assert.equal(isValidKvKey('auth_state'), true);
  assert.equal(isValidKvKey('workspace-state'), true);
  assert.equal(isValidKvKey('gateway_signing_secret'), true);
  assert.equal(isValidKvKey(''), false);
  assert.equal(isValidKvKey('../secret'), false);
  assert.equal(isValidKvKey('a/b'), false);
  assert.equal(isValidKvKey('has space'), false);
  assert.equal(isValidKvKey('k'.repeat(129)), false);

  await assert.rejects(() => readKvJson('../bad'), /Invalid persistence key format\./);

  // Reject non-string NoSQL operator-style keys
  assert.equal(isValidKvKey({ $ne: '' } as unknown as string), false);

  const prevDataDir = process.env.BIRRGATE_DATA_DIR;
  const prevDbUrl = process.env.DATABASE_URL;
  const prevMongoUri = process.env.MONGODB_URI;
  const prevMongoDbName = process.env.MONGODB_DB_NAME;
  const prevDisableFs = process.env.BIRRGATE_DISABLE_FIRESTORE;
  try {
    process.env.BIRRGATE_DATA_DIR = '/tmp/birrgate-isolated';
    process.env.MONGODB_URI = 'mongodb+srv://user:pass@cluster0.example.mongodb.net/birrgate';
    delete process.env.DATABASE_URL;
    delete process.env.MONGODB_DB_NAME;
    delete process.env.BIRRGATE_DISABLE_FIRESTORE;
    assert.equal(getPersistenceBackend(), 'none');
    assert.equal(isDatabasePersistenceEnabled(), false);
    assert.equal(isStrictExternalDatabase(), false);

    // MONGODB_URI takes precedence over DATABASE_URL and Firestore
    delete process.env.BIRRGATE_DATA_DIR;
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/birrgate';
    assert.equal(getPersistenceBackend(), 'mongodb');
    assert.equal(isDatabasePersistenceEnabled(), true);
    assert.equal(isStrictExternalDatabase(), true);

    // DATABASE_URL containing mongodb:// or mongodb+srv:// also routes to mongodb
    delete process.env.MONGODB_URI;
    process.env.DATABASE_URL = 'mongodb+srv://user:pass@cluster0.example.mongodb.net/?retryWrites=true';
    assert.equal(getPersistenceBackend(), 'mongodb');

    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/birrgate';
    assert.equal(getPersistenceBackend(), 'postgres');
    assert.equal(isDatabasePersistenceEnabled(), true);
    assert.equal(isStrictExternalDatabase(), true);

    delete process.env.DATABASE_URL;
    process.env.BIRRGATE_DISABLE_FIRESTORE = 'true';
    assert.equal(getPersistenceBackend(), 'none');
    assert.equal(isDatabasePersistenceEnabled(), false);

    delete process.env.BIRRGATE_DISABLE_FIRESTORE;
    assert.equal(getPersistenceBackend(), 'firestore');
    assert.equal(isDatabasePersistenceEnabled(), true);
    assert.equal(isStrictExternalDatabase(), false);

    // MongoDB URI validation & DB name resolution
    assert.equal(isValidMongoUri('mongodb+srv://u:p@cluster0.abc.mongodb.net/birrgate'), true);
    assert.equal(isValidMongoUri('mongodb://localhost:27017/birrgate'), true);
    assert.equal(isValidMongoUri('mongodb+srv://u:p@cluster0.abc.mongodb.net/ with space'), false);
    assert.equal(isValidMongoUri('postgres://u:p@localhost:5432/db'), false);
    assert.equal(
      resolveMongoDbName('mongodb+srv://u:p@cluster0.abc.mongodb.net/?retryWrites=true'),
      'birrgate'
    );
    assert.equal(
      resolveMongoDbName('mongodb+srv://u:p@cluster0.abc.mongodb.net/birrgate_prod?retryWrites=true'),
      'birrgate_prod'
    );
    assert.equal(
      resolveMongoDbName('mongodb+srv://u:p@cluster0.abc.mongodb.net/birrgate_prod', 'custom_db'),
      'custom_db'
    );
    assert.equal(
      resolveMongoDbName('mongodb+srv://u:p@cluster0.abc.mongodb.net/admin?retryWrites=true'),
      'birrgate'
    );
    assert.equal(
      resolveMongoDbName('mongodb+srv://u:p@cluster0.abc.mongodb.net/local?retryWrites=true'),
      'birrgate'
    );
    assert.equal(
      resolveMongoDbName('mongodb+srv://u:p@cluster0.abc.mongodb.net/birrgate_prod', '"custom_db"'),
      'custom_db'
    );
    assert.throws(
      () => resolveMongoDbName('mongodb://localhost:27017', 'bad/name'),
      /Invalid MONGODB_DB_NAME/
    );
    assert.throws(
      () => resolveMongoDbName('mongodb://localhost:27017', 'admin'),
      /reserved system database/i
    );
    assert.throws(
      () => resolveMongoDbName('mongodb://localhost:27017', '"config"'),
      /reserved system database/i
    );

    // Stray leading/trailing quote stripping (including unbalanced trailing quotes)
    assert.equal(
      stripOuterQuotes('mongodb+srv://u:p@cluster0.abc.mongodb.net/birrgate?w=majority"'),
      'mongodb+srv://u:p@cluster0.abc.mongodb.net/birrgate?w=majority'
    );
    assert.equal(stripOuterQuotes("  'birrgate'  "), 'birrgate');
    assert.equal(stripOuterQuotes('"""'), '');

    // Credential sanitization
    const leaked = new Error(
      'connect failed for mongodb+srv://admin:SuperSecret123!@cluster0.abc.mongodb.net/birrgate'
    );
    const cleaned = sanitizeDbError(leaked);
    assert.equal(cleaned.includes('SuperSecret123!'), false);
    assert.equal(cleaned.includes('admin:***@'), true);

    // Friendly error classification for common MongoDB Atlas failures
    assert.match(
      classifyMongoConnectionError('tlsv1 alert internal error: SSL alert number 80'),
      /0\.0\.0\.0\/0/
    );
    assert.match(
      classifyMongoConnectionError('MongoServerError: bad auth : authentication failed'),
      /authentication failed/i
    );
    assert.match(
      classifyMongoConnectionError('querySrv ENOTFOUND _mongodb._tcp.example.mongodb.net'),
      /hostname/i
    );

    assert.match(
      classifyMongoOperationError('initialization', Object.assign(new Error('not authorized on birrgate'), { code: 13 })),
      /Read and write to any database/i
    );
    assert.match(
      classifyMongoOperationError(
        'initialization',
        Object.assign(new Error('user is not allowed to do action [insert] on [admin.birrgate_kv]'), { code: 8000 })
      ),
      /Read and write to any database/i
    );
    assert.match(
      classifyMongoOperationError(
        'initialization',
        Object.assign(new Error('No write concern mode named \'majority"\' found'), {
          code: 79,
          codeName: 'UnknownReplWriteConcern',
        })
      ),
      /write concern/i
    );
    assert.match(
      classifyMongoOperationError(
        'write',
        Object.assign(new Error('Invalid namespace specified'), { code: 73, codeName: 'InvalidNamespace' })
      ),
      /Invalid MongoDB database name/i
    );
    assert.match(
      classifyMongoOperationError(
        'read',
        Object.assign(new Error('Authentication failed'), { code: 18, codeName: 'AuthenticationFailed' })
      ),
      /authentication failed/i
    );
    assert.match(
      classifyMongoOperationError('write', Object.assign(new Error('transient internal failure'), { code: 91 })),
      /MongoDB code 91/
    );
    assert.equal(
      classifyMongoOperationError(
        'initialization',
        Object.assign(new Error('mongodb+srv://admin:TopSecret@host.mongodb.net/birrgate'), { code: 999 })
      ).includes('TopSecret'),
      false
    );

    // Rejects invalid / placeholder MONGODB_URI cleanly without connecting (including quoted values)
    process.env.MONGODB_URI = 'mongodb+srv://admin:<db_password>@cluster0.abc.mongodb.net/birrgate?w=majority"';
    await assert.rejects(() => readKvJson('auth_state'), /placeholder password/i);
    process.env.MONGODB_URI = '""';
    assert.notEqual(getPersistenceBackend(), 'mongodb');
    process.env.MONGODB_URI = 'not-a-mongo-uri';
    await assert.rejects(() => readKvJson('auth_state'), /Invalid MONGODB_URI format/i);
  } finally {
    await closeMongoClientForTests();
    if (prevDataDir === undefined) delete process.env.BIRRGATE_DATA_DIR;
    else process.env.BIRRGATE_DATA_DIR = prevDataDir;
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDbUrl;
    if (prevMongoUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = prevMongoUri;
    if (prevMongoDbName === undefined) delete process.env.MONGODB_DB_NAME;
    else process.env.MONGODB_DB_NAME = prevMongoDbName;
    if (prevDisableFs === undefined) delete process.env.BIRRGATE_DISABLE_FIRESTORE;
    else process.env.BIRRGATE_DISABLE_FIRESTORE = prevDisableFs;
  }
});

test('sanitizeAllowedDeviceIds validates length, charset, duplicates, non-strings, and max count', () => {
  assert.deepEqual(sanitizeAllowedDeviceIds(undefined), []);
  assert.deepEqual(sanitizeAllowedDeviceIds(null), []);
  assert.deepEqual(
    sanitizeAllowedDeviceIds([
      '  bg-dev-9f4a2c18  ',
      'bg-dev-9f4a2c18',
      'android_id:7b3e.1d',
      12345,
      null,
      '   ',
    ]),
    ['bg-dev-9f4a2c18', 'android_id:7b3e.1d']
  );

  assert.throws(() => sanitizeAllowedDeviceIds('bg-dev-9f4a2c18'), /must be provided as a list/);
  assert.throws(() => sanitizeAllowedDeviceIds(['abc']), /8–80 characters/);
  assert.throws(() => sanitizeAllowedDeviceIds(['1234567']), /8–80 characters/);
  assert.throws(() => sanitizeAllowedDeviceIds(['a'.repeat(81)]), /8–80 characters/);
  assert.throws(() => sanitizeAllowedDeviceIds(['Pixel 7 Pro']), /8–80 characters/);
  assert.throws(() => sanitizeAllowedDeviceIds(['../bad/id']), /8–80 characters/);

  const twentyOne = Array.from({ length: 21 }, (_, i) => `bg-dev-device-${String(i).padStart(2, '0')}`);
  assert.throws(() => sanitizeAllowedDeviceIds(twentyOne), /maximum of 20/);
});

test('allowedDeviceIds enforce RBAC, persist across restart, match across bound projects, and reconcile early SMS', async () => {
  const dir = setupIsolatedDataDir();
  const prevMasterPw = process.env.MASTER_ADMIN_PASSWORD;
  process.env.MASTER_ADMIN_PASSWORD = 'IsolatedDeviceTest!42';
  try {
    resetAuthStoreCacheForTests();
    resetWorkspaceStoreCacheForTests();
    resetWorkspaceState();

    const masterLogin = authenticateWithCredentials(
      MASTER_USERNAME,
      'IsolatedDeviceTest!42'
    );
    assert.equal(masterLogin.ok, true);
    if (!masterLogin.ok) return;
    const masterRecord = verifySessionToken(masterLogin.token);
    assert.ok(masterRecord);
    if (!masterRecord) return;
    const masterUser = toPublicUser(masterRecord);

    const op1Res = createUserByMaster(masterRecord, {
      name: 'Device Op One',
      username: 'dev_op_1',
      password: 'OperatorPass!11',
      role: 'operator',
    });
    const op2Res = createUserByMaster(masterRecord, {
      name: 'Device Op Two',
      username: 'dev_op_2',
      password: 'OperatorPass!22',
      role: 'operator',
    });
    assert.equal(op1Res.ok, true);
    assert.equal(op2Res.ok, true);
    if (!op1Res.ok || !op2Res.ok) return;

    const sharedDevice = 'bg-dev-shared-01';

    const projA = await createWorkspaceProject(masterUser, {
      name: 'Store Alpha',
      environment: 'live',
      telebirrNumber: '0911000111',
      telebirrAccountName: 'Alpha PLC',
      allowedDeviceIds: [sharedDevice, sharedDevice],
    });
    assert.deepEqual(projA.project.allowedDeviceIds, [sharedDevice]);

    const projBDraft = await createWorkspaceProject(op1Res.user, {
      name: 'Store Beta',
      environment: 'live',
      telebirrNumber: '0922999888',
      telebirrAccountName: 'Beta PLC',
      allowedDeviceIds: [sharedDevice],
    });
    assert.equal(projBDraft.project.status, 'pending_approval');

    // Invalid/short lookups return empty without throwing
    assert.deepEqual(findWorkspaceProjectsByDeviceId('short'), []);
    assert.deepEqual(findWorkspaceProjectsByDeviceId('Pixel 7'), []);

    // Lookup returns both active and pending projects so API can return 403 vs 401
    const matchedAll = findWorkspaceProjectsByDeviceId(sharedDevice);
    assert.deepEqual(
      matchedAll.map((p) => p.id).sort(),
      [projA.project.id, projBDraft.project.id].sort()
    );

    // RBAC: unrelated operator cannot modify another operator's project device IDs
    assert.throws(
      () =>
        updateProjectAllowedDeviceIds(op2Res.user, projBDraft.project.id, [
          'bg-dev-hijack-99',
        ]),
      /FORBIDDEN:/
    );

    // Owner and Master can update device IDs
    const ownerUpdated = updateProjectAllowedDeviceIds(
      op1Res.user,
      projBDraft.project.id,
      [sharedDevice, 'bg-dev-op1-extra']
    );
    assert.deepEqual(ownerUpdated.allowedDeviceIds, [sharedDevice, 'bg-dev-op1-extra']);

    const masterUpdated = updateProjectAllowedDeviceIds(
      masterUser,
      projBDraft.project.id,
      [sharedDevice]
    );
    assert.deepEqual(masterUpdated.allowedDeviceIds, [sharedDevice]);

    // Rejected projects cannot be modified
    const rejDraft = await createWorkspaceProject(op1Res.user, {
      name: 'Rejected Shop',
      environment: 'test',
      telebirrNumber: '0933445566',
      telebirrAccountName: 'Rejected PLC',
    });
    rejectWorkspaceProject(masterUser, rejDraft.project.id, 'Incomplete');
    assert.throws(
      () => updateProjectAllowedDeviceIds(masterUser, rejDraft.project.id, [sharedDevice]),
      /Rejected projects cannot be modified/
    );

    // Persistence across store cache reload
    resetWorkspaceStoreCacheForTests();
    const reloaded = loadWorkspaceState();
    assert.deepEqual(
      reloaded.projects.find((p) => p.id === projBDraft.project.id)?.allowedDeviceIds,
      [sharedDevice]
    );

    // Approve projB and verify cross-project match when extraAllowedProjectIds is supplied
    const projB = await approveWorkspaceProject(masterUser, projBDraft.project.id);
    const nowIso = new Date().toISOString();

    const txB1 = createWorkspacePayment(op1Res.user, {
      projectId: projB.updated.id,
      amount: 75,
      customerName: 'Liya Girma',
    });
    syncPublicCheckoutSubmission(txB1.txRef, 'DEVREF1111', nowIso);

    // Without extraAllowedProjectIds, projA cannot match projB's different-number tx
    const scopedOnly = await confirmExternalSms({
      authProject: projA.project,
      smsText:
        'Dear Customer, You have received ETB 75.00 from Liya Girma on 17/12/2026 09:00:00. Your transaction number is DEVREF1111.',
      deviceId: sharedDevice,
    });
    assert.equal(scopedOnly.match.matchStatus, 'ref_not_found');

    // With extraAllowedProjectIds (bound via shared device ID), projB's tx matches
    const multiMatch = await confirmExternalSms({
      authProject: projA.project,
      extraAllowedProjectIds: [projB.updated.id],
      smsText:
        'Dear Customer, You have received ETB 75.00 from Liya Girma on 17/12/2026 09:00:00. Your transaction number is DEVREF1111.',
      deviceId: sharedDevice,
    });
    assert.equal(multiMatch.match.matchStatus, 'matched');
    assert.equal(multiMatch.updatedTransaction?.status, 'paid');

    // Out-of-order reconciliation across shared device ID queue
    const txB2 = createWorkspacePayment(op1Res.user, {
      projectId: projB.updated.id,
      amount: 200,
      customerName: 'Nahom Alemu',
    });
    const earlySms =
      'Dear Customer, You have received ETB 200.00 from Nahom Alemu on 17/12/2026 09:15:00. Your transaction number is DEVEARLY22.';
    const store = getMemoryStore();
    store.incomingSms.set(projA.project.androidPairingCode, [
      {
        id: 'rcpt_dev_early_1',
        pairingCode: projA.project.androidPairingCode,
        smsText: earlySms,
        senderAddress: 'telebirr',
        deviceId: sharedDevice,
        receivedAt: nowIso,
        processed: false,
        matchStatus: 'ref_not_found',
        parsedRefNumber: 'DEVEARLY22',
      },
    ]);
    persistIncomingSmsQueue();

    syncPublicCheckoutSubmission(txB2.txRef, 'DEVEARLY22', nowIso);
    const reconciled = await reconcilePendingIncomingSmsForTx(txB2.txRef);
    assert.equal(reconciled.matched, true);
    assert.equal(
      loadWorkspaceState().transactions.find((t) => t.txRef === txB2.txRef)?.status,
      'paid'
    );

    // Paused project stays discoverable by device ID so route returns 403
    toggleWorkspaceProjectStatus(masterUser, projB.updated.id, 'paused');
    assert.ok(
      findWorkspaceProjectsByDeviceId(sharedDevice).some(
        (p) => p.id === projB.updated.id && p.status === 'paused'
      )
    );

    // Clearing device IDs removes association
    updateProjectAllowedDeviceIds(masterUser, projB.updated.id, []);
    assert.equal(
      findWorkspaceProjectsByDeviceId(sharedDevice).some((p) => p.id === projB.updated.id),
      false
    );
  } finally {
    if (prevMasterPw === undefined) delete process.env.MASTER_ADMIN_PASSWORD;
    else process.env.MASTER_ADMIN_PASSWORD = prevMasterPw;
    resetWorkspaceState();
    resetWorkspaceStoreCacheForTests();
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.BIRRGATE_DATA_DIR;
    resetAuthStoreCacheForTests();
  }
});

test('security hardening: URL/IP validation, Host header validation, DB code 13297, scoping, and login rate limiting', async () => {
  const dir = setupIsolatedDataDir();
  const prevAppUrl = process.env.APP_URL;
  const prevMasterPw = process.env.MASTER_ADMIN_PASSWORD;
  process.env.MASTER_ADMIN_PASSWORD = 'SecurityHardeningTest!99';
  process.env.APP_URL = 'https://birrgate.nexgrid.lol';
  try {
    resetAuthStoreCacheForTests();
    resetWorkspaceStoreCacheForTests();
    resetWorkspaceState();
    resetLoginRateLimitsForTests();

    // MongoDB code 13297 (DatabaseDifferCase) friendly error classification
    assert.match(
      classifyMongoOperationError(
        'initialization',
        Object.assign(new Error('db already exists with different case'), {
          code: 13297,
          codeName: 'DatabaseDifferCase',
        })
      ),
      /case|13297|MONGODB_DB_NAME/i
    );

    // Expanded public URL & IP checks
    assert.equal(isSafePublicHttpUrl('http://printer.local/hook'), false);
    assert.equal(isSafePublicHttpUrl('http://api.internal/hook'), false);
    assert.equal(isSafePublicHttpUrl('http://redis/hook'), false);
    assert.equal(isSafePublicHttpUrl('http://0.0.0.0/hook'), false);
    assert.equal(isSafePublicHttpUrl('http://0.1.2.3/hook'), false);
    assert.equal(isSafePublicHttpUrl('http://192.0.2.1/hook'), false);
    assert.equal(isSafePublicHttpUrl('http://198.18.0.1/hook'), false);
    assert.equal(isSafePublicHttpUrl('http://224.0.0.1/hook'), false);
    assert.equal(isSafePublicIpAddress('8.8.8.8'), true);
    assert.equal(isSafePublicIpAddress('127.0.0.1'), false);
    assert.equal(isSafePublicIpAddress('::ffff:127.0.0.1'), false);
    assert.equal(isSafePublicIpAddress('fe80::1'), false);
    assert.equal(isSafePublicIpAddress('fc00::1'), false);
    assert.equal(isSafePublicIpAddress('not-an-ip'), false);

    // Host header injection rejection
    for (const badHost of [
      'evil.com/phish',
      'evil.com@birrgate.nexgrid.lol',
      'evil.com:99999',
      'evil.com space',
    ]) {
      const injected = new Headers({
        host: 'localhost:3000',
        'x-forwarded-host': badHost,
        'x-forwarded-proto': 'https',
      });
      assert.equal(
        getPublicRequestOrigin(injected, 'http://localhost:3000'),
        'https://birrgate.nexgrid.lol'
      );
    }

    // Actor-scoped gateway settings & project sanitization
    const masterLogin = authenticateWithCredentials(
      MASTER_USERNAME,
      'SecurityHardeningTest!99'
    );
    assert.equal(masterLogin.ok, true);
    if (!masterLogin.ok) return;
    const masterRecord = verifySessionToken(masterLogin.token)!;
    const masterUser = toPublicUser(masterRecord);

    const op1 = createUserByMaster(masterRecord, {
      name: 'Scope Op One',
      username: 'scope_op_1',
      password: 'OperatorPass!11',
      role: 'operator',
    });
    const op2 = createUserByMaster(masterRecord, {
      name: 'Scope Op Two',
      username: 'scope_op_2',
      password: 'OperatorPass!22',
      role: 'operator',
    });
    assert.equal(op1.ok && op2.ok, true);
    if (!op1.ok || !op2.ok) return;

    assert.ok(getGatewaySettingsForActor(masterUser).defaultWebhookSecret);
    assert.equal(getGatewaySettingsForActor(op1.user).defaultWebhookSecret, undefined);

    const pendingDraft = await createWorkspaceProject(op1.user, {
      name: 'Pending Store',
      environment: 'live',
      telebirrNumber: '0911555666',
      telebirrAccountName: 'Pending PLC',
      allowedDeviceIds: ['bg-dev-scope-001'],
    });
    const pendingForOwner = sanitizeProjectForActor(pendingDraft.project, op1.user);
    assert.equal(pendingForOwner.secretKeyHash, '');
    assert.equal(pendingForOwner.webhookSecret, undefined);
    assert.equal(pendingForOwner.androidPairingCode, '');
    assert.deepEqual(pendingForOwner.allowedDeviceIds, ['bg-dev-scope-001']);

    const pendingForMaster = sanitizeProjectForActor(pendingDraft.project, masterUser);
    assert.equal(pendingForMaster.secretKeyHash, '');
    assert.ok(pendingForMaster.webhookSecret);
    assert.ok(pendingForMaster.androidPairingCode);

    await approveWorkspaceProject(masterUser, pendingDraft.project.id);
    const snapOp1 = getWorkspaceSnapshotForUser(op1.user);
    const snapOp2 = getWorkspaceSnapshotForUser(op2.user);
    const activeForOp1 = snapOp1.projects.find((p) => p.id === pendingDraft.project.id)!;
    const activeForOp2 = snapOp2.projects.find((p) => p.id === pendingDraft.project.id)!;
    assert.equal(activeForOp1.secretKeyHash, '');
    assert.ok(activeForOp1.webhookSecret);
    assert.deepEqual(activeForOp1.allowedDeviceIds, ['bg-dev-scope-001']);
    assert.equal(activeForOp2.secretKeyHash, '');
    assert.equal(activeForOp2.webhookSecret, undefined);
    assert.equal(activeForOp2.allowedDeviceIds, undefined);

    // Receipt ownership check rejects unrelated operator
    const tx = createWorkspacePayment(op1.user, {
      projectId: pendingDraft.project.id,
      amount: 100,
      customerName: 'Test Buyer',
    });
    assert.throws(
      () => ensureWorkspaceReceipt(tx.txRef, op2.user),
      /FORBIDDEN:/
    );

    // Sliding-window login rate limiter
    const ip = '198.51.100.42';
    for (let i = 0; i < 10; i++) {
      assert.equal(checkLoginRateLimit(ip, 'scope_op_1').allowed, true);
      recordLoginFailure(ip, 'scope_op_1');
    }
    const blocked = checkLoginRateLimit(ip, 'scope_op_1');
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 1);
    clearLoginRateLimit(ip, 'scope_op_1');
    assert.equal(checkLoginRateLimit(ip, 'scope_op_1').allowed, true);
  } finally {
    resetLoginRateLimitsForTests();
    if (prevAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prevAppUrl;
    if (prevMasterPw === undefined) delete process.env.MASTER_ADMIN_PASSWORD;
    else process.env.MASTER_ADMIN_PASSWORD = prevMasterPw;
    resetWorkspaceState();
    resetWorkspaceStoreCacheForTests();
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.BIRRGATE_DATA_DIR;
    resetAuthStoreCacheForTests();
  }
});



