import type {
  MerchantProject,
  ReceiptRecord,
  SmsConfirmationRecord,
  TransactionRecord,
  WebhookLogRecord,
} from './types';

export interface SandboxState {
  projects: MerchantProject[];
  transactions: TransactionRecord[];
  smsConfirmations: SmsConfirmationRecord[];
  webhookLogs: WebhookLogRecord[];
  receipts: ReceiptRecord[];
}

export function createInitialSandboxState(): SandboxState {
  return {
    projects: [],
    transactions: [],
    smsConfirmations: [],
    webhookLogs: [],
    receipts: [],
  };
}

