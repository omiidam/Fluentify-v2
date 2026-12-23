'use client';

import { useEffect, useState } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Download, ExternalLink, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { isAndroidUserAgent, openAppOrDownload } from '@/lib/install';
import { cn } from '@/lib/format';

const installButton = cva(
  'group inline-flex items-center justify-center gap-2 rounded-2xl font-extrabold transition duration-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300/60 disabled:pointer-events-none',
  {
    variants: {
      variant: {
        primary:
          'bg-olive-800 text-cream shadow-[0_18px_36px_-18px_rgba(47,61,28,.9)] hover:-translate-y-0.5 hover:bg-olive-900 dark:bg-amber-300 dark:text-olive-950 dark:hover:bg-amber-200',
        light:
          'bg-cream text-olive-900 shadow-[0_18px_36px_-18px_rgba(0,0,0,.35)] hover:-translate-y-0.5 hover:bg-white dark:bg-white dark:text-olive-950',
        outline:
          'border border-olive-900/15 bg-white/70 text-olive-900 backdrop-blur hover:border-olive-900/30 hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-white dark:hover:bg-white/15',
      },
      size: {
        sm: 'px-4 py-2 text-xs',
        md: 'px-5 py-3 text-sm',
        lg: 'px-6 py-3.5 text-sm sm:text-base',
        xl: 'px-7 py-4 text-base sm:text-lg',
      },
    },
    defaultVariants: { variant: 'primary', size: 'lg' },
  },
);

type Props = VariantProps<typeof installButton> & {
  downloadUrl?: string | null;
  className?: string;
  showHint?: boolean;
  label?: string;
};

export function InstallButton({
  downloadUrl,
  variant,
  size,
  className,
  showHint = false,
  label,
}: Props) {
  const [isAndroid, setIsAndroid] = useState<boolean | null>(null);

  useEffect(() => {
    setIsAndroid(isAndroidUserAgent(navigator.userAgent));
  }, []);

  const text = label || (isAndroid ? 'باز کردن اپلیکیشن' : 'دریافت اپلیکیشن اندروید');

  function handleClick() {
    if (isAndroid) {
      toast.message('در حال باز کردن اپلیکیشن…', {
        description: 'اگر روی گوشی نصب نباشد، دانلود نسخهٔ اندروید آغاز می‌شود.',
      });
    } else {
      toast.message('در حال رفتن به صفحهٔ دانلود…');
    }
    openAppOrDownload(downloadUrl, navigator.userAgent);
  }

  return (
    <div className={cn('inline-flex flex-col items-stretch gap-2', className)}>
      <button
        type="button"
        onClick={handleClick}
        data-install-button
        className={cn(installButton({ variant, size }))}
      >
        {isAndroid ? (
          <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
        ) : (
          <Download className="h-4 w-4 shrink-0 transition group-hover:translate-y-0.5" aria-hidden="true" />
        )}
        <span>{text}</span>
        <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
      </button>
      {showHint && (
        <span className="text-center text-[11px] leading-5 text-ink/50 dark:text-white/50">
          اگر برنامه نصب باشد باز می‌شود؛ وگرنه فایل APK دانلود می‌شود.
        </span>
      )}
    </div>
  );
}
