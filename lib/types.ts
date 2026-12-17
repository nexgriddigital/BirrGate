export type GatewayEnvironment = 'test' | 'live';

export type ProjectStatus = 'active' | 'paused' | 'pending_approval' | 'rejected';

export type TransactionStatus =
  | 'awaiting_payment'
  | 'submitted_for_confirmation'
  | 'paid'
  | 'amount_mismatch'
  | 'failed'
  | 'expired';

export type WebhookDeliveryStatus = 'pending' | 'delivered' | 'failed' | 'none';

export type SmsMatchStatus =
  | 'matched'
  | 'amount_mismatch'
  | 'ref_not_found'
  | 'duplicate'
  | 'parse_error';

export interface MerchantProject {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  environment: GatewayEnvironment;
  telebirrNumber: string;
  telebirrAccountName: string;
  webhookUrl?: string;
  webhookSecret?: string;
  returnUrl?: string;
  publicKey: string;
  secretKeyPrefix: string;
  secretKeyHash: string;
  androidPairingCode: string;
  allowedDeviceIds?: string[];
  status: ProjectStatus;
  createdByName?: string;
  createdByUsername?: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  secretRevealAvailable?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionRecord {
  txRef: string;
  ownerId: string;
  projectId: string;
  projectName: string;
  environment: GatewayEnvironment;
  amount: number;
  currency: 'ETB';
  telebirrPayToNumber: string;
  telebirrPayToName: string;
  customerName: string;
  customerEmail?: string;
  payerPhone?: string;
  description?: string;
  telebirrRefNumber?: string;
  parsedSmsAmount?: number;
  status: TransactionStatus;
  webhookStatus: WebhookDeliveryStatus;
  webhookTargetUrl?: string;
  returnUrl?: string;
  checkoutToken?: string;
  createdAt: string;
  updatedAt: string;
  submittedAt?: string;
  confirmedAt?: string;
}

export interface CheckoutSessionRecord {
  txRef: string;
  ownerId: string;
  projectId: string;
  projectName: string;
  environment: GatewayEnvironment;
  amount: number;
  currency: 'ETB';
  merchantTelebirrNumber: string;
  merchantTelebirrName: string;
  description?: string;
  telebirrRefNumber?: string;
  status: TransactionStatus;
  returnUrl?: string;
  createdAt: string;
  updatedAt: string;
  submittedAt?: string;
  confirmedAt?: string;
}

export interface SmsConfirmationRecord {
  id: string;
  ownerId: string;
  projectId: string;
  txRef?: string;
  rawSmsText: string;
  senderAddress?: string;
  parsedAmount?: number;
  parsedRefNumber?: string;
  parsedSenderName?: string;
  matchStatus: SmsMatchStatus;
  deviceId?: string;
  createdAt: string;
}

export interface WebhookLogRecord {
  id: string;
  ownerId: string;
  projectId: string;
  txRef: string;
  event: 'charge.submitted' | 'charge.success' | 'charge.mismatch';
  targetUrl: string;
  httpStatus: number;
  payloadSummary: string;
  createdAt: string;
}

export type MerchantActorRole =
  | 'merchant_owner'
  | 'sandbox_operator'
  | 'public_payer';

export interface ReceiptRecord {
  id: string;
  receiptNumber: string;
  txRef: string;
  ownerId: string;
  projectId: string;
  projectName: string;
  environment: GatewayEnvironment;
  amount: number;
  currency: 'ETB';
  paymentMethod: 'telebirr';
  telebirrRefNumber: string;
  merchantTelebirrNumber: string;
  merchantTelebirrName: string;
  customerName?: string;
  description?: string;
  verifiedByDeviceId: string;
  smsConfirmationId?: string;
  verificationSource: 'android_sms' | 'sandbox_simulator' | 'api_sms';
  disclaimerText: string;
  verifiedAt: string;
  createdAt: string;
}

export type UserRole = 'master' | 'admin' | 'operator';

export type UserStatus = 'active' | 'disabled';

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  organization: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  createdBy: string;
}

export interface GatewayOrganizationSettings {
  organizationName: string;
  defaultSettlementCurrency: 'ETB';
  defaultReturnUrl?: string;
  defaultWebhookUrl?: string;
  defaultWebhookSecret?: string;
  autoIssueReceiptOnSmsMatch: boolean;
  strictAmountMatch: boolean;
  allowPublicSignup: false;
  updatedAt: string;
  updatedBy: string;
}


