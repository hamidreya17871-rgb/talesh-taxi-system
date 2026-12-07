import type { RecordValue } from '@/lib/fleetConfig';
import { formatJalaliDate, isoToJalali } from '@/lib/jalali';

export type StatusTone = 'ok' | 'warn' | 'bad';

export function formatNumber(value: RecordValue): string {
  if (value === null || value === '') return '—';
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric.toLocaleString('fa-IR') : String(value);
}

export function formatPersianDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const jalali = isoToJalali(isoDate);
  return jalali ? formatJalaliDate(jalali) : '—';
}

export function formatPersianDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';

  // Derive the Tehran Gregorian calendar date first, then convert it with our
  // own Jalali implementation. Some Android WebViews ignore the Persian
  // calendar locale extension and otherwise display Gregorian years.
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: string) => dateParts.find(item => item.type === type)?.value ?? '01';
  const tehranIsoDate = `${part('year')}-${part('month')}-${part('day')}`;
  const jalali = isoToJalali(tehranIsoDate);
  if (!jalali) return '—';

  const time = new Intl.DateTimeFormat('fa-IR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Tehran',
    numberingSystem: 'arabext',
  }).format(date);
  return `${formatJalaliDate(jalali)}، ساعت ${time}`;
}

export function todayIso(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? '01';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function isPastDate(value: RecordValue): boolean {
  return typeof value === 'string' && value < todayIso();
}

export function daysUntil(value: RecordValue): number | null {
  if (typeof value !== 'string' || !value) return null;
  const target = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(target)) return null;
  const today = Date.parse(`${todayIso()}T00:00:00Z`);
  return Math.round((target - today) / 86_400_000);
}

export function statusTone(status: RecordValue): StatusTone {
  const text = String(status ?? '');
  if (/منقضی|ناقص|غیرفعال|نیازمند|رد شده|اسقاط/.test(text)) return 'bad';
  if (/بررسی|انتظار|باز|ثبت‌شده/.test(text)) return 'warn';
  return 'ok';
}
