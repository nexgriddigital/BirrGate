import { NextResponse } from 'next/server';
import { isDatabaseUnavailableError } from './db-persistence';

export async function withDatabaseGuard(
  handler: () => Promise<NextResponse>,
  style: 'standard' | 'v1' = 'standard'
): Promise<NextResponse> {
  try {
    return await handler();
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      const message = err.message;
      return NextResponse.json(
        style === 'v1' ? { status: 'failed', message } : { error: message },
        { status: 503 }
      );
    }
    throw err;
  }
}
