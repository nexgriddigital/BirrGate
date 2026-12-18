import { NextRequest, NextResponse } from 'next/server';
import {
  createUserByMaster,
  ensureAuthStoreReady,
  flushAuthPersistence,
  isMasterUser,
  listAllUsersForMaster,
  requireAuthenticatedRequest,
} from '@/lib/auth-server';

import { withDatabaseGuard } from '@/lib/api-db-guard';

export function GET(req: NextRequest) {
  return withDatabaseGuard(async () => {
  await ensureAuthStoreReady();
  const actor = requireAuthenticatedRequest(req);
  if (!actor) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!isMasterUser(actor)) {
    return NextResponse.json(
      { error: 'Only the Master User (Amanueal_G) can view all user accounts.' },
      { status: 403 }
    );
  }

  return NextResponse.json({ users: listAllUsersForMaster(actor) });
  });
}

export function POST(req: NextRequest) {
  return withDatabaseGuard(async () => {
  await ensureAuthStoreReady();
  const actor = requireAuthenticatedRequest(req);
  if (!actor) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!isMasterUser(actor)) {
    return NextResponse.json(
      { error: 'Only the Master User (Amanueal_G) can create new user accounts.' },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const name = typeof body.name === 'string' ? body.name : '';
  const username = typeof body.username === 'string' ? body.username : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const organization =
    typeof body.organization === 'string' ? body.organization : undefined;
  const role = body.role === 'admin' ? 'admin' : 'operator';

  const res = createUserByMaster(actor, {
    name,
    username,
    password,
    organization,
    role,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }

  await flushAuthPersistence();
  return NextResponse.json({ user: res.user }, { status: 201 });
  });
}
