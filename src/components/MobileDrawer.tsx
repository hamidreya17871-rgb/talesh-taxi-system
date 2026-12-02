import { useEffect } from 'react';
import { Clapperboard, LogOut, Newspaper, UserCircle, X } from 'lucide-react';
import type { NavItem, PageKey } from '@/lib/fleetConfig';
import TodayInfoWidget from '@/components/TodayInfoWidget';

type Props = {
  items: NavItem[];
  page: PageKey;
  profileName: string;
  open: boolean;
  onNavigate: (page: PageKey) => void;
  onSignOut: () => void;
  onClose: () => void;
};

export default function MobileDrawer({ items, page, profileName, open, onNavigate, onSignOut, onClose }: Props) {
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const otherItems = items.filter(item => item.key !== 'profile');

  function navigate(next: PageKey) {
    onNavigate(next);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[60]" dir="rtl">
      <button type="button" aria-label="بستن پنل کناری" className="absolute inset-0 bg-ink-900/55" onClick={onClose} />
      <aside role="dialog" aria-modal="true" aria-label="پنل کناری" dir="rtl"
        className="absolute left-0 top-0 flex h-full w-[min(92vw,390px)] flex-col overflow-y-auto border-r border-white/10 bg-brand-800 px-4 py-4 text-brand-50 shadow-2xl animate-pop-in">
        <div className="mb-3 flex items-center justify-between gap-3 border-b border-white/15 pb-3">
          <div className="flex min-w-0 items-center gap-3">
            <img src="/talesh-taxi-logo.webp" alt="نشان سازمان تاکسیرانی تالش" className="h-11 w-11 shrink-0 rounded-xl bg-white object-contain p-1 shadow-sm" />
            <div className="min-w-0">
              <p className="font-bold leading-6 text-white">سازمان تاکسیرانی تالش</p>
              <p className="mt-1 text-xs text-brand-200">پنل دسترسی سریع</p>
            </div>
          </div>
          <button type="button" className="shrink-0 rounded-lg p-2 hover:bg-white/10" onClick={onClose} aria-label="بستن پنل"><X size={20} /></button>
        </div>

        <button type="button" onClick={() => navigate('profile')} aria-current={page === 'profile' ? 'page' : undefined}
          className={`mb-3 flex w-full items-center gap-3 rounded-xl border border-white/15 bg-white/10 px-3 py-3 text-right ${page === 'profile' ? 'font-bold text-white' : 'text-brand-50 hover:bg-white/15'}`}>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/15"><UserCircle size={23} /></span>
          <span className="min-w-0">
            <span className="block text-xs text-brand-200">پروفایل کاربری</span>
            <span className="mt-1 block truncate font-bold">{profileName || 'مشاهده پروفایل من'}</span>
          </span>
        </button>

        <TodayInfoWidget variant="dark" />

        <nav className="mt-3 flex flex-col gap-1">
          <button type="button" onClick={() => navigate('entertainment')} aria-current={page === 'entertainment' ? 'page' : undefined}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-right transition ${page === 'entertainment' ? 'bg-white/15 font-bold text-white' : 'text-brand-100 hover:bg-white/10'}`}>
            <Clapperboard size={18} /> سرگرمی و تلویزیون
          </button>
          {otherItems.map(({ key, label, icon: Icon }) => (
            <button key={key} type="button" onClick={() => navigate(key)} aria-current={page === key ? 'page' : undefined}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-right transition ${page === key ? 'bg-white/15 font-bold text-white' : 'text-brand-100 hover:bg-white/10'}`}>
              <Icon size={18} /> {label}
            </button>
          ))}
          <button type="button" onClick={() => navigate('news')} aria-current={page === 'news' ? 'page' : undefined}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-right transition ${page === 'news' ? 'bg-white/15 font-bold text-white' : 'text-brand-100 hover:bg-white/10'}`}>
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
