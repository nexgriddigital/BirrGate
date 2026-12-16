import { NextRequest, NextResponse } from 'next/server';
import {
  ensureAuthStoreReady,
  flushAuthPersistence,
  requireAuthenticatedRequest,
  revokeUserTokens,
} from '@/lib/auth-server';

export async function POST(req: NextRequest) {
  await ensureAuthStoreReady();
  const user = requireAuthenticatedRequest(req);
  if (user) {
    revokeUserTokens(user.id);
    await flushAuthPersistence();
  }
  return NextResponse.json({ ok: true });
}
