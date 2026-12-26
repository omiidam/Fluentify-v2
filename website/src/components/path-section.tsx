'use client';

import { motion } from 'framer-motion';
import {
  ArrowLeft,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Flag,
  GraduationCap,
  MessageCircle,
  Plane,
  Sparkles,
  Utensils,
} from 'lucide-react';
import { HandUnderline } from '@/components/doodle';
import { InstallButton } from '@/components/install-button';
import { Reveal } from '@/components/reveal';
import { cn, faNum } from '@/lib/format';
import type { PathLevel, SiteSummary } from '@/lib/site';

const fallbackLevels: PathLevel[] = [
  { id: 'PRE', label: 'Pre-A1', name_fa: 'مبتدی مطلق', can_fa: 'سلام و احوال‌پرسی، عدد و چند واژهٔ روزمره را می‌شناسی' },
  { id: 'A1', label: 'A1', name_fa: 'مبتدی', can_fa: 'جمله‌های کوتاه دربارهٔ خودت و کارهای روزمره را می‌سازی' },
  { id: 'A2', label: 'A2', name_fa: 'پایه', can_fa: 'خرید، سفر و پیام‌های سادهٔ روزمره را از عهده برمی‌آیی' },
  { id: 'B1', label: 'B1', name_fa: 'میانی', can_fa: 'گفت‌وگوهای روزمره و متن‌های آشنا را دنبال می‌کنی' },
  { id: 'B2', label: 'B2', name_fa: 'میانی بالا', can_fa: 'در موضوع‌های گوناگون روان صحبت می‌کنی و نظرت را می‌گویی' },
  { id: 'C1', label: 'C1', name_fa: 'پیشرفته', can_fa: 'متن‌های طولانی و مفاهیم پیچیده را می‌فهمی' },
  { id: 'C2', label: 'C2', name_fa: 'تسلط', can_fa: 'تقریباً مثل زبان مادری انگلیسی را دقیق و طبیعی به کار می‌بری' },
];

const topics = [
  {
    title: 'سفر و فرودگاه',
    desc: 'واژه‌ها و جمله‌های کاربردی برای سفر، هتل و فرودگاه',
    image: '/brand/journey-travel.webp',
    icon: Plane,
  },
  {
    title: 'کار و مصاحبه',
    desc: 'مکالمه‌های حرفه‌ای، رزومه و محیط کار',
    image: '/brand/journey-work.webp',
    icon: Briefcase,
  },
  {
    title: 'غذا و رستوران',
    desc: 'سفارش دادن، خرید و گفت‌وگو دربارهٔ غذا',
    image: '/brand/journey-food.webp',
    icon: Utensils,
  },
  {
    title: 'مکالمهٔ روزمره',
    desc: 'شروع گفت‌وگو، دوستی و موقعیت‌های واقعی',
    image: '/brand/journey-social.webp',
    icon: MessageCircle,
  },
];

export function PathSection({ summary }: { summary: SiteSummary }) {
  const levels = summary.demo?.levels?.length ? summary.demo.levels : fallbackLevels;
  const release = summary.release;

  return (
    <section id="path" className="paper-section relative scroll-mt-24 overflow-hidden border-y border-[#2b3049]/10 py-16 sm:py-24">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 grid-lines-ink" />
        <div className="absolute -right-20 top-20 h-64 w-64 dot-grid-ink opacity-80" />
        <div className="absolute -left-16 bottom-16 h-72 w-72 rounded-full bg-[#e6bf73]/20 blur-3xl" />
        <div className="absolute -right-16 top-24 h-64 w-64 rounded-full bg-leaf-200/45 blur-3xl" />
        <div className="absolute bottom-10 left-1/4 h-56 w-56 rounded-full bg-coral-200/35 blur-3xl" />
      </div>

      <div className="section-shell relative">
        <div className="grid gap-12 lg:grid-cols-[1.04fr_.96fr] lg:items-center">
          <Reveal>
            <h2 className="text-3xl font-black leading-[1.4] text-[#2b3049] sm:text-4xl lg:text-[2.75rem]">
              از «سلام» تا{' '}
              <span className="relative inline-block text-[#8a5a00]">
                تسلط
                <HandUnderline color="green" className="absolute -bottom-2 left-0 h-2.5 w-full" />
              </span>
              {'، '}یک قدم در روز
            </h2>
            <p className="mt-4 max-w-xl text-sm leading-8 text-[#2b3049]/65 sm:text-base">
              مسیر فلوئنتیفای از مبتدی مطلق شروع می‌شود و تا بالاترین سطح ادامه دارد؛ هر سطح می‌گوید در پایان
              چه کارهایی را می‌توانی انجام دهی؛ پس همیشه می‌دانی کجای راه ایستاده‌ای
            </p>

            <div className="mt-7 grid gap-3 sm:grid-cols-2">
              <div className="glass-paper flex items-start gap-3 rounded-2xl p-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#22375e] text-[#f4d99c]">
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <strong className="block text-sm font-black text-[#2b3049]">{faNum(levels.length)} سطح روشن</strong>
                  <span className="mt-1 block text-[11px] leading-5 text-[#2b3049]/55">از مبتدی مطلق تا تسلط، با هدف مشخص در هر سطح</span>
                </div>
              </div>
              <div className="glass-paper flex items-start gap-3 rounded-2xl p-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-leaf-500 text-white shadow-[0_14px_26px_-16px_rgba(47,143,122,.7)]">
                  <GraduationCap className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <strong className="block text-sm font-black text-[#2b3049]">
                    {faNum(summary.stats.grammar_topics)} مبحث گرامر
                  </strong>
                  <span className="mt-1 block text-[11px] leading-5 text-[#2b3049]/55">از زمان‌های ساده تا ساختارهای پیشرفته</span>
                </div>
              </div>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <InstallButton
                downloadUrl={release?.download_url}
                size="md"
                hintClassName="text-[#2b3049]/55"
              />
              <a href="/app" className="btn-ink px-5 py-3 text-sm">
                ادامه در نسخهٔ وب
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </Reveal>

          <Reveal delay={0.1} className="order-first lg:order-none">
            <div className="relative mx-auto aspect-square w-full max-w-[400px]">
              <div aria-hidden="true" className="absolute -inset-8 rounded-full bg-[#e6bf73]/20 blur-3xl" />
              <div aria-hidden="true" className="absolute -left-4 -top-4 h-20 w-20 rounded-full border border-dashed border-[#2b3049]/25 animate-spin-slow" />
              <div aria-hidden="true" className="absolute -bottom-5 -right-3 h-28 w-28 dot-grid-ink opacity-80" />

              <div className="relative h-full w-full rounded-full border-[10px] border-[#22375e] bg-[#22375e] shadow-[0_40px_90px_-36px_rgba(43,48,73,.65)]">
                <div className="h-full w-full overflow-hidden rounded-full border-4 border-[#f7f1e0]">
                  <img
                    src="/brand/hero/path.webp"
                    alt="قطب‌نما و نقشهٔ مسیر یادگیری"
                    className="h-full w-full scale-[1.06] object-cover"
                    loading="lazy"
                  />
                </div>
              </div>

              <div className="animate-float-soft absolute -right-3 top-8 sm:-right-6">
                <div className="glass-cream flex items-center gap-3 rounded-2xl px-4 py-3 text-[#2b3049] shadow-[0_24px_56px_-30px_rgba(43,48,73,.55)]">
                  <span className="icon-disc h-9 w-9">
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="leading-tight">
                    <strong className="block text-sm font-black">{faNum(levels.length)} سطح</strong>
                    <small className="block text-[9px] font-bold text-[#2b3049]/55">از صفر تا تسلط</small>
                  </span>
                </div>
              </div>

              <div className="animate-float-reverse absolute -left-2 bottom-10 sm:-left-5">
                <div className="flex items-center gap-2.5 rounded-2xl border border-white/15 bg-[#22375e]/85 px-4 py-3 text-[#f7f1e0] shadow-[0_24px_56px_-28px_rgba(34,55,94,.65)] backdrop-blur-xl">
                  <CheckCircle2 className="h-4 w-4 text-[#e6bf73]" aria-hidden="true" />
                  <span className="text-[10px] font-black">هر روز یک قدم تازه</span>
                </div>
              </div>
            </div>
          </Reveal>
        </div>

        <div className="mt-16">
          <Reveal>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-xl font-black text-[#2b3049] sm:text-2xl">سطوح یادگیری</h3>
                <p className="mt-1.5 text-xs leading-6 text-[#2b3049]/55">در پایان هر سطح دقیقاً می‌دانی چه کارهایی را می‌توانی انجام دهی</p>
              </div>
              <span className="rounded-full border border-[#2b3049]/10 bg-[#fffcef]/70 px-3.5 py-1.5 text-[10px] font-black text-[#8a5a00]">
                {faNum(levels.length)} سطح
              </span>
            </div>
          </Reveal>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {levels.map((level, index) => (
              <Reveal key={level.id || level.label} delay={index * 0.035} className="h-full">
                <motion.div
                  whileHover={{ y: -4 }}
                  transition={{ duration: 0.22 }}
                  className="glass-paper group relative flex h-full flex-col overflow-hidden rounded-[1.5rem] p-5 transition hover:-translate-y-1 hover:border-[#c99a45]/45"
                >
                  <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-gradient-to-l from-transparent via-[#e6bf73] to-transparent opacity-0 transition group-hover:opacity-100" />
                  <div className="flex items-center justify-between gap-2">
                    <span
                      dir="ltr"
                      lang="en"
                      className={cn(
                        'font-en grid h-12 w-12 place-items-center rounded-2xl border text-xs font-black',
                        index % 3 === 0
                          ? 'border-white/70 bg-leaf-100 text-leaf-700 shadow-[0_14px_26px_-18px_rgba(47,143,122,.55)]'
                          : index % 3 === 1
                            ? 'border-white/70 bg-[#f5e3b8] text-[#8a5a00] shadow-[0_14px_26px_-18px_rgba(230,191,115,.55)]'
                            : 'border-white/70 bg-coral-100 text-coral-700 shadow-[0_14px_26px_-18px_rgba(217,105,95,.45)]',
                      )}
                    >
                      {level.label}
                    </span>
                    {index === 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#2f8f7a]/12 px-2.5 py-1 text-[9px] font-black text-[#1f7455]">
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                        شروع از صفر
                      </span>
                    )}
                    {index === levels.length - 1 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#e6bf73]/35 px-2.5 py-1 text-[9px] font-black text-[#141925]">
                        <Flag className="h-2.5 w-2.5" aria-hidden="true" />
                        مقصد
                      </span>
                    )}
                  </div>
                  <h4 className="mt-4 text-base font-black text-[#2b3049]">{level.name_fa || level.label}</h4>
                  <p className="mt-2 text-xs leading-6 text-[#2b3049]/60">
                    {level.can_fa || 'در این سطح مهارت‌های تازه‌ای برای گفت‌وگو و فهم انگلیسی به دست می‌آوری'}
                  </p>
                </motion.div>
              </Reveal>
            ))}
          </div>
        </div>

        <div className="mt-16">
          <Reveal>
            <div className="text-center">
              <h3 className="text-2xl font-black text-[#2b3049] sm:text-3xl">برای یادگیری امروز چه موضوعی داری؟</h3>
              <p className="mx-auto mt-2 max-w-xl text-xs leading-7 text-[#2b3049]/55 sm:text-sm">
                از سفر و کار تا رستوران و گفت‌وگوی روزمره؛ واژه‌ها و جمله‌های هر موقعیت را همان‌جا تمرین کن
              </p>
            </div>
          </Reveal>

          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {topics.map((topic, index) => {
              const Icon = topic.icon;
              return (
                <Reveal key={topic.title} delay={index * 0.05} className="h-full">
                  <a
                    href="/app"
                    className="glass-paper group flex h-full flex-col overflow-hidden rounded-[1.75rem] transition hover:-translate-y-1 hover:border-[#c99a45]/45"
                  >
                    <div className="relative h-44 overflow-hidden">
                      <img
                        src={topic.image}
                        alt=""
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        loading="lazy"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#07090d]/45 via-transparent to-transparent" />
                    </div>
                    <div className="relative px-5 pb-5 pt-10 text-center">
                      <span
                        className={cn(
                          'icon-disc absolute -top-7 left-1/2 h-14 w-14 -translate-x-1/2 ring-4 ring-white/75',
                          index % 3 === 1 && 'icon-disc-green',
                          index % 3 === 2 && 'icon-disc-red',
                        )}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <h4 className="text-base font-black text-[#2b3049]">{topic.title}</h4>
                      <p className="mt-2 min-h-[2.5rem] text-[11px] leading-6 text-[#2b3049]/55">{topic.desc}</p>
                      <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-black text-[#8a5a00] transition group-hover:gap-2.5">
                        شروع کنید
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </a>
                </Reveal>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
