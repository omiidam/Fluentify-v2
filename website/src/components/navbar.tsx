'use client';

import { useEffect, useState } from 'react';
import { AppWindow, Menu, Sparkles, X } from 'lucide-react';
import { InstallButton } from '@/components/install-button';
import { cn } from '@/lib/format';

const links = [
  { href: '#analyze', label: 'تحلیل جمله' },
  { href: '#features', label: 'امکانات' },
  { href: '#preview', label: 'داخل برنامه' },
  { href: '#path', label: 'مسیر یادگیری' },
  { href: '#plan', label: 'برنامهٔ مطالعه' },
  { href: '#chat', label: 'معلم هوشمند' },
  { href: '#releases', label: 'نسخه‌ها' },
  { href: '#faq', label: 'پرسش‌ها' },
];

export function Navbar({ downloadUrl }: { downloadUrl?: string | null }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 transition duration-300',
        scrolled
          ? 'border-b border-white/[0.08] bg-[#0b0d12]/88 shadow-[0_18px_50px_-26px_rgba(0,0,0,.9)] backdrop-blur-xl'
          : 'bg-transparent',
      )}
    >
      <nav className="section-shell flex h-[74px] items-center justify-between gap-3" aria-label="ناوبری اصلی">
        <a href="#top" className="group flex items-center gap-3" aria-label="خانهٔ فلوئنتیفای">
          <span className="icon-disc h-11 w-11 rounded-2xl transition group-hover:-rotate-6">
            <img src="/brand/fox-face.png" alt="" width={32} height={32} className="h-7 w-7 rounded-lg" />
          </span>
          <span className="leading-tight">
            <strong className="block text-lg font-black tracking-tight text-[#fffcef]">
              <bdi dir="ltr" lang="en" className="font-en">
                Fluentify
              </bdi>
            </strong>
            <small className="block text-[10px] font-medium text-[#f1f0f3]/45">همراه روزانهٔ انگلیسی</small>
          </span>
        </a>

        <div className="hidden items-center gap-0.5 rounded-full border border-white/[0.06] bg-white/[0.025] p-1 xl:flex">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="whitespace-nowrap rounded-full px-3 py-2 text-[13px] font-semibold text-[#f1f0f3]/65 transition hover:bg-white/[0.07] hover:text-[#f4d99c]"
            >
              {link.label}
            </a>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <a
            href="/app"
            className="hidden items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] px-3.5 py-2 text-xs font-bold text-[#f1f0f3]/75 backdrop-blur transition hover:border-[#e6bf73]/40 hover:text-[#fffcef] sm:inline-flex"
          >
            <AppWindow className="h-3.5 w-3.5" aria-hidden="true" />
            نسخهٔ وب
          </a>
          <div className="hidden sm:block">
            <InstallButton
              downloadUrl={downloadUrl}
              size="sm"
              label="شروع رایگان"
            />
          </div>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-label={open ? 'بستن منو' : 'باز کردن منو'}
            aria-expanded={open}
            className="grid h-10 w-10 place-items-center rounded-full border border-white/[0.12] bg-white/[0.04] text-[#fffcef] xl:hidden"
          >
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </nav>

      {open && (
        <div className="border-t border-white/[0.08] bg-[#0b0d12]/96 px-4 pb-5 pt-3 backdrop-blur-xl xl:hidden">
          <div className="mx-auto flex max-w-2xl flex-col gap-1">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-2xl px-4 py-3 text-sm font-bold text-[#f1f0f3]/80 transition hover:bg-white/[0.06] hover:text-[#f4d99c]"
              >
                {link.label}
              </a>
            ))}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <a
                href="/app"
                className="btn-ghost px-4 py-3 text-xs"
              >
                <AppWindow className="h-4 w-4" aria-hidden="true" />
                نسخهٔ وب
              </a>
              <InstallButton downloadUrl={downloadUrl} size="md" label="شروع رایگان" />
            </div>
            <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-[#f1f0f3]/40">
              <Sparkles className="h-3 w-3 text-[#e6bf73]" aria-hidden="true" />
              یادگیری واقعی، با حالت آفلاین برای کاربران ویژه
            </p>
          </div>
        </div>
      )}
    </header>
  );
}
