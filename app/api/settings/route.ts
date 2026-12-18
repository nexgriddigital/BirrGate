import { NextRequest, NextResponse } from 'next/server';
import {
  ensureAuthStoreReady,
  flushAuthPersistence,
  getGatewaySettingsForActor,
  isMasterUser,
  requireAuthenticatedRequest,
  updateGatewaySettingsByMaster,
} from '@/lib/auth-server';

import { withDatabaseGuard } from '@/lib/api-db-guard';

export function GET(req: NextRequest) {
  return withDatabaseGuard(async () => {
  await ensureAuthStoreReady();
  const actor = requireAuthenticatedRequest(req);
  if (!actor) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  return NextResponse.json({ settings: getGatewaySettingsForActor(actor) });
  });
}

export function PATCH(req: NextRequest) {
  return withDatabaseGuard(async () => {
  await ensureAuthStoreReady();
  const actor = requireAuthenticatedRequest(req);
  if (!actor) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!isMasterUser(actor)) {
    return NextResponse.json(
      { error: 'Only the Master User (Amanueal_G) can modify organization settings.' },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const res = updateGatewaySettingsByMaster(actor, {
    organizationName:
      typeof body.organizationName === 'string'
        ? body.organizationName
        : undefined,
    defaultReturnUrl:
      typeof body.defaultReturnUrl === 'string'
        ? body.defaultReturnUrl
        : undefined,
    defaultWebhookUrl:
      typeof body.defaultWebhookUrl === 'string'
        ? body.defaultWebhookUrl
        : undefined,
    regenerateWebhookSecret: body.regenerateWebhookSecret === true,
    autoIssueReceiptOnSmsMatch:
      typeof body.autoIssueReceiptOnSmsMatch === 'boolean'
        ? body.autoIssueReceiptOnSmsMatch
        : undefined,
    strictAmountMatch:
      typeof body.strictAmountMatch === 'boolean'
        ? body.strictAmountMatch
        : undefined,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }

  await flushAuthPersistence();
  return NextResponse.json({ settings: res.settings });
  });
}
