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
  findWorkspaceProjectsByDeviceId,
  flushWorkspacePersistence,
  persistIncomingSmsQueue,
} from '@/lib/workspace-server';

import { withDatabaseGuard } from '@/lib/api-db-guard';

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

export function GET(req: NextRequest) {
  return withDatabaseGuard(async () => {
  await Promise.all([
    ensureAuthStoreReady(),
    ensureWorkspaceStoreReady(),
    ensureGatewaySecretsReady(),
  ]);
  const deviceId = req.headers.get('x-android-device-id')?.trim() || '';
  const pairingCode = req.headers.get('x-android-pairing-code')?.trim() || '';

  let projects: ReturnType<typeof findWorkspaceProjectsByDeviceId> = [];
  if (pairingCode) {
    if (!PAIRING_CODE_PATTERN.test(pairingCode)) {
      return NextResponse.json(
        { status: 'failed', message: 'Invalid X-Android-Pairing-Code format.' },
        { status: 401 }
      );
    }
    const p = findWorkspaceProjectByPairingCode(pairingCode);
    if (!p) {
      return NextResponse.json(
        { status: 'failed', message: 'Unrecognized Android pairing code.' },
        { status: 401 }
      );
    }
    projects = [p];
  } else if (deviceId) {
    projects = findWorkspaceProjectsByDeviceId(deviceId);
  }

  if (projects.length === 0) {
    return NextResponse.json(
      {
        status: 'failed',
        message: 'Valid X-Android-Device-ID or X-Android-Pairing-Code header is required.',
      },
      { status: 401 }
    );
  }

  const activeProjects = projects.filter((p) => p.status === 'active');
  if (activeProjects.length === 0) {
    return NextResponse.json(
      {
        status: 'failed',
        message: projectStatusErrorMessage(projects[0]?.status || 'paused'),
      },
      { status: 403 }
    );
  }

  const store = getMemoryStore();
  const byId = new Map<string, (typeof store.incomingSms extends Map<string, infer V> ? V : never)[number]>();
  for (const proj of activeProjects) {
    if (proj.androidPairingCode) {
      const list = store.incomingSms.get(proj.androidPairingCode) ?? [];
      for (const item of list) {
        if (!byId.has(item.id)) {
          byId.set(item.id, item);
        }
      }
    }
  }
  const receipts = Array.from(byId.values()).sort((a, b) =>
    (b.receivedAt || '').localeCompare(a.receivedAt || '')
  );
  return NextResponse.json({ receipts });
  }, 'v1');
}

export function POST(req: NextRequest) {
  return withDatabaseGuard(async () => {
  await Promise.all([
    ensureAuthStoreReady(),
    ensureWorkspaceStoreReady(),
    ensureGatewaySecretsReady(),
  ]);
  const rawAuthHeader = req.headers.get('authorization')?.trim() || '';
  const secretKey = extractBearerToken(rawAuthHeader);
  const pairingCode = req.headers.get('x-android-pairing-code')?.trim() || '';
  const headerDeviceId = req.headers.get('x-android-device-id')?.trim() || '';

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const bodyDeviceId = typeof body.device_id === 'string' ? body.device_id.trim() : '';
  const resolvedDeviceId = headerDeviceId || bodyDeviceId;

  if (rawAuthHeader && (!secretKey || !isValidGatewaySecretKeyFormat(secretKey))) {
    return NextResponse.json(
      { status: 'failed', message: 'Invalid Authorization Secret API Key format.' },
      { status: 401 }
    );
  }

  if (pairingCode && !PAIRING_CODE_PATTERN.test(pairingCode)) {
    return NextResponse.json(
      { status: 'failed', message: 'Invalid X-Android-Pairing-Code format.' },
      { status: 401 }
    );
  }

  if (!secretKey && !pairingCode && !resolvedDeviceId) {
    return NextResponse.json(
      {
        status: 'failed',
        message:
          'Authentication required. Provide Authorization: Bearer BG-SECK_..., X-Android-Pairing-Code, or an authorized X-Android-Device-ID.',
      },
      { status: 401 }
    );
  }

  const secretProject = secretKey
    ? await findWorkspaceProjectBySecretKey(secretKey)
    : null;
  if (secretKey && !secretProject) {
    return NextResponse.json(
      { status: 'failed', message: 'Unrecognized Secret API Key.' },
      { status: 401 }
    );
  }

  const pairingProject = pairingCode
    ? findWorkspaceProjectByPairingCode(pairingCode)
    : null;
  if (pairingCode && !pairingProject) {
    return NextResponse.json(
      { status: 'failed', message: 'Unrecognized Android pairing code.' },
      { status: 401 }
    );
  }

  const deviceProjects =
    !secretProject && !pairingProject && resolvedDeviceId
      ? findWorkspaceProjectsByDeviceId(resolvedDeviceId)
      : [];
  const activeDeviceProjects = deviceProjects.filter((p) => p.status === 'active');

  const authProject =
    secretProject ||
    pairingProject ||
    activeDeviceProjects[0] ||
    deviceProjects[0];

  if (!authProject) {
    return NextResponse.json(
      { status: 'failed', message: 'Unrecognized Device ID, pairing code, or API key.' },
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
  const deviceId = resolvedDeviceId.slice(0, 80) || 'android-telebirr-device';
  const extraAllowedProjectIds =
    activeDeviceProjects.length > 1
      ? activeDeviceProjects.slice(1).map((p) => p.id)
      : undefined;

  const result = await confirmExternalSms({
    authProject,
    extraAllowedProjectIds,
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
  }, 'v1');
}
