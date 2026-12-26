'use client';

import { useEffect, useState } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Download, ExternalLink, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { isAndroidUserAgent, openAppOrDownload } from '@/lib/install';
import { cn } from '@/lib/format';

const installButton = cva(
  'btn-gold group inline-flex items-center justify-center gap-2 font-extrabold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#e6bf73]/35 disabled:pointer-events-none',
  {
    variants: {
      size: {
        sm: 'px-4 py-2 text-xs',
        md: 'px-5 py-3 text-sm',
        lg: 'px-6 py-3.5 text-sm sm:text-base',
        xl: 'px-7 py-4 text-base sm:text-lg',
      },
    },
    defaultVariants: { size: 'lg' },
  },
);

type Props = VariantProps<typeof installButton> & {
  downloadUrl?: string | null;
  className?: string;
  showHint?: boolean;
  hintClassName?: string;
  label?: string;
};

export function InstallButton({
  downloadUrl,
  size,
  className,
  showHint = false,
  hintClassName,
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
        description: 'اگر روی گوشی نصب نباشد، دانلود نسخهٔ اندروید آغاز می‌شود',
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
        className={cn(installButton({ size }))}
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
        <span className={cn('text-center text-[11px] leading-5', hintClassName || 'text-[#f1f0f3]/45')}>
          اگر برنامه نصب باشد باز می‌شود؛ وگرنه فایل نصب اندروید دانلود می‌شود
        </span>
      )}
    </div>
  );
}
