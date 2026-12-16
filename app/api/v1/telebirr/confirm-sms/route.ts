import { NextRequest, NextResponse } from 'next/server';
import { isValidGatewaySecretKeyFormat } from '@/lib/api-keys';
import { ensureAuthStoreReady } from '@/lib/auth-server';
import {
  ensureGatewaySecretsReady,
  extractBearerToken,
  getMemoryStore,
} from '@/lib/server-gateway';
import {
  matchPaymentWithSms,
  parseTelebirrSms,
  type MatchCandidateTransaction,
} from '@/lib/telebirr-parser';
import {
  issueVerifiedPublicReceiptFromSession,
  issueVerifiedReceipt,
} from '@/lib/receipts';
import {
  ensureWorkspaceStoreReady,
  flushWorkspacePersistence,
  loadWorkspaceState,
  persistIncomingSmsQueue,
  syncExternalSmsUpdate,
} from '@/lib/workspace-server';

const PAIRING_CODE_PATTERN = /^BG-ANDR-[A-Z0-9]{8,32}$/;

export async function GET(req: NextRequest) {
  await Promise.all([
    ensureAuthStoreReady(),
    ensureWorkspaceStoreReady(),
    ensureGatewaySecretsReady(),
  ]);
  const pairingCode = req.headers.get('x-android-pairing-code')?.trim() || '';
  if (!PAIRING_CODE_PATTERN.test(pairingCode)) {
    return NextResponse.json(
      {
        status: 'failed',
        message: 'Valid X-Android-Pairing-Code header is required.',
      },
      { status: 401 }
    );
  }

  const store = getMemoryStore();
  const receipts = store.incomingSms.get(pairingCode) ?? [];
  return NextResponse.json({ receipts });
}

export async function POST(req: NextRequest) {
  await Promise.all([
    ensureAuthStoreReady(),
    ensureWorkspaceStoreReady(),
    ensureGatewaySecretsReady(),
  ]);
  const secretKey = extractBearerToken(req.headers.get('authorization'));
  const pairingCode = req.headers.get('x-android-pairing-code')?.trim() || '';

  const hasValidSecret = secretKey ? isValidGatewaySecretKeyFormat(secretKey) : false;
  const hasValidPairing = PAIRING_CODE_PATTERN.test(pairingCode);

  if (!hasValidSecret && !hasValidPairing) {
    return NextResponse.json(
      {
        status: 'failed',
        message:
          'Authentication required. Provide Authorization: Bearer BG-SECK_... or X-Android-Pairing-Code: BG-ANDR-...',
      },
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { status: 'failed', message: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const smsText = typeof body.sms_text === 'string' ? body.sms_text.trim().slice(0, 1000) : '';
  if (smsText.length < 10) {
    return NextResponse.json(
      { status: 'failed', message: 'sms_text is required (min 10 characters).' },
      { status: 400 }
    );
  }

  const senderAddress =
    typeof body.sender_address === 'string' ? body.sender_address.trim().slice(0, 60) : 'telebirr';
  const deviceId =
    typeof body.device_id === 'string' ? body.device_id.trim().slice(0, 80) : 'android-telebirr-device';

  const parsed = parseTelebirrSms(smsText);
  if (!parsed.ok) {
    return NextResponse.json(
      {
        status: 'parse_error',
        message: parsed.reason ?? 'Could not parse Telebirr SMS.',
        parsed,
      },
      { status: 422 }
    );
  }

  const state = loadWorkspaceState();
  const store = getMemoryStore();

  if (hasValidPairing) {
    const pairedProject = state.projects.find(
      (p) => p.androidPairingCode === pairingCode
    );
    if (pairedProject && pairedProject.status !== 'active') {
      return NextResponse.json(
        {
          status: 'failed',
          message:
            pairedProject.status === 'pending_approval'
              ? 'Project is awaiting Master User approval.'
              : 'Project is not active.',
        },
        { status: 403 }
      );
    }

    const existingList = store.incomingSms.get(pairingCode) ?? [];
    const receiptId = `rcpt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const nextList = [
      {
        id: receiptId,
        pairingCode,
        smsText,
        senderAddress,
        deviceId,
        receivedAt: new Date().toISOString(),
      },
      ...existingList,
    ].slice(0, 50);
    store.incomingSms.set(pairingCode, nextList);
    persistIncomingSmsQueue();
  }

  const extraCandidates: MatchCandidateTransaction[] = Array.isArray(body.candidates)
    ? body.candidates
        .filter((c): c is MatchCandidateTransaction => Boolean(c && typeof c.txRef === 'string'))
        .slice(0, 50)
    : [];

  const candidateMap = new Map<string, MatchCandidateTransaction>();

  // 1. Durable workspace transactions
  for (const t of state.transactions) {
    candidateMap.set(t.txRef, {
      txRef: t.txRef,
      projectId: t.projectId,
      amount: t.amount,
      status: t.status,
      telebirrRefNumber: t.telebirrRefNumber,
      customerName: t.customerName,
    });
  }

  // 2. Active memory transactions
  for (const t of store.transactions.values()) {
    candidateMap.set(t.txRef, {
      txRef: t.txRef,
      projectId: t.projectId,
      amount: t.amount,
      status: t.status,
      telebirrRefNumber: t.telebirrRefNumber,
      customerName: t.customerName,
    });
  }

  // 3. Checkout sessions
  for (const s of store.sessions.values()) {
    const existing = candidateMap.get(s.txRef);
    candidateMap.set(s.txRef, {
      txRef: s.txRef,
      projectId: s.projectId,
      amount: s.amount,
      status: s.status,
      telebirrRefNumber: s.telebirrRefNumber || existing?.telebirrRefNumber,
      customerName: existing?.customerName,
    });
  }

  // 4. Extra candidates from request body
  for (const c of extraCandidates) {
    if (!candidateMap.has(c.txRef)) {
      candidateMap.set(c.txRef, c);
    }
  }

  const match = matchPaymentWithSms(parsed, Array.from(candidateMap.values()));

  let generatedReceipt = match.matchedTxRef ? store.receipts.get(match.matchedTxRef) : undefined;

  if (match.matchedTxRef && (match.matchStatus === 'matched' || match.matchStatus === 'amount_mismatch')) {
    const nextStatus = match.matchStatus === 'matched' ? 'paid' : 'amount_mismatch';
    const nowIso = new Date().toISOString();
    
    // Update or populate session
    let existingSession = store.sessions.get(match.matchedTxRef);
    if (!existingSession) {
      const tx = state.transactions.find((t) => t.txRef === match.matchedTxRef);
      if (tx) {
        existingSession = {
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
          telebirrRefNumber: parsed.referenceNumber ?? tx.telebirrRefNumber,
          status: nextStatus,
          returnUrl: tx.returnUrl,
          createdAt: tx.createdAt,
          updatedAt: nowIso,
          confirmedAt: nowIso,
        };
        store.sessions.set(match.matchedTxRef, existingSession);
      }
    } else if (!['paid', 'failed', 'expired'].includes(existingSession.status)) {
      existingSession = {
        ...existingSession,
        status: nextStatus,
        telebirrRefNumber: parsed.referenceNumber ?? existingSession.telebirrRefNumber,
        confirmedAt: nowIso,
        updatedAt: nowIso,
      };
      store.sessions.set(match.matchedTxRef, existingSession);
    }

    // Update or populate transaction
    let existingTx = store.transactions.get(match.matchedTxRef);
    if (!existingTx) {
      const tx = state.transactions.find((t) => t.txRef === match.matchedTxRef);
      if (tx) {
        existingTx = {
          ...tx,
          status: nextStatus,
          parsedSmsAmount: parsed.amount ?? undefined,
          telebirrRefNumber: parsed.referenceNumber ?? tx.telebirrRefNumber,
          confirmedAt: nowIso,
          updatedAt: nowIso,
        };
        store.transactions.set(match.matchedTxRef, existingTx);
      }
    } else if (!['paid', 'failed', 'expired'].includes(existingTx.status)) {
      existingTx = {
        ...existingTx,
        status: nextStatus,
        parsedSmsAmount: parsed.amount ?? undefined,
        telebirrRefNumber: parsed.referenceNumber ?? existingTx.telebirrRefNumber,
        confirmedAt: nowIso,
        updatedAt: nowIso,
      };
      store.transactions.set(match.matchedTxRef, existingTx);
    }

    // Update state.transactions directly
    const txIndex = state.transactions.findIndex((t) => t.txRef === match.matchedTxRef);
    if (txIndex !== -1) {
      const tx = state.transactions[txIndex];
      state.transactions[txIndex] = {
        ...tx,
        status: nextStatus,
        parsedSmsAmount: parsed.amount ?? undefined,
        telebirrRefNumber: parsed.referenceNumber ?? tx.telebirrRefNumber,
        confirmedAt: nowIso,
        updatedAt: nowIso,
      };
    }

    if (nextStatus === 'paid' && !store.receipts.has(match.matchedTxRef)) {
      if (existingTx && existingTx.status === 'paid') {
        generatedReceipt = issueVerifiedReceipt(existingTx, {
          verifiedByDeviceId: deviceId,
          verificationSource: 'api_sms',
          verifiedAt: nowIso,
          createdAt: nowIso,
        });
        store.receipts.set(match.matchedTxRef, generatedReceipt);
      } else if (existingSession && existingSession.status === 'paid') {
        generatedReceipt = issueVerifiedPublicReceiptFromSession(existingSession);
        generatedReceipt.verifiedByDeviceId = deviceId;
        generatedReceipt.verificationSource = 'api_sms';
        store.receipts.set(match.matchedTxRef, generatedReceipt);
      }
      if (generatedReceipt && !state.receipts.some((r) => r.txRef === match.matchedTxRef)) {
        state.receipts = [generatedReceipt, ...state.receipts];
      }
    }

    syncExternalSmsUpdate(match.matchedTxRef);
  }

  await flushWorkspacePersistence();

  return NextResponse.json({
    status: match.matchStatus === 'matched' ? 'confirmed' : match.matchStatus,
    message: match.reason,
    parsed,
    match,
    device_id: deviceId,
    receipt: generatedReceipt
      ? {
          receipt_number: generatedReceipt.receiptNumber,
          disclaimer: generatedReceipt.disclaimerText,
        }
      : null,
  });
}
