import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Clock3, Newspaper, RefreshCw, Save, Sun } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Provider = 'irna' | 'isna' | 'mehr';
type NewsItem = { title: string; link: string; publishedAt: string | null; description: string };

const PROVIDERS: { id: Provider; label: string }[] = [
  { id: 'irna', label: 'خبرگزاری جمهوری اسلامی (ایرنا)' },
  { id: 'isna', label: 'خبرگزاری دانشجویان ایران (ایسنا)' },
  { id: 'mehr', label: 'خبرگزاری مهر' },
];
const PRAYER_LABELS = [
  ['Fajr', 'اذان صبح'],
  ['Sunrise', 'طلوع آفتاب'],
  ['Dhuhr', 'اذان ظهر'],
  ['Asr', 'اذان عصر'],
  ['Maghrib', 'اذان مغرب'],
  ['Isha', 'اذان عشاء'],
] as const;

const persianDate = (date: Date) => new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  timeZone: 'Asia/Tehran', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
}).format(date);
const persianTime = (date: Date) => new Intl.DateTimeFormat('fa-IR', {
  timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
}).format(date);

export default function DailyInformationPanel({ canManage }: { canManage: boolean }) {
  const [now, setNow] = useState(() => new Date());
  const [provider, setProvider] = useState<Provider>('irna');
  const [selectedProvider, setSelectedProvider] = useState<Provider>('irna');
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState('');
  const [news, setNews] = useState<NewsItem[]>([]);
  const [newsProvider, setNewsProvider] = useState<Provider>('irna');
  const [newsUpdated, setNewsUpdated] = useState<string | null>(null);
  const [newsError, setNewsError] = useState(false);
  const [prayers, setPrayers] = useState<Record<string, string> | null>(null);
  const [prayerError, setPrayerError] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data, error } = await supabase
        .from('daily_information_settings')
        .select('news_provider')
        .eq('id', 'default')
        .maybeSingle();
      if (!active) return;
      if (!error && data && ['irna', 'isna', 'mehr'].includes(data.news_provider)) {
        setProvider(data.news_provider as Provider);
        setSelectedProvider(data.news_provider as Provider);
      }
      setSettingsLoaded(true);
    })();
    return () => { active = false; };
  }, []);

  const newsEndpoint = window.location.hostname === 'localhost' || window.location.protocol === 'capacitor:'
    ? 'https://talesh-taxi-system.pages.dev/api/news'
    : '/api/news';

  const loadNews = useCallback(async (selected: Provider) => {
    try {
      const response = await fetch(`${newsEndpoint}?provider=${selected}`, { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('News feed unavailable');
      const payload = await response.json() as { items?: NewsItem[]; updatedAt?: string };
      if (!Array.isArray(payload.items)) throw new Error('Invalid news response');
      setNews(payload.items);
      setNewsProvider(selected);
      setNewsUpdated(payload.updatedAt ?? new Date().toISOString());
      setNewsError(false);
    } catch {
      setNewsError(true);
    }
  }, [newsEndpoint]);

  useEffect(() => {
    if (!settingsLoaded) return;
    void loadNews(provider);
    const timer = window.setInterval(() => void loadNews(provider), 60_000);
    return () => window.clearInterval(timer);
  }, [settingsLoaded, provider, loadNews]);

  useEffect(() => {
    let active = true;
    const loadPrayerTimes = async () => {
      try {
        const response = await fetch('https://api.aladhan.com/v1/timingsByCity?city=Hashtpar&country=Iran&method=7&school=0');
        if (!response.ok) throw new Error('Prayer times unavailable');
        const payload = await response.json() as { data?: { timings?: Record<string, string> } };
        if (!payload.data?.timings) throw new Error('Invalid prayer times response');
        if (active) {
          setPrayers(payload.data.timings);
          setPrayerError(false);
        }
      } catch {
        if (active) setPrayerError(true);
      }
    };
    void loadPrayerTimes();
    const timer = window.setInterval(() => void loadPrayerTimes(), 6 * 60 * 60 * 1000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  async function saveProvider() {
    setSaving(true);
    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) {
      setSaving(false);
      setSettingsMessage('برای تغییر منبع خبر باید دوباره وارد سامانه شوید.');
      return;
    }
    const { error } = await supabase.from('daily_information_settings').upsert({
      id: 'default',
      news_provider: selectedProvider,
      updated_by: authData.user.id,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'id' });
    setSaving(false);
    if (error) {
      setSettingsMessage('ذخیره منبع خبر انجام نشد؛ دسترسی مدیر سامانه را بررسی کنید.');
    } else {
      setSettingsMessage('منبع خبر برای همه کاربران سامانه ذخیره شد.');
      setProvider(selectedProvider);
    }
  }

  return (
    <section className="mb-5 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.2fr)]">
      <div className="panel flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 font-bold"><CalendarDays size={18} /> اطلاعات روز تالش</h3>
          <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs text-brand-700">به وقت ایران</span>
        </div>
        <p className="text-sm text-ink-600">{persianDate(now)}</p>
        <p className="flex items-center gap-2 text-3xl font-extrabold tabular-nums text-brand-900"><Clock3 size={24} />{persianTime(now)}</p>
        <div className="border-t border-ink-100 pt-3">
          <h4 className="mb-3 flex items-center gap-2 text-sm font-bold"><Sun size={16} /> اوقات شرعی</h4>
          {prayerError && !prayers && <p className="text-xs text-ink-500">دریافت اوقات شرعی در حال حاضر ممکن نیست.</p>}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {PRAYER_LABELS.map(([key, label]) => (
              <div key={key} className="rounded-lg bg-ink-50 p-2">
                <p className="text-xs text-ink-600">{label}</p>
                <p className="mt-1 font-bold tabular-nums">{prayers?.[key] ?? '—'}</p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-ink-500">محاسبه برای شهر هشتپر (تالش)، با روش مؤسسه ژئوفیزیک دانشگاه تهران</p>
        </div>
      </div>

      <div className="panel flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-bold"><Newspaper size={18} /> اخبار روز</h3>
          <div className="flex items-center gap-2 text-xs text-ink-500">
            <span>{newsUpdated ? `آخرین دریافت: ${new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' }).format(new Date(newsUpdated))}` : 'در انتظار دریافت خبر'}</span>
            <button type="button" className="btn-tiny" onClick={() => void loadNews(provider)} aria-label="به‌روزرسانی اخبار"><RefreshCw size={14} /></button>
          </div>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-ink-50 p-2">
            <label htmlFor="daily-news-provider" className="text-xs text-ink-600">خبرگزاری منتخب مدیر سامانه</label>
            <select id="daily-news-provider" className="field-input min-w-[190px] flex-1" value={selectedProvider} onChange={event => setSelectedProvider(event.target.value as Provider)}>
              {PROVIDERS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
            <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => void saveProvider()}><Save size={14} />{saving ? 'در حال ذخیره…' : 'ذخیره منبع'}</button>
            {settingsMessage && <p className="w-full text-xs text-ink-600">{settingsMessage}</p>}
          </div>
        )}
        {newsError && news.length > 0 && <p className="text-xs text-amber-700">اتصال به منبع خبر برقرار نشد؛ آخرین خبرهای دریافت‌شده از {PROVIDERS.find(item => item.id === newsProvider)?.label ?? 'منبع قبلی'} نمایش داده می‌شوند.</p>}
        {newsError && news.length === 0 && <p className="py-5 text-center text-sm text-ink-500">دریافت اخبار موقتاً ممکن نیست؛ دوباره تلاش کنید.</p>}
        {!newsError && news.length === 0 && <p className="py-5 text-center text-sm text-ink-500">در حال دریافت آخرین خبرها…</p>}
        <div className="flex flex-col divide-y divide-ink-100">
          {news.slice(0, 8).map((item, index) => (
            <article key={item.link || `${item.title}-${index}`} className="py-2.5 first:pt-0">
              <a href={item.link} target="_blank" rel="noopener noreferrer" className="font-semibold leading-6 text-brand-800 hover:underline">{item.title}</a>
              {item.description && <p className="mt-1 line-clamp-2 text-xs leading-5 text-ink-600">{item.description}</p>}
              {item.publishedAt && <p className="mt-1 text-[11px] text-ink-500">{item.publishedAt}</p>}
            </article>
          ))}
        </div>
        <p className="text-[11px] text-ink-500">اخبار هر ۶۰ ثانیه از منبع انتخاب‌شده دریافت می‌شود؛ برای متن کامل به وب‌سایت خبرگزاری مراجعه کنید.</p>
      </div>
    </section>
  );
}
