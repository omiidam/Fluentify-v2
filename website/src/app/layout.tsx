import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from '@/components/providers';

export const metadata: Metadata = {
  title: 'Fluentify | یادگیری واقعی انگلیسی، با حالت آفلاین برای کاربران ویژه',
  description:
    'فلوئنتیفای همراه یادگیری انگلیسی و فارسی است: دیکشنری ۷۰ هزار واژه‌ای، مکالمه‌های واقعی، داستان کوتاه، گرامر، واژگان و حالت کودک؛ روی وب و اپلیکیشن اندروید، با همگام‌سازی کامل و حالت آفلاین مخصوص کاربران ویژه',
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
      'دیکشنری هوشمند، مکالمه‌های واقعی، داستان و گرامر — در یک اپلیکیشن دو زبانه؛ حالت آفلاین مخصوص کاربران ویژه',
    type: 'website',
    locale: 'fa_IR',
    siteName: 'Fluentify',
    images: ['/brand/hero/home.webp'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Fluentify | یادگیری واقعی انگلیسی',
    description: 'همراه روزانهٔ انگلیسی؛ آنلاین برای همه، آفلاین برای کاربران ویژه',
    images: ['/brand/hero/home.webp'],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0b0d12',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <body className="min-h-screen bg-night-900 text-[#f1f0f3] antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
