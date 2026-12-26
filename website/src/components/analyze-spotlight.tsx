'use client';

import { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Layers3,
  MessageCircle,
  ScanText,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { HandUnderline } from '@/components/doodle';
import { Reveal } from '@/components/reveal';
import { cn, faNum } from '@/lib/format';

type WordInfo = {
  text: string;
  pos: string;
  posFa: string;
  posNoteFa: string;
  posExamples?: string;
  role?: string;
  roleFa?: string;
  base?: string;
  punctAfter?: string;
};

type StructureInfo = {
  en: string;
  fa: string;
  note: string;
  pattern?: string;
  evidence?: string;
  lesson: string;
};

type AnalyzeExample = {
  id: string;
  tab: string;
  sentence: string;
  typeFa: string;
  focusWord: number;
  focusStructure: number;
  words: WordInfo[];
  structures: StructureInfo[];
};

const examples: AnalyzeExample[] = [
  {
    id: 'passive',
    tab: 'مجهول',
    sentence: 'The book was written by George',
    typeFa: 'خبری',
    focusWord: 3,
    focusStructure: 0,
    words: [
      {
        text: 'The',
        pos: 'Determiner',
        posFa: 'حرف تعیین',
        posNoteFa: 'اسم را معرفی می‌کند',
        posExamples: 'a, the, this, my',
        role: 'subject · from word order',
        roleFa: 'فاعل · از ترتیب واژه‌ها',
      },
      {
        text: 'book',
        pos: 'Noun',
        posFa: 'اسم',
        posNoteFa: 'نامیدنِ یک شخص، جا، چیز یا ایده',
        role: 'subject · from word order',
        roleFa: 'فاعل · از ترتیب واژه‌ها',
      },
      {
        text: 'was',
        pos: 'Auxiliary verb',
        posFa: 'فعل کمکی',
        posNoteFa: 'زمان، استمرار، مجهول یا وجه را می‌سازد',
        base: 'be',
      },
      {
        text: 'written',
        pos: 'Verb',
        posFa: 'فعل',
        posNoteFa: 'کار یا حالت را می‌گوید',
        role: 'main verb',
        roleFa: 'فعل اصلی',
        base: 'write',
      },
      {
        text: 'by',
        pos: 'Adposition',
        posFa: 'حرف اضافه',
        posNoteFa: 'اسم را به بقیهٔ جمله وصل می‌کند',
        posExamples: 'in, on, by',
      },
      {
        text: 'George',
        pos: 'Proper noun',
        posFa: 'اسم خاص',
        posNoteFa: 'نامِ یک شخص، جا یا برند',
      },
    ],
    structures: [
      {
        en: 'Passive voice',
        fa: 'مجهول',
        pattern: 'be + past participle',
        evidence: 'was written',
        note: 'فاعل پذیرندهٔ کار است، نه انجام‌دهندهٔ آن؛ با فعل کمکی و قسمت سوم فعل ساخته می‌شود',
        lesson: 'درس مجهول',
      },
      {
        en: 'Declarative',
        fa: 'جملهٔ خبری',
        note: 'جملهٔ خبری: نخست فاعل، سپس فعل',
        lesson: 'ساختار جمله',
      },
      {
        en: 'Articles',
        fa: 'حروف تعریف',
        pattern: 'a / an / the',
        evidence: 'The',
        note: 'برای چیزی نامشخص از حرف تعریف نامعین و برای چیزی شناخته‌شده از حرف تعریف معین استفاده می‌شود',
        lesson: 'درس حروف تعریف',
      },
      {
        en: 'Prepositional phrase',
        fa: 'گروه حرف اضافه',
        evidence: 'by George',
        note: 'حرف اضافه با اسم پس از آن، کنندهٔ کار یا مکان و زمان را می‌افزاید',
        lesson: 'درس حرف اضافه',
      },
    ],
  },
  {
    id: 'perfect-continuous',
    tab: 'حال کامل استمراری',
    sentence: 'She has been learning English',
    typeFa: 'خبری',
    focusWord: 3,
    focusStructure: 0,
    words: [
      {
        text: 'She',
        pos: 'Pronoun',
        posFa: 'ضمیر',
        posNoteFa: 'جانشینِ اسم می‌شود',
        role: 'subject · from word order',
        roleFa: 'فاعل · از ترتیب واژه‌ها',
      },
      {
        text: 'has',
        pos: 'Auxiliary verb',
        posFa: 'فعل کمکی',
        posNoteFa: 'زمان، استمرار، مجهول یا وجه را می‌سازد',
        base: 'have',
      },
      {
        text: 'been',
        pos: 'Auxiliary verb',
        posFa: 'فعل کمکی',
        posNoteFa: 'زمان، استمرار، مجهول یا وجه را می‌سازد',
        base: 'be',
      },
      {
        text: 'learning',
        pos: 'Verb',
        posFa: 'فعل',
        posNoteFa: 'کار یا حالت را می‌گوید',
        role: 'main verb',
        roleFa: 'فعل اصلی',
        base: 'learn',
      },
      {
        text: 'English',
        pos: 'Proper noun',
        posFa: 'اسم خاص',
        posNoteFa: 'نامِ یک شخص، جا یا برند',
        role: 'object · from word order',
        roleFa: 'مفعول · از ترتیب واژه‌ها',
      },
    ],
    structures: [
      {
        en: 'Present Perfect Continuous',
        fa: 'حال کامل استمراری',
        pattern: 'has / have been + verb-ing',
        evidence: 'has been learning',
        note: 'کار پیش‌تر شروع شده و هنوز ادامه دارد؛ با فعل کمکی و صورت استمراری فعل ساخته می‌شود',
        lesson: 'درس حال کامل استمراری',
      },
      {
        en: 'Declarative',
        fa: 'جملهٔ خبری',
        note: 'جملهٔ خبری: نخست فاعل، سپس فعل',
        lesson: 'ساختار جمله',
      },
      {
        en: 'Pronouns',
        fa: 'ضمیرها',
        evidence: 'She',
        note: 'نوع ضمیر در این جمله: شخصی',
        lesson: 'درس ضمایر',
      },
    ],
  },
  {
    id: 'first-conditional',
    tab: 'شرطی اول',
    sentence: 'If it rains, we will stay home',
    typeFa: 'خبری',
    focusWord: 2,
    focusStructure: 0,
    words: [
      {
        text: 'If',
        pos: 'Subordinating conjunction',
        posFa: 'حرف ربط وابسته',
        posNoteFa: 'جملهٔ پیرو را آغاز می‌کند',
        posExamples: 'if, because',
      },
      {
        text: 'it',
        pos: 'Pronoun',
        posFa: 'ضمیر',
        posNoteFa: 'جانشینِ اسم می‌شود',
      },
      {
        text: 'rains',
        pos: 'Verb',
        posFa: 'فعل',
        posNoteFa: 'کار یا حالت را می‌گوید',
        role: 'main verb of the if-clause',
        roleFa: 'فعل اصلی جملهٔ شرطی',
        base: 'rain',
        punctAfter: ',',
      },
      {
        text: 'we',
        pos: 'Pronoun',
        posFa: 'ضمیر',
        posNoteFa: 'جانشینِ اسم می‌شود',
      },
      {
        text: 'will',
        pos: 'Auxiliary verb',
        posFa: 'فعل کمکی',
        posNoteFa: 'زمان، استمرار، مجهول یا وجه را می‌سازد',
      },
      {
        text: 'stay',
        pos: 'Verb',
        posFa: 'فعل',
        posNoteFa: 'کار یا حالت را می‌گوید',
        role: 'main verb',
        roleFa: 'فعل اصلی',
      },
      {
        text: 'home',
        pos: 'Adverb',
        posFa: 'قید',
        posNoteFa: 'چگونگی، زمان یا مکان را می‌گوید',
      },
    ],
    structures: [
      {
        en: 'First conditional',
        fa: 'شرطی نوع اول',
        pattern: 'if + present simple, … will + base verb',
        evidence: 'If it rains … will stay home',
        note: 'یک امکان واقعی در آینده را می‌گوید؛ با حال ساده و فعل کمکی ساخته می‌شود',
        lesson: 'درس شرطی نوع اول',
      },
      {
        en: 'Future Simple',
        fa: 'آیندهٔ ساده',
        pattern: 'will + base verb',
        evidence: 'will stay home',
        note: 'پیش‌بینی، قول یا تصمیم را می‌گوید؛ با فعل کمکی و فعل ساده ساخته می‌شود',
        lesson: 'درس آیندهٔ ساده',
      },
      {
        en: 'Simple Present',
        fa: 'حال ساده',
        evidence: 'rains',
        note: 'واقعیت، عادت یا کار روزمره در زمان حال',
        lesson: 'درس حال ساده',
      },
      {
        en: 'Third-person -s',
        fa: 'علامت سوم‌شخص مفرد',
        pattern: 'he / she / it + verb-s',
        evidence: 'rains',
        note: 'در زمان حال، با فاعل سوم‌شخص مفرد به فعل پایانی اضافه می‌شود',
        lesson: 'درس سوم‌شخص مفرد',
      },
      {
        en: 'Declarative',
        fa: 'جملهٔ خبری',
        note: 'جملهٔ خبری: نخست فاعل، سپس فعل',
        lesson: 'ساختار جمله',
      },
      {
        en: 'Modal verbs',
        fa: 'فعل‌های وجهی',
        evidence: 'will',
        note: 'یک فعل وجهی توانایی، اجازه، اجبار یا امکان را اضافه می‌کند و نشانهٔ سوم‌شخص نمی‌گیرد',
        lesson: 'درس فعل‌های وجهی',
      },
      {
        en: 'Conjunction',
        fa: 'حرف ربط',
        evidence: 'If',
        note: 'دو واژه، عبارت یا جمله را به هم وصل می‌کند',
        lesson: 'درس حروف ربط',
      },
      {
        en: 'Adverbs',
        fa: 'قیدها',
        evidence: 'home',
        note: 'چگونگی، زمان، بسامد یا مقدار را می‌گویند',
        lesson: 'درس قیدها',
      },
      {
        en: 'Pronouns',
        fa: 'ضمیرها',
        evidence: 'it · we',
        note: 'نوع ضمیر در این جمله: شخصی',
        lesson: 'درس ضمایر',
      },
    ],
  },
];

const benefits = [
  {
    title: 'نقش هر واژه',
    text: 'اسم، فعل، صفت، فاعل، مفعول و فعل اصلی؛ با توضیح فارسی روی همان دستگاه',
    icon: Layers3,
  },
  {
    title: 'زمان و ساختار جمله',
    text: 'مجهول، حال کامل استمراری، شرطی و هر ساختار دیگری را با الگو و مثال ببین',
    icon: GraduationCap,
  },
  {
    title: 'از ساختار تا درس گرامر',
    text: 'روی هر ساختار بزن و مستقیم به درس مرتبطش در بخش گرامر برو',
    icon: BookOpen,
  },
  {
    title: 'سریع و خصوصی',
    text: 'تحلیل روی گوشی یا مرورگر تو انجام می‌شود؛ جمله‌ات جایی فرستاده نمی‌شود؛ استفادهٔ آفلاین از تحلیل مخصوص کاربران ویژه است',
    icon: WifiOff,
  },
];

export function AnalyzeSpotlight() {
  const [exampleIndex, setExampleIndex] = useState(0);
  const [wordIndex, setWordIndex] = useState(examples[0].focusWord);
  const [structureIndex, setStructureIndex] = useState(examples[0].focusStructure);

  const example = examples[exampleIndex];
  const word = example.words[wordIndex] || example.words[0];
  const structure = example.structures[structureIndex] || example.structures[0];

  function chooseExample(index: number) {
    const next = examples[index];
    setExampleIndex(index);
    setWordIndex(next.focusWord);
    setStructureIndex(next.focusStructure);
  }

  return (
    <section
      id="analyze"
      className="paper-section relative scroll-mt-24 overflow-hidden border-y border-[#2b3049]/10 py-16 sm:py-24"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 grid-lines-ink" />
        <div className="absolute -right-20 top-16 h-64 w-64 dot-grid-ink opacity-80" />
        <div className="absolute -left-20 bottom-10 h-80 w-80 rounded-full bg-[#e6bf73]/20 blur-3xl" />
        <div className="absolute -right-16 top-8 h-64 w-64 rounded-full bg-leaf-200/45 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-56 w-56 rounded-full bg-coral-200/40 blur-3xl" />
        <div className="absolute right-1/3 top-0 h-px w-1/3 bg-gradient-to-l from-transparent via-[#c99a45]/45 to-transparent" />
      </div>

      <div className="section-shell relative">
        <div className="grid gap-10 lg:grid-cols-[.92fr_1.08fr] lg:items-center lg:gap-12">
          <Reveal>
            <h2 className="text-3xl font-black leading-[1.4] text-[#2b3049] sm:text-4xl lg:text-[2.75rem]">
              هر جمله را{' '}
              <span className="relative inline-block text-[#8a5a00]">
                واژه‌به‌واژه
                <HandUnderline color="red" className="absolute -bottom-2 left-0 h-2.5 w-full" />
              </span>{' '}
              باز کن
            </h2>

            <p className="mt-4 max-w-xl text-sm leading-8 text-[#2b3049]/65 sm:text-base">
              بخش تحلیل جمله فقط در فلوئنتیفای است؛ یک جملهٔ انگلیسی می‌نویسی و در چند لحظه
              می‌بینی هر واژه چه نقشی دارد، جمله در چه زمان و ساختاری است، و برای یادگیری
              کامل به کدام درس گرامر بروی؛ یک معلم خصوصی گرامر، همیشه همراهت
            </p>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {benefits.map((benefit, index) => {
                const Icon = benefit.icon;
                const toneClass =
                  index === 1
                    ? 'bg-leaf-500 text-[#fffcef] shadow-[0_12px_24px_-14px_rgba(47,143,122,.8)]'
                    : index === 2
                      ? 'bg-coral-500 text-[#fffcef] shadow-[0_12px_24px_-14px_rgba(217,105,95,.8)]'
                      : 'bg-[#22375e] text-[#f4d99c] shadow-[0_12px_24px_-14px_rgba(34,55,94,.8)]';
                return (
                  <div
                    key={benefit.title}
                    className="glass-paper flex items-start gap-3 rounded-2xl p-4 transition hover:-translate-y-0.5 hover:border-[#c99a45]/45"
                  >
                    <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full', toneClass)}>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <strong className="block text-sm font-black text-[#2b3049]">{benefit.title}</strong>
                      <span className="mt-1 block text-[11px] leading-6 text-[#2b3049]/55">{benefit.text}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 flex items-start gap-3 rounded-2xl border border-white/15 bg-[#22375e]/80 p-4 text-[#f7f1e0] shadow-[0_22px_48px_-30px_rgba(34,55,94,.8)] backdrop-blur-xl">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#e6bf73] text-[#141925]">
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <strong className="block text-xs font-black text-[#f4d99c]">داخل چت هم کار می‌کند</strong>
                <p className="mt-1 text-[11px] leading-6 text-[#f7f1e0]/75">
                  از معلم بنویس «این جمله را تحلیل کن» و همان تحلیل کامل را همان‌جا بگیر؛
                  حتی می‌توانی دربارهٔ نقش یک واژه یا دلیل یک ساختار بیشتر بپرسی
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
              <a href="/app" className="btn-gold px-5 py-3 text-sm">
                تحلیل جمله را امتحان کن
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </a>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#2b3049]/50">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#2f8f7a]" aria-hidden="true" />
                رایگان در نسخهٔ وب و اندروید
              </span>
            </div>
          </Reveal>

          <Reveal delay={0.1} className="min-w-0">
            <div className="relative">
              <div aria-hidden="true" className="absolute -inset-4 rounded-[2.5rem] bg-[#e6bf73]/20 blur-2xl" />

              <div className="glass-dark relative overflow-hidden rounded-[2rem] bg-[#0b0f18]/80 p-2.5 shadow-[0_36px_90px_-36px_rgba(15,20,32,.9)] sm:p-3">
                <div className="flex items-center justify-between gap-3 px-1.5 pb-2.5 pt-1.5 text-[#f7f1e0]">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="icon-disc h-9 w-9 shrink-0">
                      <ScanText className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 leading-tight">
                      <strong className="block text-sm font-black">تحلیل جمله</strong>
                      <span dir="ltr" lang="en" className="font-en block text-[9px] font-semibold text-[#f4d99c]/65">
                        Analyze · on-device
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[9px] font-bold text-[#f1f0f3]/65 sm:inline-flex">
                      <WifiOff className="h-3 w-3 text-[#8fd8b5]" aria-hidden="true" />
                      روی دستگاه
                    </span>
                    <span className="h-10 w-12 shrink-0 overflow-hidden rounded-xl border border-[#e6bf73]/25">
                      <img
                        src="/brand/hero/analyze.webp"
                        alt=""
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 px-1.5 pb-3">
                  {examples.map((item, index) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => chooseExample(index)}
                      aria-pressed={index === exampleIndex}
                      className={cn(
                        'rounded-full border px-3 py-1.5 text-[10px] font-extrabold transition sm:text-[11px]',
                        index === exampleIndex
                          ? 'border-[#e6bf73] bg-[#e6bf73] text-[#141925] shadow-[0_10px_24px_-14px_rgba(230,191,115,.8)]'
                          : 'border-white/10 bg-white/[0.04] text-[#f1f0f3]/60 hover:border-[#e6bf73]/35 hover:text-[#fffcef]',
                      )}
                    >
                      {item.tab}
                    </button>
                  ))}
                </div>

                <div className="glass-cream rounded-[1.6rem] p-3.5 text-[#2b3049] sm:p-5" aria-live="polite">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <span className="text-[10px] font-bold text-[#2b3049]/45">
                      روی واژه‌ها و ساختارها بزن
                    </span>
                  </div>

                  <div className="glass-soft mt-3 grid grid-cols-3 gap-1 rounded-2xl p-1">
                    <div className="rounded-xl px-2 py-2 text-center">
                      <strong className="block text-base font-black leading-6 text-[#2b3049]">
                        {faNum(example.words.length)}
                      </strong>
                      <span className="block text-[9px] font-bold text-[#2b3049]/45">واژه</span>
                    </div>
                    <div className="rounded-xl border-x border-[#2b3049]/10 px-2 py-2 text-center">
                      <strong className="block text-base font-black leading-6 text-[#2b3049]">
                        {faNum(example.structures.length)}
                      </strong>
                      <span className="block text-[9px] font-bold text-[#2b3049]/45">ساختار</span>
                    </div>
                    <div className="rounded-xl px-2 py-2 text-center">
                      <strong className="block text-sm font-black leading-6 text-[#8a5a00]">
                        {example.typeFa}
                      </strong>
                      <span className="block text-[9px] font-bold text-[#2b3049]/45">نوع جمله</span>
                    </div>
                  </div>

                  <div className="glass-soft mt-3 rounded-2xl p-3.5 shadow-[0_18px_40px_-34px_rgba(43,48,73,.55)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[9px] font-black tracking-wide text-[#8a5a00]">جمله</span>
                      <span className="inline-flex items-center gap-1 text-[9px] font-bold text-[#2b3049]/40">
                        <Volume2 className="h-3 w-3" aria-hidden="true" />
                        بشنو
                      </span>
                    </div>
                    <div dir="ltr" lang="en" className="mt-2 flex flex-wrap items-center gap-0.5 text-left">
                      {example.words.map((item, index) => (
                        <span key={`${example.id}-${index}`} className="inline-flex items-center">
                          <button
                            type="button"
                            onClick={() => setWordIndex(index)}
                            aria-pressed={wordIndex === index}
                            title={`${item.text} — ${item.pos}`}
                            className={cn(
                              'rounded-lg px-1.5 py-0.5 font-en text-[15px] font-bold leading-7 transition sm:text-base',
                              wordIndex === index
                                ? 'bg-[#22375e] text-[#f7f1e0] shadow-[0_8px_18px_-10px_rgba(34,55,94,.9)]'
                                : 'text-[#2b3049] hover:bg-[#e6bf73]/30',
                            )}
                          >
                            {item.text}
                          </button>
                          {item.punctAfter && (
                            <span className="text-[#2b3049]/40">{item.punctAfter}</span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="glass-soft mt-3 rounded-2xl border-[#c99a45]/50 p-3.5 shadow-[0_18px_40px_-34px_rgba(43,48,73,.55)] sm:min-h-[196px]">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span
                          dir="ltr"
                          lang="en"
                          className="font-en flex items-center gap-1.5 text-lg font-black leading-7 text-[#2b3049]"
                        >
                          <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#8a5a00]" aria-hidden="true" />
                          <bdi>{word.text}</bdi>
                        </span>
                        <span dir="ltr" lang="en" className="font-en mt-1 block text-[10px] font-semibold text-[#2b3049]/45">
                          {word.pos}
                        </span>
                      </div>
                      {word.roleFa && (
                        <span
                          dir="rtl"
                          lang="fa"
                          className="shrink-0 rounded-full border border-[#c99a45]/35 bg-[#e6bf73]/25 px-2.5 py-1 text-[9px] font-black text-[#8a5a00]"
                        >
                          {word.roleFa}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span
                        dir="rtl"
                        lang="fa"
                        className="rounded-full bg-[#22375e] px-2.5 py-1 text-[9px] font-black text-[#f7f1e0]"
                      >
                        {word.posFa}
                      </span>
                    </div>
                    <p dir="rtl" lang="fa" className="mt-2 text-xs leading-6 text-[#2b3049]/70">
                      {word.posNoteFa}
                    </p>
                    {word.posExamples && (
                      <p dir="ltr" lang="en" className="font-en mt-1 text-[10px] font-semibold leading-5 text-[#2b3049]/45">
                        {word.posExamples}
                      </p>
                    )}
                    {(word.role || word.base) && (
                      <div className="mt-2.5 grid gap-2 border-t border-[#2b3049]/10 pt-2.5 text-[10px] text-[#2b3049]/50 sm:grid-cols-2">
                        {word.role && (
                          <div>
                            <span dir="rtl" lang="fa" className="block">
                              نقش دستوری
                            </span>
                            <span dir="ltr" lang="en" className="font-en mt-0.5 block font-semibold text-[#2b3049]/70">
                              {word.role}
                            </span>
                          </div>
                        )}
                        {word.base && (
                          <div>
                            <span dir="rtl" lang="fa" className="block">
                              شکل ساده
                            </span>
                            <span dir="ltr" lang="en" className="font-en mt-0.5 block font-semibold text-[#2b3049]/70">
                              {word.base}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[9px] font-black tracking-wide text-[#8a5a00]">ساختارها</span>
                    <span className="text-[9px] font-bold text-[#2b3049]/40">یکی را انتخاب کن</span>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {example.structures.map((item, index) => (
                      <button
                        key={`${example.id}-${item.en}`}
                        type="button"
                        onClick={() => setStructureIndex(index)}
                        aria-pressed={structureIndex === index}
                        className={cn(
                          'rounded-full border px-2.5 py-1 text-[10px] font-bold transition',
                          structureIndex === index
                            ? 'border-[#22375e] bg-[#22375e] text-[#f7f1e0]'
                            : 'border-[#2b3049]/10 bg-[#fffcef]/75 text-[#2b3049]/65 hover:border-[#c99a45]/40 hover:text-[#2b3049]',
                        )}
                      >
                        {item.fa}
                      </button>
                    ))}
                  </div>

                  <div className="glass-soft mt-2.5 rounded-2xl p-3.5 shadow-[0_18px_40px_-34px_rgba(43,48,73,.55)] sm:min-h-[224px]">
                    <div>
                      <strong dir="rtl" lang="fa" className="block text-sm font-black text-[#2b3049]">
                        {structure.fa}
                      </strong>
                      <span dir="ltr" lang="en" className="font-en mt-0.5 block text-[10px] font-bold text-[#2b3049]/45">
                        {structure.en}
                      </span>
                    </div>
                    {structure.pattern && (
                      <div
                        dir="ltr"
                        lang="en"
                        className="font-en mt-2 block w-fit rounded-lg border border-[#c99a45]/25 bg-[#e6bf73]/20 px-2.5 py-1 text-[11px] font-bold text-[#8a5a00]"
                      >
                        {structure.pattern}
                      </div>
                    )}
                    {structure.evidence && (
                      <div className="mt-2">
                        <span dir="rtl" lang="fa" className="block text-[9px] font-bold text-[#2b3049]/45">
                          در جمله
                        </span>
                        <span dir="ltr" lang="en" className="font-en mt-0.5 block text-[11px] font-bold text-[#2b3049]/75">
                          {structure.evidence}
                        </span>
                      </div>
                    )}
                    <p dir="rtl" lang="fa" className="mt-2 text-xs leading-6 text-[#2b3049]/70">
                      {structure.note}
                    </p>
                    <span
                      dir="rtl"
                      lang="fa"
                      className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-white/60 bg-white/40 px-2.5 py-1 text-[9px] font-black text-[#8a5a00] backdrop-blur-md"
                    >
                      <BookOpen className="h-3 w-3" aria-hidden="true" />
                      درس مرتبط: {structure.lesson}
                    </span>
                  </div>
                </div>
              </div>

              <p className="mt-3 text-center text-[10px] font-medium text-[#2b3049]/45">
                این گزارش، خروجی واقعی موتور تحلیل روی دستگاه است
              </p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
