import { NextResponse } from 'next/server';

function blockedSignupResponse() {
  return NextResponse.json(
    {
      error:
        'Public signup is blocked. Only the Master User (Amanueal_G) can create accounts.',
    },
    { status: 403 }
  );
}

export const GET = blockedSignupResponse;
export const POST = blockedSignupResponse;
export const PUT = blockedSignupResponse;
export const PATCH = blockedSignupResponse;
export const DELETE = blockedSignupResponse;
