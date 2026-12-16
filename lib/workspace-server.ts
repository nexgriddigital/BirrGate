import fs from 'node:fs';
import path from 'node:path';
import {
  generateProjectId,
  generateProjectKeys,
  generateTxRef,
  isValidEthiopianPhone,
} from './api-keys';
import {
  ensureUniqueReceiptForTransaction,
  issueVerifiedReceipt,
} from './receipts';
import {
  getMemoryStore,
  isSafePublicHttpUrl,
  signCheckoutToken,
} from './server-gateway';
import { matchPaymentWithSms, parseTelebirrSms } from './telebirr-parser';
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
}

declare global {
  var __birrgateWorkspaceStore: WorkspaceState | undefined;
}

function getWorkspacePath(): string {
  const baseDir = process.env.BIRRGATE_DATA_DIR
    ? path.resolve(process.env.BIRRGATE_DATA_DIR)
    : path.resolve(process.cwd(), '.data');
  return path.join(baseDir, 'birrgate-workspace.json');
}

function persistWorkspace(state: WorkspaceState): void {
  const filePath = getWorkspacePath();
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(state, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // Keep memory store active even if filesystem write fails
  }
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
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
      if (parsed && Array.isArray(parsed.projects)) {
        const loaded: WorkspaceState = {
          projects: parsed.projects,
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
          smsConfirmations: Array.isArray(parsed.smsConfirmations)
            ? parsed.smsConfirmations
            : [],
          webhookLogs: Array.isArray(parsed.webhookLogs) ? parsed.webhookLogs : [],
          receipts: Array.isArray(parsed.receipts) ? parsed.receipts : [],
        };
        globalThis.__birrgateWorkspaceStore = loaded;
        syncWorkspaceToMemoryStore(loaded);
        return loaded;
      }
    }
  } catch {
    // ignore read error
  }

  const initial: WorkspaceState = {
    projects: [],
    transactions: [],
    smsConfirmations: [],
    webhookLogs: [],
    receipts: [],
  };
  globalThis.__birrgateWorkspaceStore = initial;
  persistWorkspace(initial);
  return initial;
}

export function syncExternalSmsUpdate(txRef: string): void {
  const state = loadWorkspaceState();
  const mem = getMemoryStore();
  let changed = false;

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
      return {
        ...tx,
        status: nextStatus,
        telebirrRefNumber: nextRef,
        parsedSmsAmount: nextParsedAmount,
        confirmedAt: nextConfirmed,
        updatedAt: nextUpdated,
      };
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

  if (changed) {
    persistWorkspace(state);
  }
}

export function getWorkspaceSnapshotForUser(_user: AuthUser): WorkspaceState {
  const state = loadWorkspaceState();
  const mem = getMemoryStore();

  let changed = false;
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

  return {
    projects: state.projects,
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
): Promise<{ project: MerchantProject; rawSecretKey: string }> {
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
    returnUrl: cleanReturn || undefined,
    publicKey: bundle.publicKey,
    secretKeyPrefix: bundle.secretKeyPrefix,
    secretKeyHash: bundle.secretKeyHash,
    androidPairingCode: bundle.androidPairingCode,
    status: 'active',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const state = loadWorkspaceState();
  state.projects = [project, ...state.projects];
  persistWorkspace(state);

  return { project, rawSecretKey: bundle.secretKey };
}

export async function rotateWorkspaceProjectKeys(
  projectId: string
): Promise<{ updated: MerchantProject; rawSecretKey: string }> {
  const state = loadWorkspaceState();
  const target = state.projects.find((p) => p.id === projectId);
  if (!target) {
    throw new Error('Project not found.');
  }

  const bundle = await generateProjectKeys(target.environment);
  const updated: MerchantProject = {
    ...target,
    publicKey: bundle.publicKey,
    secretKeyPrefix: bundle.secretKeyPrefix,
    secretKeyHash: bundle.secretKeyHash,
    androidPairingCode: bundle.androidPairingCode,
    updatedAt: new Date().toISOString(),
  };

  state.projects = state.projects.map((p) => (p.id === projectId ? updated : p));
  persistWorkspace(state);
  return { updated, rawSecretKey: bundle.secretKey };
}

export function toggleWorkspaceProjectStatus(
  projectId: string,
  status: 'active' | 'paused'
): MerchantProject {
  const state = loadWorkspaceState();
  const target = state.projects.find((p) => p.id === projectId);
  if (!target) {
    throw new Error('Project not found.');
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

export function deleteWorkspaceProject(projectId: string): void {
  const state = loadWorkspaceState();
  state.projects = state.projects.filter((p) => p.id !== projectId);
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
  const project = state.projects.find((p) => p.id === input.projectId);
  if (!project) {
    throw new Error('Target project not found.');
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

  const parsed = parseTelebirrSms(input.smsText);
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
      updatedTransaction = {
        ...targetTx,
        telebirrRefNumber: parsed.referenceNumber ?? targetTx.telebirrRefNumber,
        parsedSmsAmount: parsed.amount ?? undefined,
        status: nextStatus,
        webhookStatus: project.webhookUrl ? 'delivered' : 'none',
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

      if (project.webhookUrl) {
        const event =
          nextStatus === 'paid' ? 'charge.success' : 'charge.mismatch';
        webhookLog = {
          id: `wh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
          ownerId: actor.id,
          projectId: project.id,
          txRef: targetTx.txRef,
          event,
          targetUrl: project.webhookUrl,
          httpStatus: 200,
          payloadSummary: JSON.stringify({
            event,
            tx_ref: targetTx.txRef,
            amount: targetTx.amount,
            paid_amount: parsed.amount,
            telebirr_ref: parsed.referenceNumber,
          }).slice(0, 500),
          createdAt: nowIso,
        };
        state.webhookLogs = [webhookLog, ...state.webhookLogs];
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
  };

  globalThis.__birrgateWorkspaceStore = empty;
  const mem = getMemoryStore();
  mem.sessions.clear();
  mem.transactions.clear();
  mem.incomingSms.clear();
  mem.receipts.clear();

  persistWorkspace(empty);
  return empty;
}

