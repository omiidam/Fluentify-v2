'use client';

import { useEffect, useState } from 'react';
import type { Announcement, MaintenanceInfo } from '@/lib/site';
import { AlertTriangle, Info, Megaphone, Wrench, X } from 'lucide-react';

const tone: Record<string, { iconWrap: string; badge: string; button: string }> = {
  info: {
    iconWrap: 'bg-[#22375e] text-[#f7f1e0]',
    badge: 'bg-[#22375e]/10 text-[#22375e]',
    button: 'btn-gold',
  },
  notice: {
    iconWrap: 'icon-disc',
    badge: 'bg-[#e6bf73]/25 text-[#8a5a00]',
    button: 'btn-gold',
  },
  warning: {
    iconWrap: 'bg-[#a8493a] text-[#f7f1e0]',
    badge: 'bg-[#a8493a]/10 text-[#8a3a32]',
    button: 'btn-gold',
  },
  maintenance: {
    iconWrap: 'bg-[#a8493a] text-[#f7f1e0]',
    badge: 'bg-[#a8493a]/10 text-[#8a3a32]',
    button: 'btn-gold',
  },
  update: {
    iconWrap: 'icon-disc',
    badge: 'bg-[#e6bf73]/25 text-[#8a5a00]',
    button: 'btn-gold',
  },
};

export function AnnouncementBar({ announcements }: { announcements: Announcement[] }) {
  const active = announcements[0];
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!active) return;
    setOpen(true);
  }, [active?.id, active?.message_fa, active?.message_en]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!active || !open) return null;

  const Icon = active.severity === 'warning' ? AlertTriangle : active.severity === 'update' ? Megaphone : Info;
  const t = tone[active.severity] || tone.notice;
  const message = active.message_fa || active.message_en;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="اطلاعیه"
    >
      <button
        type="button"
        aria-label="بستن"
        className="absolute inset-0 bg-black/65 backdrop-blur-sm"
        onClick={() => setOpen(false)}
      />
      <div className="paper-card relative w-full max-w-lg overflow-hidden p-6 sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -top-16 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-[#e6bf73]/30 blur-3xl" />

        <button
          type="button"
          onClick={() => setOpen(false)}
          className="absolute left-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/60 bg-white/50 text-[#2b3049]/50 backdrop-blur-md transition hover:bg-white hover:text-[#2b3049]"
          aria-label="بستن اطلاعیه"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="relative flex flex-col items-center text-center">
          <span className={`inline-flex h-14 w-14 items-center justify-center rounded-2xl ${t.iconWrap}`}>
            <Icon className="h-7 w-7" aria-hidden="true" />
          </span>

          <span className={`mt-5 inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold ${t.badge}`}>
            اطلاعیه
          </span>

          <p
            dir={active.message_fa ? 'rtl' : 'ltr'}
            lang={active.message_fa ? 'fa' : 'en'}
            className={`mt-4 text-base font-bold leading-8 text-[#2b3049] sm:text-lg ${active.message_fa ? '' : 'font-en'}`}
          >
            {message}
          </p>

          <div className="mt-7 flex w-full flex-col items-center gap-3 sm:flex-row sm:justify-center">
            {active.link && (
              <a href={active.link} className={`${t.button} min-w-[140px] px-6 py-3 text-sm`}>
                مشاهده جزئیات
              </a>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="btn-ink min-w-[140px] px-6 py-3 text-sm"
            >
              متوجه شدم
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MaintenanceBanner({ maintenance }: { maintenance?: MaintenanceInfo }) {
  if (!maintenance?.enabled) return null;
  if (maintenance.platforms && !maintenance.platforms.includes('web')) return null;
  return (
    <div className="relative z-[55] border-b border-[#a8493a]/25 bg-[#a8493a]/15 px-4 py-3 text-[#f7d6d0]">
      <div className="section-shell flex items-start justify-center gap-3 text-center text-xs leading-6 sm:text-sm">
        <Wrench className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        {maintenance.message_fa ? (
          <span dir="rtl" lang="fa">{maintenance.message_fa}</span>
        ) : maintenance.message_en ? (
          <span dir="ltr" lang="en" className="font-en">{maintenance.message_en}</span>
        ) : (
          <span dir="rtl" lang="fa">سرویس موقتاً در حال به‌روزرسانی است</span>
        )}
      </div>
    </div>
  );
}
