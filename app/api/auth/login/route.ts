import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateWithCredentials,
  checkLoginRateLimit,
  clearLoginRateLimit,
  ensureAuthStoreReady,
  getGatewaySettingsForActor,
  recordLoginFailure,
} from '@/lib/auth-server';

import { withDatabaseGuard } from '@/lib/api-db-guard';

function extractClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

export function POST(req: NextRequest) {
  return withDatabaseGuard(async () => {
  await ensureAuthStoreReady();
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const username = typeof body.username === 'string' ? body.username : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const clientIp = extractClientIp(req);

  const limit = checkLoginRateLimit(clientIp, username);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many failed sign-in attempts. Please try again later.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(limit.retryAfterSec),
        },
      }
    );
  }

  const result = authenticateWithCredentials(username, password);
  if (!result.ok) {
    recordLoginFailure(clientIp, username);
    return NextResponse.json({ error: result.error }, { status: 401 });
  }

  clearLoginRateLimit(clientIp, username);
  return NextResponse.json({
    user: result.user,
    token: result.token,
    settings: getGatewaySettingsForActor(result.user),
  });
  });
}
