import { NextRequest, NextResponse } from 'next/server';
import {
  generateTxRef,
  isValidEthiopianPhone,
  isValidGatewaySecretKeyFormat,
} from '@/lib/api-keys';
import {
  ensureGatewaySecretsReady,
  extractBearerToken,
  getMemoryStore,
  isSafePublicHttpUrl,
  signCheckoutToken,
} from '@/lib/server-gateway';
import {
  ensureWorkspaceStoreReady,
  findWorkspaceProjectBySecretKey,
  flushWorkspacePersistence,
  registerApiInitializedTransaction,
} from '@/lib/workspace-server';
import { ensureAuthStoreReady, getGatewaySettings } from '@/lib/auth-server';
import type { CheckoutSessionRecord, TransactionRecord } from '@/lib/types';

export async function POST(req: NextRequest) {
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
  if (matchedProject && matchedProject.status !== 'active') {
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

  const telebirrNumberRaw =
    matchedProject?.telebirrNumber ||
    (typeof body.telebirr_number === 'string' && isValidEthiopianPhone(body.telebirr_number)
      ? body.telebirr_number.replace(/[\s-]/g, '')
      : '0911245890');
  const telebirrName =
    matchedProject?.telebirrAccountName ||
    (typeof body.telebirr_name === 'string' && body.telebirr_name.trim().length >= 2
      ? body.telebirr_name.trim().slice(0, 100)
      : 'Merchant Telebirr Account');
  const projectId =
    matchedProject?.id ||
    (typeof body.project_id === 'string' && /^[a-zA-Z0-9_\-]{4,128}$/.test(body.project_id)
      ? body.project_id
      : 'proj_api_gateway');
  const projectName =
    matchedProject?.name ||
    (typeof body.project_name === 'string' && body.project_name.trim().length >= 2
      ? body.project_name.trim().slice(0, 80)
      : 'API Integrated Project');
  const ownerId = matchedProject?.ownerId || 'api_merchant';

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

  const environment =
    matchedProject?.environment || (secretKey.includes('_LIVE-') ? 'live' : 'test');
  const txRef = providedTxRef || generateTxRef('bg_tx');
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

  if (matchedProject) {
    registerApiInitializedTransaction(txRecord, session);
    await flushWorkspacePersistence();
  } else {
    const store = getMemoryStore();
    store.sessions.set(txRef, session);
    store.transactions.set(txRef, txRecord);
  }

  const origin = req.nextUrl.origin || process.env.APP_URL || 'http://localhost:3000';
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
}
