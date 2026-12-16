import { NextRequest, NextResponse } from 'next/server';
import {
  ensureAuthStoreReady,
  getGatewaySettings,
  requireAuthenticatedRequest,
  toPublicUser,
} from '@/lib/auth-server';

export async function GET(req: NextRequest) {
  await ensureAuthStoreReady();
  const user = requireAuthenticatedRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  return NextResponse.json({
    user: toPublicUser(user),
    settings: getGatewaySettings(),
  });
}
