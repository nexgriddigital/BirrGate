import { NextResponse } from 'next/server';

function blockedRegisterResponse() {
  return NextResponse.json(
    {
      error:
        'Public registration is blocked. Only the Master User (Amanueal_G) can create accounts.',
    },
    { status: 403 }
  );
}

export const GET = blockedRegisterResponse;
export const POST = blockedRegisterResponse;
export const PUT = blockedRegisterResponse;
export const PATCH = blockedRegisterResponse;
export const DELETE = blockedRegisterResponse;
