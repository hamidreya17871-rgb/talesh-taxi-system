import { useEffect, useMemo } from 'react';
import { LogOut, UserCircle, Clapperboard, Users, MapPinned, X, Newspaper, CalendarDays } from 'lucide-react';
import type { PageKey } from '@/lib/fleetConfig';

type Props = { page: PageKey; open: boolean; onNavigate: (page: PageKey) => void; onSignOut: () => void; onClose: () => void };

export default function QuickMenuDrawer({ page, open, onNavigate, onSignOut, onClose }: Props) {
  const today = useMemo(() => new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  }).format(new Date()), []);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open, onClose]);
  if (!open) return null;
  const go = (next: PageKey) => { onNavigate(next); onClose(); };
  return <div className="fixed inset-0 z-[45]">
    <button type="button" aria-label="بستن منوی سریع" className="absolute inset-0 bg-ink-900/45" onClick={onClose}/>
    <aside role="dialog" aria-modal="true" aria-label="منوی سریع" dir="rtl" className="absolute right-0 top-0 flex h-full w-[min(86vw,420px)] flex-col overflow-y-auto bg-white px-6 py-5 text-ink-900 shadow-2xl animate-pop-in">
      <div className="mb-4 flex items-center justify-between border-b border-ink-100 pb-4">
        <div><p className="text-lg font-bold">منوی سریع</p><p className="mt-1 text-sm text-ink-500">دسترسی‌های پرکاربرد</p></div>
        <button type="button" onClick={onClose} aria-label="بستن" className="rounded-lg p-2 hover:bg-ink-50"><X size={21}/></button>
      </div>
      <div className="mb-3 flex items-center gap-2 rounded-xl bg-ink-50 px-3 py-3 text-sm text-ink-600">
        <CalendarDays size={18}/><span>{today}</span>
      </div>
      <nav className="flex flex-col gap-1.5">
        <button type="button" onClick={() => go('profile')} className={itemClass(page === 'profile')}><UserCircle size={20}/>پروفایل</button>
        <button type="button" onClick={() => go('entertainment')} className={itemClass(page === 'entertainment')}><Clapperboard size={20}/>سرگرمی</button>
        <button type="button" onClick={() => go('news')} className={itemClass(page === 'news')}><Newspaper size={20}/>اخبار روز</button>
        <button type="button" onClick={() => { onClose(); window.location.assign('/?citizens=1'); }} className={itemClass(false)}><Users size={20}/>بخش شهروندان</button>
        <button type="button" onClick={() => go('lines')} className={itemClass(page === 'lines')}><MapPinned size={20}/>خطوط و ایستگاه‌های تاکسی</button>
        <div className="my-3 border-t border-ink-100"/>
        <button type="button" onClick={() => { onClose(); onSignOut(); }} className="flex items-center gap-3 rounded-xl px-3 py-3 text-right text-red-700 transition hover:bg-red-50"><LogOut size={20}/>خروج از حساب</button>
      </nav>
    </aside>
  </div>;
}
function itemClass(active: boolean) { return `flex items-center gap-3 rounded-xl px-4 py-4 text-right text-[15px] transition ${active ? 'bg-brand-50 font-bold text-brand-800' : 'text-ink-800 hover:bg-ink-50'}`; }
