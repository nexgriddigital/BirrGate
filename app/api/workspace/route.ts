import { NextRequest, NextResponse } from 'next/server';
import {
  isMasterUser,
  requireAuthenticatedRequest,
  toPublicUser,
} from '@/lib/auth-server';
import {
  approveWorkspaceProject,
  claimWorkspaceProjectSecret,
  confirmWorkspaceSms,
  createWorkspacePayment,
  createWorkspaceProject,
  deleteWorkspaceProject,
  ensureWorkspaceReceipt,
  getWorkspaceSnapshotForUser,
  rejectWorkspaceProject,
  rotateWorkspaceProjectKeys,
  toggleWorkspaceProjectStatus,
  updateWorkspaceProjectWebhook,
} from '@/lib/workspace-server';

export async function GET(req: NextRequest) {
  const actor = requireAuthenticatedRequest(req);
  if (!actor) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const publicActor = toPublicUser(actor);
  const snapshot = getWorkspaceSnapshotForUser(publicActor);
  return NextResponse.json(snapshot);
}

export async function POST(req: NextRequest) {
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
        });
        return NextResponse.json(res, { status: 201 });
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
        return NextResponse.json(res);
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
        return NextResponse.json({ updated });
      }

      case 'claim_project_secret': {
        const projectId =
          typeof body.projectId === 'string' ? body.projectId : '';
        const res = claimWorkspaceProjectSecret(publicActor, projectId);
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
        return NextResponse.json(res);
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
        return NextResponse.json({ updated });
      }

      case 'update_project_webhook': {
        const projectId =
          typeof body.projectId === 'string' ? body.projectId : '';
        const updated = updateWorkspaceProjectWebhook(publicActor, projectId, {
          webhookUrl:
            typeof body.webhookUrl === 'string' ? body.webhookUrl : undefined,
          regenerateSecret: body.regenerateSecret === true,
        });
        return NextResponse.json({ updated });
      }

      case 'delete_project': {
        const projectId =
          typeof body.projectId === 'string' ? body.projectId : '';
        deleteWorkspaceProject(publicActor, projectId);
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
        return NextResponse.json({ transaction }, { status: 201 });
      }

      case 'confirm_sms': {
        const outcome = confirmWorkspaceSms(publicActor, {
          projectId: typeof body.projectId === 'string' ? body.projectId : '',
          smsText: typeof body.smsText === 'string' ? body.smsText : '',
          deviceId: typeof body.deviceId === 'string' ? body.deviceId : undefined,
          verificationSource:
            body.verificationSource === 'sandbox_simulator' ||
            body.verificationSource === 'api_sms'
              ? body.verificationSource
              : 'android_sms',
        });
        return NextResponse.json(outcome);
      }

      case 'ensure_receipt': {
        const txRef = typeof body.txRef === 'string' ? body.txRef : '';
        const receipt = ensureWorkspaceReceipt(txRef);
        return NextResponse.json({ receipt });
      }

      default:
        return NextResponse.json(
          { error: 'Unsupported workspace action.' },
          { status: 400 }
        );
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Workspace operation failed.' },
      { status: 400 }
    );
  }
}
