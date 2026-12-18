import { NextRequest, NextResponse } from 'next/server';
import {
  ensureAuthStoreReady,
  isMasterUser,
  requireAuthenticatedRequest,
  toPublicUser,
} from '@/lib/auth-server';
import { ensureGatewaySecretsReady } from '@/lib/server-gateway';
import {
  approveWorkspaceProject,
  claimWorkspaceProjectSecret,
  confirmWorkspaceSms,
  createWorkspacePayment,
  createWorkspaceProject,
  deleteWorkspaceProject,
  ensureWorkspaceReceipt,
  ensureWorkspaceStoreReady,
  flushWorkspacePersistence,
  getWorkspaceSnapshotForUser,
  loadWorkspaceState,
  rejectWorkspaceProject,
  rotateWorkspaceProjectKeys,
  sanitizeProjectForActor,
  toggleWorkspaceProjectStatus,
  updateProjectAllowedDeviceIds,
  updateWorkspaceProjectWebhook,
} from '@/lib/workspace-server';

import { withDatabaseGuard } from '@/lib/api-db-guard';
import { isDatabaseUnavailableError } from '@/lib/db-persistence';

export function GET(req: NextRequest) {
  return withDatabaseGuard(async () => {
  await Promise.all([
    ensureAuthStoreReady(),
    ensureWorkspaceStoreReady(),
    ensureGatewaySecretsReady(),
  ]);
  const actor = requireAuthenticatedRequest(req);
  if (!actor) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const publicActor = toPublicUser(actor);
  const snapshot = getWorkspaceSnapshotForUser(publicActor);
  await flushWorkspacePersistence();
  return NextResponse.json(snapshot);
  });
}

export function POST(req: NextRequest) {
  return withDatabaseGuard(async () => {
  await Promise.all([
    ensureAuthStoreReady(),
    ensureWorkspaceStoreReady(),
    ensureGatewaySecretsReady(),
  ]);
  const actor = requireAuthenticatedRequest(req);
  if (!actor) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const publicActor = toPublicUser(actor);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const action = typeof body.action === 'string' ? body.action : '';

  try {
    switch (action) {
      case 'create_project': {
        const res = await createWorkspaceProject(publicActor, {
          name: typeof body.name === 'string' ? body.name : '',
          environment: body.environment === 'live' ? 'live' : 'test',
          telebirrNumber:
            typeof body.telebirrNumber === 'string' ? body.telebirrNumber : '',
          telebirrAccountName:
            typeof body.telebirrAccountName === 'string'
              ? body.telebirrAccountName
              : '',
          webhookUrl:
            typeof body.webhookUrl === 'string' ? body.webhookUrl : undefined,
          returnUrl:
            typeof body.returnUrl === 'string' ? body.returnUrl : undefined,
          allowedDeviceIds: Array.isArray(body.allowedDeviceIds)
            ? body.allowedDeviceIds.filter((d): d is string => typeof d === 'string')
            : undefined,
        });
        await flushWorkspacePersistence();
        return NextResponse.json(
          {
            ...res,
            project: sanitizeProjectForActor(res.project, publicActor),
          },
          { status: 201 }
        );
      }

      case 'approve_project': {
        if (!isMasterUser(actor)) {
          return NextResponse.json(
            { error: 'Only the Master User (Amanueal_G) can approve projects.' },
            { status: 403 }
          );
        }
        const projectId =
          typeof body.projectId === 'string' ? body.projectId : '';
        const res = await approveWorkspaceProject(publicActor, projectId);
        await flushWorkspacePersistence();
        return NextResponse.json({
          ...res,
          updated: sanitizeProjectForActor(res.updated, publicActor),
        });
      }

      case 'reject_project': {
        if (!isMasterUser(actor)) {
          return NextResponse.json(
            { error: 'Only the Master User (Amanueal_G) can reject projects.' },
            { status: 403 }
          );
        }
        const projectId =
          typeof body.projectId === 'string' ? body.projectId : '';
        const reason =
          typeof body.reason === 'string' ? body.reason : undefined;
        const updated = rejectWorkspaceProject(publicActor, projectId, reason);
        await flushWorkspacePersistence();
        return NextResponse.json({
          updated: sanitizeProjectForActor(updated, publicActor),
        });
      }

      case 'claim_project_secret': {
        const projectId =
          typeof body.projectId === 'string' ? body.projectId : '';
        const res = claimWorkspaceProjectSecret(publicActor, projectId);
        await flushWorkspacePersistence();
        return NextResponse.json(res);
      }

      case 'rotate_keys': {
        if (!isMasterUser(actor)) {
          return NextResponse.json(
            {
              error:
                'Only the Master User (Amanueal_G) can rotate project API keys.',
            },
            { status: 403 }
          );
        }
        const projectId =
          typeof body.projectId === 'string' ? body.projectId : '';
        const res = await rotateWorkspaceProjectKeys(publicActor, projectId);
        await flushWorkspacePersistence();
        return NextResponse.json({
          ...res,
          updated: sanitizeProjectForActor(res.updated, publicActor),
        });
      }

      case 'toggle_project_status': {
        if (!isMasterUser(actor)) {
          return NextResponse.json(
            {
              error:
                'Only the Master User (Amanueal_G) can pause or activate projects.',
            },
            { status: 403 }
          );
        }
        const projectId =
          typeof body.projectId === 'string' ? body.projectId : '';
        const status = body.status === 'paused' ? 'paused' : 'active';
        const updated = toggleWorkspaceProjectStatus(
          publicActor,
          projectId,
          status
        );
        await flushWorkspacePersistence();
        return NextResponse.json({
          updated: sanitizeProjectForActor(updated, publicActor),
        });
      }

      case 'update_project_webhook': {
        const projectId =
          typeof body.projectId === 'string' ? body.projectId : '';
        const updated = updateWorkspaceProjectWebhook(publicActor, projectId, {
          webhookUrl:
            typeof body.webhookUrl === 'string' ? body.webhookUrl : undefined,
          regenerateSecret: body.regenerateSecret === true,
        });
        await flushWorkspacePersistence();
        return NextResponse.json({
          updated: sanitizeProjectForActor(updated, publicActor),
        });
      }

      case 'update_project_device_ids': {
        const projectId =
          typeof body.projectId === 'string' ? body.projectId : '';
        const deviceIds = Array.isArray(body.deviceIds)
          ? body.deviceIds.filter((d): d is string => typeof d === 'string')
          : [];
        const updated = updateProjectAllowedDeviceIds(
          publicActor,
          projectId,
          deviceIds
        );
        await flushWorkspacePersistence();
        return NextResponse.json({
          updated: sanitizeProjectForActor(updated, publicActor),
        });
      }

      case 'delete_project': {
        const projectId =
          typeof body.projectId === 'string' ? body.projectId : '';
        deleteWorkspaceProject(publicActor, projectId);
        await flushWorkspacePersistence();
        return NextResponse.json({ ok: true });
      }

      case 'create_payment': {
        const transaction = createWorkspacePayment(publicActor, {
          projectId: typeof body.projectId === 'string' ? body.projectId : '',
          amount: Number(body.amount),
          customerName:
            typeof body.customerName === 'string' ? body.customerName : '',
          customerEmail:
            typeof body.customerEmail === 'string'
              ? body.customerEmail
              : undefined,
          description:
            typeof body.description === 'string' ? body.description : undefined,
          returnUrl:
            typeof body.returnUrl === 'string' ? body.returnUrl : undefined,
        });
        await flushWorkspacePersistence();
        return NextResponse.json({ transaction }, { status: 201 });
      }

      case 'confirm_sms': {
        const { deliveryPromise, ...outcome } = confirmWorkspaceSms(publicActor, {
          projectId: typeof body.projectId === 'string' ? body.projectId : '',
          smsText: typeof body.smsText === 'string' ? body.smsText : '',
          deviceId: typeof body.deviceId === 'string' ? body.deviceId : undefined,
          verificationSource:
            body.verificationSource === 'sandbox_simulator' ||
            body.verificationSource === 'api_sms'
              ? body.verificationSource
              : 'android_sms',
        });
        if (deliveryPromise) {
          await deliveryPromise;
          const latest = loadWorkspaceState();
          if (outcome.updatedTransaction) {
            outcome.updatedTransaction =
              latest.transactions.find(
                (t) => t.txRef === outcome.updatedTransaction!.txRef
              ) ?? outcome.updatedTransaction;
          }
          if (outcome.webhookLog) {
            outcome.webhookLog =
              latest.webhookLogs.find((l) => l.id === outcome.webhookLog!.id) ??
              outcome.webhookLog;
          }
        }
        await flushWorkspacePersistence();
        return NextResponse.json(outcome);
      }

      case 'ensure_receipt': {
        const txRef = typeof body.txRef === 'string' ? body.txRef : '';
        const receipt = ensureWorkspaceReceipt(txRef, publicActor);
        await flushWorkspacePersistence();
        return NextResponse.json({ receipt });
      }

      default:
        return NextResponse.json(
          { error: 'Unsupported workspace action.' },
          { status: 400 }
        );
    }
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    const message = err instanceof Error ? err.message : 'Workspace operation failed.';
    const isForbidden = message.startsWith('FORBIDDEN:');
    return NextResponse.json(
      { error: isForbidden ? message.replace(/^FORBIDDEN:\s*/, '') : message },
      { status: isForbidden ? 403 : 400 }
    );
  }
  });
}
