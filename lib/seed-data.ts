import type {
  MerchantProject,
  SmsConfirmationRecord,
  TransactionRecord,
  WebhookLogRecord,
} from './types';

export interface SandboxState {
  projects: MerchantProject[];
  transactions: TransactionRecord[];
  smsConfirmations: SmsConfirmationRecord[];
  webhookLogs: WebhookLogRecord[];
}

export function createInitialSandboxState(): SandboxState {
  return {
    projects: [],
    transactions: [],
    smsConfirmations: [],
    webhookLogs: [],
  };
}
