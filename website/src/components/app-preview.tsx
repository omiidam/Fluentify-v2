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
  const conversation = summary.demo?.conversation;
  const stats = summary.stats;

  return (
    <section id="preview" className="relative scroll-mt-24 overflow-hidden py-16 sm:py-24">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 grid-lines-gold opacity-70" />
        <div className="absolute -left-24 top-1/4 h-72 w-72 rounded-full bg-[#475e92]/20 blur-3xl" />
        <div className="absolute -right-24 bottom-0 h-72 w-72 rounded-full bg-[#e6bf73]/10 blur-3xl" />
        <div className="absolute right-1/3 top-16 h-48 w-48 rounded-full bg-leaf-500/12 blur-3xl" />
        <div className="absolute bottom-16 left-1/4 h-44 w-44 rounded-full bg-coral-500/10 blur-3xl" />
      </div>
      <div className="section-shell">
        <Reveal>
          <SectionHeading
            title={
              <>
                همان تجربه، روی <span className="gold-text">موبایل و وب</span>
              </>
            }
            description="چهار بخش اصلی برنامه را ببین؛ محتوای این پیش‌نمایش از همان داده‌های زندهٔ اپلیکیشن می‌آید"
            doodle="gold"
          />
        </Reveal>

        <Reveal className="mt-10" delay={0.08}>
          <div className="night-card overflow-hidden p-2 sm:p-3">
            <div className="grid grid-cols-2 gap-1.5 rounded-[1.5rem] border border-white/10 bg-white/[0.05] p-1.5 backdrop-blur-xl sm:flex sm:justify-center">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActive(tab.id)}
                  aria-pressed={active === tab.id}
                  className={cn(
                    'inline-flex shrink-0 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-extrabold transition sm:text-sm',
                    active === tab.id
                      ? 'bg-[#e6bf73] text-[#141925] shadow-[0_12px_28px_-14px_rgba(230,191,115,.8)]'
                      : 'text-[#f1f0f3]/60 hover:bg-white/[0.06] hover:text-[#fffcef]',
                  )}
                >
                  <tab.icon className="h-4 w-4" aria-hidden="true" />
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="mt-2 grid gap-2 lg:grid-cols-[1.02fr_.98fr]">
              <div className="relative min-h-[340px] overflow-hidden rounded-[1.6rem] bg-[#22375e] sm:min-h-[420px]">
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
                    <div className="absolute inset-0 bg-gradient-to-t from-[#07090d]/95 via-[#07090d]/40 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8">
                      {active === 'chat' && (
                        <>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e6bf73] px-3 py-1 text-[10px] font-black text-[#141925]">
                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                            معلم هوشمند
                          </span>
                          <h3 className="mt-3 text-xl font-black text-[#fffcef] sm:text-3xl">
                            بپرس، توضیح بگیر، تمرین کن
                          </h3>
                          <p className="mt-2 max-w-md text-sm leading-7 text-[#f7f1e0]/75">
                            دیکشنری {faNum(stats.dictionary_words)} واژه‌ای، ترجمهٔ فارسی، مترادف و متضاد،
                            صورت‌های فعل و تحلیل جمله؛ آنلاین برای همه و آفلاین برای کاربران ویژه
                          </p>
                        </>
                      )}
                      {active === 'listen' && (
                        <>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e6bf73] px-3 py-1 text-[10px] font-black text-[#141925]">
                            <Headphones className="h-3 w-3" aria-hidden="true" />
                            شنیداری واقعی
                          </span>
                          <h3 className="mt-3 text-xl font-black text-[#fffcef] sm:text-3xl">
                            {conversation?.topic_fa || 'گوش کن، بعد تکرار کن'}
                          </h3>
                          <p className="mt-2 max-w-md text-sm leading-7 text-[#f7f1e0]/75">
                            {faNum(stats.listen_conversations)} مکالمه در {faNum(stats.listen_topics)} موضوع،
                            با متن، ترجمه و عبارت‌های کلیدی
                          </p>
                        </>
                      )}
                      {active === 'stories' && (
                        <>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e6bf73] px-3 py-1 text-[10px] font-black text-[#141925]">
                            <BookOpenText className="h-3 w-3" aria-hidden="true" />
                            داستان کوتاه
                          </span>
                          <h3 className="mt-3 text-xl font-black text-[#fffcef] sm:text-3xl">
                            {faNum(stats.stories)} داستان برای هر سطح
                          </h3>
                          <p className="mt-2 max-w-md text-sm leading-7 text-[#f7f1e0]/75">
                            واژه‌های داستان را همان‌جا بزن و معنی‌شان را ببین؛ از مبتدی تا پیشرفته
                          </p>
                        </>
                      )}
                      {active === 'vocab' && (
                        <>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e6bf73] px-3 py-1 text-[10px] font-black text-[#141925]">
                            <Layers3 className="h-3 w-3" aria-hidden="true" />
                            واژگان کاربردی
                          </span>
                          <h3 className="mt-3 text-xl font-black text-[#fffcef] sm:text-3xl">
                            {faNum(stats.vocabulary_words)} واژه در {faNum(stats.vocabulary_domains)} دسته
                          </h3>
                          <p className="mt-2 max-w-md text-sm leading-7 text-[#f7f1e0]/75">
                            از سفر و رستوران تا کار، سلامت و فناوری؛ هر دسته با ترجمهٔ فارسی
                          </p>
                        </>
                      )}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              <div className="glass-cream relative min-h-[340px] rounded-[1.6rem] p-5 text-[#2b3049] sm:min-h-[420px] sm:p-6">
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
                        <span className="text-xs font-black text-[#2b3049]/70">گفت‌وگو با معلم</span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#2f8f7a]/12 px-2.5 py-1 text-[10px] font-bold text-[#1f7455]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#2f8f7a]" />
                          آماده
                        </span>
                      </div>

                      <div className="mt-4 space-y-3">
                        <div dir="ltr" lang="en" className="font-en mr-auto max-w-[88%] rounded-2xl rounded-tl-md bg-[#22375e] px-4 py-3 text-left text-sm font-bold text-[#f7f1e0]">
                          What does “{word?.en || 'busy'}” mean?
                        </div>
                        <div className="glass-soft max-w-[94%] rounded-2xl rounded-tr-md p-4 shadow-[0_16px_34px_-28px_rgba(43,48,73,.6)]">
                          <strong dir="ltr" lang="en" className="font-en block text-lg font-black text-[#2b3049]">
                            {word?.en || 'busy'}
                          </strong>
                          <span dir="ltr" lang="en" className="font-en block text-[11px] text-[#2b3049]/45">
                            {word?.ipa || '/ˈbɪzi/'} · {word?.pos || 'adjective'}
                          </span>
                          <p className="mt-2 text-sm font-bold text-[#8a5a00]">
                            {word?.fa || 'شلوغ، سرش شلوغ'}
                          </p>
                          <p className="mt-1 text-xs leading-6 text-[#2b3049]/60">
                            {word?.definition_fa || 'کسی که کار زیادی دارد یا جایی پر از رفت‌وآمد است'}
                          </p>
                          <div
                            dir="ltr"
                            lang="en"
                            className="glass-soft font-en mt-3 block rounded-xl px-3 py-2 text-[11px] leading-5 text-[#2b3049]/65"
                          >
                            {word?.example_en || "I'm busy this morning, but I'm free after lunch"}
                          </div>
                        </div>
                      </div>

                      <div className="glass-soft mt-auto flex items-center gap-2 rounded-full px-4 py-3 text-xs text-[#2b3049]/40">
                        <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 truncate">بپرس: معنی کتاب، تلفظ واژه…</span>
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
                        <span className="text-xs font-black text-[#2b3049]/70">مکالمهٔ نمونه</span>
                        <span dir="ltr" lang="en" className="font-en rounded-full bg-[#e6bf73]/45 px-2.5 py-1 text-[10px] font-black text-[#141925]">
                          {conversation?.level || 'A2'}
                        </span>
                      </div>
                      <div className="glass-soft mt-3 rounded-2xl p-4">
                        <strong className="text-sm font-black text-[#2b3049]">
                          {conversation?.topic_fa || 'برنامه ریختن'}
                        </strong>
                        <p className="mt-1 text-[11px] leading-5 text-[#2b3049]/55">
                          {conversation?.setting_fa || 'دو دوست تصمیم می‌گیرند آخر هفته چه کار کنند'}
                        </p>
                      </div>
                      <div className="mt-3 space-y-2">
                        {(conversation?.turns || [
                          { who: 'Alex', en: 'Are you free this weekend?', fa: 'آخر هفته آزادی؟' },
                          { who: 'Sara', en: 'I think so — what did you have in mind?', fa: 'فکر می‌کنم بله؛ چه فکری داری؟' },
                        ]).map((turn, index) => (
                          <div
                            key={`${turn.who}-${index}`}
                            className="glass-soft rounded-2xl px-4 py-3"
                          >
                            <div className="flex items-center justify-between">
                              <span dir="ltr" lang="en" className="font-en text-[10px] font-black text-[#8a5a00]">{turn.who}</span>
                              <Volume2 className="h-3.5 w-3.5 text-[#2b3049]/35" aria-hidden="true" />
                            </div>
                            <p dir="ltr" lang="en" className="font-en text-left text-xs font-bold leading-5 text-[#2b3049]">
                              {turn.en}
                            </p>
                            <p dir="rtl" lang="fa" className="mt-0.5 text-[10px] leading-5 text-[#2b3049]/50">{turn.fa}</p>
                          </div>
                        ))}
                      </div>
                      <div className="mt-auto flex items-center gap-3 rounded-full border border-white/15 bg-[#22375e]/90 px-4 py-3 text-[#f7f1e0] backdrop-blur-xl">
                        <span className="grid h-8 w-8 place-items-center rounded-full bg-[#e6bf73] text-[#141925]">
                          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        </span>
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                          <span className="block h-full w-2/5 rounded-full bg-[#e6bf73]" />
                        </span>
                        <Pause className="h-4 w-4 text-[#f7f1e0]/60" aria-hidden="true" />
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
                        <span className="text-xs font-black text-[#2b3049]/70">کتابخانهٔ داستان</span>
                        <span className="text-[10px] font-bold text-[#2b3049]/45">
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
                            className="glass-soft flex items-center gap-3 rounded-2xl p-3.5"
                          >
                            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#e6bf73]/35 to-[#22375e]/10 text-[#8a5a00]">
                              <BookOpenText className="h-5 w-5" aria-hidden="true" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div dir="ltr" lang="en" className="flex items-center gap-2">
                                <strong dir="ltr" lang="en" className="font-en truncate text-xs font-black text-[#2b3049]">
                                  {title}
                                </strong>
                                <span dir="ltr" lang="en" className="font-en shrink-0 rounded-full bg-[#22375e]/[0.07] px-2 py-0.5 text-[9px] font-black text-[#22375e]">
                                  {level}
                                </span>
                              </div>
                              <p dir="rtl" lang="fa" className="mt-1 truncate text-[10px] text-[#2b3049]/55">{desc}</p>
                            </div>
                            <span className="text-[10px] font-bold text-[#2b3049]/35">
                              {faNum(4 + index)} دقیقه
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="mt-auto flex items-center gap-2 text-[11px] font-bold text-[#8a5a00]">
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
                        <span className="text-xs font-black text-[#2b3049]/70">واژه‌های امروز</span>
                        <span className="text-[10px] font-bold text-[#2b3049]/45">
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
                            className="glass-soft rounded-2xl p-3.5 transition hover:-translate-y-0.5 hover:shadow-[0_16px_32px_-24px_rgba(43,48,73,.55)]"
                          >
                            <div dir="ltr" lang="en" className="flex items-center justify-between">
                              <strong dir="ltr" lang="en" className="font-en text-sm font-black text-[#2b3049]">
                                {item.en}
                              </strong>
                              <span dir="ltr" lang="en" className="font-en rounded-full bg-[#e6bf73]/40 px-2 py-0.5 text-[9px] font-black text-[#141925]">
                                {item.level}
                              </span>
                            </div>
                            <p dir="rtl" lang="fa" className="mt-1.5 text-[11px] font-bold text-[#8a5a00]">{item.fa}</p>
                          </div>
                        ))}
                      </div>
                      <div className="mt-auto rounded-2xl border border-dashed border-white/65 bg-white/35 p-3.5 text-center text-[11px] font-bold text-[#2b3049]/55 backdrop-blur-md">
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
