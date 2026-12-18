import { NextRequest, NextResponse } from 'next/server';
import {
  ensureAuthStoreReady,
  flushAuthPersistence,
  isMasterUser,
  requireAuthenticatedRequest,
  resetGatewaySettingsByMaster,
  resetNonMasterUsersByMaster,
} from '@/lib/auth-server';
import { withDatabaseGuard } from '@/lib/api-db-guard';
import {
  ensureWorkspaceStoreReady,
  flushWorkspacePersistence,
  resetWorkspaceState,
} from '@/lib/workspace-server';

type ResetScope = 'gateway_settings' | 'workspace_data' | 'full_reset';

function parseResetScope(value: unknown): ResetScope | null {
  if (
    value === 'gateway_settings' ||
    value === 'workspace_data' ||
    value === 'full_reset'
  ) {
    return value;
  }
  return null;
}

export function POST(req: NextRequest) {
  return withDatabaseGuard(async () => {
  await Promise.all([ensureAuthStoreReady(), ensureWorkspaceStoreReady()]);
  const actor = requireAuthenticatedRequest(req);
  if (!actor) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401 }
    );
  }
  if (!isMasterUser(actor)) {
    return NextResponse.json(
      {
        error:
          'Only the Master User (Amanueal_G) can perform reset operations.',
      },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const scope = parseResetScope(body.scope);
  if (!scope) {
    return NextResponse.json(
      {
        error:
          'Invalid reset scope. Expected gateway_settings, workspace_data, or full_reset.',
      },
      { status: 400 }
    );
  }

  if (scope === 'gateway_settings') {
    const res = resetGatewaySettingsByMaster(actor);
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    await flushAuthPersistence();
    return NextResponse.json({ ok: true, scope, settings: res.settings });
  }

  if (scope === 'workspace_data') {
    const workspace = resetWorkspaceState();
    await flushWorkspacePersistence();
    return NextResponse.json({ ok: true, scope, workspace });
  }

  // full_reset
  const workspace = resetWorkspaceState();
  const usersRes = resetNonMasterUsersByMaster(actor);
  if (!usersRes.ok) {
    return NextResponse.json(
      { error: usersRes.error },
      { status: usersRes.status }
    );
  }
  const settingsRes = resetGatewaySettingsByMaster(actor);
  if (!settingsRes.ok) {
    return NextResponse.json(
      { error: settingsRes.error },
      { status: settingsRes.status }
    );
  }

  await Promise.all([flushAuthPersistence(), flushWorkspacePersistence()]);
  return NextResponse.json({
    ok: true,
    scope,
    workspace,
    settings: settingsRes.settings,
    users: usersRes.users,
    removedUsersCount: usersRes.removedCount,
  });
  });
}
