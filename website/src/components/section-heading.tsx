import type { ReactNode } from 'react';
import { HandUnderline } from '@/components/doodle';

export function SectionHeading({
  title,
  description,
  doodle,
}: {
  title: ReactNode;
  description?: string;
  doodle?: 'green' | 'red' | 'gold';
}) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <h2 className="text-3xl font-black leading-[1.35] text-[#fffcef] sm:text-4xl">{title}</h2>
      {doodle && <HandUnderline color={doodle} className="mx-auto mt-2.5 h-2.5 w-24" />}
      {description && (
        <p className="mt-4 text-sm leading-8 text-[#f1f0f3]/60 sm:text-base">{description}</p>
      )}
    </div>
  );
}
