import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {
  DatabaseUnavailableError,
  getPersistenceBackend,
  isDatabasePersistenceEnabled,
  isDatabaseUnavailableError,
  isStrictExternalDatabase,
  sanitizeDbError,
  seedKvJsonIfAbsent,
} from './db-persistence';
import type {
  CheckoutSessionRecord,
  ReceiptRecord,
  TransactionRecord,
} from './types';

const GATEWAY_SIGNING_SECRET_KV_KEY = 'gateway_signing_secret';

declare global {
  var __birrgateGatewaySigningSecret: string | undefined;
  var __birrgateGatewaySecretReadyPromise: Promise<void> | undefined;
}

function getGatewaySecretPath(): string {
  const baseDir = process.env.BIRRGATE_DATA_DIR
    ? path.resolve(process.env.BIRRGATE_DATA_DIR)
    : path.resolve(process.cwd(), '.data');
  return path.join(baseDir, '.gateway-signing-secret');
}

function getSigningSecret(): string {
  if (
    process.env.GATEWAY_SIGNING_SECRET &&
    process.env.GATEWAY_SIGNING_SECRET.length >= 16
  ) {
    return process.env.GATEWAY_SIGNING_SECRET;
  }
  if (!globalThis.__birrgateGatewaySigningSecret) {
    const secretPath = getGatewaySecretPath();
    try {
      if (fs.existsSync(secretPath)) {
        const stored = fs.readFileSync(secretPath, 'utf8').trim();
        if (stored.length >= 32) {
          globalThis.__birrgateGatewaySigningSecret = stored;
          return stored;
        }
      }
    } catch {
      // ignore secret read error
    }
    const generated = crypto.randomBytes(32).toString('hex');
    globalThis.__birrgateGatewaySigningSecret = generated;
    try {
      fs.mkdirSync(path.dirname(secretPath), { recursive: true });
      fs.writeFileSync(secretPath, generated, { encoding: 'utf8', mode: 0o600 });
    } catch {
      // keep memory secret if filesystem is read-only
    }
  }
  return globalThis.__birrgateGatewaySigningSecret;
}

export async function ensureGatewaySecretsReady(): Promise<void> {
  if (
    process.env.GATEWAY_SIGNING_SECRET &&
    process.env.GATEWAY_SIGNING_SECRET.length >= 16
  ) {
    return;
  }
  if (!isDatabasePersistenceEnabled()) {
    getSigningSecret();
    return;
  }
  if (!globalThis.__birrgateGatewaySecretReadyPromise) {
    globalThis.__birrgateGatewaySecretReadyPromise = (async () => {
      const candidate = getSigningSecret();
      const persisted = await seedKvJsonIfAbsent<{ secret: string }>(
        GATEWAY_SIGNING_SECRET_KV_KEY,
        { secret: candidate }
      );
      if (persisted?.secret && persisted.secret.length >= 32) {
        globalThis.__birrgateGatewaySigningSecret = persisted.secret;
      }
    })().catch((err) => {
      globalThis.__birrgateGatewaySecretReadyPromise = undefined;
      console.error(
        '[BirrGate DB] Failed hydrating gateway signing secret:',
        sanitizeDbError(err)
      );
      if (isStrictExternalDatabase()) {
        throw isDatabaseUnavailableError(err)
          ? err
          : new DatabaseUnavailableError(
              getPersistenceBackend(),
              'Database connection is unavailable. Please check your database settings and retry.'
            );
      }
    });
  }
  await globalThis.__birrgateGatewaySecretReadyPromise;
}

export function isValidTxRefParam(txRef: string): boolean {
  return /^[a-zA-Z0-9_\-]{16,128}$/.test(txRef);
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 0) return true; // IETF protocol assignments / TEST-NET-1
  if (a === 192 && b === 168) return true; // private
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase().split('%')[0];
  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice('::ffff:'.length);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIpv4(mapped);
    }
    return true;
  }
  const firstHextet = normalized.split(':')[0] || '0';
  const value = Number.parseInt(firstHextet, 16);
  if (!Number.isFinite(value)) return true;
  if ((value & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((value & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((value & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  if (normalized.startsWith('64:ff9b:')) return true; // NAT64 well-known prefix
  if (normalized.startsWith('100:')) return true; // discard prefix
  return false;
}

export function isSafePublicIpAddress(ip: string): boolean {
  const kind = net.isIP(ip);
  if (kind === 4) return !isPrivateOrReservedIpv4(ip);
  if (kind === 6) return !isPrivateOrReservedIpv6(ip);
  return false;
}

export function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    const rawHost = parsed.hostname.toLowerCase();
    const host =
      rawHost.startsWith('[') && rawHost.endsWith(']')
        ? rawHost.slice(1, -1)
        : rawHost;
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === 'metadata' ||
      host === 'metadata.google.internal'
    ) {
      return false;
    }
    if (net.isIP(host) !== 0) {
      return isSafePublicIpAddress(host);
    }
    // Reject single-label non-FQDN hostnames (e.g. internal cluster service names)
    if (!host.includes('.')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function isSafePublicHttpUrlResolved(rawUrl: string): Promise<boolean> {
  if (!isSafePublicHttpUrl(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl);
    const rawHost = parsed.hostname.toLowerCase();
    const host =
      rawHost.startsWith('[') && rawHost.endsWith(']')
        ? rawHost.slice(1, -1)
        : rawHost;
    if (net.isIP(host) !== 0) {
      return isSafePublicIpAddress(host);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const records = await Promise.race([
      dns.lookup(host, { all: true, verbatim: true }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('DNS lookup timeout')), 2500);
      }),
    ]).finally(() => {
      if (timer) clearTimeout(timer);
    });
    if (!Array.isArray(records) || records.length === 0) return false;
    return records.every((record) => isSafePublicIpAddress(record.address));
  } catch {
    return false;
  }
}

const VALID_HOST_HEADER_PATTERN =
  /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*|\[[0-9a-fA-F:]+\])(?::(\d{1,5}))?$/;

function isValidHttpHostHeader(hostWithPort: string): boolean {
  if (!hostWithPort || hostWithPort.length > 255) return false;
  const match = VALID_HOST_HEADER_PATTERN.exec(hostWithPort);
  if (!match) return false;
  if (match[1]) {
    const port = Number(match[1]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
  }
  return true;
}

function isLocalHostname(hostWithPort: string): boolean {
  const trimmed = hostWithPort.trim().toLowerCase();
  let host = trimmed;
  if (trimmed.startsWith('[')) {
    const closeIdx = trimmed.indexOf(']');
    host = closeIdx !== -1 ? trimmed.slice(1, closeIdx) : trimmed.slice(1);
  } else {
    host = trimmed.split(':')[0] || '';
  }
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1'
  );
}

export function getPublicRequestOrigin(
  headers: Headers,
  fallbackOrigin: string
): string {
  const forwardedHost = headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const forwardedProto = headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (forwardedHost && isValidHttpHostHeader(forwardedHost) && !isLocalHostname(forwardedHost)) {
    const proto = forwardedProto === 'http' ? 'http' : 'https';
    return `${proto}://${forwardedHost}`;
  }

  const hostHeader = headers.get('host')?.split(',')[0]?.trim();
  if (hostHeader && isValidHttpHostHeader(hostHeader) && !isLocalHostname(hostHeader)) {
    const proto = forwardedProto === 'http' ? 'http' : 'https';
    return `${proto}://${hostHeader}`;
  }

  const envAppUrl = (process.env.APP_URL || '').trim();
  if (envAppUrl) {
    try {
      const parsed = new URL(envAppUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // ignore invalid APP_URL
    }
  }

  return fallbackOrigin.replace(/\/+$/, '');
}

export function signCheckoutToken(session: CheckoutSessionRecord): string {
  const payload = Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyCheckoutToken(token: string): CheckoutSessionRecord | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.txRef !== 'string') return null;
    return parsed as CheckoutSessionRecord;
  } catch {
    return null;
  }
}

export interface IncomingAndroidSms {
  id: string;
  pairingCode: string;
  smsText: string;
  senderAddress: string;
  deviceId: string;
  receivedAt: string;
  processed?: boolean;
  matchStatus?: string;
  matchedTxRef?: string;
  matchReason?: string;
  parsedRefNumber?: string;
}

interface GatewayMemoryStore {
  sessions: Map<string, CheckoutSessionRecord>;
  transactions: Map<string, TransactionRecord>;
  incomingSms: Map<string, IncomingAndroidSms[]>;
  receipts: Map<string, ReceiptRecord>;
}

declare global {
  var __birrgateMemoryStore: GatewayMemoryStore | undefined;
}

export function getMemoryStore(): GatewayMemoryStore {
  if (!globalThis.__birrgateMemoryStore) {
    globalThis.__birrgateMemoryStore = {
      sessions: new Map<string, CheckoutSessionRecord>(),
      transactions: new Map<string, TransactionRecord>(),
      incomingSms: new Map<string, IncomingAndroidSms[]>(),
      receipts: new Map<string, ReceiptRecord>(),
    };
  } else if (!globalThis.__birrgateMemoryStore.receipts) {
    globalThis.__birrgateMemoryStore.receipts = new Map<string, ReceiptRecord>();
  }
  return globalThis.__birrgateMemoryStore;
}

export function extractBearerToken(headerValue: string | null): string | null {
  if (!headerValue) return null;
  const match = headerValue.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() ?? null;
}
