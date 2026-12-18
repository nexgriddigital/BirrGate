import { NextRequest, NextResponse } from 'next/server';
import {
  ensureAuthStoreReady,
  isMasterUser,
  requireAuthenticatedRequest,
} from '@/lib/auth-server';
import {
  checkDatabaseHealth,
  isDatabaseUnavailableError,
} from '@/lib/db-persistence';

export async function GET(req: NextRequest) {
  const hasAuthHeader = Boolean(req.headers.get('authorization')?.trim());
  if (!hasAuthHeader) {
    return NextResponse.json({ ok: true });
  }

  try {
    await ensureAuthStoreReady();
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return NextResponse.json(
        { ok: false, error: 'Database connection is unavailable.' },
        { status: 503 }
      );
    }
    throw err;
  }

  const actor = requireAuthenticatedRequest(req);
  if (!actor || !isMasterUser(actor)) {
    return NextResponse.json({ ok: true });
  }

  const health = await checkDatabaseHealth();
  return NextResponse.json(
    {
      ok: health.connected,
      backend: health.backend,
      database: health.database ?? null,
      connected: health.connected,
    },
    { status: health.connected ? 200 : 503 }
  );
}
