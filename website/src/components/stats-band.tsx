'use client';

import CountUp from 'react-countup';
import { BookMarked, BookOpenText, GraduationCap, Headphones, LibraryBig, MessageSquareText } from 'lucide-react';
import { Reveal } from '@/components/reveal';
import { cn, faNum } from '@/lib/format';
import type { SiteSummary } from '@/lib/site';

export function StatsBand({ summary }: { summary: SiteSummary }) {
  const stats = summary.stats;
  const items = [
    { label: 'واژه در دیکشنری', value: stats.dictionary_words, icon: BookMarked },
    { label: 'واژهٔ دسته‌بندی‌شده', value: stats.vocabulary_words, icon: LibraryBig },
    { label: 'مبحث گرامر', value: stats.grammar_topics, icon: GraduationCap },
    { label: 'داستان کوتاه', value: stats.stories, icon: BookOpenText },
    { label: 'موضوع جملهٔ روزمره', value: stats.phrase_topics, icon: MessageSquareText },
    { label: 'پادکست شش‌دقیقه‌ای', value: stats.bbc_episodes, icon: Headphones },
  ];

  return (
    <section className="paper-section relative overflow-hidden border-y border-[#2b3049]/10 py-12 sm:py-14" aria-label="آمار محتوای فلوئنتیفای">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-70">
        <div className="absolute inset-0 grid-lines-ink" />
        <div className="absolute -left-16 top-0 h-52 w-52 dot-grid-ink" />
        <div className="absolute -right-10 bottom-0 h-44 w-44 rounded-full bg-[#e6bf73]/20 blur-3xl" />
      </div>

      <div className="section-shell relative">
        <Reveal>
          <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 lg:grid-cols-6">
            {items.map((item, index) => (
              <div key={item.label} className="group text-center">
                <span
                  className={cn(
                    'mx-auto grid h-11 w-11 place-items-center rounded-full transition group-hover:-translate-y-1',
                    index % 3 === 0 && 'bg-[#22375e] text-[#f4d99c] shadow-[0_14px_30px_-16px_rgba(34,55,94,.75)]',
                    index % 3 === 1 && 'bg-leaf-500 text-white shadow-[0_14px_30px_-16px_rgba(47,143,122,.7)]',
                    index % 3 === 2 && 'bg-coral-500 text-white shadow-[0_14px_30px_-16px_rgba(217,105,95,.65)]',
                  )}
                >
                  <item.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <strong className="mt-3 block text-2xl font-black tracking-tight text-[#2b3049]">
                  <CountUp
                    end={item.value}
                    duration={1.8}
                    enableScrollSpy
                    scrollSpyOnce
                    formattingFn={(value) => faNum(Math.round(value))}
                  />
                </strong>
                <span className="mt-1 block text-[11px] font-semibold leading-5 text-[#2b3049]/55">
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        </Reveal>
        <p className="mt-7 text-center text-[11px] text-[#2b3049]/45">
          اعداد از همان فایل‌های محتوای اپلیکیشن خوانده می‌شوند و با انتشار نسخهٔ تازه به‌روز می‌شوند
        </p>
      </div>
    </section>
  );
}
