import { NextRequest, NextResponse } from 'next/server';
import { isValidGatewaySecretKeyFormat } from '@/lib/api-keys';
import { ensureAuthStoreReady } from '@/lib/auth-server';
import {
  ensureGatewaySecretsReady,
  extractBearerToken,
  getMemoryStore,
  isValidTxRefParam,
} from '@/lib/server-gateway';
import {
  ensureWorkspaceStoreReady,
  findWorkspaceProjectBySecretKey,
  loadWorkspaceState,
} from '@/lib/workspace-server';

import { withDatabaseGuard } from '@/lib/api-db-guard';

export function GET(
  req: NextRequest,
  context: { params: Promise<{ txRef: string }> }
) {
  return withDatabaseGuard(async () => {
  await Promise.all([
    ensureAuthStoreReady(),
    ensureWorkspaceStoreReady(),
    ensureGatewaySecretsReady(),
  ]);
  const secretKey = extractBearerToken(req.headers.get('authorization'));
  if (!secretKey || !isValidGatewaySecretKeyFormat(secretKey)) {
    return NextResponse.json(
      {
        status: 'failed',
        message: 'Invalid or missing Secret API Key.',
      },
      { status: 401 }
    );
  }

  const matchedProject = await findWorkspaceProjectBySecretKey(secretKey);
  if (!matchedProject) {
    return NextResponse.json(
      {
        status: 'failed',
        message: 'Unrecognized Secret API Key.',
      },
      { status: 401 }
    );
  }

  const { txRef } = await context.params;
  if (!isValidTxRefParam(txRef)) {
    return NextResponse.json(
      { status: 'failed', message: 'Invalid transaction reference format.' },
      { status: 400 }
    );
  }

  const state = loadWorkspaceState();
  const store = getMemoryStore();
  const tx =
    state.transactions.find((t) => t.txRef === txRef) ??
    store.transactions.get(txRef);
  const session = store.sessions.get(txRef);

  const txProjectId = tx?.projectId ?? session?.projectId;
  if ((!tx && !session) || txProjectId !== matchedProject.id) {
    return NextResponse.json(
      {
        status: 'failed',
        message: `Transaction ${txRef} was not found.`,
      },
      { status: 404 }
    );
  }

  const rawStatus = tx?.status ?? session?.status ?? 'awaiting_payment';
  const chapaStatus =
    rawStatus === 'paid'
      ? 'success'
      : rawStatus === 'amount_mismatch' || rawStatus === 'failed' || rawStatus === 'expired'
        ? 'failed'
        : 'pending';
  const amount = tx?.amount ?? session?.amount ?? 0;
  const reference = tx?.telebirrRefNumber ?? session?.telebirrRefNumber ?? null;
  const receipt =
    state.receipts.find((r) => r.txRef === txRef) ?? store.receipts.get(txRef);

  return NextResponse.json({
    message: 'Payment details fetched',
    status: 'success',
    data: {
      tx_ref: txRef,
      project_id: session?.projectId ?? tx?.projectId,
      amount,
      currency: 'ETB',
      payment_method: 'telebirr',
      status: chapaStatus,
      gateway_status: rawStatus,
      reference,
      receipt_number: receipt?.receiptNumber ?? null,
      customer_name: tx?.customerName ?? null,
      created_at: session?.createdAt ?? tx?.createdAt,
      confirmed_at: session?.confirmedAt ?? tx?.confirmedAt ?? null,
    },
  });
  }, 'v1');
}
