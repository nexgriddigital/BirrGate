import { NextRequest, NextResponse } from 'next/server';
import {
  ensureAuthStoreReady,
  getGatewaySettingsForActor,
  requireAuthenticatedRequest,
  toPublicUser,
} from '@/lib/auth-server';

import { withDatabaseGuard } from '@/lib/api-db-guard';

export function GET(req: NextRequest) {
  return withDatabaseGuard(async () => {
  await ensureAuthStoreReady();
  const user = requireAuthenticatedRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  return NextResponse.json({
    user: toPublicUser(user),
    settings: getGatewaySettingsForActor(user),
  });
  });
}
