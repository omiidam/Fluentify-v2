export function SectionHeading({
  eyebrow,
  title,
  description,
  align = 'center',
  tone = 'dark',
}: {
  eyebrow: string;
  title: React.ReactNode;
  description?: string;
  align?: 'center' | 'start';
  tone?: 'dark' | 'light';
}) {
  const light = tone === 'light';
  return (
    <div className={align === 'center' ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl text-right'}>
      <span className={light ? 'eyebrow-light' : 'eyebrow'}>{eyebrow}</span>
      <h2 className={`mt-4 text-3xl font-black leading-[1.35] sm:text-4xl ${light ? 'text-[#2b3049]' : 'text-[#fffcef]'}`}>
        {title}
      </h2>
      {description && (
        <p className={`mt-4 text-sm leading-8 sm:text-base ${light ? 'text-[#2b3049]/65' : 'text-[#f1f0f3]/60'}`}>
          {description}
        </p>
      )}
    </div>
  );
}
