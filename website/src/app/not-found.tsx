import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-cream px-4 dark:bg-[#0b1019]">
      <div className="max-w-md text-center">
        <img src="/brand/fox-face.png" alt="" width={72} height={72} className="mx-auto mb-5 rounded-2xl" />
        <h1 className="text-3xl font-black text-ink dark:text-white">این صفحه پیدا نشد</h1>
        <p className="mt-3 leading-8 text-ink/65 dark:text-white/65">
          به نظر می‌رسد این نشانی وجود ندارد. به صفحهٔ اصلی برگرد.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex rounded-2xl bg-olive-800 px-6 py-3 font-bold text-cream transition hover:bg-olive-900"
        >
          بازگشت به خانه
        </Link>
      </div>
    </main>
  );
}
