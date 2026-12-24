'use client';

import { useEffect, useState } from 'react';
import type { Announcement, MaintenanceInfo } from '@/lib/site';
import { AlertTriangle, Info, Megaphone, Wrench, X } from 'lucide-react';

const tone: Record<string, { iconWrap: string; badge: string; button: string }> = {
  info: {
    iconWrap: 'bg-teal-100 text-teal-700 dark:bg-teal-500/15 dark:text-teal-200',
    badge: 'bg-teal-50 text-teal-700 dark:bg-teal-500/10 dark:text-teal-200',
    button: 'bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-400 dark:text-teal-950 dark:hover:bg-teal-300',
  },
  notice: {
    iconWrap: 'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-200',
    badge: 'bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-200',
    button: 'bg-amber-400 text-olive-950 hover:bg-amber-300 dark:bg-amber-300 dark:text-olive-950 dark:hover:bg-amber-200',
  },
  warning: {
    iconWrap: 'bg-clay-100 text-clay-700 dark:bg-clay-500/15 dark:text-clay-200',
    badge: 'bg-clay-50 text-clay-700 dark:bg-clay-500/10 dark:text-clay-200',
    button: 'bg-clay-600 text-white hover:bg-clay-700 dark:bg-clay-400 dark:text-clay-950 dark:hover:bg-clay-300',
  },
  maintenance: {
    iconWrap: 'bg-clay-100 text-clay-700 dark:bg-clay-500/15 dark:text-clay-200',
    badge: 'bg-clay-50 text-clay-700 dark:bg-clay-500/10 dark:text-clay-200',
    button: 'bg-clay-600 text-white hover:bg-clay-700 dark:bg-clay-400 dark:text-clay-950 dark:hover:bg-clay-300',
  },
  update: {
    iconWrap: 'bg-olive-100 text-olive-800 dark:bg-amber-400/15 dark:text-amber-200',
    badge: 'bg-olive-50 text-olive-800 dark:bg-amber-400/10 dark:text-amber-200',
    button: 'bg-olive-800 text-cream hover:bg-olive-700 dark:bg-amber-300 dark:text-olive-950 dark:hover:bg-amber-200',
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
        className="absolute inset-0 bg-ink/35 backdrop-blur-[3px] dark:bg-black/55"
        onClick={() => setOpen(false)}
      />
      <div className="relative w-full max-w-lg overflow-hidden rounded-[2rem] border border-olive-900/10 bg-[#fcf8ee] p-6 shadow-[0_24px_80px_rgba(20,18,14,0.22)] dark:border-white/10 dark:bg-[#121925] dark:shadow-[0_24px_80px_rgba(0,0,0,0.45)] sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -top-16 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-amber-300/20 blur-3xl dark:bg-amber-300/10" />

        <button
          type="button"
          onClick={() => setOpen(false)}
          className="absolute left-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full text-ink/45 transition hover:bg-olive-900/5 hover:text-ink dark:text-white/45 dark:hover:bg-white/10 dark:hover:text-white"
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

          <p className="mt-4 text-base font-bold leading-8 text-ink dark:text-cream sm:text-lg">
            {message}
          </p>

          <div className="mt-7 flex w-full flex-col items-center gap-3 sm:flex-row sm:justify-center">
            {active.link && (
              <a
                href={active.link}
                className={`inline-flex min-w-[140px] items-center justify-center rounded-full px-6 py-3 text-sm font-bold transition ${t.button}`}
              >
                مشاهده جزئیات
              </a>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="inline-flex min-w-[140px] items-center justify-center rounded-full border border-olive-900/10 bg-white/60 px-6 py-3 text-sm font-bold text-ink/75 transition hover:bg-white hover:text-ink dark:border-white/10 dark:bg-white/[0.04] dark:text-white/75 dark:hover:bg-white/[0.08] dark:hover:text-white"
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
    <div className="relative z-[55] border-b border-clay-500/25 bg-clay-50 px-4 py-3 text-clay-900 dark:bg-clay-950/80 dark:text-clay-100">
      <div className="section-shell flex items-start justify-center gap-3 text-center text-xs leading-6 sm:text-sm">
        <Wrench className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{maintenance.message_fa || maintenance.message_en || 'سرویس موقتاً در حال به‌روزرسانی است.'}</span>
      </div>
    </div>
  );
}
