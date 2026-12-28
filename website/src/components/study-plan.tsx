import { Fragment } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock3,
  RefreshCw,
  Smartphone,
  Sparkles,
  Target,
} from 'lucide-react';
import { HandUnderline, SpeechBubble } from '@/components/doodle';
import { Reveal } from '@/components/reveal';
import { cn } from '@/lib/format';

const tones = {
  green: {
    icon: 'bg-leaf-500 text-white shadow-[0_14px_26px_-14px_rgba(47,143,122,.75)]',
    card: 'hover:border-leaf-500/35',
  },
  red: {
    icon: 'bg-coral-500 text-white shadow-[0_14px_26px_-14px_rgba(217,105,95,.7)]',
    card: 'hover:border-coral-500/35',
  },
  gold: {
    icon: 'bg-[#22375e] text-[#f4d99c] shadow-[0_14px_26px_-14px_rgba(34,55,94,.75)]',
    card: 'hover:border-[#c99a45]/45',
  },
} as const;

const uniqueness = [
  {
    title: 'ساخته‌شده از سطح تو',
    text: 'سطح، هدف و وقت روزانه‌ات را می‌گویی؛ برنامه از همان‌جا شروع می‌شود و با پیشرفت تو جلو می‌رود',
    icon: Target,
    tone: 'green',
  },
  {
    title: 'مرور درست پیش از فراموشی',
    text: 'هر جلسه واژه‌ها و ساختارهای قبلی را درست پیش از فراموشی تکرار می‌کند؛ تمرین کوتاه، اما پیوسته',
    icon: RefreshCw,
    tone: 'red',
  },
  {
    title: 'همیشه همراهت، در وب و گوشی',
    text: 'هر جلسه را در وب یا اندروید تمام کنی، همان‌جا ثبت می‌شود و برنامهٔ روز بعد آماده است',
    icon: Smartphone,
    tone: 'gold',
  },
] as const;

const planDays = ['شنبه', 'چهارشنبه', 'جمعه'];

const planRows = [
  { time: '۵ دقیقه', tasks: ['مرور کارت‌ها', 'مرور کارت‌ها', 'مرور سبک'] },
  { time: '۱۵ دقیقه', tasks: ['واژه‌های تازه', 'گفت‌وگوی کوتاه', 'آزمون هفتگی'] },
  { time: '۱۰ دقیقه', tasks: ['جمله‌سازی', 'تمرین نوشتن', 'پاراگراف هفته'] },
];

export function StudyPlan() {
  return (
    <section id="plan" className="paper-section relative scroll-mt-24 overflow-hidden border-y border-[#2b3049]/10 py-16 sm:py-24">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 grid-lines-ink" />
        <div className="absolute -right-24 top-10 h-72 w-72 rounded-full bg-leaf-200/50 blur-3xl" />
        <div className="absolute -left-20 bottom-0 h-64 w-64 rounded-full bg-coral-200/45 blur-3xl" />
        <div className="absolute right-1/3 top-0 h-px w-1/3 bg-gradient-to-l from-transparent via-leaf-500/40 to-transparent" />
      </div>

      <div className="section-shell relative">
        <div className="grid gap-12 lg:grid-cols-[.95fr_1.05fr] lg:items-center">
          <Reveal>
            <h2 className="text-3xl font-black leading-[1.45] text-[#2b3049] sm:text-4xl lg:text-[2.75rem]">
              هفته‌ات را با یک{' '}
              <span className="relative inline-block text-leaf-700">
                برنامهٔ روشن
                <HandUnderline color="green" className="absolute -bottom-2 left-0 h-2.5 w-full" />
              </span>{' '}
              شروع کن
            </h2>

            <p className="mt-5 max-w-xl text-sm leading-8 text-[#2b3049]/65 sm:text-base">
              برنامهٔ مطالعهٔ فلوئنتیفای از سطح، هدف و وقت تو ساخته می‌شود؛ هر روز چند تمرین کوتاه، یک مرور
              هوشمند و یک قدم روشن جلوی تو می‌گذارد تا بدانی از کجا شروع کنی و کجا بروی
            </p>

            <h3 className="mt-8 flex items-center gap-2 text-sm font-black text-[#2b3049]">
              <Sparkles className="h-4 w-4 text-coral-500" aria-hidden="true" />
              چرا این برنامه متفاوت است
            </h3>

            <div className="mt-4 grid gap-3">
              {uniqueness.map((item) => {
                const Icon = item.icon;
                const tone = tones[item.tone];
                return (
                  <div
                    key={item.title}
                    className={cn(
                      'glass-paper flex items-start gap-3 rounded-2xl p-4 transition hover:-translate-y-0.5',
                      tone.card,
                    )}
                  >
                    <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full', tone.icon)}>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <strong className="block text-sm font-black text-[#2b3049]">{item.title}</strong>
                      <span className="mt-1 block text-[11px] leading-6 text-[#2b3049]/55">{item.text}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a href="/app" className="btn-green px-6 py-3.5 text-sm">
                برنامهٔ مطالعه را باز کن
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </a>
              <a href="#path" className="btn-ink px-5 py-3.5 text-sm">
                مسیر سطح‌ها
              </a>
            </div>
          </Reveal>

          <Reveal delay={0.1}>
            <div className="relative mx-auto max-w-[560px] px-3 pb-7 pt-5 sm:px-5 sm:pb-9 sm:pt-7">
              <div aria-hidden="true" className="absolute -right-8 -top-4 h-36 w-36 rounded-full bg-coral-200/55 blur-2xl" />
              <div aria-hidden="true" className="absolute -bottom-6 -left-6 h-40 w-40 rounded-full bg-leaf-200/60 blur-2xl" />

              <SpeechBubble tone="red" className="absolute -top-1 right-1 z-20 rotate-[4deg] sm:right-4">
                Let&apos;s plan!
              </SpeechBubble>

              <div className="relative rotate-[-0.6deg] rounded-[2.25rem] border border-white/75 bg-leaf-200/80 p-3 shadow-[0_34px_80px_-40px_rgba(43,48,73,.6)] backdrop-blur-xl sm:p-4">
                <div className="rounded-[1.75rem] border border-white/80 bg-[#fffcef]/90 p-4 text-[#2b3049] backdrop-blur-xl sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-leaf-500 text-white shadow-[0_14px_26px_-14px_rgba(47,143,122,.8)]">
                        <CalendarDays className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div>
                        <strong className="block text-base font-black">برنامهٔ هفتگی</strong>
                        <span className="block text-[10px] font-semibold text-[#2b3049]/50">
                          سه جلسهٔ کوتاه در هر روز: مرور، تمرکز، تثبیت
                        </span>
                      </div>
                    </div>
                    <span className="rounded-full border border-coral-500/25 bg-coral-100 px-3 py-1 text-[10px] font-black text-coral-700">
                      هفتهٔ اول
                    </span>
                  </div>

                  <div
                    dir="rtl"
                    lang="fa"
                    className="mt-4 overflow-hidden rounded-2xl border border-[#2b3049]/10 bg-white/50 shadow-[inset_0_1px_0_rgba(255,255,255,.8)]"
                  >
                    <div className="grid grid-cols-[3.4rem_repeat(3,minmax(0,1fr))] text-center text-[10px] font-black sm:text-[11px]">
                      <div className="border-b border-[#2b3049]/10 bg-leaf-100/80 px-1 py-2.5 text-leaf-700">
                        زمان
                      </div>
                      {planDays.map((day) => (
                        <div
                          key={day}
                          className="border-b border-s border-[#2b3049]/10 bg-coral-100 px-1 py-2.5 text-coral-700"
                        >
                          {day}
                        </div>
                      ))}
                      {planRows.map((row, rowIndex) => (
                        <Fragment key={row.time}>
                          <div
                            className={cn(
                              'flex items-center justify-center border-[#2b3049]/10 bg-leaf-50 px-1 py-3 text-[9px] font-black leading-4 text-leaf-700',
                              rowIndex > 0 && 'border-t',
                            )}
                          >
                            {row.time}
                          </div>
                          {row.tasks.map((task) => (
                            <div
                              key={task}
                              className={cn(
                                'flex items-center justify-center border-s border-[#2b3049]/10 px-2 py-3 text-[9px] font-bold leading-4 text-[#2b3049]/70 sm:text-[10px]',
                                rowIndex > 0 && 'border-t',
                              )}
                            >
                              {task}
                            </div>
                          ))}
                        </Fragment>
                      ))}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold text-[#2b3049]/50">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock3 className="h-3.5 w-3.5 text-leaf-600" aria-hidden="true" />
                      هر روز با مرور کارت‌ها شروع می‌شود
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-coral-500" aria-hidden="true" />
                      جمعه: آزمون هفتگی و پاراگراف هفته
                    </span>
                  </div>

                  <div className="mt-3 flex items-start gap-2 rounded-2xl border border-dashed border-leaf-500/25 bg-leaf-50/80 px-3 py-2.5 text-[10px] font-bold leading-5 text-leaf-700">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-coral-500" aria-hidden="true" />
                    <span>برنامه از سطح، هدف روزانه و ضعیف‌ترین مهارت تو در آزمون سطح ساخته می‌شود</span>
                  </div>
                </div>
              </div>

              <SpeechBubble tone="green" className="absolute bottom-0 left-0 z-20 rotate-[-5deg] sm:left-3">
                Keep going!
              </SpeechBubble>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
