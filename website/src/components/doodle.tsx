import type { ReactNode } from 'react';
import { cn } from '@/lib/format';

const underlineColors = {
  gold: '#e6bf73',
  green: '#45a184',
  red: '#df7a6c',
} as const;

export function HandUnderline({
  color = 'gold',
  className,
}: {
  color?: keyof typeof underlineColors;
  className?: string;
}) {
  const stroke = underlineColors[color];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 180 12"
      fill="none"
      preserveAspectRatio="none"
      className={className}
    >
      <path
        d="M3 8.4C28 4 52 3.4 77 6c23 2.4 46 2.5 70-1.2 10-1.6 20-1.7 30-1"
        stroke={stroke}
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M14 10.4c27-2.2 48-2.5 70-1"
        stroke={stroke}
        strokeOpacity=".45"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

const bubbleTones = {
  red: { bubble: 'border-white/80 bg-[#f7d9d2] text-[#943d37]', tail: 'bg-[#f7d9d2]' },
  green: { bubble: 'border-white/80 bg-[#d5e8db] text-[#1d5c4d]', tail: 'bg-[#d5e8db]' },
  gold: { bubble: 'border-white/80 bg-[#f5e3b8] text-[#8a5a00]', tail: 'bg-[#f5e3b8]' },
} as const;

export function SpeechBubble({
  children,
  tone = 'red',
  className,
}: {
  children: ReactNode;
  tone?: keyof typeof bubbleTones;
  className?: string;
}) {
  const pick = bubbleTones[tone];
  return (
    <div
      className={cn(
        'relative inline-flex items-center rounded-[1.4rem] border px-4 py-2 shadow-[0_18px_36px_-24px_rgba(43,48,73,.55)]',
        pick.bubble,
        className,
      )}
    >
      <span
        dir="ltr"
        lang="en"
        className="font-hand relative z-10 block whitespace-nowrap text-2xl font-bold leading-none"
      >
        {children}
      </span>
      <span
        aria-hidden="true"
        className={cn('absolute -bottom-1.5 right-5 h-3.5 w-3.5 rotate-45 rounded-[3px]', pick.tail)}
      />
    </div>
  );
}
