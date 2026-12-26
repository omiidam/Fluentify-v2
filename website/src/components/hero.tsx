'use client';

import { motion } from 'framer-motion';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Headphones,
  MessageCircle,
  Sparkles,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { InstallButton } from '@/components/install-button';
import { faNum, formatBytes } from '@/lib/format';
import type { SiteSummary } from '@/lib/site';

export function Hero({ summary }: { summary: SiteSummary }) {
  const stats = summary.stats;
  const release = summary.release;
  const word = summary.demo?.word;
  const expression = summary.demo?.expression;
  const versionLabel = release?.version_name ? `نسخهٔ ${release.version_name}` : 'نسخهٔ اندروید';
  const sizeLabel = formatBytes(release?.file_size);

  return (
    <section id="top" className="relative overflow-hidden pb-16 pt-28 sm:pt-32 lg:pb-24 lg:pt-40">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 grid-lines-gold" />
        <div className="absolute -right-36 -top-32 h-[36rem] w-[36rem] rounded-full bg-gradient-to-br from-[#e6bf73]/20 via-[#e6bf73]/5 to-transparent blur-3xl" />
        <div className="absolute -left-40 top-28 h-[32rem] w-[32rem] rounded-full bg-gradient-to-br from-[#475e92]/35 via-[#2e3e61]/15 to-transparent blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-[#c99a45]/10 blur-3xl" />
        <div className="absolute left-[8%] top-[18%] hidden h-44 w-44 dot-grid-gold opacity-60 lg:block" />
        <div className="absolute bottom-10 right-[10%] hidden h-36 w-36 dot-grid-gold opacity-40 lg:block" />
        <div className="absolute right-[47%] top-24 h-3 w-3 rounded-full bg-[#e6bf73]/70" />
        <div className="absolute bottom-28 left-[42%] h-2 w-2 rounded-full bg-[#f4d99c]/50" />
      </div>

      <div className="section-shell grid items-center gap-14 lg:grid-cols-[1.02fr_.98fr] lg:gap-10">
        <div className="relative z-10 text-center lg:text-right">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="inline-flex items-center gap-2 rounded-full border border-[#e6bf73]/25 bg-[#e6bf73]/10 px-4 py-2 text-xs font-bold text-[#f4d99c] shadow-[0_14px_34px_-20px_rgba(230,191,115,.65)] backdrop-blur"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>انگلیسی را با فلوئنتیفای زندگی کن</span>
            <span className="hidden h-1 w-1 rounded-full bg-[#e6bf73]/70 sm:block" />
            <span dir="ltr" className="font-en text-[11px] font-semibold text-[#f4d99c]/75">
              A step a day
            </span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.08 }}
            className="heading-xl mt-6"
          >
            مسیر یادگیری بهتر،
            <br />
            <span className="gold-text">از همین‌جا شروع می‌شود.</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.16 }}
            className="body-muted mx-auto mt-7 max-w-xl text-base sm:text-lg lg:mx-0"
          >
            یک همراه دو زبانه برای هر روز: دیکشنری هوشمند با تلفظ آمریکایی، مکالمه‌های واقعی، داستان کوتاه،
            گرامر و واژگان. همه‌چیز روی وب و اپلیکیشن اندروید همگام است؛ حتی وقتی اینترنت نداری.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.24 }}
            className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start"
          >
            <InstallButton
              downloadUrl={release?.download_url}
              size="xl"
              variant="primary"
              className="w-full sm:w-auto"
            />
            <a href="/app" className="btn-ghost w-full px-7 py-4 text-base sm:w-auto">
              ورود به نسخهٔ وب
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </a>
          </motion.div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.4 }}
            className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-[#f1f0f3]/50 lg:justify-start"
          >
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#8fd8b5]" aria-hidden="true" />
              رایگان برای شروع
            </span>
            <span className="inline-flex items-center gap-1.5">
              <WifiOff className="h-3.5 w-3.5 text-[#8fd8b5]" aria-hidden="true" />
              قابل استفاده آفلاین
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Volume2 className="h-3.5 w-3.5 text-[#8fd8b5]" aria-hidden="true" />
              تلفظ آمریکایی
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-semibold text-[#f1f0f3]/55">
              {versionLabel}
              {sizeLabel ? ` · ${sizeLabel}` : ''}
            </span>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
          className="relative mx-auto w-full max-w-[360px] sm:max-w-[430px] lg:max-w-[490px]"
        >
          <div aria-hidden="true" className="absolute -inset-10 -z-10 rounded-full bg-[#e6bf73]/12 blur-3xl" />
          <div aria-hidden="true" className="absolute -right-7 -top-7 h-20 w-20 rounded-full border border-dashed border-[#e6bf73]/45 animate-spin-slow" />
          <div aria-hidden="true" className="absolute -bottom-5 -left-4 h-28 w-28 dot-grid-gold opacity-70" />

          <div className="relative aspect-square">
            <div className="absolute inset-0 rounded-full border-[10px] border-[#e6bf73]/90 shadow-[0_48px_100px_-34px_rgba(0,0,0,.9)]">
              <div className="h-full w-full overflow-hidden rounded-full border-4 border-[#141925] bg-[#141925]">
                <img
                  src="/brand/hero/home.webp"
                  alt="گروهی از زبان‌آموزان در حال یادگیری انگلیسی"
                  className="h-full w-full scale-[1.08] object-cover object-center"
                  loading="eager"
                />
                <div className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-t from-[#07090d]/45 via-transparent to-transparent" />
              </div>
            </div>

            <motion.div
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.55, duration: 0.5 }}
              className="absolute -right-2 top-7 hidden sm:block lg:-right-7"
            >
              <div className="animate-float-soft flex items-center gap-3 rounded-2xl border border-white/40 bg-[#fffcef] px-3.5 py-3 text-[#2b3049] shadow-[0_24px_60px_-28px_rgba(0,0,0,.75)]">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-[#2b3049]">
                  <img src="/brand/fox-face.png" alt="" width={24} height={24} className="h-6 w-6 rounded-md" />
                </span>
                <span className="text-right leading-tight">
                  <strong className="block text-[11px] font-black">معلم هوشمند</strong>
                  <small className="block text-[9px] font-medium text-[#2b3049]/55">همیشه آنلاین و آفلاین</small>
                </span>
                <span className="ms-1 h-2 w-2 rounded-full bg-[#2f8f7a]" />
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: -18 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.7, duration: 0.5 }}
              className="absolute -left-3 top-1/2 hidden -translate-y-1/2 lg:-left-9 lg:block"
            >
              <div className="animate-float-reverse flex items-center gap-3 rounded-2xl border border-white/40 bg-[#fffcef] px-4 py-3 text-[#2b3049] shadow-[0_24px_60px_-28px_rgba(0,0,0,.75)]">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-[#e6bf73]/25 text-[#8a5a00]">
                  <GraduationCap className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <span className="leading-tight">
                  <strong className="block text-sm font-black">{faNum(stats.grammar_topics)}</strong>
                  <small className="block text-[9px] font-bold text-[#2b3049]/55">مبحث گرامر</small>
                </span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.82, duration: 0.5 }}
              className="absolute -bottom-4 right-2 hidden sm:block lg:-right-4"
            >
              <div className="animate-float-reverse flex items-center gap-3 rounded-2xl border border-white/40 bg-[#fffcef] px-4 py-3 text-[#2b3049] shadow-[0_24px_60px_-28px_rgba(0,0,0,.75)]">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-[#22375e] text-[#f7f1e0]">
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-right leading-tight">
                  <small className="block text-[9px] font-bold text-[#2b3049]/50">واژهٔ روز</small>
                  <strong dir="ltr" className="font-en block text-sm font-black">{word?.en || 'busy'}</strong>
                  <small className="block text-[9px] font-bold text-[#2b3049]/60">{word?.fa || 'شلوغ، سرش شلوغ'}</small>
                </span>
              </div>
            </motion.div>

            <div aria-hidden="true" className="absolute -right-2 bottom-12 hidden h-11 w-11 items-center justify-center rounded-full bg-[#e6bf73] text-[#141925] shadow-[0_16px_34px_-16px_rgba(230,191,115,.8)] sm:flex">
              <Sparkles className="h-5 w-5" />
            </div>
          </div>

          <div className="mt-10 flex items-center justify-center gap-2 sm:hidden">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e6bf73]/25 bg-[#e6bf73]/10 px-3 py-1.5 text-[10px] font-bold text-[#f4d99c]">
              <MessageCircle className="h-3 w-3" aria-hidden="true" />
              {expression?.en || 'That makes sense.'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[10px] font-bold text-[#f1f0f3]/70">
              <Headphones className="h-3 w-3 text-[#e6bf73]" aria-hidden="true" />
              {faNum(stats.listen_conversations)} مکالمه
            </span>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
