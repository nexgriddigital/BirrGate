import { NextRequest, NextResponse } from 'next/server';
import { isValidGatewaySecretKeyFormat } from '@/lib/api-keys';
import { ensureAuthStoreReady } from '@/lib/auth-server';
import {
  ensureGatewaySecretsReady,
  extractBearerToken,
  getMemoryStore,
} from '@/lib/server-gateway';
import {
  confirmExternalSms,
  ensureWorkspaceStoreReady,
  findWorkspaceProjectByPairingCode,
  findWorkspaceProjectBySecretKey,
  flushWorkspacePersistence,
  persistIncomingSmsQueue,
} from '@/lib/workspace-server';

const PAIRING_CODE_PATTERN = /^BG-ANDR-[A-Z0-9]{8,32}$/;

function projectStatusErrorMessage(status: string): string {
  if (status === 'pending_approval') {
    return 'Project is awaiting Master User (Amanueal_G) approval.';
  }
  if (status === 'rejected') {
    return 'Project is rejected.';
  }
  return 'Project is paused and cannot process SMS confirmations.';
}

export async function GET(req: NextRequest) {
  await Promise.all([
    ensureAuthStoreReady(),
    ensureWorkspaceStoreReady(),
    ensureGatewaySecretsReady(),
  ]);
  const pairingCode = req.headers.get('x-android-pairing-code')?.trim() || '';
  if (!PAIRING_CODE_PATTERN.test(pairingCode)) {
    return NextResponse.json(
      {
        status: 'failed',
        message: 'Valid X-Android-Pairing-Code header is required.',
      },
      { status: 401 }
    );
  }

  const project = findWorkspaceProjectByPairingCode(pairingCode);
  if (!project) {
    return NextResponse.json(
      {
        status: 'failed',
        message: 'Unrecognized Android pairing code.',
      },
      { status: 401 }
    );
  }
  if (project.status !== 'active') {
    return NextResponse.json(
      {
        status: 'failed',
        message: projectStatusErrorMessage(project.status),
      },
      { status: 403 }
    );
  }

  const store = getMemoryStore();
  const receipts = store.incomingSms.get(pairingCode) ?? [];
  return NextResponse.json({ receipts });
}

export async function POST(req: NextRequest) {
  await Promise.all([
    ensureAuthStoreReady(),
    ensureWorkspaceStoreReady(),
    ensureGatewaySecretsReady(),
  ]);
  const secretKey = extractBearerToken(req.headers.get('authorization'));
  const pairingCode = req.headers.get('x-android-pairing-code')?.trim() || '';

  const hasValidSecret = secretKey ? isValidGatewaySecretKeyFormat(secretKey) : false;
  const hasValidPairing = PAIRING_CODE_PATTERN.test(pairingCode);

  if (!hasValidSecret && !hasValidPairing) {
    return NextResponse.json(
      {
        status: 'failed',
        message:
          'Authentication required. Provide Authorization: Bearer BG-SECK_... or X-Android-Pairing-Code: BG-ANDR-...',
      },
      { status: 401 }
    );
  }

  const secretProject = hasValidSecret && secretKey
    ? await findWorkspaceProjectBySecretKey(secretKey)
    : null;
  if (hasValidSecret && !secretProject) {
    return NextResponse.json(
      { status: 'failed', message: 'Unrecognized Secret API Key.' },
      { status: 401 }
    );
  }

  const pairingProject = hasValidPairing
    ? findWorkspaceProjectByPairingCode(pairingCode)
    : null;
  if (hasValidPairing && !pairingProject) {
    return NextResponse.json(
      { status: 'failed', message: 'Unrecognized Android pairing code.' },
      { status: 401 }
    );
  }

  if (secretProject && pairingProject && secretProject.id !== pairingProject.id) {
    return NextResponse.json(
      {
        status: 'failed',
        message: 'Secret API Key and Android pairing code belong to different projects.',
      },
      { status: 401 }
    );
  }

  const authProject = secretProject || pairingProject;
  if (!authProject) {
    return NextResponse.json(
      { status: 'failed', message: 'Authentication required.' },
      { status: 401 }
    );
  }

  if (authProject.status !== 'active') {
    return NextResponse.json(
      {
        status: 'failed',
        message: projectStatusErrorMessage(authProject.status),
      },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { status: 'failed', message: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const smsText = typeof body.sms_text === 'string' ? body.sms_text.trim().slice(0, 1000) : '';
  if (smsText.length < 10) {
    return NextResponse.json(
      { status: 'failed', message: 'sms_text is required (min 10 characters).' },
      { status: 400 }
    );
  }

  const senderAddress =
    typeof body.sender_address === 'string'
      ? body.sender_address.trim().slice(0, 40)
      : 'telebirr';
  const deviceId =
    typeof body.device_id === 'string'
      ? body.device_id.trim().slice(0, 80)
      : 'android-telebirr-device';

  const result = await confirmExternalSms({
    authProject,
    smsText,
    senderAddress,
    deviceId,
    verificationSource: 'api_sms',
  });

  if (!result.parsed.ok) {
    return NextResponse.json(
      {
        status: 'parse_error',
        message: result.parsed.reason ?? 'Could not parse Telebirr SMS.',
        parsed: result.parsed,
      },
      { status: 422 }
    );
  }

  const queueKey = authProject.androidPairingCode;
  if (queueKey) {
    const store = getMemoryStore();
    const existingList = store.incomingSms.get(queueKey) ?? [];
    const parsedRef = result.parsed.referenceNumber ?? undefined;
    const isHandled = result.match.matchStatus !== 'ref_not_found';

    const alreadyQueuedIdx = existingList.findIndex(
      (item) =>
        (parsedRef && item.parsedRefNumber === parsedRef) ||
        item.smsText === smsText
    );

    if (alreadyQueuedIdx !== -1) {
      const updatedList = [...existingList];
      updatedList[alreadyQueuedIdx] = {
        ...updatedList[alreadyQueuedIdx],
        processed: updatedList[alreadyQueuedIdx].processed || isHandled,
        matchStatus: isHandled
          ? result.match.matchStatus
          : updatedList[alreadyQueuedIdx].matchStatus,
        matchedTxRef:
          result.match.matchedTxRef ?? updatedList[alreadyQueuedIdx].matchedTxRef,
        matchReason: result.match.reason,
        parsedRefNumber: parsedRef ?? updatedList[alreadyQueuedIdx].parsedRefNumber,
      };
      store.incomingSms.set(queueKey, updatedList);
    } else {
      const receiptId = `rcpt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const nextList = [
        {
          id: receiptId,
          pairingCode: queueKey,
          smsText,
          senderAddress,
          deviceId,
          receivedAt: new Date().toISOString(),
          processed: isHandled,
          matchStatus: result.match.matchStatus,
          matchedTxRef: result.match.matchedTxRef,
          matchReason: result.match.reason,
          parsedRefNumber: parsedRef,
        },
        ...existingList,
      ].slice(0, 50);
      store.incomingSms.set(queueKey, nextList);
    }
    persistIncomingSmsQueue();
  }

  await flushWorkspacePersistence();

  return NextResponse.json({
    status: result.match.matchStatus === 'matched' ? 'confirmed' : result.match.matchStatus,
    message: result.match.reason,
    parsed: result.parsed,
    match: result.match,
    device_id: deviceId,
    webhook_status: result.updatedTransaction?.webhookStatus ?? null,
    receipt: result.receipt
      ? {
          receipt_number: result.receipt.receiptNumber,
          disclaimer: result.receipt.disclaimerText,
        }
      : null,
  });
}
