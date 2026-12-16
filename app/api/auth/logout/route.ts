import { NextRequest, NextResponse } from 'next/server';
import {
  requireAuthenticatedRequest,
  revokeUserTokens,
} from '@/lib/auth-server';

export async function POST(req: NextRequest) {
  const user = requireAuthenticatedRequest(req);
  if (user) {
    revokeUserTokens(user.id);
  }
  return NextResponse.json({ ok: true });
}
