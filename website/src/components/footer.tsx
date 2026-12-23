import { AppWindow, Download, LayoutDashboard, LogIn, ShieldCheck } from 'lucide-react';
import type { SiteSummary } from '@/lib/site';

export function Footer({ summary }: { summary: SiteSummary }) {
  const release = summary.release;
  return (
    <footer className="relative overflow-hidden border-t border-olive-900/10 bg-[#f2ebd9]/80 pb-8 pt-14 dark:border-white/10 dark:bg-[#080c13]">
      <div aria-hidden="true" className="pointer-events-none absolute -left-24 bottom-0 h-64 w-64 rounded-full bg-amber-300/15 blur-3xl" />
      <div className="section-shell relative">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.3fr_.8fr_.8fr_.8fr]">
          <div>
            <a href="#top" className="inline-flex items-center gap-2.5">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-olive-800 dark:bg-amber-300">
                <img src="/brand/fox-face.png" alt="" width={34} height={34} className="h-8 w-8 rounded-xl" />
              </span>
              <span className="leading-tight">
                <strong className="block text-xl font-black text-ink dark:text-white">Fluentify</strong>
                <small className="block text-[11px] text-ink/50 dark:text-white/50">
                  هر روز یک قدم، هر روز یک برد
                </small>
              </span>
            </a>
            <p className="mt-4 max-w-sm text-sm leading-8 text-ink/55 dark:text-white/55">
              همراه دو زبانهٔ یادگیری انگلیسی؛ از واژه و مکالمه تا داستان، گرامر و آزمون سطح.
              ساخته‌شده برای وب، اندروید و پنل مدیریت، روی یک سرور مشترک.
            </p>
            <div className="mt-5 inline-flex flex-wrap items-center gap-2 rounded-2xl border border-olive-900/10 bg-white/60 px-3.5 py-2.5 text-[11px] font-bold text-ink/60 dark:border-white/10 dark:bg-white/[0.05] dark:text-white/60">
              <ShieldCheck className="h-4 w-4 text-teal-600 dark:text-teal-300" aria-hidden="true" />
              آخرین نسخهٔ همگام:
              <span dir="ltr" className="font-en font-black text-ink dark:text-white">
                v{release?.version_name || '1.0'}
              </span>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-black text-ink dark:text-white">دسترسی سریع</h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              {[
                ['#features', 'امکانات'],
                ['#preview', 'داخل برنامه'],
                ['#path', 'مسیر یادگیری'],
                ['#releases', 'نسخه‌ها و دانلود'],
                ['#faq', 'پرسش‌های پرتکرار'],
              ].map(([href, label]) => (
                <li key={href}>
                  <a href={href} className="text-ink/55 transition hover:text-olive-800 dark:text-white/55 dark:hover:text-amber-200">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-black text-ink dark:text-white">برنامه‌ها</h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <a href="/app" className="inline-flex items-center gap-2 text-ink/55 transition hover:text-olive-800 dark:text-white/55 dark:hover:text-amber-200">
                  <AppWindow className="h-4 w-4" aria-hidden="true" />
                  نسخهٔ وب
                </a>
              </li>
              <li>
                <a href="#releases" className="inline-flex items-center gap-2 text-ink/55 transition hover:text-olive-800 dark:text-white/55 dark:hover:text-amber-200">
                  <Download className="h-4 w-4" aria-hidden="true" />
                  اپلیکیشن اندروید
                </a>
              </li>
              <li>
                <a href="/login" className="inline-flex items-center gap-2 text-ink/55 transition hover:text-olive-800 dark:text-white/55 dark:hover:text-amber-200">
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  ورود به حساب
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-black text-ink dark:text-white">مدیریت</h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <a href="/admin" className="inline-flex items-center gap-2 text-ink/55 transition hover:text-olive-800 dark:text-white/55 dark:hover:text-amber-200">
                  <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                  پنل مدیریت
                </a>
              </li>
              <li>
                <a href="#top" className="text-ink/55 transition hover:text-olive-800 dark:text-white/55 dark:hover:text-amber-200">
                  بازگشت به بالا ↑
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-olive-900/10 pt-5 text-[11px] text-ink/45 dark:border-white/10 dark:text-white/45 sm:flex-row">
          <span>© ۲۰۲۶ Fluentify — همهٔ حقوق محفوظ است.</span>
          <span>ساخته‌شده با Next.js، TypeScript و Tailwind CSS</span>
        </div>
      </div>
    </footer>
  );
}
