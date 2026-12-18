import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AuthProvider } from '@/components/AuthProvider';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { OfflineIndicator } from '@/components/OfflineIndicator';

export const viewport: Viewport = {
  themeColor: '#047857',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'BirrGate — Telebirr Payment Gateway',
  description:
    'Multi-project Ethiopian Telebirr payment gateway with API key management, hosted checkout, webhook logs, and Android SMS confirmation API.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'BirrGate',
  },
  icons: {
    icon: '/pwa-192x192.png',
    shortcut: '/pwa-192x192.png',
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    title: 'BirrGate — Telebirr Payment Gateway',
    description:
      'Multi-project Ethiopian Telebirr payment gateway with API key management, hosted checkout, webhook logs, and Android SMS confirmation API.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'BirrGate — Telebirr Payment Gateway',
    description:
      'Multi-project Ethiopian Telebirr payment gateway with API key management, hosted checkout, webhook logs, and Android SMS confirmation API.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body suppressHydrationWarning className="min-h-screen bg-slate-50 text-slate-900">
        <ErrorBoundary>
          <AuthProvider>
            {children}
            <OfflineIndicator />
          </AuthProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}

