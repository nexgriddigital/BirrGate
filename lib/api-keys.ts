import type { GatewayEnvironment } from './types';

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateWebhookSecret(): string {
  return `BG-WHSEC-${randomHex(16)}`;
}

export interface GeneratedKeyBundle {
  publicKey: string;
  secretKey: string;
  secretKeyPrefix: string;
  secretKeyHash: string;
  androidPairingCode: string;
  webhookSecret: string;
}

export async function generateProjectKeys(
  environment: GatewayEnvironment
): Promise<GeneratedKeyBundle> {
  const envTag = environment === 'live' ? 'LIVE' : 'TEST';
  const publicKey = `BG-PUBK_${envTag}-${randomHex(12)}`;
  const secretKey = `BG-SECK_${envTag}-${randomHex(16)}`;
  const secretKeyPrefix = `${secretKey.slice(0, 18)}...${secretKey.slice(-4)}`;
  const secretKeyHash = await sha256Hex(secretKey);
  const androidPairingCode = `BG-ANDR-${randomHex(6).toUpperCase()}`;
  const webhookSecret = generateWebhookSecret();

  return {
    publicKey,
    secretKey,
    secretKeyPrefix,
    secretKeyHash,
    androidPairingCode,
    webhookSecret,
  };
}

export function generateTxRef(prefix = 'bg_tx'): string {
  const cleanPrefix = prefix
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .slice(0, 12);
  const stamp = Date.now().toString(36);
  return `${cleanPrefix}_${stamp}_${randomHex(8)}`;
}

export function generateProjectId(name: string): { id: string; slug: string } {
  const slugBase = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'telebirr-project';
  const suffix = randomHex(3);
  return {
    id: `proj_${slugBase.replace(/-/g, '_')}_${suffix}`,
    slug: `${slugBase}-${suffix}`,
  };
}

export function isValidEthiopianPhone(phone: string): boolean {
  const cleaned = phone.replace(/[\s-]/g, '');
  return /^(09|07|\+?2519|\+?2517)[0-9]{8}$/.test(cleaned);
}

export function isValidGatewaySecretKeyFormat(key: string): boolean {
  return /^BG-SECK_(TEST|LIVE)-[a-f0-9]{32}$/.test(key.trim());
}

export function formatEtb(amount: number): string {
  return new Intl.NumberFormat('en-ET', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
