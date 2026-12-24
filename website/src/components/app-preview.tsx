'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AudioLines,
  BookOpenText,
  ChevronLeft,
  Headphones,
  Layers3,
  MessageCircle,
  Pause,
  Play,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { Reveal } from '@/components/reveal';
import { SectionHeading } from '@/components/section-heading';
import { cn, faNum } from '@/lib/format';
import type { SiteSummary } from '@/lib/site';

const tabs = [
  { id: 'chat', label: 'معلم هوشمند', icon: MessageCircle },
  { id: 'listen', label: 'شنیداری', icon: Headphones },
  { id: 'stories', label: 'داستان‌ها', icon: BookOpenText },
  { id: 'vocab', label: 'واژگان', icon: Layers3 },
] as const;

type TabId = (typeof tabs)[number]['id'];

export function AppPreview({ summary }: { summary: SiteSummary }) {
  const [active, setActive] = useState<TabId>('chat');
  const word = summary.demo?.word;
  const expression = summary.demo?.expression;
  const conversation = summary.demo?.conversation;
  const stats = summary.stats;

  return (
    <section id="preview" className="relative scroll-mt-24 overflow-hidden py-16 sm:py-24">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-full bg-gradient-to-b from-transparent via-olive-50/50 to-transparent dark:via-olive-500/[0.04]" />
      <div className="section-shell">
        <Reveal>
          <SectionHeading
            eyebrow="نگاهی به داخل برنامه"
            title={
              <>
                همان تجربه، روی <span className="text-gradient-olive">موبایل و وب</span>
              </>
            }
            description="چهار بخش اصلی برنامه را ببین. محتوای این پیش‌نمایش از همان داده‌های زندهٔ اپلیکیشن می‌آید."
          />
        </Reveal>

        <Reveal className="mt-10" delay={0.08}>
          <div className="glass-panel overflow-hidden rounded-[2.25rem] p-2 sm:p-3">
            <div className="grid grid-cols-2 gap-1.5 rounded-[1.6rem] bg-olive-900/[0.05] p-1.5 dark:bg-white/[0.06] sm:flex sm:justify-center">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActive(tab.id)}
                  aria-pressed={active === tab.id}
                  className={cn(
                    'inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-extrabold transition sm:text-sm',
                    active === tab.id
                      ? 'bg-olive-800 text-cream shadow-[0_10px_24px_-14px_rgba(47,61,28,.9)] dark:bg-amber-300 dark:text-olive-950'
                      : 'text-ink/60 hover:bg-white/60 hover:text-ink dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-white',
                  )}
                >
                  <tab.icon className="h-4 w-4" aria-hidden="true" />
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="mt-2 grid gap-2 lg:grid-cols-[1.02fr_.98fr]">
              <div className="relative min-h-[340px] overflow-hidden rounded-[1.75rem] bg-olive-900 sm:min-h-[400px]">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={active}
                    initial={{ opacity: 0, scale: 1.04 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ duration: 0.35 }}
                    className="absolute inset-0"
                  >
                    <img
                      src={
                        active === 'chat'
                          ? '/brand/hero/today.webp'
                          : active === 'listen'
                            ? '/brand/listen/hero.webp'
                            : active === 'stories'
                              ? '/brand/hero/stories.webp'
                              : '/brand/hero/vocab.webp'
                      }
                      alt=""
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-olive-950/90 via-olive-950/30 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8">
                      {active === 'chat' && (
                        <>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-300 px-3 py-1 text-[10px] font-black text-olive-950">
                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                            معلم هوشمند
                          </span>
                          <h3 className="mt-3 text-xl font-black text-cream sm:text-3xl">
                            بپرس، توضیح بگیر، تمرین کن.
                          </h3>
                          <p className="mt-2 max-w-md text-sm leading-7 text-cream/75">
                            دیکشنری {faNum(stats.dictionary_words)} واژه‌ای، ترجمهٔ فارسی، مترادف و متضاد،
                            صورت‌های فعل و تحلیل جمله — آنلاین و آفلاین.
                          </p>
                        </>
                      )}
                      {active === 'listen' && (
                        <>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-300 px-3 py-1 text-[10px] font-black text-olive-950">
                            <Headphones className="h-3 w-3" aria-hidden="true" />
                            شنیداری واقعی
                          </span>
                          <h3 className="mt-3 text-xl font-black text-cream sm:text-3xl">
                            {conversation?.topic_fa || 'گوش کن، بعد تکرار کن'}
                          </h3>
                          <p className="mt-2 max-w-md text-sm leading-7 text-cream/75">
                            {faNum(stats.listen_conversations)} مکالمه در {faNum(stats.listen_topics)} موضوع،
                            با متن، ترجمه و عبارت‌های کلیدی.
                          </p>
                        </>
                      )}
                      {active === 'stories' && (
                        <>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-300 px-3 py-1 text-[10px] font-black text-olive-950">
                            <BookOpenText className="h-3 w-3" aria-hidden="true" />
                            داستان کوتاه
                          </span>
                          <h3 className="mt-3 text-xl font-black text-cream sm:text-3xl">
                            {faNum(stats.stories)} داستان برای هر سطح
                          </h3>
                          <p className="mt-2 max-w-md text-sm leading-7 text-cream/75">
                            واژه‌های داستان را همان‌جا بزن و معنی‌شان را ببین؛ از مبتدی تا پیشرفته.
                          </p>
                        </>
                      )}
                      {active === 'vocab' && (
                        <>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-300 px-3 py-1 text-[10px] font-black text-olive-950">
                            <Layers3 className="h-3 w-3" aria-hidden="true" />
                            واژگان کاربردی
                          </span>
                          <h3 className="mt-3 text-xl font-black text-cream sm:text-3xl">
                            {faNum(stats.vocabulary_words)} واژه در {faNum(stats.vocabulary_domains)} دسته
                          </h3>
                          <p className="mt-2 max-w-md text-sm leading-7 text-cream/75">
                            از سفر و رستوران تا کار، سلامت و فناوری؛ هر دسته با ترجمهٔ فارسی.
                          </p>
                        </>
                      )}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              <div className="relative min-h-[340px] rounded-[1.75rem] border border-olive-900/10 bg-cream/80 p-5 sm:min-h-[400px] sm:p-6 dark:border-white/10 dark:bg-white/[0.04]">
                <AnimatePresence mode="wait">
                  {active === 'chat' && (
                    <motion.div
                      key="chat"
                      initial={{ opacity: 0, x: -14 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 14 }}
                      transition={{ duration: 0.25 }}
                      className="flex h-full flex-col"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-ink/70 dark:text-white/70">گفت‌وگو با معلم</span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/15 px-2.5 py-1 text-[10px] font-bold text-teal-700 dark:text-teal-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-teal-500" />
                          آماده
                        </span>
                      </div>

                      <div className="mt-4 space-y-3">
                        <div dir="ltr" className="mr-auto max-w-[88%] rounded-2xl rounded-tl-md bg-olive-800 px-4 py-3 text-left text-sm font-bold text-cream dark:bg-amber-300 dark:text-olive-950">
                          What does “{word?.en || 'busy'}” mean?
                        </div>
                        <div className="max-w-[94%] rounded-2xl rounded-tr-md border border-olive-900/10 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.06]">
                          <strong dir="ltr" className="font-en block text-lg font-black text-ink dark:text-white">
                            {word?.en || 'busy'}
                          </strong>
                          <span dir="ltr" className="font-en block text-[11px] text-ink/50 dark:text-white/50">
                            {word?.ipa || '/ˈbɪzi/'} · {word?.pos || 'adjective'}
                          </span>
                          <p className="mt-2 text-sm font-bold text-olive-800 dark:text-amber-200">
                            {word?.fa || 'شلوغ، سرش شلوغ'}
                          </p>
                          <p className="mt-1 text-xs leading-6 text-ink/60 dark:text-white/60">
                            {word?.definition_fa || 'کسی که کار زیادی دارد یا جایی پر از رفت‌وآمد است.'}
                          </p>
                          <div className="mt-3 rounded-xl bg-cream px-3 py-2 text-[11px] leading-5 text-ink/65 dark:bg-white/5 dark:text-white/65">
                            {word?.example_en || "I'm busy this morning, but I'm free after lunch."}
                          </div>
                        </div>
                      </div>

                      <div className="mt-auto flex items-center gap-2 rounded-2xl border border-olive-900/10 bg-white px-4 py-3 text-xs text-ink/45 dark:border-white/10 dark:bg-white/[0.06] dark:text-white/45">
                        <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 truncate">بپرس: معنی کتاب، تلفظ apple…</span>
                      </div>
                    </motion.div>
                  )}

                  {active === 'listen' && (
                    <motion.div
                      key="listen"
                      initial={{ opacity: 0, x: -14 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 14 }}
                      transition={{ duration: 0.25 }}
                      className="flex h-full flex-col"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-ink/70 dark:text-white/70">مکالمهٔ نمونه</span>
                        <span className="rounded-full bg-amber-300/60 px-2.5 py-1 text-[10px] font-black text-olive-950">
                          {conversation?.level || 'A2'}
                        </span>
                      </div>
                      <div className="mt-3 rounded-2xl border border-olive-900/10 bg-white p-4 dark:border-white/10 dark:bg-white/[0.06]">
                        <strong className="text-sm font-black text-ink dark:text-white">
                          {conversation?.topic_fa || 'برنامه ریختن'}
                        </strong>
                        <p className="mt-1 text-[11px] leading-5 text-ink/55 dark:text-white/55">
                          {conversation?.setting_fa || 'دو دوست تصمیم می‌گیرند آخر هفته چه کار کنند.'}
                        </p>
                      </div>
                      <div className="mt-3 space-y-2">
                        {(conversation?.turns || [
                          { who: 'Alex', en: 'Are you free this weekend?', fa: 'آخر هفته آزادی؟' },
                          { who: 'Sara', en: 'I think so. What did you have in mind?', fa: 'فکر می‌کنم بله. چه فکری داری؟' },
                        ]).map((turn, index) => (
                          <div
                            key={`${turn.who}-${index}`}
                            className="rounded-2xl border border-olive-900/10 bg-white/80 px-4 py-3 dark:border-white/10 dark:bg-white/[0.05]"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-black text-olive-700 dark:text-amber-200">{turn.who}</span>
                              <Volume2 className="h-3.5 w-3.5 text-ink/35 dark:text-white/35" aria-hidden="true" />
                            </div>
                            <p dir="ltr" className="font-en text-left text-xs font-bold leading-5 text-ink dark:text-white">
                              {turn.en}
                            </p>
                            <p className="mt-0.5 text-[10px] leading-5 text-ink/50 dark:text-white/50">{turn.fa}</p>
                          </div>
                        ))}
                      </div>
                      <div className="mt-auto flex items-center gap-3 rounded-2xl bg-olive-800 px-4 py-3 text-cream dark:bg-olive-950">
                        <span className="grid h-8 w-8 place-items-center rounded-full bg-amber-300 text-olive-950">
                          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        </span>
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                          <span className="block h-full w-2/5 rounded-full bg-amber-300" />
                        </span>
                        <Pause className="h-4 w-4 text-cream/60" aria-hidden="true" />
                      </div>
                    </motion.div>
                  )}

                  {active === 'stories' && (
                    <motion.div
                      key="stories"
                      initial={{ opacity: 0, x: -14 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 14 }}
                      transition={{ duration: 0.25 }}
                      className="flex h-full flex-col"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-ink/70 dark:text-white/70">کتابخانهٔ داستان</span>
                        <span className="text-[10px] font-bold text-ink/45 dark:text-white/45">
                          {faNum(stats.stories)} داستان · {faNum(stats.story_words)} واژه
                        </span>
                      </div>
                      <div className="mt-4 grid gap-2.5">
                        {[
                          ['The Lost Umbrella', 'A2', 'داستان کوتاه دربارهٔ یک چتر گم‌شده'],
                          ['A Letter from Tehran', 'B1', 'نامه‌ای از تهران به یک دوست قدیمی'],
                          ['The Night Train', 'B2', 'سفری شبانه و یک تصمیم تازه'],
                        ].map(([title, level, desc], index) => (
                          <div
                            key={title}
                            className="flex items-center gap-3 rounded-2xl border border-olive-900/10 bg-white p-3.5 dark:border-white/10 dark:bg-white/[0.06]"
                          >
                            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-amber-100 to-clay-100 text-clay-700 dark:from-amber-300/15 dark:to-clay-500/10 dark:text-amber-200">
                              <BookOpenText className="h-5 w-5" aria-hidden="true" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <strong dir="ltr" className="font-en truncate text-xs font-black text-ink dark:text-white">
                                  {title}
                                </strong>
                                <span className="rounded-full bg-olive-900/[0.06] px-2 py-0.5 text-[9px] font-black text-olive-700 dark:bg-white/10 dark:text-amber-200">
                                  {level}
                                </span>
                              </div>
                              <p className="mt-1 truncate text-[10px] text-ink/55 dark:text-white/55">{desc}</p>
                            </div>
                            <span className="text-[10px] font-bold text-ink/35 dark:text-white/35">
                              {faNum(4 + index)} دقیقه
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="mt-auto flex items-center gap-2 text-[11px] font-bold text-olive-700 dark:text-amber-200">
                        <AudioLines className="h-4 w-4" aria-hidden="true" />
                        هر داستان با واژه‌نامه و ترجمهٔ فارسی
                        <ChevronLeft className="ms-auto h-4 w-4" aria-hidden="true" />
                      </div>
                    </motion.div>
                  )}

                  {active === 'vocab' && (
                    <motion.div
                      key="vocab"
                      initial={{ opacity: 0, x: -14 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 14 }}
                      transition={{ duration: 0.25 }}
                      className="flex h-full flex-col"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-ink/70 dark:text-white/70">واژه‌های امروز</span>
                        <span className="text-[10px] font-bold text-ink/45 dark:text-white/45">
                          {faNum(stats.vocabulary_domains)} دسته
                        </span>
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-2.5">
                        {[
                          { en: 'apple', fa: 'سیب', level: 'A1' },
                          { en: 'journey', fa: 'سفر، مسیر', level: 'B1' },
                          { en: 'schedule', fa: 'برنامه، زمان‌بندی', level: 'A2' },
                          { en: 'confident', fa: 'با اعتماد به نفس', level: 'B2' },
                        ].map((item) => (
                          <div
                            key={item.en}
                            className="rounded-2xl border border-olive-900/10 bg-white p-3.5 transition hover:-translate-y-0.5 hover:shadow-card dark:border-white/10 dark:bg-white/[0.06]"
                          >
                            <div className="flex items-center justify-between">
                              <strong dir="ltr" className="font-en text-sm font-black text-ink dark:text-white">
                                {item.en}
                              </strong>
                              <span className="rounded-full bg-amber-300/50 px-2 py-0.5 text-[9px] font-black text-olive-900 dark:bg-amber-300/20 dark:text-amber-200">
                                {item.level}
                              </span>
                            </div>
                            <p className="mt-1.5 text-[11px] font-bold text-olive-800 dark:text-amber-200">{item.fa}</p>
                          </div>
                        ))}
                      </div>
                      <div className="mt-auto rounded-2xl border border-dashed border-olive-900/15 bg-white/50 p-3.5 text-center text-[11px] font-bold text-ink/55 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/55">
                        {faNum(stats.vocabulary_words)} واژهٔ کاربردی با تمرین و مرور
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
