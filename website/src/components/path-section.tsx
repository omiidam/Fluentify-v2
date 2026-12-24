'use client';

import { motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, Compass, Flag, Sparkles } from 'lucide-react';
import { InstallButton } from '@/components/install-button';
import { Reveal } from '@/components/reveal';
import { faNum } from '@/lib/format';
import type { PathLevel, SiteSummary } from '@/lib/site';

const fallbackLevels: PathLevel[] = [
  { id: 'PRE', label: 'Pre-A1', name_fa: 'مبتدی مطلق', can_fa: 'سلام و احوال‌پرسی، عدد و چند واژهٔ روزمره را می‌شناسی.' },
  { id: 'A1', label: 'A1', name_fa: 'مبتدی', can_fa: 'جمله‌های کوتاه دربارهٔ خودت و کارهای روزمره را می‌سازی.' },
  { id: 'A2', label: 'A2', name_fa: 'پایه', can_fa: 'خرید، سفر و پیام‌های سادهٔ روزمره را از عهده برمی‌آیی.' },
  { id: 'B1', label: 'B1', name_fa: 'میانی', can_fa: 'گفت‌وگوهای روزمره و متن‌های آشنا را دنبال می‌کنی.' },
  { id: 'B2', label: 'B2', name_fa: 'میانی بالا', can_fa: 'در موضوع‌های گوناگون روان صحبت می‌کنی و نظرت را می‌گویی.' },
  { id: 'C1', label: 'C1', name_fa: 'پیشرفته', can_fa: 'متن‌های طولانی و مفاهیم پیچیده را می‌فهمی.' },
  { id: 'C2', label: 'C2', name_fa: 'تسلط', can_fa: 'تقریباً مثل زبان مادری انگلیسی را دقیق و طبیعی به کار می‌بری.' },
];

export function PathSection({ summary }: { summary: SiteSummary }) {
  const levels = summary.demo?.levels?.length ? summary.demo.levels : fallbackLevels;
  const release = summary.release;

  return (
    <section id="path" className="relative scroll-mt-24 py-16 sm:py-24">
      <div className="section-shell grid gap-10 lg:grid-cols-[.85fr_1.15fr] lg:items-start">
        <Reveal className="lg:sticky lg:top-28">
          <span className="eyebrow">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            مسیر روشن یادگیری
          </span>
          <h2 className="heading-lg mt-4">
            از «سلام» تا <span className="text-gradient-olive">تسلط</span>، یک قدم در روز
          </h2>
          <p className="body-muted mt-4">
            مسیر فلوئنتیفای از مبتدی مطلق شروع می‌شود و تا C2 ادامه دارد. هر سطح می‌گوید در پایان
            چه کارهایی را می‌توانی انجام دهی؛ پس همیشه می‌دانی کجای راه ایستاده‌ای.
          </p>
          <div className="mt-6 grid grid-cols-2 gap-3">
            <div className="glass-panel rounded-2xl p-4">
              <strong className="block text-2xl font-black text-ink dark:text-white">{faNum(levels.length)}</strong>
              <span className="mt-1 block text-xs font-semibold text-ink/55 dark:text-white/55">سطح یادگیری</span>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <strong className="block text-2xl font-black text-ink dark:text-white">
                {faNum(summary.stats.grammar_topics)}
              </strong>
              <span className="mt-1 block text-xs font-semibold text-ink/55 dark:text-white/55">مبحث گرامر</span>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <InstallButton downloadUrl={release?.download_url} size="md" variant="primary" />
            <a
              href="/app"
              className="inline-flex items-center gap-1.5 rounded-2xl border border-olive-900/15 bg-white/70 px-5 py-3 text-sm font-extrabold text-olive-900 transition hover:border-olive-900/30 hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-white"
            >
              ادامه در نسخهٔ وب
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </Reveal>

        <div className="relative">
          <div aria-hidden="true" className="absolute bottom-8 right-[43px] top-8 hidden w-px bg-gradient-to-b from-amber-400 via-olive-400 to-teal-400 opacity-40 sm:block sm:right-[47px]" />
          <div className="space-y-3">
            {levels.map((level, index) => (
              <Reveal key={level.id || level.label} delay={index * 0.04}>
                <motion.div
                  whileHover={{ x: -4 }}
                  transition={{ duration: 0.2 }}
                  className="group relative flex items-start gap-4 rounded-[1.5rem] border border-olive-900/10 bg-white/75 p-4 shadow-sm backdrop-blur transition hover:border-amber-500/30 hover:shadow-card sm:p-5 dark:border-white/10 dark:bg-white/[0.05]"
                >
                  <span className="relative z-10 grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-olive-700 to-olive-900 text-sm font-black text-amber-200 shadow-[0_12px_24px_-14px_rgba(47,61,28,.9)] dark:from-amber-300 dark:to-amber-500 dark:text-olive-950">
                    {level.label}
                  </span>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-black text-ink dark:text-white">{level.name_fa || level.label}</h3>
                      {index === levels.length - 1 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-300/50 px-2.5 py-1 text-[10px] font-black text-olive-950 dark:bg-amber-300/20 dark:text-amber-200">
                          <Flag className="h-3 w-3" aria-hidden="true" />
                          مقصد
                        </span>
                      )}
                      {index === 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/15 px-2.5 py-1 text-[10px] font-black text-teal-700 dark:text-teal-300">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          شروع از صفر
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-sm leading-7 text-ink/60 dark:text-white/60">
                      {level.can_fa || 'در این سطح مهارت‌های تازه‌ای برای گفت‌وگو و فهم انگلیسی به دست می‌آوری.'}
                    </p>
                  </div>
                  <CheckCircle2
                    className="mt-1 hidden h-5 w-5 shrink-0 text-olive-300 transition group-hover:text-amber-500 sm:block dark:text-white/20"
                    aria-hidden="true"
                  />
                </motion.div>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
