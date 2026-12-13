import type { Metadata } from 'next';
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { FirebaseProvider } from '@/components/FirebaseProvider';
import { ErrorBoundary } from '@/components/ErrorBoundary';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-body',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'BirrGate — Telebirr Payment Gateway',
  description:
    'Multi-project Ethiopian Telebirr payment gateway with API key management, hosted checkout, webhook logs, and Android SMS confirmation API.',
  icons: {
    icon: '/assets/aistudio/Gemini_Generated_Image_mggvoemggvoemggv_ae90fb45.jpeg',
    shortcut: '/assets/aistudio/Gemini_Generated_Image_mggvoemggvoemggv_ae90fb45.jpeg',
    apple: '/assets/aistudio/Gemini_Generated_Image_mggvoemggvoemggv_ae90fb45.jpeg',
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
      className={`${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <body suppressHydrationWarning className="min-h-screen bg-slate-50 text-slate-900">
        <ErrorBoundary>
          <FirebaseProvider>{children}</FirebaseProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
