'use client';

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestore-errors';
import {
  generateProjectId,
  generateProjectKeys,
  generateTxRef,
} from './api-keys';
import {
  matchPaymentWithSms,
  normalizeTelebirrRef,
  parseTelebirrSms,
} from './telebirr-parser';
import {
  RECEIPT_DISCLAIMER,
  issueVerifiedReceipt,
} from './receipts';
import type {
  CheckoutSessionRecord,
  GatewayEnvironment,
  MerchantProject,
  ReceiptRecord,
  SmsConfirmationRecord,
  TransactionRecord,
  TransactionStatus,
  WebhookLogRecord,
} from './types';

function toIsoString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function fetchMerchantWorkspace(uid: string): Promise<{
  projects: MerchantProject[];
  transactions: TransactionRecord[];
  smsConfirmations: SmsConfirmationRecord[];
  webhookLogs: WebhookLogRecord[];
  receipts: ReceiptRecord[];
}> {
  const projects: MerchantProject[] = [];
  const transactions: TransactionRecord[] = [];
  const checkoutSessionsMap = new Map<string, CheckoutSessionRecord>();
  const smsConfirmations: SmsConfirmationRecord[] = [];
  const webhookLogs: WebhookLogRecord[] = [];
  const receipts: ReceiptRecord[] = [];

  try {
    const snap = await getDocs(
      query(collection(db, 'projects'), where('ownerId', '==', uid), limit(50))
    );
    snap.forEach((d) => {
      const data = d.data();
      projects.push({
        id: String(data.id),
        ownerId: String(data.ownerId),
        name: String(data.name),
        slug: String(data.slug),
        environment: data.environment === 'live' ? 'live' : 'test',
        telebirrNumber: String(data.telebirrNumber),
        telebirrAccountName: String(data.telebirrAccountName),
        webhookUrl: data.webhookUrl ? String(data.webhookUrl) : undefined,
        returnUrl: data.returnUrl ? String(data.returnUrl) : undefined,
        publicKey: String(data.publicKey),
        secretKeyPrefix: String(data.secretKeyPrefix),
        secretKeyHash: String(data.secretKeyHash),
        androidPairingCode: String(data.androidPairingCode),
        status:
          data.status === 'paused' ||
          data.status === 'pending_approval' ||
          data.status === 'rejected'
            ? data.status
            : 'active',
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'projects');
  }

  try {
    const snap = await getDocs(
      query(collection(db, 'checkoutSessions'), where('ownerId', '==', uid), limit(50))
    );
    snap.forEach((d) => {
      const data = d.data();
      checkoutSessionsMap.set(String(data.txRef), {
        txRef: String(data.txRef),
        ownerId: String(data.ownerId),
        projectId: String(data.projectId),
        projectName: String(data.projectName),
        environment: data.environment === 'live' ? 'live' : 'test',
        amount: Number(data.amount),
        currency: 'ETB',
        merchantTelebirrNumber: String(data.merchantTelebirrNumber),
        merchantTelebirrName: String(data.merchantTelebirrName),
        description: data.description ? String(data.description) : undefined,
        telebirrRefNumber: data.telebirrRefNumber ? String(data.telebirrRefNumber) : undefined,
        status: data.status as TransactionStatus,
        returnUrl: data.returnUrl ? String(data.returnUrl) : undefined,
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
        submittedAt: data.submittedAt ? toIsoString(data.submittedAt) : undefined,
        confirmedAt: data.confirmedAt ? toIsoString(data.confirmedAt) : undefined,
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'checkoutSessions');
  }

  try {
    const snap = await getDocs(
      query(collection(db, 'transactions'), where('ownerId', '==', uid), limit(50))
    );
    snap.forEach((d) => {
      const data = d.data();
      const txRef = String(data.txRef);
      const session = checkoutSessionsMap.get(txRef);
      // Sync customer-submitted Telebirr reference from public checkout session if newer
      const effectiveStatus =
        session && data.status === 'awaiting_payment' && session.status === 'submitted_for_confirmation'
          ? 'submitted_for_confirmation'
          : (data.status as TransactionStatus);
      const effectiveRef =
        session?.telebirrRefNumber || (data.telebirrRefNumber ? String(data.telebirrRefNumber) : undefined);

      transactions.push({
        txRef,
        ownerId: String(data.ownerId),
        projectId: String(data.projectId),
        projectName: String(data.projectName),
        environment: data.environment === 'live' ? 'live' : 'test',
        amount: Number(data.amount),
        currency: 'ETB',
        telebirrPayToNumber: String(data.telebirrPayToNumber),
        telebirrPayToName: String(data.telebirrPayToName),
        customerName: String(data.customerName),
        customerEmail: data.customerEmail ? String(data.customerEmail) : undefined,
        payerPhone: data.payerPhone ? String(data.payerPhone) : undefined,
        description: data.description ? String(data.description) : undefined,
        telebirrRefNumber: effectiveRef,
        parsedSmsAmount:
          typeof data.parsedSmsAmount === 'number' ? Number(data.parsedSmsAmount) : undefined,
        status: effectiveStatus,
        webhookStatus: data.webhookStatus || 'none',
        returnUrl: data.returnUrl ? String(data.returnUrl) : undefined,
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
        submittedAt: session?.submittedAt ?? (data.submittedAt ? toIsoString(data.submittedAt) : undefined),
        confirmedAt: data.confirmedAt ? toIsoString(data.confirmedAt) : undefined,
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'transactions');
  }

  try {
    const snap = await getDocs(
      query(collection(db, 'smsConfirmations'), where('ownerId', '==', uid), limit(50))
    );
    snap.forEach((d) => {
      const data = d.data();
      smsConfirmations.push({
        id: String(data.id),
        ownerId: String(data.ownerId),
        projectId: String(data.projectId),
        txRef: data.txRef ? String(data.txRef) : undefined,
        rawSmsText: String(data.rawSmsText),
        senderAddress: data.senderAddress ? String(data.senderAddress) : undefined,
        parsedAmount:
          typeof data.parsedAmount === 'number' ? Number(data.parsedAmount) : undefined,
        parsedRefNumber: data.parsedRefNumber ? String(data.parsedRefNumber) : undefined,
        parsedSenderName: data.parsedSenderName ? String(data.parsedSenderName) : undefined,
        matchStatus: data.matchStatus,
        deviceId: data.deviceId ? String(data.deviceId) : undefined,
        createdAt: toIsoString(data.createdAt),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'smsConfirmations');
  }

  try {
    const snap = await getDocs(
      query(collection(db, 'webhookLogs'), where('ownerId', '==', uid), limit(50))
    );
    snap.forEach((d) => {
      const data = d.data();
      webhookLogs.push({
        id: String(data.id),
        ownerId: String(data.ownerId),
        projectId: String(data.projectId),
        txRef: String(data.txRef),
        event: data.event,
        targetUrl: String(data.targetUrl),
        httpStatus: Number(data.httpStatus),
        payloadSummary: String(data.payloadSummary),
        createdAt: toIsoString(data.createdAt),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'webhookLogs');
  }

  try {
    const snap = await getDocs(
      query(collection(db, 'receipts'), where('ownerId', '==', uid), limit(50))
    );
    snap.forEach((d) => {
      const data = d.data();
      receipts.push({
        id: String(data.id),
        receiptNumber: String(data.receiptNumber),
        txRef: String(data.txRef),
        ownerId: String(data.ownerId),
        projectId: String(data.projectId),
        projectName: String(data.projectName),
        environment: data.environment === 'live' ? 'live' : 'test',
        amount: Number(data.amount),
        currency: 'ETB',
        paymentMethod: 'telebirr',
        telebirrRefNumber: String(data.telebirrRefNumber),
        merchantTelebirrNumber: String(data.merchantTelebirrNumber),
        merchantTelebirrName: String(data.merchantTelebirrName),
        customerName: data.customerName ? String(data.customerName) : undefined,
        description: data.description ? String(data.description) : undefined,
        verifiedByDeviceId: String(data.verifiedByDeviceId),
        smsConfirmationId: data.smsConfirmationId
          ? String(data.smsConfirmationId)
          : undefined,
        verificationSource:
          data.verificationSource === 'sandbox_simulator' ||
          data.verificationSource === 'api_sms'
            ? data.verificationSource
            : 'android_sms',
        disclaimerText: RECEIPT_DISCLAIMER,
        verifiedAt: toIsoString(data.verifiedAt),
        createdAt: toIsoString(data.createdAt),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'receipts');
  }

  projects.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  transactions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  smsConfirmations.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  webhookLogs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  receipts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return { projects, transactions, smsConfirmations, webhookLogs, receipts };
}

export async function createFirestoreProject(
  uid: string,
  input: {
    name: string;
    environment: GatewayEnvironment;
    telebirrNumber: string;
    telebirrAccountName: string;
    webhookUrl?: string;
    returnUrl?: string;
  }
): Promise<{ project: MerchantProject; rawSecretKey: string }> {
  const { id, slug } = generateProjectId(input.name);
  const bundle = await generateProjectKeys(input.environment);
  const nowIso = new Date().toISOString();

  const cleanWebhook = (input.webhookUrl || '').trim().slice(0, 300);
  const cleanReturn = (input.returnUrl || '').trim().slice(0, 300);
  const cleanPhone = input.telebirrNumber.replace(/[\s-]/g, '').slice(0, 16);

  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    name: input.name.trim().slice(0, 80),
    slug,
    environment: input.environment,
    telebirrNumber: cleanPhone,
    telebirrAccountName: input.telebirrAccountName.trim().slice(0, 100),
    publicKey: bundle.publicKey,
    secretKeyPrefix: bundle.secretKeyPrefix,
    secretKeyHash: bundle.secretKeyHash,
    androidPairingCode: bundle.androidPairingCode,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (cleanWebhook) payload.webhookUrl = cleanWebhook;
  if (cleanReturn) payload.returnUrl = cleanReturn;

  try {
    await setDoc(doc(db, 'projects', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `projects/${id}`);
  }

  return {
    project: {
      id,
      ownerId: uid,
      name: input.name.trim().slice(0, 80),
      slug,
      environment: input.environment,
      telebirrNumber: cleanPhone,
      telebirrAccountName: input.telebirrAccountName.trim().slice(0, 100),
      webhookUrl: cleanWebhook || undefined,
      returnUrl: cleanReturn || undefined,
      publicKey: bundle.publicKey,
      secretKeyPrefix: bundle.secretKeyPrefix,
      secretKeyHash: bundle.secretKeyHash,
      androidPairingCode: bundle.androidPairingCode,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    rawSecretKey: bundle.secretKey,
  };
}

export async function rotateFirestoreProjectKeys(
  project: MerchantProject
): Promise<{ updated: MerchantProject; rawSecretKey: string }> {
  const bundle = await generateProjectKeys(project.environment);
  try {
    await updateDoc(doc(db, 'projects', project.id), {
      publicKey: bundle.publicKey,
      secretKeyPrefix: bundle.secretKeyPrefix,
      secretKeyHash: bundle.secretKeyHash,
      androidPairingCode: bundle.androidPairingCode,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${project.id}`);
  }

  return {
    updated: {
      ...project,
      publicKey: bundle.publicKey,
      secretKeyPrefix: bundle.secretKeyPrefix,
      secretKeyHash: bundle.secretKeyHash,
      androidPairingCode: bundle.androidPairingCode,
      updatedAt: new Date().toISOString(),
    },
    rawSecretKey: bundle.secretKey,
  };
}

export async function updateFirestoreProjectStatus(
  projectId: string,
  status: 'active' | 'paused'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}`);
  }
}

export async function deleteFirestoreProject(projectId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}`);
  }
}

export async function createFirestorePaymentSession(
  uid: string,
  project: MerchantProject,
  input: {
    amount: number;
    customerName: string;
    customerEmail?: string;
    description?: string;
    returnUrl?: string;
  }
): Promise<TransactionRecord> {
  const txRef = generateTxRef(project.slug);
  const nowIso = new Date().toISOString();
  const amount = Math.round(input.amount * 100) / 100;
  const cleanCustomer = input.customerName.trim().slice(0, 100);
  const cleanEmail = (input.customerEmail || '').trim().slice(0, 120);
  const cleanDesc = (input.description || '').trim().slice(0, 200);
  const cleanReturn = (input.returnUrl || project.returnUrl || '').trim().slice(0, 300);

  const txPayload: Record<string, unknown> = {
    txRef,
    ownerId: uid,
    projectId: project.id,
    projectName: project.name.slice(0, 80),
    environment: project.environment,
    amount,
    currency: 'ETB',
    telebirrPayToNumber: project.telebirrNumber.slice(0, 16),
    telebirrPayToName: project.telebirrAccountName.slice(0, 100),
    customerName: cleanCustomer,
    status: 'awaiting_payment',
    webhookStatus: 'none',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanEmail) txPayload.customerEmail = cleanEmail;
  if (cleanDesc) txPayload.description = cleanDesc;
  if (cleanReturn) txPayload.returnUrl = cleanReturn;

  const sessionPayload: Record<string, unknown> = {
    txRef,
    ownerId: uid,
    projectId: project.id,
    projectName: project.name.slice(0, 80),
    environment: project.environment,
    amount,
    currency: 'ETB',
    merchantTelebirrNumber: project.telebirrNumber.slice(0, 16),
    merchantTelebirrName: project.telebirrAccountName.slice(0, 100),
    status: 'awaiting_payment',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanDesc) sessionPayload.description = cleanDesc;
  if (cleanReturn) sessionPayload.returnUrl = cleanReturn;

  const batch = writeBatch(db);
  batch.set(doc(db, 'transactions', txRef), txPayload);
  batch.set(doc(db, 'checkoutSessions', txRef), sessionPayload);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `transactions/${txRef}`);
  }

  return {
    txRef,
    ownerId: uid,
    projectId: project.id,
    projectName: project.name,
    environment: project.environment,
    amount,
    currency: 'ETB',
    telebirrPayToNumber: project.telebirrNumber,
    telebirrPayToName: project.telebirrAccountName,
    customerName: cleanCustomer,
    customerEmail: cleanEmail || undefined,
    description: cleanDesc || undefined,
    status: 'awaiting_payment',
    webhookStatus: 'none',
    returnUrl: cleanReturn || undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function getPublicCheckoutSession(
  txRef: string
): Promise<CheckoutSessionRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'checkoutSessions', txRef));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      txRef: String(data.txRef),
      ownerId: String(data.ownerId),
      projectId: String(data.projectId),
      projectName: String(data.projectName),
      environment: data.environment === 'live' ? 'live' : 'test',
      amount: Number(data.amount),
      currency: 'ETB',
      merchantTelebirrNumber: String(data.merchantTelebirrNumber),
      merchantTelebirrName: String(data.merchantTelebirrName),
      description: data.description ? String(data.description) : undefined,
      telebirrRefNumber: data.telebirrRefNumber ? String(data.telebirrRefNumber) : undefined,
      status: data.status as TransactionStatus,
      returnUrl: data.returnUrl ? String(data.returnUrl) : undefined,
      createdAt: toIsoString(data.createdAt),
      updatedAt: toIsoString(data.updatedAt),
      submittedAt: data.submittedAt ? toIsoString(data.submittedAt) : undefined,
      confirmedAt: data.confirmedAt ? toIsoString(data.confirmedAt) : undefined,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `checkoutSessions/${txRef}`);
  }
}

export async function submitCustomerTelebirrRef(
  txRef: string,
  telebirrRefRaw: string
): Promise<string> {
  const normalizedRef = normalizeTelebirrRef(telebirrRefRaw).slice(0, 40);
  try {
    await updateDoc(doc(db, 'checkoutSessions', txRef), {
      telebirrRefNumber: normalizedRef,
      status: 'submitted_for_confirmation',
      submittedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `checkoutSessions/${txRef}`);
  }
  return normalizedRef;
}

export async function ensureFirestoreReceiptForPaidTransaction(
  uid: string,
  tx: TransactionRecord
): Promise<ReceiptRecord> {
  if (tx.status !== 'paid') {
    throw new Error('Receipts can only be generated for verified paid transactions.');
  }
  const ref = doc(db, 'receipts', tx.txRef);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const data = existingSnap.data();
      return {
        id: String(data.id),
        receiptNumber: String(data.receiptNumber),
        txRef: String(data.txRef),
        ownerId: String(data.ownerId),
        projectId: String(data.projectId),
        projectName: String(data.projectName),
        environment: data.environment === 'live' ? 'live' : 'test',
        amount: Number(data.amount),
        currency: 'ETB',
        paymentMethod: 'telebirr',
        telebirrRefNumber: String(data.telebirrRefNumber),
        merchantTelebirrNumber: String(data.merchantTelebirrNumber),
        merchantTelebirrName: String(data.merchantTelebirrName),
        customerName: data.customerName ? String(data.customerName) : undefined,
        description: data.description ? String(data.description) : undefined,
        verifiedByDeviceId: String(data.verifiedByDeviceId),
        smsConfirmationId: data.smsConfirmationId
          ? String(data.smsConfirmationId)
          : undefined,
        verificationSource:
          data.verificationSource === 'sandbox_simulator' ||
          data.verificationSource === 'api_sms'
            ? data.verificationSource
            : 'android_sms',
        disclaimerText: RECEIPT_DISCLAIMER,
        verifiedAt: toIsoString(data.verifiedAt),
        createdAt: toIsoString(data.createdAt),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `receipts/${tx.txRef}`);
  }

  const receipt = issueVerifiedReceipt(tx, {
    verifiedByDeviceId: 'android-telebirr-verifier',
    verificationSource: 'android_sms',
  });

  const payload: Record<string, unknown> = {
    id: receipt.id,
    receiptNumber: receipt.receiptNumber,
    txRef: receipt.txRef,
    ownerId: uid,
    projectId: receipt.projectId,
    projectName: receipt.projectName,
    environment: receipt.environment,
    amount: receipt.amount,
    currency: 'ETB',
    paymentMethod: 'telebirr',
    telebirrRefNumber: receipt.telebirrRefNumber,
    merchantTelebirrNumber: receipt.merchantTelebirrNumber,
    merchantTelebirrName: receipt.merchantTelebirrName,
    verifiedByDeviceId: receipt.verifiedByDeviceId,
    verificationSource: receipt.verificationSource,
    disclaimerText: RECEIPT_DISCLAIMER,
    verifiedAt: Timestamp.fromDate(new Date(receipt.verifiedAt)),
    createdAt: serverTimestamp(),
  };
  if (receipt.customerName) payload.customerName = receipt.customerName;
  if (receipt.description) payload.description = receipt.description;

  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `receipts/${tx.txRef}`);
  }

  return receipt;
}

export async function processFirestoreSmsConfirmation(
  uid: string,
  project: MerchantProject,
  transactions: TransactionRecord[],
  smsText: string,
  deviceId = 'android-telebirr-listener'
): Promise<{
  confirmation: SmsConfirmationRecord;
  updatedTransaction?: TransactionRecord;
  webhookLog?: WebhookLogRecord;
  receipt?: ReceiptRecord;
  matchReason: string;
}> {
  const parsed = parseTelebirrSms(smsText);
  const projectTxs = transactions.filter((t) => t.projectId === project.id);
  const match = matchPaymentWithSms(parsed, projectTxs);
  const nowIso = new Date().toISOString();
  const confId = `sms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  const confDoc: Record<string, unknown> = {
    id: confId,
    ownerId: uid,
    projectId: project.id,
    rawSmsText: smsText.trim().slice(0, 1000),
    senderAddress: 'telebirr',
    matchStatus: match.matchStatus,
    deviceId: deviceId.slice(0, 80),
    createdAt: serverTimestamp(),
  };
  if (match.matchedTxRef) confDoc.txRef = match.matchedTxRef;
  if (parsed.amount !== null) confDoc.parsedAmount = parsed.amount;
  if (parsed.referenceNumber) confDoc.parsedRefNumber = parsed.referenceNumber;
  if (parsed.senderName) confDoc.parsedSenderName = parsed.senderName.slice(0, 100);

  const batch = writeBatch(db);
  batch.set(doc(db, 'smsConfirmations', confId), confDoc);

  let updatedTransaction: TransactionRecord | undefined;
  let webhookLog: WebhookLogRecord | undefined;
  let receipt: ReceiptRecord | undefined;

  if (
    match.matchedTxRef &&
    (match.matchStatus === 'matched' || match.matchStatus === 'amount_mismatch')
  ) {
    const existingTx = projectTxs.find((t) => t.txRef === match.matchedTxRef);
    if (existingTx && !['paid', 'failed', 'expired'].includes(existingTx.status)) {
      const nextStatus: TransactionStatus =
        match.matchStatus === 'matched' ? 'paid' : 'amount_mismatch';
      const webhookTarget = project.webhookUrl || 'https://webhook.local/unconfigured';
      const webhookEvent =
        nextStatus === 'paid' ? 'charge.success' : 'charge.mismatch';
      const webhookStatus = project.webhookUrl ? 'delivered' : 'none';

      batch.update(doc(db, 'transactions', existingTx.txRef), {
        telebirrRefNumber: parsed.referenceNumber ?? existingTx.telebirrRefNumber ?? '',
        parsedSmsAmount: parsed.amount ?? 0,
        status: nextStatus,
        webhookStatus,
        confirmedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'checkoutSessions', existingTx.txRef), {
        telebirrRefNumber: parsed.referenceNumber ?? existingTx.telebirrRefNumber ?? '',
        status: nextStatus,
        confirmedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (project.webhookUrl) {
        const logId = `wh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        const summary = JSON.stringify({
          event: webhookEvent,
          tx_ref: existingTx.txRef,
          amount: existingTx.amount,
          paid_amount: parsed.amount,
          telebirr_ref: parsed.referenceNumber,
        }).slice(0, 500);

        batch.set(doc(db, 'webhookLogs', logId), {
          id: logId,
          ownerId: uid,
          projectId: project.id,
          txRef: existingTx.txRef,
          event: webhookEvent,
          targetUrl: webhookTarget.slice(0, 300),
          httpStatus: 200,
          payloadSummary: summary,
          createdAt: serverTimestamp(),
        });

        webhookLog = {
          id: logId,
          ownerId: uid,
          projectId: project.id,
          txRef: existingTx.txRef,
          event: webhookEvent,
          targetUrl: webhookTarget,
          httpStatus: 200,
          payloadSummary: summary,
          createdAt: nowIso,
        };
      }

      updatedTransaction = {
        ...existingTx,
        telebirrRefNumber: parsed.referenceNumber ?? existingTx.telebirrRefNumber,
        parsedSmsAmount: parsed.amount ?? undefined,
        status: nextStatus,
        webhookStatus,
        confirmedAt: nowIso,
        updatedAt: nowIso,
      };

      if (nextStatus === 'paid') {
        receipt = issueVerifiedReceipt(updatedTransaction, {
          verifiedByDeviceId: deviceId.slice(0, 80),
          smsConfirmationId: confId,
          verificationSource: 'android_sms',
          verifiedAt: nowIso,
          createdAt: nowIso,
        });

        const receiptDoc: Record<string, unknown> = {
          id: receipt.id,
          receiptNumber: receipt.receiptNumber,
          txRef: receipt.txRef,
          ownerId: uid,
          projectId: receipt.projectId,
          projectName: receipt.projectName,
          environment: receipt.environment,
          amount: receipt.amount,
          currency: 'ETB',
          paymentMethod: 'telebirr',
          telebirrRefNumber: receipt.telebirrRefNumber,
          merchantTelebirrNumber: receipt.merchantTelebirrNumber,
          merchantTelebirrName: receipt.merchantTelebirrName,
          verifiedByDeviceId: receipt.verifiedByDeviceId,
          smsConfirmationId: confId,
          verificationSource: 'android_sms',
          disclaimerText: RECEIPT_DISCLAIMER,
          verifiedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        };
        if (receipt.customerName) receiptDoc.customerName = receipt.customerName;
        if (receipt.description) receiptDoc.description = receipt.description;

        batch.set(doc(db, 'receipts', existingTx.txRef), receiptDoc);
      }
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `smsConfirmations/${confId}`);
  }

  return {
    confirmation: {
      id: confId,
      ownerId: uid,
      projectId: project.id,
      txRef: match.matchedTxRef,
      rawSmsText: smsText.trim(),
      senderAddress: 'telebirr',
      parsedAmount: parsed.amount ?? undefined,
      parsedRefNumber: parsed.referenceNumber ?? undefined,
      parsedSenderName: parsed.senderName ?? undefined,
      matchStatus: match.matchStatus,
      deviceId,
      createdAt: nowIso,
    },
    updatedTransaction,
    webhookLog,
    receipt,
    matchReason: match.reason,
  };
}
