import { AppWindow, Download, LogIn, ShieldCheck } from 'lucide-react';
import type { SiteSummary } from '@/lib/site';

export function Footer({ summary }: { summary: SiteSummary }) {
  const release = summary.release;
  const year = new Intl.NumberFormat('en-US', { useGrouping: false }).format(2026);

  return (
    <footer className="relative overflow-hidden border-t border-white/[0.08] bg-[#07090d] pb-8 pt-14">
      <div aria-hidden="true" className="pointer-events-none absolute -left-24 bottom-0 h-64 w-64 rounded-full bg-[#e6bf73]/10 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-16 top-0 h-52 w-52 dot-grid-gold opacity-25" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 bottom-8 h-56 w-56 rounded-full bg-leaf-500/10 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute left-1/3 top-4 h-44 w-44 rounded-full bg-coral-500/10 blur-3xl" />
      <div className="section-shell relative">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.3fr_.8fr_.8fr]">
          <div>
            <a href="#top" className="inline-flex items-center gap-3">
              <span className="icon-disc h-11 w-11 rounded-2xl">
                <img src="/brand/fox-face.png" alt="" width={34} height={34} className="h-8 w-8 rounded-xl" />
              </span>
              <span className="leading-tight">
                <strong className="block text-xl font-black text-[#fffcef]">
                  <bdi dir="ltr" lang="en" className="font-en">
                    Fluentify
                  </bdi>
                </strong>
                <small className="block text-[11px] text-[#f1f0f3]/45">هر روز یک قدم، هر روز یک برد</small>
              </span>
            </a>
            <p className="mt-4 max-w-sm text-sm leading-8 text-[#f1f0f3]/50">
              همراه دو زبانهٔ یادگیری انگلیسی؛ از واژه و مکالمه تا داستان، گرامر و آزمون سطح؛
              ساخته‌شده برای وب و اندروید، روی یک سرور مشترک
            </p>
            <div className="mt-5 inline-flex flex-col items-start gap-1 rounded-2xl border border-white/[0.08] bg-white/[0.035] px-3.5 py-2 text-[11px] font-bold text-[#f1f0f3]/55">
              <span dir="rtl" lang="fa" className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#8fd8b5]" aria-hidden="true" />
                آخرین نسخهٔ همگام
              </span>
              <span dir="ltr" lang="en" className="font-en ps-6 font-black text-[#f4d99c]">
                v{release?.version_name || '1.0'}
              </span>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-black text-[#fffcef]">دسترسی سریع</h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              {[
                ['#features', 'امکانات'],
                ['#preview', 'داخل برنامه'],
                ['#path', 'مسیر یادگیری'],
                ['#plan', 'برنامهٔ مطالعه'],
                ['#releases', 'نسخه‌ها و دانلود'],
                ['#faq', 'پرسش‌های پرتکرار'],
              ].map(([href, label]) => (
                <li key={href}>
                  <a href={href} className="text-[#f1f0f3]/50 transition hover:text-[#f4d99c]">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-black text-[#fffcef]">برنامه‌ها</h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <a href="/app" className="inline-flex items-center gap-2 text-[#f1f0f3]/50 transition hover:text-[#f4d99c]">
                  <AppWindow className="h-4 w-4" aria-hidden="true" />
                  نسخهٔ وب
                </a>
              </li>
              <li>
                <a href="#releases" className="inline-flex items-center gap-2 text-[#f1f0f3]/50 transition hover:text-[#f4d99c]">
                  <Download className="h-4 w-4" aria-hidden="true" />
                  اپلیکیشن اندروید
                </a>
              </li>
              <li>
                <a href="/login" className="inline-flex items-center gap-2 text-[#f1f0f3]/50 transition hover:text-[#f4d99c]">
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  ورود به حساب
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-white/[0.08] pt-5 text-[11px] text-[#f1f0f3]/35 sm:flex-row">
          <div className="flex flex-col items-center gap-1 sm:items-start">
            <span dir="ltr" lang="en" className="font-en block">
              © {year} Fluentify
            </span>
            <span dir="rtl" lang="fa" className="block">
              همهٔ حقوق محفوظ است
            </span>
          </div>
          <div className="flex flex-col items-center gap-1 sm:items-end">
            <span dir="rtl" lang="fa" className="block">
              ساخته‌شده با
            </span>
            <span dir="ltr" lang="en" className="font-en block text-[#f1f0f3]/50">
              Next.js · Tailwind CSS
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
