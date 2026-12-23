'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, HelpCircle } from 'lucide-react';
import { Reveal } from '@/components/reveal';
import { SectionHeading } from '@/components/section-heading';
import { cn } from '@/lib/format';

const faqs = [
  {
    q: 'دکمهٔ «باز کردن اپلیکیشن» چطور کار می‌کند؟',
    a: 'روی گوشی اندروید، وب‌سایت ابتدا تلاش می‌کند اپلیکیشن نصب‌شده را با پیوند fluentify://open باز کند. اگر اپلیکیشن نصب نباشد، مرورگر به صفحهٔ دانلود آخرین نسخهٔ APK می‌رود. روی رایانه یا گوشی‌های غیراندروید، همین دکمه مستقیم فایل APK را دانلود می‌کند.',
  },
  {
    q: 'آیا وب‌سایت و اپلیکیشن محتوای یکسانی دارند؟',
    a: 'بله. هر دو از یک سرور و همان فایل‌های محتوای Node.js می‌خوانند: واژگان، گرامر، داستان‌ها، شنیداری، دیکشنری و جمله‌های روزمره. آمار و پیش‌نمایش این صفحه هم از همان سرور خوانده می‌شود.',
  },
  {
    q: 'بدون اینترنت هم کار می‌کند؟',
    a: 'اپلیکیشن اندروید صفحه، فونت‌ها، تصاویر و دیکشنری را روی گوشی دارد؛ بنابراین باز می‌شود و معلم محلی پاسخ می‌دهد. برای ورود، همگام‌سازی پیشرفت و هوش مصنوعی آنلاین به سرور نیاز است و اگر سرور در دسترس نباشد، برنامه بی‌صدا به معلم محلی برمی‌گردد.',
  },
  {
    q: 'نسخهٔ جدید را از کجا بگیرم؟',
    a: 'بخش «نسخه‌ها» در همین صفحه همیشه آخرین نسخهٔ منتشرشده را از سرور نشان می‌دهد. پس از هر انتشار، وب‌سایت هم به‌روز می‌شود و دکمه‌های دانلود به فایل تازه اشاره می‌کنند.',
  },
  {
    q: 'حساب کاربری و پیشرفت من کجاست؟',
    a: 'حساب روی همین سرور نگهداری می‌شود و بین اپلیکیشن اندروید، نسخهٔ وب و پنل مدیریت مشترک است. با ورود در نسخهٔ وب یا اپلیکیشن، پیشرفت و تنظیماتت همگام می‌شود.',
  },
  {
    q: 'حالت کودک چه تفاوتی دارد؟',
    a: 'برای حساب‌های زیر ۱۵ سال، برنامه وارد حالت کودک می‌شود: رابط روشن و ساده، تصویر برای واژه‌ها، داستان‌های کوتاه و بازی‌های یادگیری. بزرگسالان همان نسخهٔ کامل با گرامر، آزمون سطح و شنیداری پیشرفته را می‌بینند.',
  },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <section id="faq" className="relative scroll-mt-24 py-16 sm:py-24">
      <div className="section-shell">
        <Reveal>
          <SectionHeading
            eyebrow="پرسش‌های پرتکرار"
            title={
              <>
                هر چه لازم است <span className="text-gradient-olive">بدانی</span>
              </>
            }
            description="اگر پاسخ پرسشت را پیدا نکردی، نسخهٔ وب را باز کن یا از پنل مدیریت پیام بگذار."
          />
        </Reveal>

        <div className="mx-auto mt-10 max-w-3xl space-y-2.5">
          {faqs.map((item, index) => {
            const isOpen = open === index;
            return (
              <Reveal key={item.q} delay={index * 0.04}>
                <div
                  className={cn(
                    'overflow-hidden rounded-[1.5rem] border bg-white/75 backdrop-blur transition dark:bg-white/[0.05]',
                    isOpen
                      ? 'border-amber-500/35 shadow-card'
                      : 'border-olive-900/10 hover:border-olive-900/20 dark:border-white/10',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setOpen(isOpen ? null : index)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center gap-3 px-5 py-4 text-right"
                  >
                    <span
                      className={cn(
                        'grid h-8 w-8 shrink-0 place-items-center rounded-xl transition',
                        isOpen
                          ? 'bg-olive-800 text-amber-200 dark:bg-amber-300 dark:text-olive-950'
                          : 'bg-olive-900/[0.06] text-ink/50 dark:bg-white/10 dark:text-white/50',
                      )}
                    >
                      <HelpCircle className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="flex-1 text-sm font-black text-ink sm:text-base dark:text-white">{item.q}</span>
                    <ChevronDown
                      className={cn('h-4 w-4 shrink-0 text-ink/40 transition', isOpen && 'rotate-180 text-amber-600 dark:text-amber-300')}
                      aria-hidden="true"
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.25 }}
                      >
                        <p className="px-5 pb-5 pr-16 text-sm leading-8 text-ink/65 dark:text-white/65">{item.a}</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
