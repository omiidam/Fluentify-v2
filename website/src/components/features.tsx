'use client';

import { motion } from 'framer-motion';
import {
  AudioLines,
  Baby,
  BookOpenText,
  CloudCog,
  GraduationCap,
  Headphones,
  Layers3,
  MessageCircle,
  ScanText,
  Sparkles,
} from 'lucide-react';
import { Reveal } from '@/components/reveal';
import { SectionHeading } from '@/components/section-heading';
import { faNum } from '@/lib/format';
import type { SiteSummary } from '@/lib/site';

export function Features({ summary }: { summary: SiteSummary }) {
  const stats = summary.stats;
  const cards = [
    {
      title: 'معلم هوشمند، همیشه در دسترس',
      text: `از «معنی سیب» تا «opposites of happy» و تحلیل گرامر. دیکشنری ${faNum(stats.dictionary_words)} واژه‌ای روی دستگاه هم کار می‌کند؛ حتی وقتی اینترنت قطع است.`,
      icon: Sparkles,
      className: 'md:col-span-2 lg:col-span-2 bg-gradient-to-br from-olive-800 to-olive-950 text-cream',
      iconClass: 'bg-amber-300 text-olive-950',
      textClass: 'text-cream/75',
      tags: ['دیکشنری آفلاین', 'پاسخ فارسی', 'تلفظ آمریکایی'],
      decoration: 'message',
    },
    {
      title: 'شنیداری واقعی',
      text: `${faNum(stats.listen_conversations)} مکالمهٔ واقعی در ${faNum(stats.listen_topics)} موضوع، به‌علاوهٔ ${faNum(stats.bbc_episodes)} قسمت BBC 6 Minute با متن و ترجمه.`,
      icon: Headphones,
      className: 'bg-white/80 dark:bg-white/[0.05]',
      iconClass: 'bg-teal-500/15 text-teal-700 dark:text-teal-300',
      tags: ['متن و ترجمه', 'پخش خط‌به‌خط', 'عبارت‌های کلیدی'],
      image: '/brand/listen/hero.webp',
    },
    {
      title: 'داستان‌های کوتاه',
      text: `${faNum(stats.stories)} داستان سطح‌بندی‌شده با واژه‌نامهٔ همراه، ترجمهٔ فارسی و پرسش‌های فهم مطلب.`,
      icon: BookOpenText,
      className: 'bg-amber-50/90 dark:bg-amber-300/[0.06]',
      iconClass: 'bg-amber-300/50 text-amber-900 dark:text-amber-200',
      tags: ['A1 تا C1', 'واژه‌نامهٔ همراه', 'پرسش و پاسخ'],
    },
    {
      title: 'گرامر ساده‌شده',
      text: `${faNum(stats.grammar_topics)} مبحث از زمان‌ها تا جمله‌واره‌ها، با مثال دوزبانه، اشتباه‌های رایج و تمرین.`,
      icon: GraduationCap,
      className: 'bg-white/80 dark:bg-white/[0.05]',
      iconClass: 'bg-clay-500/15 text-clay-700 dark:text-clay-300',
      tags: ['توضیح فارسی', 'اشتباه‌های رایج', 'تمرین'],
    },
    {
      title: 'واژگان دسته‌بندی‌شده',
      text: `${faNum(stats.vocabulary_words)} واژه در ${faNum(stats.vocabulary_domains)} دستهٔ کاربردی؛ از فرودگاه و رستوران تا کار و سلامت.`,
      icon: Layers3,
      className: 'bg-gradient-to-br from-teal-50 to-cream dark:from-teal-500/10 dark:to-transparent',
      iconClass: 'bg-teal-500/15 text-teal-700 dark:text-teal-300',
      tags: ['۷۰ دسته', 'ترجمهٔ فارسی', 'مرور و ذخیره'],
    },
    {
      title: 'حالت کودک',
      text: 'تجربه‌ای روشن و بازی‌گونه برای کودکان زیر ۱۵ سال: واژه‌های تصویری، داستان‌های کوتاه و بازی‌های یادگیری.',
      icon: Baby,
      className: 'bg-gradient-to-br from-clay-100/80 to-amber-50 dark:from-clay-500/10 dark:to-transparent',
      iconClass: 'bg-clay-500/15 text-clay-700 dark:text-clay-300',
      tags: ['زیر ۱۵ سال', 'بازی و تصویر', 'رابط ساده'],
    },
    {
      title: 'همگام‌سازی کامل',
      text: 'وب، اپلیکیشن اندروید و پنل مدیریت از یک سرور و یک محتوا می‌خوانند. پیشرفت، اطلاعیه‌ها و نسخه‌های تازه بلافاصله در هر سه دیده می‌شوند.',
      icon: CloudCog,
      className: 'md:col-span-2 lg:col-span-2 bg-white/80 dark:bg-white/[0.05]',
      iconClass: 'bg-olive-500/15 text-olive-700 dark:text-olive-200',
      tags: ['وب و اندروید', 'پنل مدیریت', 'اطلاعیه و نسخه'],
      decoration: 'sync',
    },
    {
      title: 'تحلیل جمله و تلفظ',
      text: `${faNum(stats.dictionary_senses)} معنی ثبت‌شده، صورت‌های فعل، مترادف و متضاد، و تحلیل واژه‌به‌واژهٔ جمله‌های انگلیسی.`,
      icon: ScanText,
      className: 'bg-white/80 dark:bg-white/[0.05]',
      iconClass: 'bg-amber-400/20 text-amber-800 dark:text-amber-200',
      tags: ['مترادف و متضاد', 'صورت‌های فعل', 'تلفظ'],
    },
  ];

  return (
    <section id="features" className="relative scroll-mt-24 py-16 sm:py-24">
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-10 h-72 w-72 -translate-x-1/2 rounded-full bg-amber-200/25 blur-3xl dark:bg-amber-400/5" />
      <div className="section-shell">
        <Reveal>
          <SectionHeading
            eyebrow="همه‌چیز در یک اپلیکیشن"
            title={
              <>
                یادگیری‌ای که <span className="text-gradient-warm">به روزت می‌آید</span>
              </>
            }
            description="از یک کلمهٔ روزانه تا مکالمهٔ کامل؛ هر بخش برای استفادهٔ واقعی ساخته شده، نه فقط برای پر کردن صفحه."
          />
        </Reveal>

        <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {cards.map((card, index) => {
            const Icon = card.icon;
            const isDark = card.className.includes('from-olive-800');
            return (
              <Reveal key={card.title} delay={index * 0.05} className={card.className.includes('md:col-span-2') ? 'md:col-span-2' : ''}>
                <motion.article
                  whileHover={{ y: -5 }}
                  transition={{ duration: 0.25 }}
                  className={`relative flex h-full min-h-[220px] flex-col overflow-hidden rounded-[2rem] border border-olive-900/10 p-6 shadow-card dark:border-white/10 ${card.className}`}
                >
                  {card.decoration === 'message' && (
                    <div aria-hidden="true" className="pointer-events-none absolute -left-8 -top-8 h-40 w-40 rounded-full bg-amber-300/20 blur-2xl" />
                  )}
                  {card.decoration === 'sync' && (
                    <div aria-hidden="true" className="pointer-events-none absolute -bottom-10 -left-6 h-40 w-40 rounded-full bg-teal-300/20 blur-2xl" />
                  )}
                  {card.image && (
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-24 opacity-[0.14] dark:opacity-[0.2]">
                      <img src={card.image} alt="" className="h-full w-full object-cover" loading="lazy" />
                      <div className="absolute inset-0 bg-gradient-to-b from-transparent to-white dark:to-[#111827]" />
                    </div>
                  )}

                  <span className={`relative grid h-11 w-11 place-items-center rounded-2xl ${card.iconClass}`}>
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>

                  <h3 className={`relative mt-4 text-lg font-black ${isDark ? 'text-cream' : 'text-ink dark:text-white'}`}>
                    {card.title}
                  </h3>
                  <p className={`relative mt-2 flex-1 text-sm leading-7 ${isDark ? card.textClass : 'text-ink/60 dark:text-white/60'}`}>
                    {card.text}
                  </p>

                  <div className="relative mt-4 flex flex-wrap gap-1.5">
                    {card.tags.map((tag) => (
                      <span
                        key={tag}
                        className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                          isDark
                            ? 'bg-white/10 text-cream/85'
                            : 'bg-olive-900/[0.06] text-ink/65 dark:bg-white/10 dark:text-white/70'
                        }`}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </motion.article>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
