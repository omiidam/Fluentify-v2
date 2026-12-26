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
    <section id="releases" className="relative scroll-mt-24 overflow-hidden py-16 sm:py-24">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -right-20 top-1/4 h-72 w-72 rounded-full bg-[#e6bf73]/10 blur-3xl" />
        <div className="absolute -left-24 bottom-0 h-72 w-72 rounded-full bg-[#475e92]/20 blur-3xl" />
      </div>
      <div className="section-shell">
        <Reveal>
          <SectionHeading
            eyebrow="نسخهٔ تازه، همیشه همراه تو"
            title={
              <>
                دانلود اپلیکیشن و <span className="gold-text">تغییرات نسخه‌ها</span>
              </>
            }
            description="با هر نسخهٔ تازهٔ اپلیکیشن، همین وب‌سایت هم به‌روز می‌شود. اگر برنامه روی گوشی نصب باشد دکمهٔ باز کردن آن را اجرا می‌کند؛ وگرنه فایل APK را می‌گیرد."
          />
        </Reveal>

        <div className="mt-12 grid gap-6 lg:grid-cols-[1.15fr_.85fr]">
          <Reveal>
            <div className="paper-card relative overflow-hidden p-6 sm:p-8">
              <div aria-hidden="true" className="pointer-events-none absolute -left-20 -top-20 h-56 w-56 rounded-full bg-[#e6bf73]/30 blur-3xl" />
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 dot-grid-ink opacity-50" />

              <div className="relative flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#22375e]/[0.07] px-3 py-1 text-[10px] font-black text-[#22375e]">
                    <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                    آخرین نسخهٔ پایدار
                  </span>
                  <h3 className="mt-3 text-3xl font-black text-[#2b3049] sm:text-4xl">
                    Fluentify{' '}
                    <span dir="ltr" className="font-en text-[#8a5a00]">
                      {release?.version_name || '1.0'}
                    </span>
                  </h3>
                  <p className="mt-2 max-w-xl text-sm leading-7 text-[#2b3049]/65">
                    {release?.notes_fa || release?.notes_en || 'نسخهٔ تازهٔ اپلیکیشن آمادهٔ نصب است.'}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#2f8f7a]/12 px-3 py-1.5 text-[10px] font-black text-[#1f7455]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#2f8f7a]" />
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
                    className="rounded-2xl border border-[#2b3049]/10 bg-[#f7f1e0] px-3.5 py-3"
                  >
                    <span className="block text-[10px] font-semibold text-[#2b3049]/45">{label}</span>
                    <strong className="mt-1 block text-xs font-black text-[#2b3049]">{value}</strong>
                  </div>
                ))}
              </div>

              {release?.sha256 && (
                <div className="relative mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-dashed border-[#2b3049]/15 px-4 py-2.5 text-[10px] text-[#2b3049]/50">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#2f6b4f]" aria-hidden="true" />
                  <span>کد یکتای فایل (SHA-256):</span>
                  <code dir="ltr" className="font-en font-bold text-[#2b3049]/70">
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
                  hintClassName="text-[#2b3049]/55"
                  className="w-full sm:w-auto"
                />
                <a
                  href={latestUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-ink px-5 py-3.5 text-sm"
                >
                  <ArrowDownToLine className="h-4 w-4" aria-hidden="true" />
                  دانلود مستقیم APK
                </a>
              </div>
            </div>
          </Reveal>

          <Reveal delay={0.08}>
            <div className="flex h-full flex-col gap-4">
              <div className="night-card p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-[#fffcef]">نسخه‌های اخیر</h3>
                  <span className="text-[10px] font-bold text-[#f1f0f3]/40">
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
                        className="group flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 transition hover:border-[#e6bf73]/30 hover:bg-white/[0.06]"
                      >
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#e6bf73] text-[#141925]">
                          <Smartphone className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <strong dir="ltr" className="font-en block text-xs font-black text-[#fffcef]">
                            v{item.version_name}
                          </strong>
                          <span className="mt-0.5 block truncate text-[10px] text-[#f1f0f3]/45">
                            {item.notes_fa || item.notes_en || 'نسخهٔ اندروید'}
                          </span>
                        </div>
                        {index === 0 && (
                          <span className="rounded-full bg-[#2f8f7a]/15 px-2 py-0.5 text-[9px] font-black text-[#8fd8b5]">
                            جدید
                          </span>
                        )}
                        <ArrowDownToLine className="h-3.5 w-3.5 text-[#f1f0f3]/30 transition group-hover:text-[#e6bf73]" aria-hidden="true" />
                      </a>
                    );
                  })}
                  {!releases.length && (
                    <p className="rounded-2xl border border-dashed border-white/10 p-4 text-center text-xs text-[#f1f0f3]/45">
                      هنوز نسخه‌ای منتشر نشده است.
                    </p>
                  )}
                </div>
              </div>

              <div className="night-card p-5">
                <div className="flex items-center gap-2">
                  <RefreshCw className="h-4 w-4 text-[#e6bf73]" aria-hidden="true" />
                  <h3 className="text-sm font-black text-[#fffcef]">یک محتوا، سه تجربه</h3>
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
                        'rounded-2xl border border-white/[0.08] bg-white/[0.03] px-2 py-3',
                        index === 1 && 'border-[#e6bf73]/30 bg-[#e6bf73]/10',
                      )}
                    >
                      <Cloud className="mx-auto mb-1.5 h-4 w-4 text-[#e6bf73]" aria-hidden="true" />
                      <strong className="block text-[#fffcef]">{label}</strong>
                      <span dir="ltr" className="font-en mt-0.5 block text-[9px] font-medium text-[#f1f0f3]/40">
                        {sub}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-6 text-[#f1f0f3]/55">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8fd8b5]" aria-hidden="true" />
                  با انتشار نسخهٔ تازه، اپلیکیشن، وب‌سایت و پنل مدیریت همگی از یک فایل نسخه و یک پایگاه داده تغذیه می‌شوند.
                </p>
                <p className="mt-2 text-[10px] text-[#f1f0f3]/35">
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
