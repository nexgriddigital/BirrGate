import { NextRequest, NextResponse } from 'next/server';
import {
  changeOwnPassword,
  ensureAuthStoreReady,
  flushAuthPersistence,
  requireAuthenticatedRequest,
} from '@/lib/auth-server';

import { withDatabaseGuard } from '@/lib/api-db-guard';

export function POST(req: NextRequest) {
  return withDatabaseGuard(async () => {
  await ensureAuthStoreReady();
  const user = requireAuthenticatedRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const currentPassword =
    typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  const res = changeOwnPassword(user, currentPassword, newPassword);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }

  await flushAuthPersistence();
  return NextResponse.json({ ok: true, token: res.token });
  });
}
