import { NextRequest, NextResponse } from 'next/server';
import {
  ensureAuthStoreReady,
  flushAuthPersistence,
  requireAuthenticatedRequest,
  revokeUserTokens,
} from '@/lib/auth-server';

import { withDatabaseGuard } from '@/lib/api-db-guard';

export function POST(req: NextRequest) {
  return withDatabaseGuard(async () => {
  await ensureAuthStoreReady();
  const user = requireAuthenticatedRequest(req);
  if (user) {
    revokeUserTokens(user.id);
    await flushAuthPersistence();
  }
  return NextResponse.json({ ok: true });
  });
}
