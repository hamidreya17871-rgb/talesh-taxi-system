import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clapperboard, LogOut, Newspaper, UserCircle, X } from 'lucide-react';
import type { NavItem, PageKey } from '@/lib/fleetConfig';

type Props = {
  items: NavItem[];
  page: PageKey;
  profileName: string;
  open: boolean;
  onNavigate: (page: PageKey) => void;
  onSignOut: () => void;
  onClose: () => void;
};

type PrayerData = { Fajr?: string; Dhuhr?: string; Asr?: string; Maghrib?: string; Isha?: string };

export default function MobileDrawer({ items, page, profileName, open, onNavigate, onSignOut, onClose }: Props) {
  const [prayers, setPrayers] = useState<PrayerData | null>(null);
  const [prayerUnavailable, setPrayerUnavailable] = useState(false);
  const today = useMemo(() => new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  }).format(new Date()), []);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || prayers) return;
    let cancelled = false;
    fetch('https://api.aladhan.com/v1/timingsByCity?city=Talesh&country=Iran&method=7')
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

  const profileItem = items.find(item => item.key === 'profile');
  const entertainmentItem = items.find(item => item.key === 'entertainment');
  const otherItems = items.filter(item => item.key !== 'profile' && item.key !== 'entertainment');
  const isNewsActive = page === 'news';

  function navigate(next: PageKey) {
    onNavigate(next);
    onClose();
  }

  function MenuButton({ item }: { item: NavItem }) {
    const Icon = item.icon;
    const active = page === item.key;
    return (
      <button key={item.key} type="button" aria-current={active ? 'page' : undefined}
        onClick={() => navigate(item.key)}
        className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-right transition ${active ? 'bg-white/15 font-bold text-white' : 'text-brand-100 hover:bg-white/10'}`}>
        <Icon size={18} />
        {item.label}
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-40">
      <button type="button" aria-label="بستن منو" className="absolute inset-0 bg-ink-900/45" onClick={onClose} />
      <aside role="dialog" aria-modal="true" aria-label="منوی اصلی" dir="rtl"
        className="absolute left-0 top-0 flex h-full w-[min(88vw,360px)] flex-col overflow-y-auto bg-brand-800 px-4 py-5 text-brand-50 shadow-2xl animate-pop-in">
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-white/15 pb-4">
          <div className="flex min-w-0 items-center gap-3">
            <img src="/talesh-taxi-logo.webp" alt="نشان سازمان تاکسیرانی تالش" className="h-12 w-12 shrink-0 rounded-xl bg-white object-contain p-1 shadow-sm" />
            <div className="min-w-0">
              <p className="font-bold leading-6 text-white">سازمان تاکسیرانی تالش</p>
              <p className="mt-1 text-xs text-brand-200">منوی اصلی سامانه</p>
            </div>
          </div>
          <button type="button" className="shrink-0 rounded-lg p-2 hover:bg-white/10" onClick={onClose} aria-label="بستن منو"><X size={20} /></button>
        </div>

        {profileItem && (
          <div className="mb-3 rounded-2xl border border-white/20 bg-white/10 p-2">
            <button type="button" onClick={() => navigate('profile')}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-right ${page === 'profile' ? 'bg-white/15 text-white' : 'text-white hover:bg-white/10'}`}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/15"><UserCircle size={23} /></span>
              <span className="min-w-0">
                <span className="block text-xs text-brand-200">پروفایل کاربری</span>
                <span className="mt-1 block truncate font-bold">{profileName || 'مشاهده پروفایل من'}</span>
              </span>
            </button>
          </div>
        )}

        <section className="mb-3 rounded-2xl bg-white/10 p-3">
          <div className="mb-2 flex items-center gap-2 font-bold text-white"><CalendarDays size={17} /> {today}</div>
          <p className="mb-2 text-xs text-brand-200">اوقات شرعی شهر تالش</p>
          {prayers ? (
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                ['اذان صبح', prayers.Fajr], ['ظهر', prayers.Dhuhr], ['عصر', prayers.Asr],
                ['مغرب', prayers.Maghrib], ['عشا', prayers.Isha],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-black/10 px-1 py-2">
                  <span className="block text-[11px] text-brand-200">{label}</span>
                  <span className="mt-1 block text-sm font-bold text-white">{value?.split(' ')[0] || '—'}</span>
                </div>
              ))}
            </div>
          ) : <p className="text-xs leading-6 text-brand-200">{prayerUnavailable ? 'دریافت اوقات شرعی در حال حاضر ممکن نیست.' : 'در حال دریافت اوقات شرعی…'}</p>}
        </section>

        <nav className="flex flex-col gap-1">
          {entertainmentItem && <MenuButton item={entertainmentItem} />}
          {otherItems.map(item => <MenuButton key={item.key} item={item} />)}
          <button type="button" aria-current={isNewsActive ? 'page' : undefined} onClick={() => navigate('news')}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-right transition ${isNewsActive ? 'bg-white/15 font-bold text-white' : 'text-brand-100 hover:bg-white/10'}`}>
            <Newspaper size={18} /> اخبار روز
          </button>
          <div className="my-2 border-t border-white/15" />
          <button type="button" onClick={() => { onClose(); onSignOut(); }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-right text-red-100 transition hover:bg-red-500/20">
            <LogOut size={18} /> خروج از حساب
          </button>
        </nav>
      </aside>
    </div>
  );
}
