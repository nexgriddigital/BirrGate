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
  isSafePublicHttpUrlResolved,
  signCheckoutToken,
  type IncomingAndroidSms,
} from './server-gateway';
import {
  DatabaseUnavailableError,
  enqueueKvWrite,
  flushKvKey,
  getPersistenceBackend,
  hasPendingKvWrite,
  isDatabasePersistenceEnabled,
  isDatabaseUnavailableError,
  isStrictExternalDatabase,
  readKvJson,
  sanitizeDbError,
  seedKvJsonIfAbsent,
  type PersistenceBackend,
} from './db-persistence';
import { getGatewaySettings, MASTER_USERNAME } from './auth-server';
import {
  matchPaymentWithSms,
  normalizeTelebirrRef,
  parseTelebirrSms,
  type ParsedTelebirrSms,
  type SmsMatchResult,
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
const WORKSPACE_SYNC_TTL_MS = 5_000;

declare global {
  var __birrgateWorkspaceStore: WorkspaceState | undefined;
  var __birrgateWorkspaceHydratedPromise: Promise<void> | undefined;
  var __birrgateWorkspaceHydratedBackend: PersistenceBackend | undefined;
  var __birrgateWorkspaceLastSyncAt: number | undefined;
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

function canWriteWorkspaceToDb(): boolean {
  if (!isDatabasePersistenceEnabled()) return false;
  if (
    isStrictExternalDatabase() &&
    globalThis.__birrgateWorkspaceHydratedBackend !== getPersistenceBackend()
  ) {
    console.warn(
      '[BirrGate DB] Skipped workspace write because the configured database has not been hydrated yet.'
    );
    return false;
  }
  return true;
}

function persistWorkspace(state: WorkspaceState): void {
  persistWorkspaceToFile(state);
  if (canWriteWorkspaceToDb()) {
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
  if (canWriteWorkspaceToDb()) {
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
    persistWorkspaceToFile(fromBackup);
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
  persistWorkspaceToFile(initial);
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
    if (!Array.isArray(list)) continue;
    const existing = mem.incomingSms.get(pairingCode);
    if (!existing || existing.length === 0) {
      mem.incomingSms.set(pairingCode, list);
      continue;
    }
    const byId = new Map<string, IncomingAndroidSms>();
    for (const item of existing) {
      byId.set(item.id, item);
    }
    for (const item of list) {
      const prev = byId.get(item.id);
      if (!prev || (!prev.processed && item.processed)) {
        byId.set(item.id, item);
      }
    }
    const merged = Array.from(byId.values())
      .sort((a, b) => (b.receivedAt || '').localeCompare(a.receivedAt || ''))
      .slice(0, 50);
    mem.incomingSms.set(pairingCode, merged);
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
      globalThis.__birrgateWorkspaceHydratedBackend = getPersistenceBackend();
      globalThis.__birrgateWorkspaceLastSyncAt = Date.now();
    })().catch((err) => {
      globalThis.__birrgateWorkspaceHydratedPromise = undefined;
      console.error(
        '[BirrGate DB] Failed hydrating workspace store:',
        sanitizeDbError(err)
      );
      if (isStrictExternalDatabase()) {
        throw isDatabaseUnavailableError(err)
          ? err
          : new DatabaseUnavailableError(
              getPersistenceBackend(),
              'Database connection is unavailable. Please check your database settings and retry.'
            );
      }
    });
  }

  await globalThis.__birrgateWorkspaceHydratedPromise;

  const backend = getPersistenceBackend();
  const lastSync = globalThis.__birrgateWorkspaceLastSyncAt ?? 0;
  if (
    globalThis.__birrgateWorkspaceHydratedBackend === backend &&
    Date.now() - lastSync >= WORKSPACE_SYNC_TTL_MS &&
    !hasPendingKvWrite(WORKSPACE_STATE_KV_KEY) &&
    !hasPendingKvWrite(INCOMING_SMS_KV_KEY)
  ) {
    globalThis.__birrgateWorkspaceLastSyncAt = Date.now();
    try {
      const [latestDb, incomingObj] = await Promise.all([
        readKvJson<Partial<WorkspaceState>>(WORKSPACE_STATE_KV_KEY),
        readKvJson<Record<string, IncomingAndroidSms[]>>(INCOMING_SMS_KV_KEY),
      ]);
      const normalizedDb = normalizeWorkspacePayload(latestDb);
      if (normalizedDb && !hasPendingKvWrite(WORKSPACE_STATE_KV_KEY)) {
        globalThis.__birrgateWorkspaceStore = normalizedDb;
        const mem = getMemoryStore();
        for (const tx of normalizedDb.transactions) {
          mem.transactions.set(tx.txRef, tx);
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
        for (const rcpt of normalizedDb.receipts) {
          mem.receipts.set(rcpt.txRef, rcpt);
        }
        persistWorkspaceToFile(normalizedDb);
      }
      if (incomingObj && !hasPendingKvWrite(INCOMING_SMS_KV_KEY)) {
        hydrateIncomingSmsFromObject(incomingObj);
      }
    } catch (err) {
      console.warn(
        '[BirrGate DB] Workspace background sync refresh failed:',
        sanitizeDbError(err)
      );
    }
  }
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
  globalThis.__birrgateWorkspaceHydratedBackend = undefined;
  globalThis.__birrgateWorkspaceLastSyncAt = undefined;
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

  let httpStatus = 0;
  if (await isSafePublicHttpUrlResolved(params.targetUrl)) {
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
        redirect: 'manual',
        signal: AbortSignal.timeout(4000),
      });
      httpStatus = res.status;
    } catch {
      httpStatus = 0;
    }
  }

  const state = loadWorkspaceState();
  const nextStatus = httpStatus >= 200 && httpStatus < 300 ? 'delivered' : 'failed';
  state.webhookLogs = state.webhookLogs.map((log) =>
    log.id === params.logId ? { ...log, httpStatus } : log
  );
  state.transactions = state.transactions.map((t) =>
    t.txRef === params.txRef ? { ...t, webhookStatus: nextStatus } : t
  );
  const mem = getMemoryStore();
  const memTx = mem.transactions.get(params.txRef);
  if (memTx) {
    mem.transactions.set(params.txRef, { ...memTx, webhookStatus: nextStatus });
  }
  persistWorkspace(state);
}

function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if ((digits.startsWith('09') || digits.startsWith('07')) && digits.length === 10) {
    return `251${digits.slice(1)}`;
  }
  return digits;
}

function getAllowedProjectIdsForSmsAuth(
  authProject: MerchantProject,
  projects: MerchantProject[]
): Set<string> {
  const allowed = new Set<string>();
  if (authProject.status !== 'active') return allowed;
  allowed.add(authProject.id);
  const authPhone = normalizePhoneDigits(authProject.telebirrNumber);
  const isMasterOwned = authProject.ownerId === 'usr_master_amanueal';
  for (const p of projects) {
    if (p.status !== 'active' || p.id === authProject.id) continue;
    const samePhone =
      authPhone.length >= 9 && normalizePhoneDigits(p.telebirrNumber) === authPhone;
    if (samePhone && (isMasterOwned || p.ownerId === authProject.ownerId)) {
      allowed.add(p.id);
    }
  }
  return allowed;
}

function applySmsConfirmationCore(params: {
  ownerId: string;
  defaultProject: MerchantProject;
  allowedProjectIds: Set<string>;
  parsed: ParsedTelebirrSms;
  rawSmsText: string;
  senderAddress: string;
  deviceId: string;
  verificationSource: 'android_sms' | 'sandbox_simulator' | 'api_sms';
  skipUnmatchedLog?: boolean;
}): {
  match: SmsMatchResult;
  confirmation: SmsConfirmationRecord;
  updatedTransaction?: TransactionRecord;
  webhookLog?: WebhookLogRecord;
  receipt?: ReceiptRecord;
  deliveryPromise?: Promise<void>;
} {
  const state = loadWorkspaceState();
  const mem = getMemoryStore();

  const candidateMap = new Map<string, TransactionRecord>();
  for (const tx of state.transactions) {
    if (!params.allowedProjectIds.has(tx.projectId)) continue;
    const memSession = mem.sessions.get(tx.txRef);
    let candidate = tx;
    if (
      memSession &&
      !['paid', 'failed', 'expired'].includes(tx.status) &&
      ((memSession.telebirrRefNumber && !tx.telebirrRefNumber) ||
        (memSession.updatedAt && tx.updatedAt && memSession.updatedAt > tx.updatedAt))
    ) {
      candidate = {
        ...tx,
        telebirrRefNumber: memSession.telebirrRefNumber || tx.telebirrRefNumber,
        status: memSession.status || tx.status,
        submittedAt: memSession.submittedAt || tx.submittedAt,
      };
    }
    candidateMap.set(tx.txRef, candidate);
  }

  for (const memTx of mem.transactions.values()) {
    if (!params.allowedProjectIds.has(memTx.projectId)) continue;
    if (!candidateMap.has(memTx.txRef)) {
      candidateMap.set(memTx.txRef, memTx);
    }
  }

  const candidates = Array.from(candidateMap.values());
  const match = matchPaymentWithSms(params.parsed, candidates);
  const nowIso = new Date().toISOString();
  const confId = `sms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  const matchedTx = match.matchedTxRef ? candidateMap.get(match.matchedTxRef) : undefined;
  const targetProject =
    (matchedTx
      ? state.projects.find((p) => p.id === matchedTx.projectId)
      : undefined) || params.defaultProject;

  const confirmation: SmsConfirmationRecord = {
    id: confId,
    ownerId: params.ownerId,
    projectId: targetProject.id,
    txRef: match.matchedTxRef,
    rawSmsText: params.rawSmsText.trim().slice(0, 1000),
    senderAddress: params.senderAddress.trim().slice(0, 40) || 'telebirr',
    parsedAmount: params.parsed.amount ?? undefined,
    parsedRefNumber: params.parsed.referenceNumber ?? undefined,
    parsedSenderName: params.parsed.senderName ?? undefined,
    matchStatus: match.matchStatus,
    deviceId: params.deviceId.trim().slice(0, 80) || 'android-telebirr-device',
    createdAt: nowIso,
  };

  let updatedTransaction: TransactionRecord | undefined;
  let webhookLog: WebhookLogRecord | undefined;
  let receipt: ReceiptRecord | undefined;
  let deliveryPromise: Promise<void> | undefined;
  let mutated = false;

  if (
    match.matchedTxRef &&
    (match.matchStatus === 'matched' || match.matchStatus === 'amount_mismatch') &&
    matchedTx &&
    !['paid', 'failed', 'expired'].includes(matchedTx.status)
  ) {
    const nextStatus: TransactionStatus =
      match.matchStatus === 'matched' ? 'paid' : 'amount_mismatch';
    const settings = getGatewaySettings();
    const targetWebhookUrl =
      matchedTx.webhookTargetUrl || targetProject.webhookUrl || settings.defaultWebhookUrl;
    const event: 'charge.success' | 'charge.mismatch' =
      nextStatus === 'paid' ? 'charge.success' : 'charge.mismatch';
    const alreadyLoggedWebhook = state.webhookLogs.some(
      (l) => l.txRef === matchedTx.txRef && l.event === event
    );
    const shouldDispatchWebhook = Boolean(targetWebhookUrl && !alreadyLoggedWebhook);

    updatedTransaction = {
      ...matchedTx,
      telebirrRefNumber: params.parsed.referenceNumber ?? matchedTx.telebirrRefNumber,
      parsedSmsAmount: params.parsed.amount ?? undefined,
      status: nextStatus,
      webhookStatus: shouldDispatchWebhook
        ? 'pending'
        : targetWebhookUrl
          ? matchedTx.webhookStatus
          : 'none',
      confirmedAt: nowIso,
      updatedAt: nowIso,
    };

    const existsInState = state.transactions.some((t) => t.txRef === matchedTx.txRef);
    state.transactions = existsInState
      ? state.transactions.map((t) =>
          t.txRef === matchedTx.txRef ? updatedTransaction! : t
        )
      : [updatedTransaction, ...state.transactions];

    mem.transactions.set(matchedTx.txRef, updatedTransaction);
    const existingSession = mem.sessions.get(matchedTx.txRef);
    mem.sessions.set(matchedTx.txRef, {
      txRef: updatedTransaction.txRef,
      ownerId: updatedTransaction.ownerId,
      projectId: updatedTransaction.projectId,
      projectName: updatedTransaction.projectName,
      environment: updatedTransaction.environment,
      amount: updatedTransaction.amount,
      currency: 'ETB',
      merchantTelebirrNumber:
        existingSession?.merchantTelebirrNumber || updatedTransaction.telebirrPayToNumber,
      merchantTelebirrName:
        existingSession?.merchantTelebirrName || updatedTransaction.telebirrPayToName,
      description: existingSession?.description ?? updatedTransaction.description,
      telebirrRefNumber:
        params.parsed.referenceNumber ??
        existingSession?.telebirrRefNumber ??
        updatedTransaction.telebirrRefNumber,
      status: nextStatus,
      returnUrl: existingSession?.returnUrl ?? updatedTransaction.returnUrl,
      createdAt: existingSession?.createdAt ?? updatedTransaction.createdAt,
      submittedAt: existingSession?.submittedAt ?? updatedTransaction.submittedAt,
      confirmedAt: nowIso,
      updatedAt: nowIso,
    });

    if (nextStatus === 'paid' && settings.autoIssueReceiptOnSmsMatch !== false) {
      const outcome = ensureUniqueReceiptForTransaction(
        updatedTransaction,
        state.receipts,
        {
          verifiedByDeviceId: confirmation.deviceId || 'android-telebirr-device',
          smsConfirmationId: confId,
          verificationSource: params.verificationSource,
          verifiedAt: nowIso,
          createdAt: nowIso,
        }
      );
      state.receipts = outcome.receipts;
      receipt = outcome.receipt;
      mem.receipts.set(matchedTx.txRef, receipt);
    }

    if (shouldDispatchWebhook && targetWebhookUrl) {
      const payloadJson = buildSignedWebhookBody(
        updatedTransaction,
        event,
        receipt?.receiptNumber
      );
      const logId = `wh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      webhookLog = {
        id: logId,
        ownerId: matchedTx.ownerId,
        projectId: targetProject.id,
        txRef: matchedTx.txRef,
        event,
        targetUrl: targetWebhookUrl,
        httpStatus: 0,
        payloadSummary: payloadJson.slice(0, 500),
        createdAt: nowIso,
      };
      state.webhookLogs = [webhookLog, ...state.webhookLogs];
      deliveryPromise = deliverSignedWebhook({
        logId,
        txRef: matchedTx.txRef,
        event,
        targetUrl: targetWebhookUrl,
        secret: targetProject.webhookSecret || settings.defaultWebhookSecret || '',
        payloadJson,
      });
    }

    mutated = true;
  }

  if (!(params.skipUnmatchedLog && match.matchStatus === 'ref_not_found')) {
    state.smsConfirmations = [confirmation, ...state.smsConfirmations];
    mutated = true;
  }

  if (mutated) {
    persistWorkspace(state);
  }

  return {
    match,
    confirmation,
    updatedTransaction,
    webhookLog,
    receipt,
    deliveryPromise,
  };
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
    return sanitizeProjectForActor(
      {
        ...p,
        secretRevealAvailable: canClaimSecret,
      },
      _user
    );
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
    allowedDeviceIds?: string[];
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
  const cleanDeviceIds = sanitizeAllowedDeviceIds(input.allowedDeviceIds);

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
    allowedDeviceIds: cleanDeviceIds,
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

const ALLOWED_DEVICE_ID_PATTERN = /^[A-Za-z0-9._:-]{8,80}$/;
const MAX_ALLOWED_DEVICES_PER_PROJECT = 20;

export function sanitizeAllowedDeviceIds(raw: unknown): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new Error('Allowed device IDs must be provided as a list.');
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (!ALLOWED_DEVICE_ID_PATTERN.test(trimmed)) {
      throw new Error(
        'Each Android Device ID must be 8–80 characters using only letters, numbers, dots, hyphens, underscores, or colons.'
      );
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  if (result.length > MAX_ALLOWED_DEVICES_PER_PROJECT) {
    throw new Error(
      `A maximum of ${MAX_ALLOWED_DEVICES_PER_PROJECT} Android Device IDs can be attached to one project.`
    );
  }
  return result;
}

export function findWorkspaceProjectsByDeviceId(deviceId: string): MerchantProject[] {
  const trimmed = deviceId.trim();
  if (!ALLOWED_DEVICE_ID_PATTERN.test(trimmed)) return [];
  const state = loadWorkspaceState();
  return state.projects.filter(
    (p) =>
      Array.isArray(p.allowedDeviceIds) &&
      p.allowedDeviceIds.some(
        (id) => typeof id === 'string' && safeTimingEqual(id.trim(), trimmed)
      )
  );
}

export function updateProjectAllowedDeviceIds(
  actor: AuthUser,
  projectId: string,
  deviceIds: string[]
): MerchantProject {
  const state = loadWorkspaceState();
  const target = state.projects.find((p) => p.id === projectId);
  if (!target) {
    throw new Error('Project not found.');
  }
  if (target.status === 'rejected') {
    throw new Error('Rejected projects cannot be modified.');
  }
  const isMasterActor = actor.role === 'master' && actor.username === MASTER_USERNAME;
  if (!isMasterActor && target.ownerId !== actor.id) {
    throw new Error('FORBIDDEN: Only the project owner or Master User can configure device IDs.');
  }
  const cleanIds = sanitizeAllowedDeviceIds(deviceIds);
  const updated: MerchantProject = {
    ...target,
    allowedDeviceIds: cleanIds,
    updatedAt: new Date().toISOString(),
  };
  state.projects = state.projects.map((p) => (p.id === projectId ? updated : p));
  persistWorkspace(state);
  return updated;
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
  const trimmed = secretKey.trim();
  if (!trimmed) return null;
  const hash = await sha256Hex(trimmed);
  const state = loadWorkspaceState();
  return state.projects.find((p) => safeTimingEqual(p.secretKeyHash, hash)) ?? null;
}

export function findWorkspaceProjectByPairingCode(
  pairingCode: string
): MerchantProject | null {
  const trimmed = pairingCode.trim();
  if (!trimmed) return null;
  const state = loadWorkspaceState();
  return (
    state.projects.find(
      (p) => Boolean(p.androidPairingCode) && safeTimingEqual(p.androidPairingCode, trimmed)
    ) ?? null
  );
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
  deliveryPromise?: Promise<void>;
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
      const txProject = state.projects.find(
        (p) => p.id === matchingTx.projectId && p.status === 'active'
      );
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

  const outcome = applySmsConfirmationCore({
    ownerId: actor.id,
    defaultProject: project,
    allowedProjectIds: new Set([project.id]),
    parsed,
    rawSmsText: input.smsText,
    senderAddress: 'telebirr',
    deviceId: input.deviceId || 'android-telebirr-pos-01',
    verificationSource: input.verificationSource || 'android_sms',
  });

  return {
    confirmation: outcome.confirmation,
    updatedTransaction: outcome.updatedTransaction,
    webhookLog: outcome.webhookLog,
    receipt: outcome.receipt,
    matchReason: outcome.match.reason,
    deliveryPromise: outcome.deliveryPromise,
  };
}

export async function confirmExternalSms(params: {
  authProject: MerchantProject;
  extraAllowedProjectIds?: Iterable<string>;
  smsText: string;
  senderAddress?: string;
  deviceId?: string;
  verificationSource?: 'api_sms' | 'android_sms';
  skipUnmatchedLog?: boolean;
}): Promise<{
  parsed: ParsedTelebirrSms;
  match: SmsMatchResult;
  confirmation?: SmsConfirmationRecord;
  updatedTransaction?: TransactionRecord;
  webhookLog?: WebhookLogRecord;
  receipt?: ReceiptRecord;
}> {
  const parsed = parseTelebirrSms(params.smsText);
  if (!parsed.ok) {
    return {
      parsed,
      match: {
        matchStatus: 'parse_error',
        reason: parsed.reason ?? 'Could not parse Telebirr SMS.',
      },
    };
  }

  const state = loadWorkspaceState();
  const allowedProjectIds = getAllowedProjectIdsForSmsAuth(
    params.authProject,
    state.projects
  );
  if (params.extraAllowedProjectIds) {
    for (const extraId of params.extraAllowedProjectIds) {
      const extraProject = state.projects.find(
        (p) => p.id === extraId && p.status === 'active'
      );
      if (extraProject) {
        allowedProjectIds.add(extraProject.id);
      }
    }
  }

  const outcome = applySmsConfirmationCore({
    ownerId: params.authProject.ownerId,
    defaultProject: params.authProject,
    allowedProjectIds,
    parsed,
    rawSmsText: params.smsText,
    senderAddress: params.senderAddress || 'telebirr',
    deviceId: params.deviceId || 'android-telebirr-device',
    verificationSource: params.verificationSource || 'api_sms',
    skipUnmatchedLog: params.skipUnmatchedLog,
  });

  if (outcome.deliveryPromise) {
    await outcome.deliveryPromise;
  }

  const latestState = loadWorkspaceState();
  const latestTx = outcome.updatedTransaction
    ? latestState.transactions.find((t) => t.txRef === outcome.updatedTransaction!.txRef) ??
      outcome.updatedTransaction
    : undefined;
  const latestWebhook = outcome.webhookLog
    ? latestState.webhookLogs.find((l) => l.id === outcome.webhookLog!.id) ??
      outcome.webhookLog
    : undefined;

  return {
    parsed,
    match: outcome.match,
    confirmation: outcome.confirmation,
    updatedTransaction: latestTx,
    webhookLog: latestWebhook,
    receipt: outcome.receipt,
  };
}

export async function reconcilePendingIncomingSmsForTx(txRef: string): Promise<{
  matched: boolean;
  matchStatus?: string;
  receipt?: ReceiptRecord;
}> {
  const state = loadWorkspaceState();
  const mem = getMemoryStore();
  const tx = state.transactions.find((t) => t.txRef === txRef) ?? mem.transactions.get(txRef);
  const session = mem.sessions.get(txRef);
  const rawRef = session?.telebirrRefNumber || tx?.telebirrRefNumber;
  const status = tx?.status || session?.status;
  const projectId = tx?.projectId || session?.projectId;

  if (!rawRef || !projectId || !status || ['paid', 'failed', 'expired'].includes(status)) {
    return { matched: false };
  }

  const txProject = state.projects.find((p) => p.id === projectId && p.status === 'active');
  if (!txProject) {
    return { matched: false };
  }

  const normRef = normalizeTelebirrRef(rawRef);
  if (!normRef) return { matched: false };

  const txDeviceIds = new Set(
    (txProject.allowedDeviceIds || []).map((id) => id.trim()).filter(Boolean)
  );
  const eligiblePairingCodes = new Set<string>();
  for (const p of state.projects) {
    if (p.status !== 'active' || !p.androidPairingCode) continue;
    const allowed = getAllowedProjectIdsForSmsAuth(p, state.projects);
    const sharesDeviceId =
      txDeviceIds.size > 0 &&
      (p.allowedDeviceIds || []).some((id) => txDeviceIds.has(id.trim()));
    if (allowed.has(txProject.id) || sharesDeviceId) {
      eligiblePairingCodes.add(p.androidPairingCode);
    }
  }

  for (const pairingCode of eligiblePairingCodes) {
    const list = mem.incomingSms.get(pairingCode);
    if (!list || list.length === 0) continue;
    const idx = list.findIndex((entry) => {
      if (entry.processed === true) return false;
      const entryRef =
        entry.parsedRefNumber || parseTelebirrSms(entry.smsText).referenceNumber;
      return Boolean(entryRef && normalizeTelebirrRef(entryRef) === normRef);
    });
    if (idx === -1) continue;

    const entry = list[idx];
    const authProject = findWorkspaceProjectByPairingCode(pairingCode) || txProject;
    const res = await confirmExternalSms({
      authProject,
      extraAllowedProjectIds: [txProject.id],
      smsText: entry.smsText,
      senderAddress: entry.senderAddress || 'telebirr',
      deviceId: entry.deviceId || 'android-telebirr-device',
      verificationSource: 'api_sms',
      skipUnmatchedLog: true,
    });

    if (res.match.matchStatus !== 'ref_not_found') {
      const updatedList = [...list];
      updatedList[idx] = {
        ...entry,
        processed: true,
        matchStatus: res.match.matchStatus,
        matchedTxRef: res.match.matchedTxRef,
        matchReason: res.match.reason,
        parsedRefNumber: res.parsed.referenceNumber ?? entry.parsedRefNumber,
      };
      mem.incomingSms.set(pairingCode, updatedList);
      persistIncomingSmsQueue();
    }

    return {
      matched: res.match.matchStatus === 'matched',
      matchStatus: res.match.matchStatus,
      receipt: res.receipt,
    };
  }

  return { matched: false };
}

export function sanitizeProjectForActor(
  project: MerchantProject,
  actor: AuthUser
): MerchantProject {
  const isMasterActor =
    actor.role === 'master' && actor.username === MASTER_USERNAME;
  const isOwner = project.ownerId === actor.id;
  const isRestrictedStatus =
    project.status === 'pending_approval' || project.status === 'rejected';

  return {
    ...project,
    secretKeyHash: '',
    webhookSecret:
      isMasterActor || (isOwner && !isRestrictedStatus)
        ? project.webhookSecret
        : undefined,
    allowedDeviceIds:
      isMasterActor || isOwner ? project.allowedDeviceIds : undefined,
    androidPairingCode:
      isMasterActor || !isRestrictedStatus ? project.androidPairingCode : '',
  };
}

export function ensureWorkspaceReceipt(
  txRef: string,
  actor?: AuthUser
): ReceiptRecord {
  const state = loadWorkspaceState();
  const tx = state.transactions.find((t) => t.txRef === txRef);
  if (!tx) {
    throw new Error('Transaction not found.');
  }
  if (actor) {
    const isMasterActor =
      actor.role === 'master' && actor.username === MASTER_USERNAME;
    const project = state.projects.find((p) => p.id === tx.projectId);
    if (
      !isMasterActor &&
      tx.ownerId !== actor.id &&
      project?.ownerId !== actor.id
    ) {
      throw new Error(
        'FORBIDDEN: Only the project owner or Master User can issue receipts for this transaction.'
      );
    }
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

