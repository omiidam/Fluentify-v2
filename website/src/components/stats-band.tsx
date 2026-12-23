'use client';

import CountUp from 'react-countup';
import { BookMarked, BookOpenText, GraduationCap, Headphones, LibraryBig, MessageSquareText } from 'lucide-react';
import { Reveal } from '@/components/reveal';
import { faNum } from '@/lib/format';
import type { SiteSummary } from '@/lib/site';

export function StatsBand({ summary }: { summary: SiteSummary }) {
  const stats = summary.stats;
  const items = [
    { label: 'واژه در دیکشنری', value: stats.dictionary_words, icon: BookMarked, accent: 'text-olive-700 bg-olive-100 dark:text-olive-200 dark:bg-olive-500/15' },
    { label: 'واژهٔ دسته‌بندی‌شده', value: stats.vocabulary_words, icon: LibraryBig, accent: 'text-teal-700 bg-teal-100 dark:text-teal-200 dark:bg-teal-500/15' },
    { label: 'مبحث گرامر', value: stats.grammar_topics, icon: GraduationCap, accent: 'text-clay-700 bg-clay-100 dark:text-clay-200 dark:bg-clay-500/15' },
    { label: 'داستان کوتاه', value: stats.stories, icon: BookOpenText, accent: 'text-amber-800 bg-amber-100 dark:text-amber-200 dark:bg-amber-500/15' },
    { label: 'موضوع جملهٔ روزمره', value: stats.phrase_topics, icon: MessageSquareText, accent: 'text-olive-700 bg-olive-100 dark:text-olive-200 dark:bg-olive-500/15' },
    { label: 'قسمت BBC 6 Minute', value: stats.bbc_episodes, icon: Headphones, accent: 'text-teal-700 bg-teal-100 dark:text-teal-200 dark:bg-teal-500/15' },
  ];

  return (
    <section className="relative -mt-2 pb-16 sm:pb-20" aria-label="آمار محتوای فلوئنتیفای">
      <div className="section-shell">
        <Reveal>
          <div className="glass-panel grid grid-cols-2 gap-px overflow-hidden rounded-[2rem] bg-olive-900/10 p-px dark:bg-white/10 sm:grid-cols-3 lg:grid-cols-6">
            {items.map((item) => (
              <div
                key={item.label}
                className="group relative bg-white/80 px-4 py-6 text-center transition hover:bg-white dark:bg-[#111827]/80 dark:hover:bg-[#151f30]"
              >
                <span className={`mx-auto grid h-10 w-10 place-items-center rounded-2xl ${item.accent}`}>
                  <item.icon className="h-4.5 w-4.5 h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <strong className="mt-3 block text-2xl font-black tracking-tight text-ink dark:text-white">
                  <CountUp
                    end={item.value}
                    duration={1.8}
                    enableScrollSpy
                    scrollSpyOnce
                    formattingFn={(value) => faNum(Math.round(value))}
                  />
                </strong>
                <span className="mt-1 block text-[11px] font-semibold leading-5 text-ink/55 dark:text-white/55">
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        </Reveal>
        <p className="mt-4 text-center text-[11px] text-ink/45 dark:text-white/45">
          اعداد از همان فایل‌های محتوای اپلیکیشن خوانده می‌شوند و با انتشار نسخهٔ تازه به‌روز می‌شوند.
        </p>
      </div>
    </section>
  );
}
