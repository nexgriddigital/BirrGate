import { NextRequest, NextResponse } from 'next/server';
import {
  generateTxRef,
  isValidGatewaySecretKeyFormat,
} from '@/lib/api-keys';
import {
  ensureGatewaySecretsReady,
  extractBearerToken,
  getMemoryStore,
  getPublicRequestOrigin,
  isSafePublicHttpUrl,
  signCheckoutToken,
} from '@/lib/server-gateway';
import {
  ensureWorkspaceStoreReady,
  findWorkspaceProjectBySecretKey,
  flushWorkspacePersistence,
  loadWorkspaceState,
  registerApiInitializedTransaction,
} from '@/lib/workspace-server';
import { ensureAuthStoreReady, getGatewaySettings } from '@/lib/auth-server';
import { withDatabaseGuard } from '@/lib/api-db-guard';
import type { CheckoutSessionRecord, TransactionRecord } from '@/lib/types';

export function POST(req: NextRequest) {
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
        message:
          'Invalid or missing Secret API Key. Pass Authorization: Bearer BG-SECK_TEST-... or BG-SECK_LIVE-...',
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
  if (matchedProject.status !== 'active') {
    return NextResponse.json(
      {
        status: 'failed',
        message:
          matchedProject.status === 'pending_approval'
            ? 'Project is awaiting Master User (Amanueal_G) approval.'
            : 'Project is paused or rejected and cannot initialize payments.',
      },
      { status: 403 }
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

  const rawAmount = Number(body.amount);
  const currency = typeof body.currency === 'string' ? body.currency.toUpperCase().trim() : 'ETB';
  const email = typeof body.email === 'string' ? body.email.trim().slice(0, 120) : '';
  const firstName = typeof body.first_name === 'string' ? body.first_name.trim() : '';
  const lastName = typeof body.last_name === 'string' ? body.last_name.trim() : '';
  const customerName =
    [firstName, lastName].filter(Boolean).join(' ').slice(0, 100) ||
    (typeof body.customer_name === 'string' ? body.customer_name.trim().slice(0, 100) : 'Telebirr Customer');

  if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 10_000_000) {
    return NextResponse.json(
      { status: 'failed', message: 'Amount must be a positive number up to 10,000,000 ETB.' },
      { status: 400 }
    );
  }

  if (currency !== 'ETB') {
    return NextResponse.json(
      {
        status: 'failed',
        message: 'BirrGate supports Telebirr payments in ETB only.',
      },
      { status: 400 }
    );
  }

  const providedTxRef = typeof body.tx_ref === 'string' ? body.tx_ref.trim() : '';
  if (providedTxRef && !/^[a-zA-Z0-9_\-]{16,128}$/.test(providedTxRef)) {
    return NextResponse.json(
      {
        status: 'failed',
        message: 'tx_ref must be 16-128 characters matching ^[a-zA-Z0-9_-]+$.',
      },
      { status: 400 }
    );
  }

  const settings = getGatewaySettings();
  const rawReturnUrl =
    typeof body.return_url === 'string'
      ? body.return_url.trim().slice(0, 300)
      : matchedProject?.returnUrl || settings.defaultReturnUrl || '';
  if (rawReturnUrl && !isSafePublicHttpUrl(rawReturnUrl)) {
    return NextResponse.json(
      { status: 'failed', message: 'return_url must be a valid public http/https URL.' },
      { status: 400 }
    );
  }

  const rawCallbackUrl =
    typeof body.callback_url === 'string'
      ? body.callback_url.trim().slice(0, 300)
      : typeof body.webhook_url === 'string'
        ? body.webhook_url.trim().slice(0, 300)
        : '';
  if (rawCallbackUrl && !isSafePublicHttpUrl(rawCallbackUrl)) {
    return NextResponse.json(
      { status: 'failed', message: 'callback_url must be a valid public http/https URL.' },
      { status: 400 }
    );
  }

  const telebirrNumberRaw = matchedProject.telebirrNumber;
  const telebirrName = matchedProject.telebirrAccountName;
  const projectId = matchedProject.id;
  const projectName = matchedProject.name;
  const ownerId = matchedProject.ownerId;

  const customization =
    body.customization && typeof body.customization === 'object'
      ? (body.customization as Record<string, unknown>)
      : {};
  const description =
    typeof customization.description === 'string'
      ? customization.description.trim().slice(0, 200)
      : typeof customization.title === 'string'
        ? customization.title.trim().slice(0, 200)
        : typeof body.description === 'string'
          ? body.description.trim().slice(0, 200)
          : undefined;

  const environment = matchedProject.environment;
  const txRef = providedTxRef || generateTxRef('bg_tx');
  const workspaceState = loadWorkspaceState();
  const memStore = getMemoryStore();
  if (
    workspaceState.transactions.some((t) => t.txRef === txRef) ||
    memStore.transactions.has(txRef)
  ) {
    return NextResponse.json(
      {
        status: 'failed',
        message: `Transaction reference ${txRef} already exists.`,
      },
      { status: 409 }
    );
  }
  const amount = Math.round(rawAmount * 100) / 100;
  const nowIso = new Date().toISOString();

  const session: CheckoutSessionRecord = {
    txRef,
    ownerId,
    projectId,
    projectName,
    environment,
    amount,
    currency: 'ETB',
    merchantTelebirrNumber: telebirrNumberRaw,
    merchantTelebirrName: telebirrName,
    description,
    status: 'awaiting_payment',
    returnUrl: rawReturnUrl || undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const signedToken = signCheckoutToken(session);
  const txRecord: TransactionRecord = {
    txRef,
    ownerId,
    projectId,
    projectName,
    environment,
    amount,
    currency: 'ETB',
    telebirrPayToNumber: telebirrNumberRaw,
    telebirrPayToName: telebirrName,
    customerName,
    customerEmail: email || undefined,
    description,
    status: 'awaiting_payment',
    webhookStatus: 'none',
    webhookTargetUrl: rawCallbackUrl || undefined,
    returnUrl: rawReturnUrl || undefined,
    checkoutToken: signedToken,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  registerApiInitializedTransaction(txRecord, session);
  await flushWorkspacePersistence();

  const origin = getPublicRequestOrigin(req.headers, req.nextUrl.origin);
  const checkoutUrl = `${origin}/pay/${txRef}?session=${encodeURIComponent(signedToken)}`;

  return NextResponse.json(
    {
      message: 'Hosted Telebirr link created',
      status: 'success',
      data: {
        tx_ref: txRef,
        checkout_url: checkoutUrl,
        payment_method: 'telebirr',
        environment,
        amount,
        currency: 'ETB',
        pay_to_number: telebirrNumberRaw,
        pay_to_name: telebirrName,
      },
    },
    { status: 201 }
  );
  }, 'v1');
}
