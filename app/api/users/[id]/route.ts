import { NextRequest, NextResponse } from 'next/server';
import {
  deleteUserByMaster,
  ensureAuthStoreReady,
  flushAuthPersistence,
  isMasterUser,
  requireAuthenticatedRequest,
  updateUserByMaster,
} from '@/lib/auth-server';

import { withDatabaseGuard } from '@/lib/api-db-guard';

export function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withDatabaseGuard(async () => {
  await ensureAuthStoreReady();
  const actor = requireAuthenticatedRequest(req);
  if (!actor) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!isMasterUser(actor)) {
    return NextResponse.json(
      { error: 'Only the Master User (Amanueal_G) can update user accounts.' },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const res = updateUserByMaster(actor, id, {
    status:
      body.status === 'active' || body.status === 'disabled'
        ? body.status
        : undefined,
    role:
      body.role === 'admin' || body.role === 'operator' ? body.role : undefined,
    name: typeof body.name === 'string' ? body.name : undefined,
    organization:
      typeof body.organization === 'string' ? body.organization : undefined,
    newPassword:
      typeof body.newPassword === 'string' ? body.newPassword : undefined,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }

  await flushAuthPersistence();
  return NextResponse.json({ user: res.user });
  });
}

export function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withDatabaseGuard(async () => {
  await ensureAuthStoreReady();
  const actor = requireAuthenticatedRequest(req);
  if (!actor) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!isMasterUser(actor)) {
    return NextResponse.json(
      { error: 'Only the Master User (Amanueal_G) can delete user accounts.' },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const res = deleteUserByMaster(actor, id);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }

  await flushAuthPersistence();
  return NextResponse.json({ ok: true });
  });
}
