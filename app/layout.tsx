import type { Metadata, Viewport } from 'next';
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/components/AuthProvider';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { OfflineIndicator } from '@/components/OfflineIndicator';

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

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
    <html
      lang="en"
      className={`scroll-smooth ${dmSans.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body suppressHydrationWarning className="min-h-screen glass-canvas text-slate-900">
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

