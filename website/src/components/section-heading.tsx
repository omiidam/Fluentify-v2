export function SectionHeading({
  eyebrow,
  title,
  description,
  align = 'center',
}: {
  eyebrow: string;
  title: React.ReactNode;
  description?: string;
  align?: 'center' | 'start';
}) {
  return (
    <div className={align === 'center' ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl text-right'}>
      <span className="eyebrow">{eyebrow}</span>
      <h2 className="heading-lg mt-4">{title}</h2>
      {description && <p className="body-muted mt-4">{description}</p>}
    </div>
  );
}
