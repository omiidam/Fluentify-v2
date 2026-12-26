import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function faNum(value: number | string) {
  const numeric = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(numeric)) return String(value);
  return new Intl.NumberFormat('fa-IR').format(numeric);
}

export function formatBytes(bytes?: number | null) {
  if (!bytes || !Number.isFinite(bytes)) return '';
  const mb = bytes / (1024 * 1024);
  return `${new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 1 }).format(mb)} مگابایت`;
}

export function formatDateFa(iso?: string | null) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' }).format(date);
  } catch {
    return '';
  }
}

export function shortHash(value?: string | null) {
  if (!value) return '';
  return value.length > 14 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;
}

/** Remove sentence-ending full stops from website copy. */
export function cleanCopy(value?: string | null) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const joiner = /[\u0600-\u06FF]/.test(text) ? '؛ ' : ' — ';
  return text
    .replace(/\.\s+/g, joiner)
    .replace(/\.+$/, '')
    .trim();
}

export function cleanReply(text: string) {
  return String(text || '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`(.+?)`/g, '$1')
    .trim();
}
