import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  generateProjectId,
  generateProjectKeys,
  generateTxRef,
  generateWebhookSecret,
  isValidEthiopianPhone,
  sha256Hex,
} from './api-keys';
import {
  ensureUniqueReceiptForTransaction,
  issueVerifiedReceipt,
} from './receipts';
import {
  getMemoryStore,
  isSafePublicHttpUrl,
  signCheckoutToken,
  type IncomingAndroidSms,
} from './server-gateway';
import {
  enqueueKvWrite,
  flushKvKey,
  isDatabasePersistenceEnabled,
  readKvJson,
  seedKvJsonIfAbsent,
} from './db-persistence';
import { getGatewaySettings, MASTER_USERNAME } from './auth-server';
import {
  matchPaymentWithSms,
  normalizeTelebirrRef,
  parseTelebirrSms,
} from './telebirr-parser';
import type {
  AuthUser,
  CheckoutSessionRecord,
  GatewayEnvironment,
  MerchantProject,
  ReceiptRecord,
  SmsConfirmationRecord,
  TransactionRecord,
  TransactionStatus,
  WebhookLogRecord,
} from './types';

export interface WorkspaceState {
  projects: MerchantProject[];
  transactions: TransactionRecord[];
  smsConfirmations: SmsConfirmationRecord[];
  webhookLogs: WebhookLogRecord[];
  receipts: ReceiptRecord[];
  pendingSecretReveals?: Record<string, string>;
}

const WORKSPACE_STATE_KV_KEY = 'workspace_state';
const INCOMING_SMS_KV_KEY = 'incoming_sms';

declare global {
  var __birrgateWorkspaceStore: WorkspaceState | undefined;
  var __birrgateWorkspaceHydratedPromise: Promise<void> | undefined;
}

function getWorkspacePath(): string {
  const baseDir = process.env.BIRRGATE_DATA_DIR
    ? path.resolve(process.env.BIRRGATE_DATA_DIR)
    : path.resolve(process.cwd(), '.data');
  return path.join(baseDir, 'birrgate-workspace.json');
}

function getIncomingSmsPath(): string {
  const baseDir = process.env.BIRRGATE_DATA_DIR
    ? path.resolve(process.env.BIRRGATE_DATA_DIR)
    : path.resolve(process.cwd(), '.data');
  return path.join(baseDir, 'birrgate-incoming-sms.json');
}

function persistWorkspaceToFile(state: WorkspaceState): void {
  const filePath = getWorkspacePath();
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const bakPath = `${filePath}.bak`;
  const payload = JSON.stringify(state, null, 2);
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(tmpPath, payload, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, filePath);
    fs.writeFileSync(bakPath, payload, { encoding: 'utf8', mode: 0o600 });
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
  }
}

function persistWorkspace(state: WorkspaceState): void {
  persistWorkspaceToFile(state);
  if (isDatabasePersistenceEnabled()) {
    void enqueueKvWrite(WORKSPACE_STATE_KV_KEY, state);
  }
}

export function persistIncomingSmsQueue(): void {
  const mem = getMemoryStore();
  const serialized: Record<string, IncomingAndroidSms[]> = {};
  for (const [pairingCode, list] of mem.incomingSms.entries()) {
    serialized[pairingCode] = list;
  }
  const filePath = getIncomingSmsPath();
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(serialized, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // ignore file write errors
  }
  if (isDatabasePersistenceEnabled()) {
    void enqueueKvWrite(INCOMING_SMS_KV_KEY, serialized);
  }
}

function tryReadWorkspaceFile(filePath: string): WorkspaceState | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return null;
    const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
    if (parsed && Array.isArray(parsed.projects)) {
      return {
        projects: parsed.projects,
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        smsConfirmations: Array.isArray(parsed.smsConfirmations)
          ? parsed.smsConfirmations
          : [],
        webhookLogs: Array.isArray(parsed.webhookLogs) ? parsed.webhookLogs : [],
        receipts: Array.isArray(parsed.receipts) ? parsed.receipts : [],
        pendingSecretReveals:
          parsed.pendingSecretReveals &&
          typeof parsed.pendingSecretReveals === 'object'
            ? parsed.pendingSecretReveals
            : {},
      };
    }
  } catch {
    // ignore read error
  }
  return null;
}

function syncWorkspaceToMemoryStore(state: WorkspaceState): void {
  const mem = getMemoryStore();
  for (const tx of state.transactions) {
    if (!mem.transactions.has(tx.txRef)) {
      mem.transactions.set(tx.txRef, tx);
    }
    if (!mem.sessions.has(tx.txRef)) {
      mem.sessions.set(tx.txRef, {
        txRef: tx.txRef,
        ownerId: tx.ownerId,
        projectId: tx.projectId,
        projectName: tx.projectName,
        environment: tx.environment,
        amount: tx.amount,
        currency: 'ETB',
        merchantTelebirrNumber: tx.telebirrPayToNumber,
        merchantTelebirrName: tx.telebirrPayToName,
        description: tx.description,
        telebirrRefNumber: tx.telebirrRefNumber,
        status: tx.status,
        returnUrl: tx.returnUrl,
        createdAt: tx.createdAt,
        updatedAt: tx.updatedAt,
        submittedAt: tx.submittedAt,
        confirmedAt: tx.confirmedAt,
      });
    }
  }
  for (const rcpt of state.receipts) {
    if (!mem.receipts.has(rcpt.txRef)) {
      mem.receipts.set(rcpt.txRef, rcpt);
    }
  }
}

export function loadWorkspaceState(): WorkspaceState {
  if (globalThis.__birrgateWorkspaceStore) {
    return globalThis.__birrgateWorkspaceStore;
  }

  const filePath = getWorkspacePath();
  const fromPrimary = tryReadWorkspaceFile(filePath);
  if (fromPrimary) {
    globalThis.__birrgateWorkspaceStore = fromPrimary;
    syncWorkspaceToMemoryStore(fromPrimary);
    return fromPrimary;
  }

  const fromBackup = tryReadWorkspaceFile(`${filePath}.bak`);
  if (fromBackup) {
    globalThis.__birrgateWorkspaceStore = fromBackup;
    syncWorkspaceToMemoryStore(fromBackup);
    persistWorkspace(fromBackup);
    return fromBackup;
  }

  const initial: WorkspaceState = {
    projects: [],
    transactions: [],
    smsConfirmations: [],
    webhookLogs: [],
    receipts: [],
    pendingSecretReveals: {},
  };
  globalThis.__birrgateWorkspaceStore = initial;
  persistWorkspace(initial);
  return initial;
}

function normalizeWorkspacePayload(
  parsed: Partial<WorkspaceState> | null | undefined
): WorkspaceState | null {
  if (!parsed || !Array.isArray(parsed.projects)) return null;
  return {
    projects: parsed.projects,
    transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
    smsConfirmations: Array.isArray(parsed.smsConfirmations)
      ? parsed.smsConfirmations
      : [],
    webhookLogs: Array.isArray(parsed.webhookLogs) ? parsed.webhookLogs : [],
    receipts: Array.isArray(parsed.receipts) ? parsed.receipts : [],
    pendingSecretReveals:
      parsed.pendingSecretReveals &&
      typeof parsed.pendingSecretReveals === 'object'
        ? parsed.pendingSecretReveals
        : {},
  };
}

function hydrateIncomingSmsFromObject(
  obj: Record<string, IncomingAndroidSms[]> | null | undefined
): void {
  if (!obj || typeof obj !== 'object') return;
  const mem = getMemoryStore();
  for (const [pairingCode, list] of Object.entries(obj)) {
    if (Array.isArray(list) && !mem.incomingSms.has(pairingCode)) {
      mem.incomingSms.set(pairingCode, list);
    }
  }
}

export async function ensureWorkspaceStoreReady(): Promise<void> {
  if (!isDatabasePersistenceEnabled()) {
    loadWorkspaceState();
    try {
      const smsPath = getIncomingSmsPath();
      if (fs.existsSync(smsPath)) {
        const raw = fs.readFileSync(smsPath, 'utf8');
        if (raw.trim()) {
          hydrateIncomingSmsFromObject(
            JSON.parse(raw) as Record<string, IncomingAndroidSms[]>
          );
        }
      }
    } catch {
      // ignore local incoming sms read error
    }
    return;
  }

  if (!globalThis.__birrgateWorkspaceHydratedPromise) {
    globalThis.__birrgateWorkspaceHydratedPromise = (async () => {
      const existingDb = await readKvJson<Partial<WorkspaceState>>(
        WORKSPACE_STATE_KV_KEY
      );
      const normalizedDb = normalizeWorkspacePayload(existingDb);
      if (normalizedDb) {
        globalThis.__birrgateWorkspaceStore = normalizedDb;
        syncWorkspaceToMemoryStore(normalizedDb);
        persistWorkspaceToFile(normalizedDb);
      } else {
        const filePath = getWorkspacePath();
        const seedCandidate: WorkspaceState =
          tryReadWorkspaceFile(filePath) ||
          tryReadWorkspaceFile(`${filePath}.bak`) || {
            projects: [],
            transactions: [],
            smsConfirmations: [],
            webhookLogs: [],
            receipts: [],
            pendingSecretReveals: {},
          };
        const seeded = await seedKvJsonIfAbsent<WorkspaceState>(
          WORKSPACE_STATE_KV_KEY,
          seedCandidate
        );
        const normalized = normalizeWorkspacePayload(seeded) ?? seedCandidate;
        globalThis.__birrgateWorkspaceStore = normalized;
        syncWorkspaceToMemoryStore(normalized);
        persistWorkspaceToFile(normalized);
      }

      const incomingObj = await readKvJson<Record<string, IncomingAndroidSms[]>>(
        INCOMING_SMS_KV_KEY
      );
      hydrateIncomingSmsFromObject(incomingObj);
    })().catch((err) => {
      globalThis.__birrgateWorkspaceHydratedPromise = undefined;
      console.error(
        '[BirrGate DB] Failed hydrating workspace store:',
        err instanceof Error ? err.message : err
      );
    });
  }

  await globalThis.__birrgateWorkspaceHydratedPromise;
}

export async function flushWorkspacePersistence(): Promise<void> {
  await Promise.all([
    flushKvKey(WORKSPACE_STATE_KV_KEY),
    flushKvKey(INCOMING_SMS_KV_KEY),
  ]);
}

export function resetWorkspaceStoreCacheForTests(): void {
  globalThis.__birrgateWorkspaceStore = undefined;
  globalThis.__birrgateWorkspaceHydratedPromise = undefined;
}

function buildSignedWebhookBody(
  tx: TransactionRecord,
  event: 'charge.success' | 'charge.mismatch',
  receiptNumber?: string
): string {
  const [firstName, ...restName] = (tx.customerName || 'Customer').split(/\s+/);
  return JSON.stringify({
    event,
    first_name: firstName || 'Customer',
    last_name: restName.join(' ') || '',
    email: tx.customerEmail || null,
    currency: 'ETB',
    amount: tx.amount,
    paid_amount: tx.parsedSmsAmount ?? tx.amount,
    charge: 0,
    mode: tx.environment,
    method: 'telebirr',
    type: 'API',
    status: event === 'charge.success' ? 'success' : 'failed',
    reference: tx.telebirrRefNumber || null,
    telebirr_ref: tx.telebirrRefNumber || null,
    tx_ref: tx.txRef,
    project_id: tx.projectId,
    receipt_number: receiptNumber || null,
    customization: {
      description: tx.description || null,
    },
    created_at: tx.createdAt,
    updated_at: tx.updatedAt,
  });
}

async function deliverSignedWebhook(params: {
  logId: string;
  txRef: string;
  event: 'charge.success' | 'charge.mismatch';
  targetUrl: string;
  secret: string;
  payloadJson: string;
}): Promise<void> {
  if (process.env.BIRRGATE_DATA_DIR) {
    return;
  }
  if (!isSafePublicHttpUrl(params.targetUrl)) {
    return;
  }

  let httpStatus = 0;
  try {
    const signature = params.secret
      ? crypto
          .createHmac('sha256', params.secret)
          .update(params.payloadJson)
          .digest('hex')
      : '';
    const res = await fetch(params.targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(signature
          ? {
              'Chapa-Signature': signature,
              'x-chapa-signature': signature,
              'X-BirrGate-Signature': signature,
            }
          : {}),
        'X-BirrGate-Event': params.event,
      },
      body: params.payloadJson,
      signal: AbortSignal.timeout(4000),
    });
    httpStatus = res.status;
  } catch {
    httpStatus = 0;
  }

  const state = loadWorkspaceState();
  const nextStatus = httpStatus >= 200 && httpStatus < 300 ? 'delivered' : 'failed';
  state.webhookLogs = state.webhookLogs.map((log) =>
    log.id === params.logId ? { ...log, httpStatus } : log
  );
  state.transactions = state.transactions.map((t) =>
    t.txRef === params.txRef ? { ...t, webhookStatus: nextStatus } : t
  );
  persistWorkspace(state);
}

export function syncExternalSmsUpdate(txRef: string): void {
  const state = loadWorkspaceState();
  const mem = getMemoryStore();
  let changed = false;
  let updatedTxForWebhook: TransactionRecord | null = null;

  const nextTransactions = state.transactions.map((tx) => {
    if (tx.txRef !== txRef) return tx;
    const memSession = mem.sessions.get(tx.txRef);
    const memTx = mem.transactions.get(tx.txRef);
    const nextStatus = memTx?.status || memSession?.status || tx.status;
    const nextRef =
      memTx?.telebirrRefNumber ||
      memSession?.telebirrRefNumber ||
      tx.telebirrRefNumber;
    const nextParsedAmount = memTx?.parsedSmsAmount ?? tx.parsedSmsAmount;
    const nextConfirmed =
      memTx?.confirmedAt || memSession?.confirmedAt || tx.confirmedAt;
    const nextUpdated =
      memTx?.updatedAt || memSession?.updatedAt || tx.updatedAt;

    if (
      nextStatus !== tx.status ||
      nextRef !== tx.telebirrRefNumber ||
      nextParsedAmount !== tx.parsedSmsAmount ||
      nextConfirmed !== tx.confirmedAt
    ) {
      changed = true;
      const merged: TransactionRecord = {
        ...tx,
        status: nextStatus,
        telebirrRefNumber: nextRef,
        parsedSmsAmount: nextParsedAmount,
        confirmedAt: nextConfirmed,
        updatedAt: nextUpdated,
      };
      if (nextStatus === 'paid' || nextStatus === 'amount_mismatch') {
        updatedTxForWebhook = merged;
      }
      return merged;
    }
    return tx;
  });

  if (changed) {
    state.transactions = nextTransactions;
  }

  const memReceipt = mem.receipts.get(txRef);
  if (memReceipt && !state.receipts.some((r) => r.txRef === txRef)) {
    state.receipts = [memReceipt, ...state.receipts];
    changed = true;
  }

  if (updatedTxForWebhook) {
    const txSnapshot: TransactionRecord = updatedTxForWebhook;
    const project = state.projects.find((p) => p.id === txSnapshot.projectId);
    const settings = getGatewaySettings();
    const targetUrl =
      txSnapshot.webhookTargetUrl || project?.webhookUrl || settings.defaultWebhookUrl;
    if (
      targetUrl &&
      !state.webhookLogs.some(
        (l) => l.txRef === txSnapshot.txRef && l.event === (txSnapshot.status === 'paid' ? 'charge.success' : 'charge.mismatch')
      )
    ) {
      const event =
        txSnapshot.status === 'paid' ? 'charge.success' : 'charge.mismatch';
      const payloadJson = buildSignedWebhookBody(
        txSnapshot,
        event,
        memReceipt?.receiptNumber
      );
      const logId = `wh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const webhookLog: WebhookLogRecord = {
        id: logId,
        ownerId: txSnapshot.ownerId,
        projectId: txSnapshot.projectId,
        txRef: txSnapshot.txRef,
        event,
        targetUrl,
        httpStatus: 200,
        payloadSummary: payloadJson.slice(0, 500),
        createdAt: new Date().toISOString(),
      };
      state.webhookLogs = [webhookLog, ...state.webhookLogs];
      changed = true;
      void deliverSignedWebhook({
        logId,
        txRef: txSnapshot.txRef,
        event,
        targetUrl,
        secret: project?.webhookSecret || settings.defaultWebhookSecret || '',
        payloadJson,
      });
    }
  }

  if (changed) {
    persistWorkspace(state);
  }
}

export function getWorkspaceSnapshotForUser(_user: AuthUser): WorkspaceState {
  const state = loadWorkspaceState();
  const mem = getMemoryStore();

  let changed = false;
  const patchedProjects = state.projects.map((p) => {
    if (!p.webhookSecret) {
      changed = true;
      return { ...p, webhookSecret: generateWebhookSecret() };
    }
    return p;
  });
  if (changed) {
    state.projects = patchedProjects;
  }

  const mergedTransactions = state.transactions.map((tx) => {
    const memSession = mem.sessions.get(tx.txRef);
    const memTx = mem.transactions.get(tx.txRef);
    const nextStatus =
      memSession &&
      tx.status === 'awaiting_payment' &&
      memSession.status !== 'awaiting_payment'
        ? memSession.status
        : memTx && memTx.status !== tx.status
          ? memTx.status
          : tx.status;
    const nextRef =
      memSession?.telebirrRefNumber ||
      memTx?.telebirrRefNumber ||
      tx.telebirrRefNumber;
    const nextParsedAmount = memTx?.parsedSmsAmount ?? tx.parsedSmsAmount;
    const nextSubmitted = memSession?.submittedAt || tx.submittedAt;
    const nextConfirmed = memSession?.confirmedAt || memTx?.confirmedAt || tx.confirmedAt;
    const nextUpdated = memSession?.updatedAt || memTx?.updatedAt || tx.updatedAt;

    if (
      nextStatus !== tx.status ||
      nextRef !== tx.telebirrRefNumber ||
      nextParsedAmount !== tx.parsedSmsAmount ||
      nextSubmitted !== tx.submittedAt ||
      nextConfirmed !== tx.confirmedAt
    ) {
      changed = true;
      return {
        ...tx,
        status: nextStatus,
        telebirrRefNumber: nextRef,
        parsedSmsAmount: nextParsedAmount,
        submittedAt: nextSubmitted,
        confirmedAt: nextConfirmed,
        updatedAt: nextUpdated,
      };
    }
    return tx;
  });

  for (const tx of mergedTransactions) {
    const memReceipt = mem.receipts.get(tx.txRef);
    if (memReceipt && !state.receipts.some((r) => r.txRef === tx.txRef)) {
      state.receipts = [memReceipt, ...state.receipts];
      changed = true;
    }
  }

  if (changed) {
    state.transactions = mergedTransactions;
    persistWorkspace(state);
  }

  const pendingReveals = state.pendingSecretReveals || {};
  const projectsForClient = state.projects.map((p) => {
    const canClaimSecret =
      p.status === 'active' &&
      Boolean(pendingReveals[p.id]) &&
      (p.ownerId === _user.id || _user.role === 'master');
    return {
      ...p,
      secretRevealAvailable: canClaimSecret,
    };
  });

  return {
    projects: projectsForClient,
    transactions: state.transactions,
    smsConfirmations: state.smsConfirmations,
    webhookLogs: state.webhookLogs,
    receipts: state.receipts,
  };
}

export async function createWorkspaceProject(
  actor: AuthUser,
  input: {
    name: string;
    environment: GatewayEnvironment;
    telebirrNumber: string;
    telebirrAccountName: string;
    webhookUrl?: string;
    returnUrl?: string;
  }
): Promise<{
  project: MerchantProject;
  rawSecretKey: string | null;
  requiresMasterApproval: boolean;
}> {
  const name = input.name.trim().slice(0, 80);
  const cleanPhone = input.telebirrNumber.replace(/[\s-]/g, '').slice(0, 16);
  const accountName = input.telebirrAccountName.trim().slice(0, 100);
  const cleanWebhook = (input.webhookUrl || '').trim().slice(0, 300);
  const cleanReturn = (input.returnUrl || '').trim().slice(0, 300);

  if (name.length < 2) {
    throw new Error('Project name must be at least 2 characters.');
  }
  if (!isValidEthiopianPhone(cleanPhone)) {
    throw new Error('Valid Ethiopian Telebirr phone number is required.');
  }
  if (accountName.length < 2) {
    throw new Error('Telebirr receiver account name is required.');
  }
  if (cleanWebhook && !isSafePublicHttpUrl(cleanWebhook)) {
    throw new Error('Webhook URL must be a valid public http/https URL.');
  }
  if (cleanReturn && !isSafePublicHttpUrl(cleanReturn)) {
    throw new Error('Return URL must be a valid public http/https URL.');
  }

  const isMasterCreator =
    actor.role === 'master' && actor.username === MASTER_USERNAME;

  const { id, slug } = generateProjectId(name);
  const bundle = await generateProjectKeys(
    input.environment === 'live' ? 'live' : 'test'
  );
  const nowIso = new Date().toISOString();

  const project: MerchantProject = {
    id,
    ownerId: actor.id,
    name,
    slug,
    environment: input.environment === 'live' ? 'live' : 'test',
    telebirrNumber: cleanPhone,
    telebirrAccountName: accountName,
    webhookUrl: cleanWebhook || undefined,
    webhookSecret: bundle.webhookSecret,
    returnUrl: cleanReturn || undefined,
    publicKey: bundle.publicKey,
    secretKeyPrefix: bundle.secretKeyPrefix,
    secretKeyHash: bundle.secretKeyHash,
    androidPairingCode: bundle.androidPairingCode,
    status: isMasterCreator ? 'active' : 'pending_approval',
    createdByName: actor.name,
    createdByUsername: actor.username,
    approvedBy: isMasterCreator ? actor.username : undefined,
    approvedAt: isMasterCreator ? nowIso : undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const state = loadWorkspaceState();
  state.projects = [project, ...state.projects];
  persistWorkspace(state);

  return {
    project,
    rawSecretKey: isMasterCreator ? bundle.secretKey : null,
    requiresMasterApproval: !isMasterCreator,
  };
}

export async function approveWorkspaceProject(
  actor: AuthUser,
  projectId: string
): Promise<{ updated: MerchantProject; rawSecretKey: string }> {
  if (actor.role !== 'master' || actor.username !== MASTER_USERNAME) {
    throw new Error('Only the Master User (Amanueal_G) can approve projects.');
  }

  const state = loadWorkspaceState();
  const target = state.projects.find((p) => p.id === projectId);
  if (!target) {
    throw new Error('Project not found.');
  }

  const bundle = await generateProjectKeys(target.environment);
  const nowIso = new Date().toISOString();
  const updated: MerchantProject = {
    ...target,
    publicKey: bundle.publicKey,
    secretKeyPrefix: bundle.secretKeyPrefix,
    secretKeyHash: bundle.secretKeyHash,
    androidPairingCode: bundle.androidPairingCode,
    webhookSecret: target.webhookSecret || bundle.webhookSecret,
    status: 'active',
    approvedBy: actor.username,
    approvedAt: nowIso,
    rejectionReason: undefined,
    updatedAt: nowIso,
  };

  state.projects = state.projects.map((p) => (p.id === projectId ? updated : p));
  if (target.ownerId !== actor.id) {
    state.pendingSecretReveals = {
      ...(state.pendingSecretReveals || {}),
      [projectId]: bundle.secretKey,
    };
  }
  persistWorkspace(state);
  return {
    updated: {
      ...updated,
      secretRevealAvailable: target.ownerId !== actor.id,
    },
    rawSecretKey: bundle.secretKey,
  };
}

export function claimWorkspaceProjectSecret(
  actor: AuthUser,
  projectId: string
): { secretKey: string } {
  const state = loadWorkspaceState();
  const target = state.projects.find((p) => p.id === projectId);
  if (!target) {
    throw new Error('Project not found.');
  }
  if (target.status !== 'active') {
    throw new Error(
      'Project must be approved by the Master User (Amanueal_G) before revealing the secret key.'
    );
  }
  const isMasterActor =
    actor.role === 'master' && actor.username === MASTER_USERNAME;
  if (!isMasterActor && target.ownerId !== actor.id) {
    throw new Error(
      'Only the project creator or Master User (Amanueal_G) can reveal this secret key.'
    );
  }
  const pending = state.pendingSecretReveals?.[projectId];
  if (!pending) {
    throw new Error(
      'One-time secret key has already been revealed. Ask the Master User (Amanueal_G) to rotate keys if you need a new one.'
    );
  }

  const nextReveals = { ...(state.pendingSecretReveals || {}) };
  delete nextReveals[projectId];
  state.pendingSecretReveals = nextReveals;
  persistWorkspace(state);

  return { secretKey: pending };
}

export function rejectWorkspaceProject(
  actor: AuthUser,
  projectId: string,
  reason?: string
): MerchantProject {
  if (actor.role !== 'master' || actor.username !== MASTER_USERNAME) {
    throw new Error('Only the Master User (Amanueal_G) can reject projects.');
  }

  const state = loadWorkspaceState();
  const target = state.projects.find((p) => p.id === projectId);
  if (!target) {
    throw new Error('Project not found.');
  }

  const nowIso = new Date().toISOString();
  const updated: MerchantProject = {
    ...target,
    status: 'rejected',
    rejectionReason: (reason || '').trim().slice(0, 200) || 'Rejected by Master Administrator.',
    updatedAt: nowIso,
  };

  state.projects = state.projects.map((p) => (p.id === projectId ? updated : p));
  persistWorkspace(state);
  return updated;
}

export async function rotateWorkspaceProjectKeys(
  actor: AuthUser,
  projectId: string
): Promise<{ updated: MerchantProject; rawSecretKey: string }> {
  if (actor.role !== 'master' || actor.username !== MASTER_USERNAME) {
    throw new Error('Only the Master User (Amanueal_G) can rotate project API keys.');
  }

  const state = loadWorkspaceState();
  const target = state.projects.find((p) => p.id === projectId);
  if (!target) {
    throw new Error('Project not found.');
  }
  if (target.status === 'pending_approval' || target.status === 'rejected') {
    throw new Error('Project must be approved by the Master User (Amanueal_G) before rotating keys.');
  }

  const bundle = await generateProjectKeys(target.environment);
  const updated: MerchantProject = {
    ...target,
    publicKey: bundle.publicKey,
    secretKeyPrefix: bundle.secretKeyPrefix,
    secretKeyHash: bundle.secretKeyHash,
    androidPairingCode: bundle.androidPairingCode,
    webhookSecret: target.webhookSecret || bundle.webhookSecret,
    updatedAt: new Date().toISOString(),
  };

  state.projects = state.projects.map((p) => (p.id === projectId ? updated : p));
  if (state.pendingSecretReveals?.[projectId]) {
    const nextReveals = { ...state.pendingSecretReveals };
    delete nextReveals[projectId];
    state.pendingSecretReveals = nextReveals;
  }
  persistWorkspace(state);
  return { updated, rawSecretKey: bundle.secretKey };
}

export function updateWorkspaceProjectWebhook(
  actor: AuthUser,
  projectId: string,
  input: { webhookUrl?: string; regenerateSecret?: boolean }
): MerchantProject {
  const state = loadWorkspaceState();
  const target = state.projects.find((p) => p.id === projectId);
  if (!target) {
    throw new Error('Project not found.');
  }
  if (target.status === 'pending_approval' || target.status === 'rejected') {
    throw new Error('Project must be approved by the Master User (Amanueal_G) before configuring webhooks.');
  }
  const isMasterActor =
    actor.role === 'master' && actor.username === MASTER_USERNAME;
  if (!isMasterActor && target.ownerId !== actor.id) {
    throw new Error(
      'Only the project owner or Master User (Amanueal_G) can configure project webhooks.'
    );
  }

  let nextWebhookUrl = target.webhookUrl;
  if (typeof input.webhookUrl === 'string') {
    const clean = input.webhookUrl.trim().slice(0, 300);
    if (clean && !isSafePublicHttpUrl(clean)) {
      throw new Error('Webhook URL must be a valid public http/https URL.');
    }
    nextWebhookUrl = clean || undefined;
  }

  const nextWebhookSecret =
    input.regenerateSecret || !target.webhookSecret
      ? generateWebhookSecret()
      : target.webhookSecret;

  const updated: MerchantProject = {
    ...target,
    webhookUrl: nextWebhookUrl,
    webhookSecret: nextWebhookSecret,
    updatedAt: new Date().toISOString(),
  };

  state.projects = state.projects.map((p) => (p.id === projectId ? updated : p));
  persistWorkspace(state);
  return updated;
}

export async function findWorkspaceProjectBySecretKey(
  secretKey: string
): Promise<MerchantProject | null> {
  const hash = await sha256Hex(secretKey.trim());
  const state = loadWorkspaceState();
  return state.projects.find((p) => p.secretKeyHash === hash) ?? null;
}

export function registerApiInitializedTransaction(
  tx: TransactionRecord,
  session: CheckoutSessionRecord
): void {
  const mem = getMemoryStore();
  mem.sessions.set(tx.txRef, session);
  mem.transactions.set(tx.txRef, tx);

  const state = loadWorkspaceState();
  if (!state.transactions.some((t) => t.txRef === tx.txRef)) {
    state.transactions = [tx, ...state.transactions];
    persistWorkspace(state);
  }
}

export function toggleWorkspaceProjectStatus(
  actor: AuthUser,
  projectId: string,
  status: 'active' | 'paused'
): MerchantProject {
  if (actor.role !== 'master' || actor.username !== MASTER_USERNAME) {
    throw new Error('Only the Master User (Amanueal_G) can pause or activate projects.');
  }

  const state = loadWorkspaceState();
  const target = state.projects.find((p) => p.id === projectId);
  if (!target) {
    throw new Error('Project not found.');
  }
  if (target.status === 'pending_approval' || target.status === 'rejected') {
    throw new Error('Project requires Master User (Amanueal_G) approval before activation.');
  }
  const updated: MerchantProject = {
    ...target,
    status,
    updatedAt: new Date().toISOString(),
  };
  state.projects = state.projects.map((p) => (p.id === projectId ? updated : p));
  persistWorkspace(state);
  return updated;
}

export function deleteWorkspaceProject(actor: AuthUser, projectId: string): void {
  const state = loadWorkspaceState();
  const target = state.projects.find((p) => p.id === projectId);
  if (!target) {
    throw new Error('Project not found.');
  }
  const isMasterActor =
    actor.role === 'master' && actor.username === MASTER_USERNAME;
  const canWithdrawOwnUnapproved =
    target.ownerId === actor.id &&
    (target.status === 'pending_approval' || target.status === 'rejected');

  if (!isMasterActor && !canWithdrawOwnUnapproved) {
    throw new Error(
      'Master User (Amanueal_G) permission is required to delete approved projects.'
    );
  }

  state.projects = state.projects.filter((p) => p.id !== projectId);
  if (state.pendingSecretReveals?.[projectId]) {
    const nextReveals = { ...state.pendingSecretReveals };
    delete nextReveals[projectId];
    state.pendingSecretReveals = nextReveals;
  }
  persistWorkspace(state);
}

export function createWorkspacePayment(
  actor: AuthUser,
  input: {
    projectId: string;
    amount: number;
    customerName: string;
    customerEmail?: string;
    description?: string;
    returnUrl?: string;
  }
): TransactionRecord {
  const state = loadWorkspaceState();
  const project = state.projects.find((p) => p.id === input.projectId);
  if (!project) {
    throw new Error('Selected project not found.');
  }
  if (project.status === 'pending_approval') {
    throw new Error('This project is awaiting Master User (Amanueal_G) approval.');
  }
  if (project.status !== 'active') {
    throw new Error('Selected project must be active before creating payment links.');
  }

  const amount = Math.round(Number(input.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    throw new Error('Amount must be a positive number up to 10,000,000 ETB.');
  }
  const customerName = input.customerName.trim().slice(0, 100);
  if (!customerName) {
    throw new Error('Customer name is required.');
  }

  const txRef = generateTxRef(project.slug);
  const nowIso = new Date().toISOString();
  const cleanEmail = (input.customerEmail || '').trim().slice(0, 120) || undefined;
  const cleanDesc = (input.description || '').trim().slice(0, 200) || undefined;
  const rawReturn = (input.returnUrl || project.returnUrl || '').trim().slice(0, 300);
  const cleanReturn =
    rawReturn && isSafePublicHttpUrl(rawReturn) ? rawReturn : undefined;

  const session: CheckoutSessionRecord = {
    txRef,
    ownerId: actor.id,
    projectId: project.id,
    projectName: project.name,
    environment: project.environment,
    amount,
    currency: 'ETB',
    merchantTelebirrNumber: project.telebirrNumber,
    merchantTelebirrName: project.telebirrAccountName,
    description: cleanDesc,
    status: 'awaiting_payment',
    returnUrl: cleanReturn,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const checkoutToken = signCheckoutToken(session);
  const created: TransactionRecord = {
    txRef,
    ownerId: actor.id,
    projectId: project.id,
    projectName: project.name,
    environment: project.environment,
    amount,
    currency: 'ETB',
    telebirrPayToNumber: project.telebirrNumber,
    telebirrPayToName: project.telebirrAccountName,
    customerName,
    customerEmail: cleanEmail,
    description: cleanDesc,
    status: 'awaiting_payment',
    webhookStatus: 'none',
    returnUrl: cleanReturn,
    checkoutToken,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const mem = getMemoryStore();
  mem.sessions.set(txRef, session);
  mem.transactions.set(txRef, created);

  state.transactions = [created, ...state.transactions];
  persistWorkspace(state);
  return created;
}

export function confirmWorkspaceSms(
  actor: AuthUser,
  input: {
    projectId: string;
    smsText: string;
    deviceId?: string;
    verificationSource?: 'android_sms' | 'sandbox_simulator' | 'api_sms';
  }
): {
  confirmation: SmsConfirmationRecord;
  updatedTransaction?: TransactionRecord;
  webhookLog?: WebhookLogRecord;
  receipt?: ReceiptRecord;
  matchReason: string;
} {
  const state = loadWorkspaceState();
  const requestedProject = state.projects.find((p) => p.id === input.projectId);
  const parsed = parseTelebirrSms(input.smsText);

  let project = requestedProject;

  // If the parsed SMS has a reference number, check if a pending transaction in any active project matches it
  if (parsed.ok && parsed.referenceNumber) {
    const normRef = normalizeTelebirrRef(parsed.referenceNumber);
    const matchingTx = state.transactions.find(
      (t) =>
        t.telebirrRefNumber &&
        normalizeTelebirrRef(t.telebirrRefNumber) === normRef &&
        ['submitted_for_confirmation', 'awaiting_payment', 'amount_mismatch'].includes(t.status)
    );
    if (matchingTx) {
      const txProject = state.projects.find((p) => p.id === matchingTx.projectId && p.status === 'active');
      if (txProject) {
        project = txProject;
      }
    }
  }

  if (!project) {
    project = state.projects.find((p) => p.status === 'active') || requestedProject;
  }
  if (!project) {
    throw new Error('Target project not found.');
  }
  if (project.status !== 'active') {
    throw new Error('Target project must be approved and active before confirming SMS.');
  }

  const mem = getMemoryStore();
  const projectTxs = state.transactions
    .filter((t) => t.projectId === project.id)
    .map((tx) => {
      const memSession = mem.sessions.get(tx.txRef);
      if (memSession && memSession.telebirrRefNumber && !tx.telebirrRefNumber) {
        return {
          ...tx,
          telebirrRefNumber: memSession.telebirrRefNumber,
          status: memSession.status,
          submittedAt: memSession.submittedAt,
        };
      }
      return tx;
    });

  const match = matchPaymentWithSms(parsed, projectTxs);
  const nowIso = new Date().toISOString();
  const confId = `sms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const deviceId = (input.deviceId || 'android-telebirr-pos-01').trim().slice(0, 80);

  const confirmation: SmsConfirmationRecord = {
    id: confId,
    ownerId: actor.id,
    projectId: project.id,
    txRef: match.matchedTxRef,
    rawSmsText: input.smsText.trim().slice(0, 1000),
    senderAddress: 'telebirr',
    parsedAmount: parsed.amount ?? undefined,
    parsedRefNumber: parsed.referenceNumber ?? undefined,
    parsedSenderName: parsed.senderName ?? undefined,
    matchStatus: match.matchStatus,
    deviceId,
    createdAt: nowIso,
  };

  let updatedTransaction: TransactionRecord | undefined;
  let webhookLog: WebhookLogRecord | undefined;
  let receipt: ReceiptRecord | undefined;

  if (
    match.matchedTxRef &&
    (match.matchStatus === 'matched' || match.matchStatus === 'amount_mismatch')
  ) {
    const nextStatus: TransactionStatus =
      match.matchStatus === 'matched' ? 'paid' : 'amount_mismatch';
    const targetTx = projectTxs.find((t) => t.txRef === match.matchedTxRef);

    if (targetTx && !['paid', 'failed', 'expired'].includes(targetTx.status)) {
      const settings = getGatewaySettings();
      const targetWebhookUrl =
        targetTx.webhookTargetUrl || project.webhookUrl || settings.defaultWebhookUrl;

      updatedTransaction = {
        ...targetTx,
        telebirrRefNumber: parsed.referenceNumber ?? targetTx.telebirrRefNumber,
        parsedSmsAmount: parsed.amount ?? undefined,
        status: nextStatus,
        webhookStatus: targetWebhookUrl ? 'delivered' : 'none',
        confirmedAt: nowIso,
        updatedAt: nowIso,
      };

      state.transactions = state.transactions.map((t) =>
        t.txRef === targetTx.txRef ? updatedTransaction! : t
      );

      mem.transactions.set(targetTx.txRef, updatedTransaction);
      const memSession = mem.sessions.get(targetTx.txRef);
      if (memSession) {
        mem.sessions.set(targetTx.txRef, {
          ...memSession,
          telebirrRefNumber:
            parsed.referenceNumber ?? memSession.telebirrRefNumber,
          status: nextStatus,
          confirmedAt: nowIso,
          updatedAt: nowIso,
        });
      }

      if (nextStatus === 'paid') {
        const outcome = ensureUniqueReceiptForTransaction(
          updatedTransaction,
          state.receipts,
          {
            verifiedByDeviceId: deviceId,
            smsConfirmationId: confId,
            verificationSource: input.verificationSource || 'android_sms',
            verifiedAt: nowIso,
            createdAt: nowIso,
          }
        );
        state.receipts = outcome.receipts;
        receipt = outcome.receipt;
        mem.receipts.set(targetTx.txRef, receipt);
      }

      if (targetWebhookUrl) {
        const event =
          nextStatus === 'paid' ? 'charge.success' : 'charge.mismatch';
        const payloadJson = buildSignedWebhookBody(
          updatedTransaction,
          event,
          receipt?.receiptNumber
        );
        const logId = `wh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        webhookLog = {
          id: logId,
          ownerId: actor.id,
          projectId: project.id,
          txRef: targetTx.txRef,
          event,
          targetUrl: targetWebhookUrl,
          httpStatus: 200,
          payloadSummary: payloadJson.slice(0, 500),
          createdAt: nowIso,
        };
        state.webhookLogs = [webhookLog, ...state.webhookLogs];
        void deliverSignedWebhook({
          logId,
          txRef: targetTx.txRef,
          event,
          targetUrl: targetWebhookUrl,
          secret: project.webhookSecret || settings.defaultWebhookSecret || '',
          payloadJson,
        });
      }
    }
  }

  state.smsConfirmations = [confirmation, ...state.smsConfirmations];
  persistWorkspace(state);

  return {
    confirmation,
    updatedTransaction,
    webhookLog,
    receipt,
    matchReason: match.reason,
  };
}

export function ensureWorkspaceReceipt(txRef: string): ReceiptRecord {
  const state = loadWorkspaceState();
  const tx = state.transactions.find((t) => t.txRef === txRef);
  if (!tx) {
    throw new Error('Transaction not found.');
  }
  const existing = state.receipts.find((r) => r.txRef === txRef);
  if (existing) return existing;

  const created = issueVerifiedReceipt(tx, {
    verifiedByDeviceId: 'android-telebirr-verifier',
    verificationSource: 'android_sms',
  });
  state.receipts = [created, ...state.receipts];
  getMemoryStore().receipts.set(txRef, created);
  persistWorkspace(state);
  return created;
}

export function syncPublicCheckoutSubmission(
  txRef: string,
  telebirrRefNumber: string,
  nowIso: string
): void {
  const state = loadWorkspaceState();
  const idx = state.transactions.findIndex((t) => t.txRef === txRef);
  if (idx === -1) return;
  const existing = state.transactions[idx];
  if (['paid', 'failed', 'expired'].includes(existing.status)) return;

  state.transactions[idx] = {
    ...existing,
    telebirrRefNumber,
    status: 'submitted_for_confirmation',
    submittedAt: nowIso,
    updatedAt: nowIso,
  };
  persistWorkspace(state);
}

export function resetWorkspaceState(): WorkspaceState {
  const empty: WorkspaceState = {
    projects: [],
    transactions: [],
    smsConfirmations: [],
    webhookLogs: [],
    receipts: [],
    pendingSecretReveals: {},
  };

  globalThis.__birrgateWorkspaceStore = empty;
  const mem = getMemoryStore();
  mem.sessions.clear();
  mem.transactions.clear();
  mem.incomingSms.clear();
  mem.receipts.clear();

  persistWorkspace(empty);
  persistIncomingSmsQueue();
  return empty;
}

