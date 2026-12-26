import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#0b0d12] px-4">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 dot-grid-gold opacity-50" />
        <div className="absolute right-1/2 top-1/2 h-[26rem] w-[26rem] translate-x-1/2 -translate-y-1/2 rounded-full bg-[#e6bf73]/10 blur-3xl" />
      </div>
      <div className="night-card relative max-w-md px-8 py-10 text-center">
        <span className="icon-disc mx-auto flex h-16 w-16">
          <img src="/brand/fox-face.png" alt="" width={42} height={42} className="h-10 w-10 rounded-xl" />
        </span>
        <p dir="ltr" lang="en" className="font-en mt-6 text-xs font-black tracking-[0.2em] text-[#e6bf73]">
          ERROR 404
        </p>
        <h1 className="mt-2 text-3xl font-black text-[#fffcef]">این صفحه پیدا نشد</h1>
        <p className="mt-3 leading-8 text-[#f1f0f3]/55">
          به نظر می‌رسد این نشانی وجود ندارد؛ به صفحهٔ اصلی برگرد و مسیر یادگیری‌ات را ادامه بده
        </p>
        <Link href="/" className="btn-gold mt-7 px-7 py-3.5 text-sm">
          بازگشت به خانه
        </Link>
      </div>
    </main>
  );
}
