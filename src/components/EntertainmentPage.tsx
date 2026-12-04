import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, Newspaper, Radio, Save, Trash2, Tv, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Section = 'tv' | 'newspapers' | 'news';
type TvChannel = { id: string; name: string; url: string; description: string | null; is_active: boolean };
type ChannelDraft = { name: string; url: string; description: string };
const emptyDraft: ChannelDraft = { name: '', url: '', description: '' };

const sections: { id: Section; label: string; icon: typeof Tv }[] = [
  { id: 'tv', label: 'تماشای تلویزیون', icon: Tv },
  { id: 'newspapers', label: 'روزنامه‌ها', icon: Newspaper },
  { id: 'news', label: 'اخبار', icon: Radio },
];

const newspapers = [
  { name: 'ایران', detail: 'روزنامه سراسری ایران', url: 'https://irannewspaper.ir' },
  { name: 'همشهری', detail: 'روزنامه همشهری', url: 'https://www.hamshahrionline.ir' },
  { name: 'اطلاعات', detail: 'روزنامه اطلاعات', url: 'https://www.ettelaat.com' },
  { name: 'کیهان', detail: 'روزنامه کیهان', url: 'https://www.kayhan.ir' },
  { name: 'شرق', detail: 'روزنامه شرق', url: 'https://www.sharghdaily.com' },
  { name: 'اعتماد', detail: 'روزنامه اعتماد', url: 'https://www.etemadonline.com' },
  { name: 'دنیای اقتصاد', detail: 'روزنامه و رسانه اقتصادی', url: 'https://www.donya-e-eqtesad.com' },
  { name: 'جام‌جم', detail: 'روزنامه جام‌جم', url: 'https://jamejamonline.ir' },
  { name: 'مگیران', detail: 'فهرست و مطالب روزنامه‌های کشور', url: 'https://www.magiran.com/newspaperlist' },
];
const newsSources = [
  { name: 'ایرنا', detail: 'خبرگزاری جمهوری اسلامی', url: 'https://www.irna.ir' },
  { name: 'ایسنا', detail: 'خبرگزاری دانشجویان ایران', url: 'https://www.isna.ir' },
  { name: 'مهر', detail: 'خبرگزاری مهر', url: 'https://www.mehrnews.com' },
  { name: 'تسنیم', detail: 'خبرگزاری تسنیم', url: 'https://www.tasnimnews.com/fa' },
  { name: 'فارس', detail: 'خبرگزاری فارس', url: 'https://www.farsnews.ir' },
  { name: 'باشگاه خبرنگاران جوان', detail: 'اخبار و گزارش‌ها', url: 'https://www.yjc.ir' },
  { name: 'خبرآنلاین', detail: 'پایگاه خبری خبرآنلاین', url: 'https://www.khabaronline.ir' },
  { name: 'تابناک', detail: 'پایگاه خبری تابناک', url: 'https://www.tabnak.ir' },
];

function validHttpsUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export default function EntertainmentPage({ canManage = false }: { canManage?: boolean }) {
  const [active, setActive] = useState<Section>('tv');
  const [channels, setChannels] = useState<TvChannel[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [loadingChannels, setLoadingChannels] = useState(true);
  const [channelError, setChannelError] = useState('');
  const [draft, setDraft] = useState<ChannelDraft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadChannels = useCallback(async () => {
    setLoadingChannels(true);
    const { data, error } = await supabase.from('tv_channels')
      .select('id,name,url,description,is_active')
      .eq('is_active', true).order('created_at', { ascending: true });
    if (error) setChannelError('فهرست شبکه‌ها دریافت نشد. پس از نصب به‌روزرسانی پایگاه داده دوباره تلاش کنید.');
    else {
      const rows = (data ?? []) as TvChannel[];
      setChannels(rows);
      setSelectedId(current => rows.some(row => row.id === current) ? current : rows[0]?.id ?? '');
      setChannelError('');
    }
    setLoadingChannels(false);
  }, []);

  useEffect(() => { void loadChannels(); }, [loadChannels]);

  const selected = channels.find(channel => channel.id === selectedId) ?? null;

  async function saveChannel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = validHttpsUrl(draft.url);
    if (!draft.name.trim() || !url) {
      setChannelError('نام شبکه و نشانی معتبر با https را وارد کنید.');
      return;
    }
    setSaving(true);
    setChannelError('');
    const payload = { name: draft.name.trim(), url, description: draft.description.trim() || null, is_active: true };
    const result = editingId
      ? await supabase.from('tv_channels').update(payload).eq('id', editingId)
      : await supabase.from('tv_channels').insert(payload);
    setSaving(false);
    if (result.error) {
      setChannelError('ذخیره شبکه انجام نشد. دسترسی مدیر سامانه و اتصال پایگاه داده را بررسی کنید.');
      return;
    }
    setDraft(emptyDraft);
    setEditingId(null);
    await loadChannels();
  }

  function startEdit(channel: TvChannel) {
    setEditingId(channel.id);
    setDraft({ name: channel.name, url: channel.url, description: channel.description ?? '' });
  }

  async function deleteChannel(channel: TvChannel) {
    if (!window.confirm('این شبکه از فهرست حذف شود؟')) return;
    const { error } = await supabase.from('tv_channels').delete().eq('id', channel.id);
    if (error) setChannelError('حذف شبکه انجام نشد.');
    else await loadChannels();
  }

  return (
    <section dir="rtl" className="flex flex-col gap-5">
      <header className="rounded-2xl border border-brand-100 bg-gradient-to-l from-brand-800 to-brand-600 p-5 text-white shadow-sm">
        <p className="mb-2 text-sm text-brand-100">بخش عمومی سامانه</p>
        <h2 className="text-2xl font-extrabold">سرگرمی</h2>
        <p className="mt-2 text-sm leading-7 text-brand-100">تماشای شبکه‌های تلویزیونی، مطالعه روزنامه‌ها و دنبال‌کردن تازه‌ترین خبرها در یک بخش.</p>
      </header>

      <nav className="flex flex-wrap gap-2 rounded-xl border border-ink-200 bg-white p-2" aria-label="بخش‌های سرگرمی">
        {sections.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => setActive(id)} aria-pressed={active === id}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-3 text-sm transition ${active === id ? 'bg-brand-700 font-bold text-white' : 'text-ink-700 hover:bg-brand-50'}`}>
            <Icon size={18} />{label}
          </button>
        ))}
      </nav>

      {active === 'tv' && (
        <section className="panel flex flex-col gap-4">
          <div>
            <h3 className="flex items-center gap-2 font-bold"><Tv size={20} /> پخش زنده شبکه‌های تلویزیونی</h3>
            <p className="mt-1 text-sm leading-7 text-ink-600">شبکه را انتخاب کنید؛ اگر وب‌سایت اجازه پخش داخل سامانه را بدهد، در همین صفحه نمایش داده می‌شود.</p>
          </div>
          {loadingChannels ? <p className="text-sm text-ink-600">در حال دریافت فهرست شبکه‌ها…</p> : channels.length === 0 ? <p className="rounded-xl bg-ink-50 p-4 text-sm text-ink-600">هنوز شبکه‌ای توسط مدیر سامانه ثبت نشده است.</p> : (
            <>
              <div className="flex flex-wrap gap-2">
                {channels.map(channel => <button key={channel.id} type="button" onClick={() => setSelectedId(channel.id)}
                  className={`rounded-lg border px-4 py-2 text-sm ${selectedId === channel.id ? 'border-brand-700 bg-brand-700 font-bold text-white' : 'border-ink-200 bg-white'}`}>{channel.name}</button>)}
              </div>
              {selected && <>
                <div className="overflow-hidden rounded-xl border border-ink-200 bg-black">
                  <iframe key={selected.id} src={selected.url} title={selected.name} className="h-[min(62vw,560px)] min-h-[260px] w-full border-0"
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><p className="font-bold">{selected.name}</p>{selected.description && <p className="mt-1 text-xs text-ink-600">{selected.description}</p>}</div>
                  <a className="btn btn-secondary" href={selected.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16}/>اگر پخش نشد، باز کردن جداگانه</a>
                </div>
              </>}
            </>
          )}
          {channelError && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{channelError}</p>}
          <p className="text-xs leading-6 text-ink-500">برخی وب‌سایت‌ها به دلیل تنظیمات امنیتی اجازه نمایش در قاب داخلی را نمی‌دهند. در این حالت از گزینه «باز کردن جداگانه» استفاده کنید.</p>
          {canManage && (
            <div className="mt-2 border-t border-ink-200 pt-4">
              <div className="mb-3 flex items-center justify-between gap-2"><h4 className="font-bold">مدیریت شبکه‌های تلویزیونی</h4>{editingId && <button type="button" className="btn btn-secondary" onClick={() => { setEditingId(null); setDraft(emptyDraft); }}><X size={15}/>انصراف از ویرایش</button>}</div>
              <form onSubmit={saveChannel} className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-sm">نام شبکه<input className="field-input" value={draft.name} onChange={event => setDraft(value => ({ ...value, name: event.target.value }))} required maxLength={100}/></label>
                <label className="flex flex-col gap-1 text-sm">نشانی وب‌سایت (https)<input className="field-input" type="url" value={draft.url} onChange={event => setDraft(value => ({ ...value, url: event.target.value }))} placeholder="https://example.com" required/></label>
                <label className="flex flex-col gap-1 text-sm sm:col-span-2">توضیحات کوتاه<input className="field-input" value={draft.description} onChange={event => setDraft(value => ({ ...value, description: event.target.value }))} maxLength={300}/></label>
                <button type="submit" className="btn justify-center sm:col-span-2" disabled={saving}><Save size={16}/>{saving ? 'در حال ذخیره…' : editingId ? 'ذخیره تغییرات شبکه' : 'افزودن شبکه'}</button>
              </form>
              <div className="mt-3 flex flex-col gap-2">
                {channels.map(channel => <div key={channel.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink-100 p-3">
                  <span className="min-w-0"><span className="block font-semibold">{channel.name}</span><span className="block truncate text-xs text-ink-500">{channel.url}</span></span>
                  <span className="flex gap-2"><button type="button" className="btn btn-secondary" onClick={() => startEdit(channel)}>ویرایش</button><button type="button" className="btn btn-secondary" onClick={() => void deleteChannel(channel)}><Trash2 size={14}/>حذف</button></span>
                </div>)}
              </div>
            </div>
          )}
        </section>
      )}

      {active === 'newspapers' && <section className="flex flex-col gap-3"><div><h3 className="font-bold">روزنامه‌ها</h3><p className="mt-1 text-sm text-ink-600">برای مطالعه نسخه آنلاین و مطالب هر روزنامه، آن را انتخاب کنید.</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{newspapers.map(item => <a key={item.name} href={item.url} target="_blank" rel="noopener noreferrer" className="panel flex items-center justify-between gap-3 transition hover:-translate-y-0.5 hover:border-brand-300"><span className="min-w-0"><span className="block font-bold">{item.name}</span><span className="mt-1 block text-xs text-ink-600">{item.detail}</span></span><ExternalLink size={17} className="shrink-0 text-brand-700"/></a>)}</div></section>}
      {active === 'news' && <section className="flex flex-col gap-3"><div><h3 className="font-bold">خبرگزاری‌ها و اخبار روز</h3><p className="mt-1 text-sm text-ink-600">با انتخاب هر منبع، تازه‌ترین خبرهای منتشرشده در وب‌سایت آن رسانه باز می‌شود.</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{newsSources.map(item => <a key={item.name} href={item.url} target="_blank" rel="noopener noreferrer" className="panel flex items-center justify-between gap-3 transition hover:-translate-y-0.5 hover:border-brand-300"><span className="min-w-0"><span className="block font-bold">{item.name}</span><span className="mt-1 block text-xs text-ink-600">{item.detail}</span></span><ExternalLink size={17} className="shrink-0 text-brand-700"/></a>)}</div></section>}
    </section>
  );
}
