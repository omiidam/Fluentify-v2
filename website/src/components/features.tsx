'use client';

import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Baby,
  BookOpenText,
  CloudCog,
  GraduationCap,
  Headphones,
  Layers3,
  ScanText,
  Sparkles,
} from 'lucide-react';
import { Reveal } from '@/components/reveal';
import { SectionHeading } from '@/components/section-heading';
import { cn, faNum } from '@/lib/format';
import type { SiteSummary } from '@/lib/site';

export function Features({ summary }: { summary: SiteSummary }) {
  const stats = summary.stats;

  const primary = [
    {
      title: 'معلم هوشمند، همیشه در دسترس',
      text: `از معنی یک واژه تا متضادها و تحلیل گرامر؛ دیکشنری ${faNum(stats.dictionary_words)} واژه‌ای؛ استفادهٔ عادی به اینترنت نیاز دارد و حالت آفلاین مخصوص کاربران ویژه است`,
      icon: Sparkles,
      tags: ['دیکشنری هوشمند', 'پاسخ فارسی', 'تلفظ آمریکایی'],
      href: '#chat',
    },
    {
      title: 'شنیداری واقعی',
      text: `${faNum(stats.listen_conversations)} مکالمهٔ واقعی در ${faNum(stats.listen_topics)} موضوع، به‌علاوهٔ ${faNum(stats.bbc_episodes)} قسمت پادکست شش‌دقیقه‌ای بی‌بی‌سی با متن و ترجمه`,
      icon: Headphones,
      tags: ['متن و ترجمه', 'پخش خط‌به‌خط', 'عبارت‌های کلیدی'],
      href: '#preview',
    },
    {
      title: 'داستان‌های کوتاه',
      text: `${faNum(stats.stories)} داستان سطح‌بندی‌شده با واژه‌نامهٔ همراه، ترجمهٔ فارسی و پرسش‌های فهم مطلب`,
      icon: BookOpenText,
      tags: ['همهٔ سطح‌ها', 'واژه‌نامهٔ همراه', 'پرسش و پاسخ'],
      href: '#preview',
    },
    {
      title: 'گرامر ساده‌شده',
      text: `${faNum(stats.grammar_topics)} مبحث از زمان‌ها تا جمله‌واره‌ها، با مثال دوزبانه، اشتباه‌های رایج و تمرین`,
      icon: GraduationCap,
      tags: ['توضیح فارسی', 'اشتباه‌های رایج', 'تمرین'],
      href: '#path',
    },
  ];

  const secondary = [
    {
      title: 'تحلیل جمله؛ ویژهٔ فلوئنتیفای',
      text: 'هر جمله را واژه‌به‌واژه ببین: نقش هر واژه، زمان و ساختار جمله، و درس گرامر مرتبط؛ روی دستگاه و با حفظ حریم خصوصی',
      icon: ScanText,
      href: '#analyze',
    },
    {
      title: 'واژگان دسته‌بندی‌شده',
      text: `${faNum(stats.vocabulary_words)} واژه در ${faNum(stats.vocabulary_domains)} دستهٔ کاربردی؛ از فرودگاه و رستوران تا کار و سلامت`,
      icon: Layers3,
    },
    {
      title: 'حالت کودک',
      text: 'تجربه‌ای روشن و بازی‌گونه برای کودکان زیر ۱۵ سال: واژه‌های تصویری، داستان کوتاه و بازی‌های یادگیری',
      icon: Baby,
    },
    {
      title: 'همگام‌سازی کامل',
      text: 'وب، اپلیکیشن اندروید و پنل مدیریت از یک سرور و یک محتوا می‌خوانند؛ پیشرفت و نسخه‌های تازه در همه‌جا همگام‌اند',
      icon: CloudCog,
    },
  ];

  return (
    <section id="features" className="relative scroll-mt-24 overflow-hidden py-16 sm:py-24">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-10 h-80 w-80 -translate-x-1/2 rounded-full bg-[#e6bf73]/[0.09] blur-3xl" />
        <div className="absolute -left-16 bottom-10 h-72 w-72 rounded-full bg-[#475e92]/25 blur-3xl" />
        <div className="absolute -right-10 top-1/3 h-64 w-64 rounded-full bg-[#e6bf73]/10 blur-3xl" />
        <div className="absolute bottom-8 right-1/4 h-56 w-56 rounded-full bg-[#2f8f7a]/15 blur-3xl" />
        <div className="absolute left-1/3 top-24 h-48 w-48 rounded-full bg-[#d9695f]/10 blur-3xl" />
      </div>
      <div className="section-shell">
        <Reveal>
          <SectionHeading
            title={
              <>
                یادگیری که <span className="gold-text">به کارت می‌آید</span>
              </>
            }
            description="از یک کلمهٔ روزانه تا مکالمهٔ کامل؛ هر بخش برای استفادهٔ واقعی ساخته شده، نه فقط برای پر کردن صفحه"
            doodle="green"
          />
        </Reveal>

        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {primary.map((card, index) => {
            const Icon = card.icon;
            return (
              <Reveal key={card.title} delay={index * 0.06} className="h-full">
                <motion.article
                  whileHover={{ y: -6 }}
                  transition={{ duration: 0.25 }}
                  className="night-card group relative flex h-full min-h-[300px] flex-col overflow-hidden p-6 transition hover:border-[#e6bf73]/30"
                >
                  <div aria-hidden="true" className="pointer-events-none absolute -left-10 -top-10 h-36 w-36 rounded-full bg-[#e6bf73]/10 blur-2xl opacity-0 transition group-hover:opacity-100" />
                  <div aria-hidden="true" className="absolute left-0 right-0 top-0 h-px bg-gradient-to-l from-transparent via-[#e6bf73]/45 to-transparent opacity-0 transition group-hover:opacity-100" />

                  <span
                    className={cn(
                      'icon-disc relative h-14 w-14',
                      index % 3 === 1 && 'icon-disc-green',
                      index % 3 === 2 && 'icon-disc-red',
                    )}
                  >
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <h3 className="relative mt-5 text-lg font-black leading-8 text-[#fffcef]">{card.title}</h3>
                  <p className="relative mt-2 flex-1 text-sm leading-7 text-[#f1f0f3]/55">{card.text}</p>

                  <div className="relative mt-5 flex flex-wrap gap-1.5">
                    {card.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[10px] font-bold text-[#f1f0f3]/60"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                  <a
                    href={card.href}
                    className="relative mt-5 inline-flex items-center gap-1.5 text-xs font-black text-[#e6bf73] transition group-hover:gap-2.5"
                  >
                    بیشتر بدانید
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </motion.article>
              </Reveal>
            );
          })}
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {secondary.map((card, index) => {
            const Icon = card.icon;
            return (
              <Reveal key={card.title} delay={index * 0.05} className="h-full">
                <article
                  className={cn(
                    'glass-dark group flex h-full items-start gap-4 rounded-3xl p-5 transition',
                    card.href
                      ? 'border-[#e6bf73]/35 bg-[#e6bf73]/[0.07] hover:border-[#e6bf73]/55 hover:bg-[#e6bf73]/[0.11]'
                      : 'hover:border-[#e6bf73]/30 hover:bg-white/[0.055]',
                  )}
                >
                  <span
                    className={cn(
                      'grid h-11 w-11 shrink-0 place-items-center rounded-full border',
                      index === 1
                        ? 'border-leaf-500/25 bg-leaf-500/10 text-leaf-300'
                        : index === 2
                          ? 'border-coral-500/25 bg-coral-500/10 text-coral-300'
                          : 'border-[#e6bf73]/25 bg-[#e6bf73]/10 text-[#f4d99c]',
                    )}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-black text-[#fffcef]">
                      {card.href ? (
                        <a href={card.href} className="transition hover:text-[#f4d99c]">
                          {card.title}
                        </a>
                      ) : (
                        card.title
                      )}
                    </h3>
                    <p className="mt-1.5 text-xs leading-6 text-[#f1f0f3]/50">{card.text}</p>
                    {card.href && (
                      <a
                        href={card.href}
                        className="mt-2 inline-flex items-center gap-1 text-[10px] font-black text-[#e6bf73] transition group-hover:gap-2"
                      >
                        امتحان کن
                        <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </article>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
