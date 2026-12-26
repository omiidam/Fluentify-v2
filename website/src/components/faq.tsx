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
    a: 'روی گوشی اندروید، وب‌سایت ابتدا تلاش می‌کند اپلیکیشن نصب‌شده را مستقیم باز کند؛ اگر اپلیکیشن نصب نباشد، مرورگر به صفحهٔ دانلود آخرین نسخه می‌رود؛ روی رایانه یا گوشی‌های غیراندروید، همین دکمه آخرین فایل نصب اندروید را دانلود می‌کند',
  },
  {
    q: 'آیا وب‌سایت و اپلیکیشن محتوای یکسانی دارند؟',
    a: 'بله؛ هر دو از یک سرور و همان فایل‌های محتوای سرور می‌خوانند: واژگان، گرامر، داستان‌ها، شنیداری، دیکشنری و جمله‌های روزمره؛ آمار و پیش‌نمایش این صفحه هم از همان سرور خوانده می‌شود',
  },
  {
    q: 'حالت آفلاین برای چه کسانی فعال است؟',
    a: 'حالت آفلاین مخصوص کاربران ویژه است؛ کاربران عادی برای استفاده به اینترنت نیاز دارند؛ در حالت آفلاین، اپلیکیشن اندروید صفحه، فونت‌ها، تصاویر و دیکشنری را روی گوشی دارد و معلم محلی پاسخ می‌دهد؛ ورود، همگام‌سازی پیشرفت و هوش مصنوعی آنلاین به سرور نیاز دارد',
  },
  {
    q: 'نسخهٔ جدید را از کجا بگیرم؟',
    a: 'بخش «نسخه‌ها» در همین صفحه همیشه آخرین نسخهٔ منتشرشده را از سرور نشان می‌دهد؛ پس از هر انتشار، وب‌سایت هم به‌روز می‌شود و دکمه‌های دانلود به فایل تازه اشاره می‌کنند',
  },
  {
    q: 'حساب کاربری و پیشرفت من کجاست؟',
    a: 'حساب روی همین سرور نگهداری می‌شود و بین اپلیکیشن اندروید، نسخهٔ وب و پنل مدیریت مشترک است؛ با ورود در نسخهٔ وب یا اپلیکیشن، پیشرفت و تنظیماتت همگام می‌شود',
  },
  {
    q: 'حالت کودک چه تفاوتی دارد؟',
    a: 'برای حساب‌های زیر ۱۵ سال، برنامه وارد حالت کودک می‌شود: رابط روشن و ساده، تصویر برای واژه‌ها، داستان‌های کوتاه و بازی‌های یادگیری؛ بزرگسالان همان نسخهٔ کامل با گرامر، آزمون سطح و شنیداری پیشرفته را می‌بینند',
  },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <section id="faq" className="relative scroll-mt-24 overflow-hidden py-16 sm:py-24">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 grid-lines-gold opacity-50" />
        <div className="absolute left-1/2 top-1/3 h-80 w-80 -translate-x-1/2 rounded-full bg-[#e6bf73]/[0.06] blur-3xl" />
        <div className="absolute right-1/4 top-1/4 h-48 w-48 rounded-full bg-leaf-500/10 blur-3xl" />
        <div className="absolute bottom-10 left-1/4 h-44 w-44 rounded-full bg-coral-500/10 blur-3xl" />
      </div>
      <div className="section-shell">
        <Reveal>
          <SectionHeading
            title={
              <>
                هر چه لازم است <span className="gold-text">بدانی</span>
              </>
            }
            description="اگر پاسخ پرسشت را پیدا نکردی، نسخهٔ وب را باز کن یا از پنل مدیریت پیام بگذار"
            doodle="green"
          />
        </Reveal>

        <div className="mx-auto mt-10 max-w-3xl space-y-2.5">
          {faqs.map((item, index) => {
            const isOpen = open === index;
            return (
              <Reveal key={item.q} delay={index * 0.04}>
                <div
                  className={cn(
                    'glass-dark overflow-hidden rounded-[1.5rem] transition',
                    isOpen
                      ? 'border-leaf-500/45 shadow-[0_24px_60px_-40px_rgba(47,143,122,.45)]'
                      : 'hover:border-white/[0.2]',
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
                          ? 'bg-[#e6bf73] text-[#141925]'
                          : 'bg-white/[0.05] text-[#f1f0f3]/45',
                      )}
                    >
                      <HelpCircle className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="flex-1 text-sm font-black text-[#fffcef] sm:text-base">{item.q}</span>
                    <ChevronDown
                      className={cn(
                        'h-4 w-4 shrink-0 text-[#f1f0f3]/35 transition',
                        isOpen && 'rotate-180 text-[#e6bf73]',
                      )}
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
                        <p className="px-5 pb-5 pr-16 text-sm leading-8 text-[#f1f0f3]/55">{item.a}</p>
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
