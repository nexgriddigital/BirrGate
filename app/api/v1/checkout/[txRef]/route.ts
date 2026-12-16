import { NextRequest, NextResponse } from 'next/server';
import { normalizeTelebirrRef } from '@/lib/telebirr-parser';
import {
  ensureGatewaySecretsReady,
  getMemoryStore,
  isSafePublicHttpUrl,
  isValidTxRefParam,
  signCheckoutToken,
  verifyCheckoutToken,
} from '@/lib/server-gateway';
import {
  ensureWorkspaceStoreReady,
  flushWorkspacePersistence,
  loadWorkspaceState,
  syncPublicCheckoutSubmission,
} from '@/lib/workspace-server';
import type { CheckoutSessionRecord } from '@/lib/types';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ txRef: string }> }
) {
  await Promise.all([
    ensureWorkspaceStoreReady(),
    ensureGatewaySecretsReady(),
  ]);
  const { txRef } = await context.params;
  if (!isValidTxRefParam(txRef)) {
    return NextResponse.json({ error: 'Invalid txRef' }, { status: 400 });
  }

  const state = loadWorkspaceState();
  const store = getMemoryStore();
  let session = store.sessions.get(txRef) ?? null;

  const token = req.nextUrl.searchParams.get('session');
  if (!session && token) {
    const verified = verifyCheckoutToken(token);
    if (verified && verified.txRef === txRef) {
      store.sessions.set(txRef, verified);
      session = verified;
    }
  }

  const tx = state.transactions.find((t) => t.txRef === txRef);
  if (tx) {
    if (!session) {
      session = {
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
      };
      store.sessions.set(txRef, session);
    } else if (
      tx.status !== session.status &&
      ['paid', 'amount_mismatch', 'failed'].includes(tx.status)
    ) {
      session = {
        ...session,
        status: tx.status,
        telebirrRefNumber: tx.telebirrRefNumber || session.telebirrRefNumber,
        confirmedAt: tx.confirmedAt || session.confirmedAt,
        updatedAt: tx.updatedAt || session.updatedAt,
      };
      store.sessions.set(txRef, session);
    }
  }

  if (!session) {
    if (req.nextUrl.searchParams.get('strict') === '1') {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }
    return NextResponse.json({ found: false, session: null }, { status: 200 });
  }

  return NextResponse.json({ found: true, session });
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ txRef: string }> }
) {
  await Promise.all([
    ensureWorkspaceStoreReady(),
    ensureGatewaySecretsReady(),
  ]);
  const { txRef } = await context.params;
  if (!isValidTxRefParam(txRef) || txRef.length < 16) {
    return NextResponse.json({ error: 'Invalid txRef' }, { status: 400 });
  }

  loadWorkspaceState();
  const store = getMemoryStore();
  const existing = store.sessions.get(txRef);
  if (existing) {
    return NextResponse.json({
      session: existing,
      checkoutToken: signCheckoutToken(existing),
    });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const amount = Number(body.amount);
  const projectId =
    typeof body.projectId === 'string' ? body.projectId.trim().slice(0, 128) : '';
  const projectName =
    typeof body.projectName === 'string' ? body.projectName.trim().slice(0, 80) : '';
  const merchantTelebirrNumber =
    typeof body.merchantTelebirrNumber === 'string'
      ? body.merchantTelebirrNumber.replace(/[\s-]/g, '').slice(0, 16)
      : '';
  const merchantTelebirrName =
    typeof body.merchantTelebirrName === 'string'
      ? body.merchantTelebirrName.trim().slice(0, 100)
      : '';

  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > 10_000_000 ||
    !projectId ||
    !projectName ||
    merchantTelebirrNumber.length < 10 ||
    !merchantTelebirrName
  ) {
    return NextResponse.json(
      { error: 'Missing or invalid checkout session fields.' },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();
  const rawReturnUrl =
    typeof body.returnUrl === 'string' ? body.returnUrl.trim().slice(0, 300) : '';
  const safeReturnUrl =
    rawReturnUrl && isSafePublicHttpUrl(rawReturnUrl) ? rawReturnUrl : undefined;

  const session: CheckoutSessionRecord = {
    txRef,
    ownerId: 'usr_master_amanueal',
    projectId,
    projectName,
    environment: body.environment === 'live' ? 'live' : 'test',
    amount: Math.round(amount * 100) / 100,
    currency: 'ETB',
    merchantTelebirrNumber,
    merchantTelebirrName,
    description:
      typeof body.description === 'string' && body.description.trim()
        ? body.description.trim().slice(0, 200)
        : undefined,
    status: 'awaiting_payment',
    returnUrl: safeReturnUrl,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  store.sessions.set(txRef, session);
  return NextResponse.json({
    session,
    checkoutToken: signCheckoutToken(session),
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ txRef: string }> }
) {
  await Promise.all([
    ensureWorkspaceStoreReady(),
    ensureGatewaySecretsReady(),
  ]);
  const { txRef } = await context.params;
  if (!isValidTxRefParam(txRef)) {
    return NextResponse.json({ error: 'Invalid txRef' }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const refRaw = typeof body.telebirrRefNumber === 'string' ? body.telebirrRefNumber : '';
  const normalized = normalizeTelebirrRef(refRaw);
  if (normalized.length < 4 || normalized.length > 40) {
    return NextResponse.json(
      { error: 'Telebirr reference number must be 4-40 alphanumeric characters.' },
      { status: 400 }
    );
  }

  const state = loadWorkspaceState();
  const store = getMemoryStore();
  let session = store.sessions.get(txRef) ?? null;
  if (!session && typeof body.sessionToken === 'string') {
    const verified = verifyCheckoutToken(body.sessionToken);
    if (verified && verified.txRef === txRef) {
      session = verified;
    }
  }

  if (!session) {
    const tx = state.transactions.find((t) => t.txRef === txRef);
    if (tx) {
      session = {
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
      };
      store.sessions.set(txRef, session);
    }
  }

  if (!session) {
    return NextResponse.json({ error: 'Session not found' }, { status: 404 });
  }

  if (['paid', 'failed', 'expired'].includes(session.status)) {
    return NextResponse.json(
      { error: `Session is already ${session.status}.` },
      { status: 409 }
    );
  }

  const nowIso = new Date().toISOString();
  const updated = {
    ...session,
    telebirrRefNumber: normalized,
    status: 'submitted_for_confirmation' as const,
    submittedAt: nowIso,
    updatedAt: nowIso,
  };
  store.sessions.set(txRef, updated);

  const tx = store.transactions.get(txRef);
  if (tx) {
    store.transactions.set(txRef, {
      ...tx,
      telebirrRefNumber: normalized,
      status: 'submitted_for_confirmation',
      submittedAt: nowIso,
      updatedAt: nowIso,
    });
  }

  syncPublicCheckoutSubmission(txRef, normalized, nowIso);
  await flushWorkspacePersistence();

  return NextResponse.json({ session: updated });
}
