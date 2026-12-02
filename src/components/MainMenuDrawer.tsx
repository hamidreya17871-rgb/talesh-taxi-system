import { useEffect } from 'react';
import { Menu, X } from 'lucide-react';
import type { NavItem, PageKey } from '@/lib/fleetConfig';

type Props = {
  items: NavItem[];
  page: PageKey;
  open: boolean;
  onNavigate: (page: PageKey) => void;
  onClose: () => void;
};

export default function MainMenuDrawer({ items, page, open, onNavigate, onClose }: Props) {
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  function navigate(next: PageKey) {
    onNavigate(next);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[61]" dir="rtl">
      <button type="button" aria-label="بستن منوی اصلی" className="absolute inset-0 bg-ink-900/55" onClick={onClose} />
      <aside role="dialog" aria-modal="true" aria-label="منوی اصلی" dir="rtl"
        className="absolute right-0 top-0 flex h-full w-[min(88vw,320px)] flex-col overflow-y-auto border-l border-white/10 bg-brand-800 px-4 py-5 text-brand-50 shadow-2xl animate-pop-in">
        <div className="mb-5 flex items-center justify-between gap-3 border-b border-white/15 pb-4">
          <div className="flex items-center gap-3">
            <Menu size={22} />
            <div>
              <p className="font-bold text-white">منوی اصلی سامانه</p>
              <p className="mt-1 text-xs text-brand-200">بخش‌ها و امکانات سازمان</p>
            </div>
          </div>
          <button type="button" className="rounded-lg p-2 hover:bg-white/10" onClick={onClose} aria-label="بستن منوی اصلی"><X size={20} /></button>
        </div>
        <nav className="flex flex-col gap-1" aria-label="بخش‌های اصلی">
          {items.map(({ key, label, icon: Icon }) => {
            const active = page === key;
            return (
              <button key={key} type="button" onClick={() => navigate(key)} aria-current={active ? 'page' : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-right transition ${active ? 'bg-white/15 font-bold text-white' : 'text-brand-100 hover:bg-white/10'}`}>
                <Icon size={18} /> {label}
              </button>
            );
          })}
        </nav>
      </aside>
    </div>
  );
}
