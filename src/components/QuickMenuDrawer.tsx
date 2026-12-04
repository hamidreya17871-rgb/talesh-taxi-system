import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clapperboard, LogOut, MapPinned, Newspaper, Users, UserCircle, X } from 'lucide-react';
import type { PageKey } from '@/lib/fleetConfig';

type Props = {
  page: PageKey;
  profileName: string;
  isDriver: boolean;
  open: boolean;
  onNavigate: (page: PageKey) => void;
  onSignOut: () => void;
  onClose: () => void;
};
type PrayerData = { Fajr?: string; Dhuhr?: string; Asr?: string; Maghrib?: string; Isha?: string };

export default function QuickMenuDrawer({ page, profileName, isDriver, open, onNavigate, onSignOut, onClose }: Props) {
  const [prayers, setPrayers] = useState<PrayerData | null>(null);
  const [prayerUnavailable, setPrayerUnavailable] = useState(false);
  const today = useMemo(() => new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  }).format(new Date()), []);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || prayers) return;
    let cancelled = false;
    fetch('https://api.aladhan.com/v1/timingsByCity?city=Talesh&country=Iran&method=7&school=0')
      .then(response => {
        if (!response.ok) throw new Error('prayer-times-unavailable');
        return response.json();
      })
      .then((result: { data?: { timings?: PrayerData } }) => {
        if (!cancelled && result.data?.timings) setPrayers(result.data.timings);
        else if (!cancelled) setPrayerUnavailable(true);
      })
      .catch(() => { if (!cancelled) setPrayerUnavailable(true); });
    return () => { cancelled = true; };
  }, [open, prayers]);

  if (!open) return null;
  const go = (next: PageKey) => { onNavigate(next); onClose(); };
  const itemClass = (active: boolean) => `flex w-full items-center gap-3 rounded-xl px-3 py-3.5 text-right text-[15px] transition ${active ? 'bg-white/15 font-bold text-white' : 'text-brand-100 hover:bg-white/10'}`;

  return <div className="fixed inset-0 z-[45]">
    <button type="button" aria-label="بستن منوی سریع" className="absolute inset-0 bg-ink-900/55" onClick={onClose}/>
    <aside role="dialog" aria-modal="true" aria-label="منوی سریع" dir="rtl"
      className="absolute right-0 top-0 flex h-full w-[min(88vw,380px)] flex-col overflow-y-auto bg-brand-800 px-4 py-5 text-brand-50 shadow-2xl animate-pop-in">
      <div className="mb-4 flex items-center justify-between gap-3 border-b border-white/15 pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <img src="/talesh-taxi-logo.webp" alt="نشان سازمان تاکسیرانی تالش" className="h-12 w-12 shrink-0 rounded-xl bg-white object-contain p-1 shadow-sm"/>
          <div className="min-w-0">
            <p className="font-bold leading-6 text-white">سازمان تاکسیرانی تالش</p>
            <p className="mt-1 text-xs text-brand-200">منوی دسترسی سریع</p>
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="بستن" className="shrink-0 rounded-lg p-2 hover:bg-white/10"><X size={20}/></button>
      </div>

      <div className="mb-3 rounded-2xl border border-white/20 bg-white/10 p-2">
        <div className="flex items-center gap-3 rounded-xl px-3 py-3 text-white">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/15"><UserCircle size={23}/></span>
          <span className="min-w-0">
            <span className="block text-xs text-brand-200">پروفایل کاربری</span>
            <span className="mt-1 block truncate font-bold">{profileName || 'کاربر سامانه'}</span>
          </span>
        </div>
      </div>

      <section className="mb-3 rounded-2xl bg-white/10 p-3">
        <div className="mb-2 flex items-center gap-2 font-bold text-white"><CalendarDays size={17}/>{today}</div>
        <p className="mb-2 text-xs text-brand-200">اوقات شرعی شهر تالش</p>
        {prayers ? <div className="grid grid-cols-3 gap-2 text-center">
          {[
            ['اذان صبح', prayers.Fajr], ['ظهر', prayers.Dhuhr], ['عصر', prayers.Asr],
            ['مغرب', prayers.Maghrib], ['عشا', prayers.Isha],
          ].map(([label, value]) => <div key={label} className="rounded-lg bg-black/10 px-1 py-2">
            <span className="block text-[11px] text-brand-200">{label}</span>
            <span className="mt-1 block text-sm font-bold text-white">{value?.split(' ')[0] || '—'}</span>
          </div>)}
        </div> : <p className="text-xs leading-6 text-brand-200">{prayerUnavailable ? 'دریافت اوقات شرعی در حال حاضر ممکن نیست.' : 'در حال دریافت اوقات شرعی…'}</p>}
      </section>

      <nav className="flex flex-col gap-1">
        <button type="button" onClick={() => go('profile')} className={itemClass(page === 'profile')}><UserCircle size={19}/>پروفایل</button>
        <button type="button" onClick={() => go('entertainment')} className={itemClass(page === 'entertainment')}><Clapperboard size={19}/>سرگرمی</button>
        {!isDriver && <button type="button" onClick={() => { onClose(); window.location.assign('/?citizens=1'); }} className={itemClass(false)}><Users size={19}/>بخش شهروندان</button>}
        <button type="button" onClick={() => go('lines')} className={itemClass(page === 'lines')}><MapPinned size={19}/>خطوط و ایستگاه‌های تاکسی</button>
        <button type="button" onClick={() => go('news')} className={itemClass(page === 'news')}><Newspaper size={19}/>اخبار روز</button>
        <div className="my-2 border-t border-white/15"/>
        <button type="button" onClick={() => { onClose(); onSignOut(); }}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-3.5 text-right text-red-100 transition hover:bg-red-500/20"><LogOut size={19}/>خروج از حساب</button>
      </nav>
    </aside>
  </div>;
}
