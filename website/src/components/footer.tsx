import { AppWindow, Download, LogIn, ShieldCheck } from 'lucide-react';
import type { SiteSummary } from '@/lib/site';

export function Footer({ summary }: { summary: SiteSummary }) {
  const release = summary.release;
  const year = new Intl.NumberFormat('fa-IR', { useGrouping: false }).format(2026);

  return (
    <footer className="relative overflow-hidden border-t border-white/[0.08] bg-[#07090d] pb-8 pt-14">
      <div aria-hidden="true" className="pointer-events-none absolute -left-24 bottom-0 h-64 w-64 rounded-full bg-[#e6bf73]/10 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-16 top-0 h-52 w-52 dot-grid-gold opacity-25" />
      <div className="section-shell relative">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.3fr_.8fr_.8fr]">
          <div>
            <a href="#top" className="inline-flex items-center gap-3">
              <span className="icon-disc h-11 w-11 rounded-2xl">
                <img src="/brand/fox-face.png" alt="" width={34} height={34} className="h-8 w-8 rounded-xl" />
              </span>
              <span className="leading-tight">
                <strong className="block text-xl font-black text-[#fffcef]">Fluentify</strong>
                <small className="block text-[11px] text-[#f1f0f3]/45">هر روز یک قدم، هر روز یک برد</small>
              </span>
            </a>
            <p className="mt-4 max-w-sm text-sm leading-8 text-[#f1f0f3]/50">
              همراه دو زبانهٔ یادگیری انگلیسی؛ از واژه و مکالمه تا داستان، گرامر و آزمون سطح.
              ساخته‌شده برای وب و اندروید، روی یک سرور مشترک.
            </p>
            <div className="mt-5 inline-flex flex-wrap items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.035] px-3.5 py-2 text-[11px] font-bold text-[#f1f0f3]/55">
              <ShieldCheck className="h-4 w-4 text-[#8fd8b5]" aria-hidden="true" />
              آخرین نسخهٔ همگام:
              <span dir="ltr" className="font-en font-black text-[#f4d99c]">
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
          <span>© {year} Fluentify — همهٔ حقوق محفوظ است.</span>
          <span className="inline-flex items-center gap-1.5">
            ساخته‌شده با
            <span className="font-en text-[#f1f0f3]/50">Next.js</span>
            و
            <span className="font-en text-[#f1f0f3]/50">Tailwind CSS</span>
          </span>
        </div>
      </div>
    </footer>
  );
}
