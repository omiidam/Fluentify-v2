'use client';

import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { Bot, Loader2, RotateCcw, Send, Sparkles, User } from 'lucide-react';
import { Reveal } from '@/components/reveal';
import { cleanReply } from '@/lib/format';

const samples = ['معنی سیب', 'what does went mean', 'opposites of happy', 'how are you', 'pronunciation of apple'];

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
      setError('فعلاً نتوانستم پاسخ را بگیرم. اتصال سرور را بررسی کن و دوباره امتحان کن.');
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
    <section id="chat" className="relative scroll-mt-24 py-16 sm:py-24">
      <div className="section-shell">
        <Reveal>
          <div className="relative overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-olive-900 via-olive-800 to-olive-950 p-5 text-cream shadow-[0_40px_90px_-42px_rgba(25,33,14,.9)] sm:p-8 lg:p-12">
            <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-amber-300/20 blur-3xl" />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-20 h-72 w-72 rounded-full bg-teal-300/10 blur-3xl" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-grid-fade-dark opacity-50" />

            <div className="relative grid grid-cols-1 gap-8 lg:grid-cols-[.85fr_1.15fr] lg:items-center">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-2 rounded-full border border-amber-300/25 bg-amber-300/10 px-4 py-1.5 text-xs font-bold text-amber-200">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  همین‌جا امتحان کن
                </span>
                <h2 className="mt-4 text-3xl font-black leading-[1.4] sm:text-4xl">
                  از معلم هوشمند فلوئنتیفای بپرس
                </h2>
                <p className="mt-4 text-sm leading-8 text-cream/70 sm:text-base">
                  این جعبه به همان سرور و همان معلمی وصل است که اپلیکیشن و نسخهٔ وب استفاده می‌کنند.
                  یک واژه، ترجمه یا پرسش گرامری بنویس؛ اگر سرویس هوش مصنوعی فعال نباشد، دیکشنری محلی
                  پاسخ می‌دهد.
                </p>
                <ul className="mt-5 space-y-2 text-xs text-cream/65">
                  {[
                    'معنی فارسی و تعریف انگلیسی',
                    'تلفظ، مترادف، متضاد و صورت‌های فعل',
                    'پاسخ به فارسی یا انگلیسی، بسته به پرسش تو',
                  ].map((item) => (
                    <li key={item} className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="min-w-0 w-full rounded-[2rem] border border-white/10 bg-white/[0.06] p-4 backdrop-blur-xl sm:p-5">
                <div className="flex items-center gap-2.5 border-b border-white/10 pb-4">
                  <span className="grid h-10 w-10 place-items-center rounded-2xl bg-cream">
                    <img src="/brand/fox-face.png" alt="" width={30} height={30} className="h-7 w-7 rounded-lg" />
                  </span>
                  <div className="min-w-0">
                    <strong className="block text-sm font-black">معلم فلوئنتیفای</strong>
                    <span className="block text-[10px] text-cream/50">متصل به محتوای زندهٔ سرور</span>
                  </div>
                  <span className="mr-auto inline-flex items-center gap-1.5 rounded-full bg-teal-400/15 px-2.5 py-1 text-[10px] font-bold text-teal-200">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-teal-300" />
                    آنلاین
                  </span>
                </div>

                <div className="mt-4 min-h-[190px] space-y-3 sm:min-h-[210px]" aria-live="polite">
                  {!asked && !loading && !error && (
                    <div className="flex h-full min-h-[170px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-white/[0.03] p-5 text-center">
                      <Bot className="h-8 w-8 text-amber-300/80" aria-hidden="true" />
                      <p className="mt-3 text-sm font-bold text-cream/80">یک پرسش را انتخاب کن یا خودت بنویس</p>
                      <p dir="ltr" className="font-en mt-1 text-xs text-cream/45">
                        Try “meaning of apple” or “pronunciation of apple”
                      </p>
                    </div>
                  )}

                  {asked && (
                    <div className="flex items-start justify-end gap-2">
                      <div className="max-w-[85%] rounded-2xl rounded-tl-md bg-amber-300 px-4 py-2.5 text-sm font-bold text-olive-950">
                        {asked}
                      </div>
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-white/10 text-cream/70">
                        <User className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  )}

                  {loading && (
                    <div className="flex items-center gap-2 rounded-2xl rounded-tr-md border border-white/10 bg-white/[0.06] px-4 py-3 text-xs text-cream/70">
                      <Loader2 className="h-4 w-4 animate-spin text-amber-300" aria-hidden="true" />
                      در حال خواندن دیکشنری…
                    </div>
                  )}

                  {reply && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex items-start gap-2.5"
                    >
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-cream">
                        <img src="/brand/fox-face.png" alt="" width={22} height={22} className="h-5 w-5 rounded-md" />
                      </span>
                      <div className="min-w-0 flex-1 rounded-2xl rounded-tr-md border border-white/10 bg-white/[0.09] px-4 py-3">
                        <pre
                          dir="auto"
                          style={{ unicodeBidi: 'plaintext' }}
                          className="whitespace-pre-wrap break-words text-start font-sans text-xs leading-6 text-cream/90"
                        >
                          {reply}
                        </pre>
                        {source && (
                          <span className="mt-2 block text-[9px] text-cream/35">
                            منبع پاسخ: {source === 'gateway' ? 'هوش مصنوعی' : 'دیکشنری محلی'}
                          </span>
                        )}
                      </div>
                    </motion.div>
                  )}

                  {error && (
                    <div className="rounded-2xl border border-clay-300/30 bg-clay-500/15 px-4 py-3 text-xs leading-6 text-clay-100">
                      {error}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {samples.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => {
                        setQuery(sample);
                        void ask(sample);
                      }}
                      className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[11px] font-bold text-cream/75 transition hover:border-amber-300/40 hover:bg-amber-300/15 hover:text-amber-100"
                    >
                      {sample}
                    </button>
                  ))}
                </div>

                <form onSubmit={submit} className="mt-4 flex items-center gap-2">
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="پرسشت را بنویس…"
                    aria-label="پرسش از معلم هوشمند"
                    className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-white/[0.08] px-4 py-3 text-sm text-cream placeholder:text-cream/35 focus:border-amber-300/50 focus:outline-none focus:ring-2 focus:ring-amber-300/20"
                  />
                  {reply && (
                    <button
                      type="button"
                      onClick={reset}
                      aria-label="پاک کردن گفت‌وگو"
                      title="پاک کردن"
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/[0.06] text-cream/65 transition hover:bg-white/10"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={loading || !query.trim()}
                    className="inline-flex h-11 shrink-0 items-center gap-2 rounded-2xl bg-amber-300 px-4 text-sm font-black text-olive-950 transition hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-50"
                  >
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
