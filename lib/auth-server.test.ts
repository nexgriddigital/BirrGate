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
  createUserByMaster,
  deleteUserByMaster,
  isMasterUser,
  listAllUsersForMaster,
  resetAuthStoreCacheForTests,
  resetGatewaySettingsByMaster,
  resetNonMasterUsersByMaster,
  revokeUserTokens,
  updateGatewaySettingsByMaster,
  updateUserByMaster,
  verifySessionToken,
} from './auth-server';
import {
  createWorkspaceProject,
  loadWorkspaceState,
  resetWorkspaceState,
} from './workspace-server';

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

