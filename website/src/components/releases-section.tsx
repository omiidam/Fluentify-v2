'use client';

import {
  ArrowDownToLine,
  CheckCircle2,
  Cloud,
  Tag,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { InstallButton } from '@/components/install-button';
import { Reveal } from '@/components/reveal';
import { SectionHeading } from '@/components/section-heading';
import { cn, faNum, formatBytes, formatDateFa, shortHash } from '@/lib/format';
import { releaseDownloadUrl } from '@/lib/install';
import type { SiteSummary } from '@/lib/site';

const policyLabel: Record<string, string> = {
  required: 'به‌روزرسانی الزامی',
  recommended: 'به‌روزرسانی پیشنهادی',
  optional: 'به‌روزرسانی اختیاری',
};

export function ReleasesSection({ summary }: { summary: SiteSummary }) {
  const release = summary.release;
  const releases = summary.releases?.length ? summary.releases : release ? [release] : [];
  const latestUrl = releaseDownloadUrl(release?.download_url);
  const size = formatBytes(release?.file_size);
  const date = formatDateFa(release?.released_at);

  return (
    <section id="releases" className="relative scroll-mt-24 py-16 sm:py-24">
      <div className="section-shell">
        <Reveal>
          <SectionHeading
            eyebrow="نسخهٔ تازه، همیشه همراه تو"
            title={
              <>
                دانلود اپلیکیشن و <span className="text-gradient-warm">تغییرات نسخه‌ها</span>
              </>
            }
            description="با هر نسخهٔ تازهٔ اپلیکیشن، همین وب‌سایت هم به‌روز می‌شود. اگر برنامه روی گوشی نصب باشد دکمهٔ باز کردن آن را اجرا می‌کند؛ وگرنه فایل APK را می‌گیرد."
          />
        </Reveal>

        <div className="mt-12 grid gap-6 lg:grid-cols-[1.15fr_.85fr]">
          <Reveal>
            <div className="relative overflow-hidden rounded-[2.25rem] border border-olive-900/10 bg-white/80 p-6 shadow-card sm:p-8 dark:border-white/10 dark:bg-white/[0.05]">
              <div aria-hidden="true" className="pointer-events-none absolute -left-20 -top-20 h-56 w-56 rounded-full bg-amber-300/20 blur-3xl" />
              <div className="relative flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-olive-900/[0.06] px-3 py-1 text-[10px] font-black text-olive-800 dark:bg-white/10 dark:text-amber-200">
                    <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                    آخرین نسخهٔ پایدار
                  </span>
                  <h3 className="mt-3 text-3xl font-black text-ink sm:text-4xl dark:text-white">
                    Fluentify{' '}
                    <span dir="ltr" className="font-en text-gradient-olive">
                      {release?.version_name || '1.0'}
                    </span>
                  </h3>
                  <p className="mt-2 text-sm leading-7 text-ink/60 dark:text-white/60">
                    {release?.notes_fa || release?.notes_en || 'نسخهٔ تازهٔ اپلیکیشن آمادهٔ نصب است.'}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-500/15 px-3 py-1.5 text-[10px] font-black text-teal-700 dark:text-teal-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-teal-500" />
                  همگام با وب و پنل مدیریت
                </span>
              </div>

              <div className="relative mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  ['پلتفرم', 'Android · APK'],
                  ['حجم فایل', size || '—'],
                  ['تاریخ انتشار', date || 'آخرین انتشار'],
                  ['سیاست', policyLabel[release?.update_policy || 'optional'] || 'اختیاری'],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="rounded-2xl border border-olive-900/10 bg-cream/70 px-3.5 py-3 dark:border-white/10 dark:bg-white/[0.04]"
                  >
                    <span className="block text-[10px] font-semibold text-ink/45 dark:text-white/45">{label}</span>
                    <strong className="mt-1 block text-xs font-black text-ink dark:text-white">{value}</strong>
                  </div>
                ))}
              </div>

              {release?.sha256 && (
                <div className="relative mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-dashed border-olive-900/15 px-4 py-2.5 text-[10px] text-ink/50 dark:border-white/10 dark:text-white/50">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-600 dark:text-teal-300" aria-hidden="true" />
                  <span>کد یکتای فایل (SHA-256):</span>
                  <code dir="ltr" className="font-en font-bold text-ink/70 dark:text-white/70">
                    {shortHash(release.sha256)}
                  </code>
                </div>
              )}

              <div className="relative mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start">
                <InstallButton
                  downloadUrl={release?.download_url}
                  size="lg"
                  variant="primary"
                  showHint
                  className="w-full sm:w-auto"
                />
                <a
                  href={latestUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border border-olive-900/15 bg-white/70 px-5 py-3.5 text-sm font-extrabold text-olive-900 transition hover:-translate-y-0.5 hover:border-olive-900/30 hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-white"
                >
                  <ArrowDownToLine className="h-4 w-4" aria-hidden="true" />
                  دانلود مستقیم APK
                </a>
              </div>
            </div>
          </Reveal>

          <Reveal delay={0.08}>
            <div className="flex h-full flex-col gap-4">
              <div className="rounded-[2rem] border border-olive-900/10 bg-white/75 p-5 shadow-card dark:border-white/10 dark:bg-white/[0.05]">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-ink dark:text-white">نسخه‌های اخیر</h3>
                  <span className="text-[10px] font-bold text-ink/40 dark:text-white/40">
                    {faNum(releases.length)} نسخه
                  </span>
                </div>
                <div className="mt-3 space-y-2">
                  {releases.map((item, index) => {
                    const url = releaseDownloadUrl(item.download_url);
                    return (
                      <a
                        key={`${item.version_name}-${item.version_code || index}`}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex items-center gap-3 rounded-2xl border border-olive-900/10 bg-cream/60 p-3.5 transition hover:border-amber-500/35 hover:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
                      >
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-olive-800 text-cream dark:bg-amber-300 dark:text-olive-950">
                          <Smartphone className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <strong dir="ltr" className="font-en block text-xs font-black text-ink dark:text-white">
                            v{item.version_name}
                          </strong>
                          <span className="mt-0.5 block truncate text-[10px] text-ink/50 dark:text-white/50">
                            {item.notes_fa || item.notes_en || 'نسخهٔ اندروید'}
                          </span>
                        </div>
                        {index === 0 && (
                          <span className="rounded-full bg-teal-500/15 px-2 py-0.5 text-[9px] font-black text-teal-700 dark:text-teal-300">
                            جدید
                          </span>
                        )}
                        <ArrowDownToLine className="h-3.5 w-3.5 text-ink/30 transition group-hover:text-amber-600 dark:text-white/30" aria-hidden="true" />
                      </a>
                    );
                  })}
                  {!releases.length && (
                    <p className="rounded-2xl border border-dashed border-olive-900/15 p-4 text-center text-xs text-ink/50 dark:border-white/10 dark:text-white/50">
                      هنوز نسخه‌ای منتشر نشده است.
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-[2rem] border border-olive-900/10 bg-gradient-to-br from-olive-800 to-olive-950 p-5 text-cream shadow-card">
                <div className="flex items-center gap-2">
                  <RefreshCw className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  <h3 className="text-sm font-black">یک محتوا، سه تجربه</h3>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[10px] font-bold">
                  {[
                    ['اپلیکیشن', 'APK'],
                    ['وب‌سایت', 'Next.js'],
                    ['پنل مدیریت', 'Admin'],
                  ].map(([label, sub], index) => (
                    <div
                      key={label}
                      className={cn(
                        'rounded-2xl border border-white/10 bg-white/[0.06] px-2 py-3',
                        index === 1 && 'border-amber-300/30 bg-amber-300/10',
                      )}
                    >
                      <Cloud className="mx-auto mb-1.5 h-4 w-4 text-amber-200" aria-hidden="true" />
                      <strong className="block text-cream">{label}</strong>
                      <span dir="ltr" className="font-en mt-0.5 block text-[9px] font-medium text-cream/45">
                        {sub}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-6 text-cream/65">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-300" aria-hidden="true" />
                  با انتشار نسخهٔ تازه، اپلیکیشن، وب‌سایت و پنل مدیریت همگی از یک فایل نسخه و یک پایگاه داده تغذیه می‌شوند.
                </p>
                <p className="mt-2 text-[10px] text-cream/40">
                  محتوای فعال: نسخهٔ {faNum(summary.content_version || summary.config_version || 1)}
                </p>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
