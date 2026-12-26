'use client';

import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { Bot, Loader2, RotateCcw, Send, User } from 'lucide-react';
import { HandUnderline } from '@/components/doodle';
import { Reveal } from '@/components/reveal';
import { cleanReply, cn } from '@/lib/format';

const samples = ['معنی سیب', 'what does went mean', 'opposites of happy', 'how are you', 'pronunciation of apple'];

function isEnglishText(value: string) {
  return !/[\u0600-\u06FF]/.test(value) && /[A-Za-z]/.test(value);
}

export function ChatDemo() {
  const [query, setQuery] = useState('');
  const [asked, setAsked] = useState('');
  const [reply, setReply] = useState('');
  const [source, setSource] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError('');
    setAsked(trimmed);
    setReply('');
    try {
      const res = await fetch(`/api/chat?message=${encodeURIComponent(trimmed)}`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('chat failed');
      const data = await res.json();
      setReply(cleanReply(String(data.reply || '')));
      setSource(data.ai?.source || 'local');
    } catch {
      setError('فعلاً نتوانستم پاسخ را بگیرم؛ اتصال سرور را بررسی کن و دوباره امتحان کن');
    } finally {
      setLoading(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(query);
  }

  function reset() {
    setQuery('');
    setAsked('');
    setReply('');
    setSource('');
    setError('');
  }

  return (
    <section id="chat" className="relative scroll-mt-24 overflow-hidden py-16 sm:py-24">
      <div className="section-shell">
        <Reveal>
          <div className="night-card relative overflow-hidden rounded-[2.5rem] p-5 sm:p-8 lg:p-12">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              <div className="absolute inset-0 grid-lines-gold opacity-70" />
              <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#e6bf73]/15 blur-3xl" />
              <div className="absolute -bottom-28 -left-24 h-80 w-80 rounded-full bg-[#475e92]/25 blur-3xl" />
              <div className="absolute -bottom-24 right-1/3 h-56 w-56 rounded-full bg-[#2f8f7a]/15 blur-3xl" />
              <div className="absolute -left-12 top-1/3 h-44 w-44 rounded-full bg-[#d9695f]/10 blur-3xl" />
              <div className="absolute left-1/2 top-0 h-px w-2/3 -translate-x-1/2 bg-gradient-to-l from-transparent via-[#e6bf73]/40 to-transparent" />
            </div>

            <div className="relative grid grid-cols-1 gap-8 lg:grid-cols-[.85fr_1.15fr] lg:items-center">
              <div className="min-w-0">
                <h2 className="text-3xl font-black leading-[1.4] text-[#fffcef] sm:text-4xl">
                  از معلم هوشمند{' '}
                  <span className="relative inline-block text-[#f4d99c]">
                    فلوئنتیفای
                    <HandUnderline color="green" className="absolute -bottom-1.5 left-0 h-2.5 w-full" />
                  </span>{' '}
                  بپرس
                </h2>
                <p className="mt-4 text-sm leading-8 text-[#f1f0f3]/60 sm:text-base">
                  این جعبه به همان سرور و همان معلمی وصل است که اپلیکیشن و نسخهٔ وب استفاده می‌کنند؛
                  یک واژه، ترجمه یا پرسش گرامری بنویس؛ اگر سرویس هوش مصنوعی فعال نباشد، دیکشنری سرور
                  پاسخ می‌دهد
                </p>
                <ul className="mt-5 space-y-2.5 text-xs text-[#f1f0f3]/60">
                  {[
                    'معنی فارسی و تعریف انگلیسی',
                    'تلفظ، مترادف، متضاد و صورت‌های فعل',
                    'پاسخ به فارسی یا انگلیسی، بسته به پرسش تو',
                  ].map((item) => (
                    <li key={item} className="flex items-center gap-2.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#e6bf73]" aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="glass-cream min-w-0 w-full rounded-[2rem] p-4 text-[#2b3049] shadow-[0_34px_80px_-40px_rgba(0,0,0,.8)] sm:p-5">
                <div className="flex items-center gap-2.5 border-b border-[#2b3049]/10 pb-4">
                  <span className="icon-disc h-10 w-10 rounded-2xl">
                    <img src="/brand/fox-face.png" alt="" width={28} height={28} className="h-7 w-7 rounded-lg" />
                  </span>
                  <div className="min-w-0">
                    <strong className="block text-sm font-black text-[#2b3049]">معلم فلوئنتیفای</strong>
                    <span className="block text-[10px] text-[#2b3049]/50">متصل به محتوای زندهٔ سرور</span>
                  </div>
                  <span className="mr-auto inline-flex items-center gap-1.5 rounded-full bg-[#2f8f7a]/12 px-2.5 py-1 text-[10px] font-bold text-[#1f7455]">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#2f8f7a]" />
                    آنلاین
                  </span>
                </div>

                <div className="mt-4 min-h-[190px] space-y-3 sm:min-h-[210px]" aria-live="polite">
                  {!asked && !loading && !error && (
                    <div className="flex h-full min-h-[170px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/65 bg-white/35 p-5 text-center backdrop-blur-md">
                      <Bot className="h-8 w-8 text-[#8a5a00]" aria-hidden="true" />
                      <p className="mt-3 text-sm font-bold text-[#2b3049]/75">یک پرسش را انتخاب کن یا خودت بنویس</p>
                      <p dir="ltr" lang="en" className="font-en mt-1 text-xs text-[#2b3049]/45">
                        Try “meaning of apple” or “pronunciation of apple”
                      </p>
                    </div>
                  )}

                  {asked && (
                    <div className="flex items-start justify-end gap-2">
                      <div
                        dir="auto"
                        style={{ unicodeBidi: 'plaintext' }}
                        className="max-w-[85%] rounded-2xl rounded-tl-md border border-white/10 bg-[#22375e]/90 px-4 py-2.5 text-start text-sm font-bold text-[#f7f1e0] backdrop-blur-md"
                      >
                        {asked}
                      </div>
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-[#22375e]/[0.08] text-[#22375e]">
                        <User className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  )}

                  {loading && (
                    <div className="glass-soft flex items-center gap-2 rounded-2xl rounded-tr-md px-4 py-3 text-xs text-[#2b3049]/65">
                      <Loader2 className="h-4 w-4 animate-spin text-[#8a5a00]" aria-hidden="true" />
                      در حال خواندن دیکشنری…
                    </div>
                  )}

                  {reply && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex items-start gap-2.5"
                    >
                      <span className="icon-disc h-7 w-7 shrink-0 rounded-xl">
                        <img src="/brand/fox-face.png" alt="" width={20} height={20} className="h-5 w-5 rounded-md" />
                      </span>
                      <div className="glass-soft min-w-0 flex-1 rounded-2xl rounded-tr-md px-4 py-3">
                        <pre
                          dir="auto"
                          style={{ unicodeBidi: 'plaintext' }}
                          className="whitespace-pre-wrap break-words text-start font-sans text-xs leading-6 text-[#2b3049]"
                        >
                          {reply}
                        </pre>
                        {source && (
                          <span className="mt-2 block text-[9px] text-[#2b3049]/40">
                            منبع پاسخ: {source === 'gateway' ? 'هوش مصنوعی' : 'دیکشنری سرور'}
                          </span>
                        )}
                      </div>
                    </motion.div>
                  )}

                  {error && (
                    <div className="rounded-2xl border border-[#a8493a]/20 bg-[#a8493a]/10 px-4 py-3 text-xs leading-6 text-[#8a3a32]">
                      {error}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {samples.map((sample) => {
                    const ltr = isEnglishText(sample);
                    return (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => {
                          setQuery(sample);
                          void ask(sample);
                        }}
                        dir={ltr ? 'ltr' : 'rtl'}
                        lang={ltr ? 'en' : 'fa'}
                        className={cn(
                          'rounded-full border border-white/60 bg-white/45 px-3 py-1.5 text-[11px] font-bold text-[#2b3049]/70 backdrop-blur-md transition hover:border-[#c99a45]/45 hover:bg-[#e6bf73]/20 hover:text-[#2b3049]',
                          ltr && 'font-en',
                        )}
                      >
                        {sample}
                      </button>
                    );
                  })}
                </div>

                <form onSubmit={submit} className="mt-4 flex items-center gap-2">
                  <input
                    dir="auto"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="پرسشت را بنویس…"
                    aria-label="پرسش از معلم هوشمند"
                    className="min-w-0 flex-1 rounded-full border border-[#2b3049]/12 bg-white/50 px-4 py-3 text-start text-sm text-[#2b3049] backdrop-blur-md placeholder:text-[#2b3049]/35 focus:border-[#c99a45]/55 focus:outline-none focus:ring-2 focus:ring-[#e6bf73]/30"
                  />
                  {reply && (
                    <button
                      type="button"
                      onClick={reset}
                      aria-label="پاک کردن گفت‌وگو"
                      title="پاک کردن"
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#2b3049]/12 bg-white/50 text-[#2b3049]/60 backdrop-blur-md transition hover:bg-white"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                  <button type="submit" disabled={loading || !query.trim()} className="btn-gold h-11 shrink-0 px-4 text-sm">
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                    بپرس
                  </button>
                </form>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
