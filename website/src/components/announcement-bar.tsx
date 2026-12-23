'use client';

import type { Announcement, MaintenanceInfo } from '@/lib/site';
import { AlertTriangle, Info, Megaphone, X, Wrench } from 'lucide-react';

const severityStyle: Record<string, string> = {
  info: 'border-teal-500/25 bg-teal-50 text-teal-900 dark:bg-teal-950/70 dark:text-teal-100',
  notice: 'border-amber-500/30 bg-amber-50 text-amber-950 dark:bg-amber-950/60 dark:text-amber-100',
  warning: 'border-clay-500/30 bg-clay-50 text-clay-900 dark:bg-clay-950/60 dark:text-clay-100',
  maintenance: 'border-clay-500/30 bg-clay-50 text-clay-900 dark:bg-clay-950/60 dark:text-clay-100',
  update: 'border-olive-500/30 bg-olive-50 text-olive-900 dark:bg-olive-950/70 dark:text-olive-100',
};

export function AnnouncementBar({ announcements }: { announcements: Announcement[] }) {
  if (!announcements.length) return null;
  const active = announcements[0];
  const Icon = active.severity === 'warning' ? AlertTriangle : active.severity === 'update' ? Megaphone : Info;
  return (
    <div className="relative z-[60] border-b border-amber-300/30 bg-olive-900 px-4 py-2 text-cream dark:bg-olive-950">
      <div className="section-shell flex items-center justify-center gap-3 text-center text-xs sm:text-sm">
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-300/20 text-amber-200">
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <span className="leading-6">{active.message_fa || active.message_en}</span>
        {active.link && (
          <a
            href={active.link}
            className="inline-flex shrink-0 items-center rounded-full bg-amber-300 px-3 py-1 text-[11px] font-bold text-olive-950 transition hover:bg-amber-200"
          >
            جزئیات
          </a>
        )}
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
