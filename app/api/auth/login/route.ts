import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateWithCredentials,
  getGatewaySettings,
} from '@/lib/auth-server';

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const username = typeof body.username === 'string' ? body.username : '';
  const password = typeof body.password === 'string' ? body.password : '';

  const result = authenticateWithCredentials(username, password);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 401 });
  }

  return NextResponse.json({
    user: result.user,
    token: result.token,
    settings: getGatewaySettings(),
  });
}
