'use client';

import { motion } from 'framer-motion';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Headphones,
  MessageCircle,
  Play,
  Sparkles,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { InstallButton } from '@/components/install-button';
import { faNum, formatBytes } from '@/lib/format';
import type { SiteSummary } from '@/lib/site';

export function Hero({ summary }: { summary: SiteSummary }) {
  const stats = summary.stats;
  const marqueeItems = [
    `دیکشنری ${faNum(stats.dictionary_words)} واژه‌ای`,
    'معلم هوشمند آفلاین',
    'شنیداری با مکالمه‌های واقعی',
    `${faNum(stats.stories)} داستان کوتاه`,
    `${faNum(stats.grammar_topics)} مبحث گرامر`,
    'واژگان دسته‌بندی‌شده',
    'حالت کودک',
    'همگام‌سازی ابری',
    'تمرین تلفظ آمریکایی',
    'تحلیل جمله',
  ];
  const release = summary.release;
  const word = summary.demo?.word;
  const expression = summary.demo?.expression;
  const versionLabel = release?.version_name ? `نسخهٔ ${release.version_name}` : 'نسخهٔ اندروید';
  const sizeLabel = formatBytes(release?.file_size);

  return (
    <section id="top" className="relative overflow-hidden pb-10 pt-28 sm:pt-32 lg:pb-16 lg:pt-36">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-grid-fade dark:hidden" />
        <div className="absolute inset-0 hidden bg-grid-fade-dark dark:block" />
        <div className="absolute -right-32 -top-24 h-[34rem] w-[34rem] rounded-full bg-gradient-to-br from-amber-300/45 via-amber-100/30 to-transparent blur-3xl animate-aurora dark:from-amber-400/15 dark:via-olive-500/10" />
        <div className="absolute -left-40 top-24 h-[30rem] w-[30rem] rounded-full bg-gradient-to-br from-olive-300/40 via-teal-200/30 to-transparent blur-3xl animate-pulse-soft dark:from-olive-500/20 dark:via-teal-500/10" />
        <div className="absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-clay-200/30 blur-3xl dark:bg-clay-500/10" />
      </div>

      <div className="section-shell grid items-center gap-12 lg:grid-cols-[1.05fr_.95fr] lg:gap-8">
        <div className="relative z-10 text-center lg:text-right">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="inline-flex items-center gap-2 rounded-full border border-amber-500/25 bg-amber-50/80 px-4 py-2 text-xs font-bold text-amber-900 shadow-sm backdrop-blur dark:border-amber-300/20 dark:bg-amber-300/10 dark:text-amber-100"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" aria-hidden="true" />
            <span>انگلیسی را با فلوئنتیفای زندگی کن</span>
            <span className="hidden h-1 w-1 rounded-full bg-amber-500 sm:block" />
            <span dir="ltr" className="font-en text-[11px] font-semibold text-amber-800/80 dark:text-amber-200/80">
              A step a day
            </span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.08 }}
            className="heading-xl mt-6"
          >
            انگلیسی را{' '}
            <span className="relative mx-1 inline-block text-gradient-olive">
              واقعی یاد بگیر
              <svg viewBox="0 0 220 12" className="absolute -bottom-2 right-0 h-2.5 w-full text-amber-400/80" fill="none" aria-hidden="true">
                <path d="M3 9C52 3 143 2 217 7" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </span>
            {'، نه فقط حفظ کن.'}
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.16 }}
            className="body-muted mx-auto mt-7 max-w-xl text-base sm:text-lg lg:mx-0"
          >
            یک همراه دو زبانه برای هر روز: دیکشنری هوشمند با تلفظ آمریکایی، مکالمه‌های واقعی، داستان کوتاه،
            گرامر و واژگان. همه‌چیز روی وب و اپلیکیشن اندروید همگام است؛ حتی وقتی اینترنت نداری.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.24 }}
            className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start"
          >
            <InstallButton
              downloadUrl={release?.download_url}
              size="xl"
              variant="primary"
              showHint
              className="w-full sm:w-auto"
            />
            <a
              href="/app"
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-olive-900/15 bg-white/70 px-6 py-4 text-base font-extrabold text-olive-900 shadow-sm backdrop-blur transition hover:-translate-y-0.5 hover:border-olive-900/30 hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-white dark:hover:bg-white/15 sm:w-auto"
            >
              ورود به نسخهٔ وب
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </a>
          </motion.div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.4 }}
            className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-ink/55 dark:text-white/55 lg:justify-start"
          >
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-teal-600 dark:text-teal-300" aria-hidden="true" />
              رایگان برای شروع
            </span>
            <span className="inline-flex items-center gap-1.5">
              <WifiOff className="h-3.5 w-3.5 text-teal-600 dark:text-teal-300" aria-hidden="true" />
              قابل استفاده آفلاین
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Volume2 className="h-3.5 w-3.5 text-teal-600 dark:text-teal-300" aria-hidden="true" />
              تلفظ آمریکایی
            </span>
            <span className="rounded-full border border-olive-900/10 bg-white/60 px-2.5 py-1 font-semibold text-ink/60 dark:border-white/10 dark:bg-white/10 dark:text-white/60">
              {versionLabel}
              {sizeLabel ? ` · ${sizeLabel}` : ''}
            </span>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.92, rotate: 2 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          transition={{ duration: 0.8, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
          className="relative mx-auto w-full max-w-[390px] lg:max-w-[440px]"
        >
          <div aria-hidden="true" className="absolute -inset-8 -z-10 rounded-[3rem] bg-gradient-to-tr from-amber-300/30 via-cream/10 to-olive-300/30 blur-2xl dark:from-amber-400/10 dark:to-olive-500/10" />
          <div aria-hidden="true" className="absolute -left-4 top-8 hidden h-20 w-20 animate-spin-slow rounded-full border border-dashed border-amber-500/40 sm:block dark:border-amber-300/25" />

          <div className="relative animate-float-soft">
            <div className="relative overflow-hidden rounded-[2.8rem] border-[7px] border-olive-950 bg-paper shadow-[0_40px_90px_-36px_rgba(32,38,61,.65)] dark:border-[#263041] dark:bg-[#111827]">
              <div className="flex items-center justify-between px-6 pb-2 pt-3 text-[10px] font-bold text-ink/70 dark:text-white/60">
                <span dir="ltr" className="font-en">9:41</span>
                <span className="h-4 w-16 rounded-full bg-olive-950/90 dark:bg-black/60" />
                <span className="flex items-center gap-1" aria-hidden="true">
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  <span className="h-2 w-3 rounded-[3px] border border-current" />
                </span>
              </div>

              <div className="px-4 pb-5">
                <div className="flex items-center justify-between rounded-2xl bg-olive-800 px-3.5 py-3 text-cream dark:bg-olive-950">
                  <span className="flex items-center gap-2">
                    <span className="grid h-8 w-8 place-items-center rounded-xl bg-cream/95">
                      <img src="/brand/fox-face.png" alt="" width={26} height={26} className="h-6 w-6 rounded-md" />
                    </span>
                    <span className="leading-tight">
                      <strong className="block text-xs font-black">Fluentify</strong>
                      <small className="block text-[9px] text-cream/70">امروز · یک قدم تازه</small>
                    </span>
                  </span>
                  <span className="rounded-full bg-amber-300 px-2 py-0.5 text-[9px] font-black text-olive-950">
                    {word?.level || 'A1'}
                  </span>
                </div>

                <div className="mt-3 rounded-3xl border border-olive-900/10 bg-white/80 p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.06]">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <small className="block text-[9px] font-bold text-amber-700 dark:text-amber-300">واژهٔ روز</small>
                      <strong dir="ltr" className="mt-1 block text-right font-en text-2xl font-black text-ink dark:text-white">
                        {word?.en || 'busy'}
                      </strong>
                      <span dir="ltr" className="font-en block text-[10px] text-ink/50 dark:text-white/50">
                        {word?.ipa || '/ˈbɪzi/'}
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label="پخش تلفظ"
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-olive-800 text-cream shadow-sm dark:bg-amber-300 dark:text-olive-950"
                    >
                      <Volume2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <p className="mt-2 text-xs font-bold text-olive-800 dark:text-amber-200">
                    {word?.fa || 'شلوغ، سرش شلوغ'}
                  </p>
                  <p dir="ltr" className="mt-1 text-left text-[10px] leading-5 text-ink/55 dark:text-white/55">
                    {word?.example_en || "I'm busy this morning, but I'm free after lunch."}
                  </p>
                </div>

                <div className="mt-3 overflow-hidden rounded-3xl border border-olive-900/10 bg-white/80 shadow-sm dark:border-white/10 dark:bg-white/[0.06]">
                  <div className="relative h-24 w-full overflow-hidden">
                    <img
                      src="/brand/listen/hero.webp"
                      alt=""
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-olive-950/80 via-olive-950/10 to-transparent" />
                    <span className="absolute bottom-2.5 right-3 flex items-center gap-1.5 text-[10px] font-black text-cream">
                      <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                      شنیداری · مکالمهٔ واقعی
                    </span>
                    <span className="absolute bottom-2.5 left-3 grid h-7 w-7 place-items-center rounded-full bg-amber-300 text-olive-950">
                      <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="flex items-center gap-2 px-3.5 py-2.5">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-olive-900/10 dark:bg-white/10">
                      <span className="block h-full w-2/3 rounded-full bg-amber-400" />
                    </span>
                    <span className="font-en text-[9px] font-bold text-ink/40 dark:text-white/40">02:14</span>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-2 rounded-2xl border border-olive-900/10 bg-white/70 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.06]">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-teal-500/15 text-teal-700 dark:text-teal-300">
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <p className="min-w-0 flex-1 truncate text-[10px] text-ink/65 dark:text-white/65">
                    <span dir="ltr" className="font-en font-bold text-ink dark:text-white">
                      {expression?.en || 'That makes sense.'}
                    </span>{' '}
                    — {expression?.fa || 'منطقیه، می‌فهمم چرا.'}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-around border-t border-olive-900/10 pt-3 text-[9px] font-bold text-ink/45 dark:border-white/10 dark:text-white/45">
                  {[
                    ['خانه', BookOpen],
                    ['چت', MessageCircle],
                    ['شنیدن', Headphones],
                    ['من', Sparkles],
                  ].map(([label, Icon]) => {
                    const ItemIcon = Icon as typeof BookOpen;
                    return (
                      <span key={label as string} className="flex flex-col items-center gap-1">
                        <ItemIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        {label as string}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>

            <motion.div
              initial={{ opacity: 0, x: -18 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.65, duration: 0.5 }}
              className="absolute -right-5 top-2 hidden rounded-2xl border border-white/70 bg-white/90 px-3 py-2 shadow-card backdrop-blur sm:block dark:border-white/10 dark:bg-[#151d2c]/90"
            >
              <span className="flex items-center gap-2 text-[10px] font-black text-ink dark:text-white">
                <span className="grid h-6 w-6 place-items-center rounded-lg bg-teal-500/15 text-teal-700 dark:text-teal-300">
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                </span>
                آفلاین هم کار می‌کند
              </span>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.8, duration: 0.5 }}
              className="absolute -left-6 top-2 hidden rounded-2xl border border-white/70 bg-white/90 px-3 py-2 shadow-card backdrop-blur sm:block dark:border-white/10 dark:bg-[#151d2c]/90"
            >
              <span className="flex items-center gap-2 text-[10px] font-black text-ink dark:text-white">
                <span className="grid h-6 w-6 place-items-center rounded-lg bg-amber-300/40 text-amber-800 dark:text-amber-200">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                +{faNum(summary.stats.grammar_topics)} مبحث گرامر
              </span>
            </motion.div>
          </div>
        </motion.div>
      </div>

      <div className="section-shell mt-14 lg:mt-20">
        <div className="mask-fade-x relative overflow-hidden rounded-2xl border border-olive-900/10 bg-white/55 py-3 backdrop-blur dark:border-white/10 dark:bg-white/[0.04]">
          <div dir="ltr" className="flex w-max animate-marquee items-center">
            {[...marqueeItems, ...marqueeItems].map((item, index) => (
              <span
                key={`${item}-${index}`}
                dir="rtl"
                className="mx-4 inline-flex shrink-0 items-center gap-2 text-xs font-bold text-ink/65 dark:text-white/65"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                {item}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
