'use client';

import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { AppWindow, Menu, Moon, Sun, X } from 'lucide-react';
import { InstallButton } from '@/components/install-button';
import { cn } from '@/lib/format';

const links = [
  { href: '#features', label: 'امکانات' },
  { href: '#preview', label: 'داخل برنامه' },
  { href: '#path', label: 'مسیر یادگیری' },
  { href: '#chat', label: 'معلم هوشمند' },
  { href: '#releases', label: 'نسخه‌ها' },
  { href: '#faq', label: 'پرسش‌ها' },
];

export function Navbar({ downloadUrl }: { downloadUrl?: string | null }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();

  useEffect(() => {
    setMounted(true);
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

  const dark = resolvedTheme === 'dark';

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 transition duration-300',
        scrolled
          ? 'border-b border-olive-900/10 bg-cream/85 shadow-[0_10px_30px_-24px_rgba(32,38,61,.5)] backdrop-blur-xl dark:border-white/10 dark:bg-[#0b1019]/85'
          : 'bg-transparent',
      )}
    >
      <nav className="section-shell flex h-[68px] items-center justify-between gap-3" aria-label="ناوبری اصلی">
        <a href="#top" className="group flex items-center gap-2.5" aria-label="Fluentify — خانه">
          <span className="relative grid h-10 w-10 place-items-center rounded-2xl bg-olive-800 shadow-[0_10px_20px_-10px_rgba(47,61,28,.8)] transition group-hover:-rotate-3 dark:bg-amber-300">
            <img src="/brand/fox-face.png" alt="" width={30} height={30} className="h-7 w-7 rounded-lg" />
          </span>
          <span className="leading-tight">
            <strong className="block text-lg font-black tracking-tight text-ink dark:text-white">Fluentify</strong>
            <small className="block text-[10px] font-medium text-ink/50 dark:text-white/50">همراه روزانهٔ انگلیسی</small>
          </span>
        </a>

        <div className="hidden items-center gap-1 lg:flex">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-full px-3.5 py-2 text-sm font-semibold text-ink/70 transition hover:bg-olive-900/[0.06] hover:text-ink dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white"
            >
              {link.label}
            </a>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <a
            href="/app"
            className="hidden items-center gap-1.5 rounded-full border border-olive-900/10 bg-white/60 px-3.5 py-2 text-xs font-bold text-ink/75 backdrop-blur transition hover:border-olive-900/25 hover:bg-white sm:inline-flex dark:border-white/10 dark:bg-white/10 dark:text-white/80 dark:hover:bg-white/15"
          >
            <AppWindow className="h-3.5 w-3.5" aria-hidden="true" />
            نسخهٔ وب
          </a>
          <button
            type="button"
            onClick={() => setTheme(dark ? 'light' : 'dark')}
            aria-label={dark ? 'روشن کردن صفحه' : 'تاریک کردن صفحه'}
            title={dark ? 'حالت روشن' : 'حالت تاریک'}
            className="grid h-9 w-9 place-items-center rounded-full border border-olive-900/10 bg-white/60 text-ink/70 backdrop-blur transition hover:bg-white dark:border-white/10 dark:bg-white/10 dark:text-white/80"
          >
            {mounted && dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <div className="hidden sm:block">
            <InstallButton downloadUrl={downloadUrl} size="sm" variant="primary" />
          </div>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-label={open ? 'بستن منو' : 'باز کردن منو'}
            aria-expanded={open}
            className="grid h-9 w-9 place-items-center rounded-full border border-olive-900/10 bg-white/70 text-ink lg:hidden dark:border-white/10 dark:bg-white/10 dark:text-white"
          >
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </nav>

      {open && (
        <div className="border-t border-olive-900/10 bg-cream/95 px-4 pb-5 pt-3 backdrop-blur-xl lg:hidden dark:border-white/10 dark:bg-[#0b1019]/95">
          <div className="mx-auto flex max-w-2xl flex-col gap-1">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-4 py-3 text-sm font-bold text-ink/80 transition hover:bg-olive-900/[0.06] dark:text-white/80 dark:hover:bg-white/10"
              >
                {link.label}
              </a>
            ))}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <a
                href="/app"
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-olive-900/10 bg-white px-4 py-3 text-xs font-bold text-ink dark:border-white/10 dark:bg-white/10 dark:text-white"
              >
                <AppWindow className="h-4 w-4" aria-hidden="true" />
                نسخهٔ وب
              </a>
              <InstallButton downloadUrl={downloadUrl} size="md" variant="primary" />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
