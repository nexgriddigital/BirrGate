import type { Metadata } from 'next';
import { GatewayConsole } from '@/components/GatewayConsole';

export const metadata: Metadata = {
  title: 'Merchant Console — BirrGate',
  description:
    'Sign in to manage BirrGate Telebirr merchant projects, API keys, hosted checkout links, Android SMS verification, and receipts.',
};

export default function ConsolePage() {
  return <GatewayConsole />;
}
