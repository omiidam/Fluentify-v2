import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from '@/components/providers';

export const metadata: Metadata = {
  title: 'Fluentify | یادگیری واقعی انگلیسی، آنلاین و آفلاین',
  description:
    'فلوئنتیفای همراه یادگیری انگلیسی و فارسی است: دیکشنری ۷۰ هزار واژه‌ای، مکالمه‌های واقعی، داستان کوتاه، گرامر، واژگان و حالت کودک. روی وب و اپلیکیشن اندروید، با همگام‌سازی کامل.',
  keywords: [
    'یادگیری انگلیسی',
    'دیکشنری انگلیسی فارسی',
    'اپلیکیشن انگلیسی',
    'Fluentify',
    'فلوئنتیفای',
    'مکالمه انگلیسی',
  ],
  authors: [{ name: 'Fluentify' }],
  metadataBase: new URL('https://fluentify.app'),
  icons: {
    icon: '/brand/fox-face.png',
    apple: '/brand/fox-mark.png',
  },
  openGraph: {
    title: 'Fluentify | یادگیری واقعی انگلیسی',
    description:
      'دیکشنری هوشمند، مکالمه‌های واقعی، داستان و گرامر — در یک اپلیکیشن دو زبانه و آفلاین.',
    type: 'website',
    locale: 'fa_IR',
    siteName: 'Fluentify',
    images: ['/brand/hero/home.webp'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Fluentify | یادگیری واقعی انگلیسی',
    description: 'همراه روزانهٔ انگلیسی، آنلاین و آفلاین.',
    images: ['/brand/hero/home.webp'],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#fbf7ec',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <body className="min-h-screen bg-cream text-ink antialiased transition-colors duration-300 selection:bg-amber-300/50 dark:bg-[#0b1019] dark:text-[#f4f1e4]">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
