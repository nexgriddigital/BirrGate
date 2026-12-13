import { NextRequest, NextResponse } from 'next/server';
import { normalizeTelebirrRef } from '@/lib/telebirr-parser';
import {
  getMemoryStore,
  isValidTxRefParam,
  verifyCheckoutToken,
} from '@/lib/server-gateway';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ txRef: string }> }
) {
  const { txRef } = await context.params;
  if (!isValidTxRefParam(txRef)) {
    return NextResponse.json({ error: 'Invalid txRef' }, { status: 400 });
  }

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

  if (!session) {
    if (req.nextUrl.searchParams.get('strict') === '1') {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }
    return NextResponse.json({ found: false, session: null }, { status: 200 });
  }

  return NextResponse.json({ found: true, session });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ txRef: string }> }
) {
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

  const store = getMemoryStore();
  let session = store.sessions.get(txRef) ?? null;
  if (!session && typeof body.sessionToken === 'string') {
    const verified = verifyCheckoutToken(body.sessionToken);
    if (verified && verified.txRef === txRef) {
      session = verified;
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

  return NextResponse.json({ session: updated });
}
