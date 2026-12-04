import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, Clock3, ExternalLink, Newspaper, Plus, RefreshCw, Save, Sun, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Provider = 'irna' | 'isna' | 'mehr';
type Platform = 'rss' | 'eitaa' | 'soroush' | 'website';
type FeedKey = string;
type NewsItem = { title: string; link: string; publishedAt: string | null; description: string };
type NewsSource = {
  id: string;
  name: string;
  platform: Platform;
  feed_url: string | null;
  channel_url: string | null;
  is_enabled: boolean;
};
type SourceDraft = { name: string; platform: Platform; feed_url: string; channel_url: string };

const PROVIDERS: { id: Provider; label: string }[] = [
  { id: 'irna', label: 'خبرگزاری جمهوری اسلامی (ایرنا)' },
  { id: 'isna', label: 'خبرگزاری دانشجویان ایران (ایسنا)' },
  { id: 'mehr', label: 'خبرگزاری مهر' },
];
const PRAYER_LABELS = [
  ['Fajr', 'اذان صبح'], ['Sunrise', 'طلوع آفتاب'], ['Dhuhr', 'اذان ظهر'],
  ['Asr', 'اذان عصر'], ['Maghrib', 'اذان مغرب'], ['Isha', 'اذان عشاء'],
] as const;
const emptySource: SourceDraft = { name: '', platform: 'rss', feed_url: '', channel_url: '' };

const persianDate = (date: Date) => new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  timeZone: 'Asia/Tehran', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
}).format(date);
const persianTime = (date: Date) => new Intl.DateTimeFormat('fa-IR', {
  timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
}).format(date);

function safeHttpsUrl(value: string) {
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return null;
    if (!host.includes('.') || host === 'localhost' || host.endsWith('.localhost') ||
      host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.test') ||
      host.endsWith('.invalid') || host.endsWith('.example') ||
      /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':') || /^\d+$/.test(host)) return null;
    return url.href;
  } catch { return null; }
}

function eitaaChannelName(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || !['eitaa.com', 'www.eitaa.com'].includes(url.hostname.toLowerCase())) return null;
    const channel = url.pathname.split('/').filter(Boolean)[0]?.replace(/^@/, '') ?? '';
    return /^[A-Za-z0-9_]{3,64}$/.test(channel) ? channel : null;
  } catch { return null; }
}

export default function DailyInformationPanel({ canManage }: { canManage: boolean }) {
  const [now, setNow] = useState(() => new Date());
  const [provider, setProvider] = useState<FeedKey>('irna');
  const [selectedProvider, setSelectedProvider] = useState<FeedKey>('irna');
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [addingSource, setAddingSource] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState('');
  const [sourceMessage, setSourceMessage] = useState('');
  const [sources, setSources] = useState<NewsSource[]>([]);
  const [sourceDraft, setSourceDraft] = useState<SourceDraft>(emptySource);
  const [showSourceForm, setShowSourceForm] = useState(false);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [newsProvider, setNewsProvider] = useState('ایرنا');
  const [newsUpdated, setNewsUpdated] = useState<string | null>(null);
  const [newsError, setNewsError] = useState(false);
  const [newsErrorText, setNewsErrorText] = useState('');
  const [prayers, setPrayers] = useState<Record<string, string> | null>(null);
  const [prayerError, setPrayerError] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [settingsResult, sourcesResult] = await Promise.all([
        supabase.from('daily_information_settings').select('news_provider,news_source_id').eq('id', 'default').maybeSingle(),
        supabase.from('daily_information_sources').select('id,name,platform,feed_url,channel_url,is_enabled').eq('is_enabled', true).order('created_at', { ascending: false }),
      ]);
      if (!active) return;
      if (!sourcesResult.error) setSources((sourcesResult.data ?? []) as NewsSource[]);
      else setSourceMessage('مدیریت کانال‌ها پس از نصب به‌روزرسانی ساختار پایگاه داده فعال می‌شود.');
      const savedProvider = settingsResult.data?.news_provider;
      const savedSourceId = settingsResult.data?.news_source_id;
      const initial: FeedKey = typeof savedSourceId === 'string'
        ? 'source:' + savedSourceId
        : (['irna', 'isna', 'mehr'].includes(savedProvider) ? savedProvider : 'irna');
      setProvider(initial);
      setSelectedProvider(initial);
      if (settingsResult.error) setSettingsMessage('تنظیمات منابع خبر هنوز در پایگاه داده نسخه اصلی نصب نشده است؛ خبر پیش‌فرض همچنان قابل دریافت است.');
      setSettingsLoaded(true);
    })();
    return () => { active = false; };
  }, []);

  // Route news through the app's same-origin Pages Function first.
  // This avoids requiring browsers in restricted networks to reach Supabase directly.
  const legacyNewsEndpoint = window.location.hostname === 'localhost' || window.location.protocol === 'capacitor:'
    ? 'https://talesh-taxi-system.pages.dev/api/news'
    : '/api/news';
  const newsEndpoint = new URL(legacyNewsEndpoint, window.location.href).href;

  const loadNews = useCallback(async (selected: FeedKey) => {
    try {
      let requestUrl = newsEndpoint;
      let label = '';
      if (String(selected).startsWith('source:')) {
        const source = sources.find(item => item.id === String(selected).slice(7) && item.is_enabled);
        if (!source) throw new Error('منبع انتخاب‌شده حذف شده یا غیرفعال است.');
        label = source.name;
        const params = new URLSearchParams({ sourceId: source.id });
        requestUrl += '?' + params.toString();
      } else {
        const selectedBuiltin = PROVIDERS.find(item => item.id === selected);
        if (!selectedBuiltin) throw new Error('منبع خبری انتخاب‌شده معتبر نیست.');
        label = selectedBuiltin.label;
        requestUrl += '?provider=' + encodeURIComponent(selected);
      }
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (sessionError || !accessToken) throw new Error('برای دریافت خبر باید دوباره وارد سامانه شوید.');
      const legacyUrl = new URL(legacyNewsEndpoint, window.location.href);
      legacyUrl.search = new URL(requestUrl).search;
      const requestPath = '/api/news' + legacyUrl.search;
      const endpoints = [...new Set([
        legacyUrl.href,
        'https://talesh-taxi-system.pages.dev' + requestPath,
      ])];
      let response: Response | null = null;
      let networkError: unknown = null;
      for (const endpoint of endpoints) {
        try {
          response = await fetch(endpoint, { headers: { Accept: 'application/json', Authorization: 'Bearer ' + accessToken }, cache: 'no-store' });
          if (response.ok) break;
          const errorPayload = await response.json().catch(() => ({})) as { error?: string };
          if (response.status < 500 && response.status !== 404) throw new Error(errorPayload.error || `سرویس خبر پاسخ ${response.status} داد.`);
          networkError = new Error(errorPayload.error || `سرویس خبر موقتاً در دسترس نیست (${response.status}).`);
          response = null;
        } catch (requestError) {
          if (requestError instanceof Error && !/Failed to fetch|NetworkError|Load failed/i.test(requestError.message)) throw requestError;
          networkError = requestError;
          response = null;
        }
      }
      if (!response) throw new Error(networkError instanceof Error ? networkError.message : 'اتصال به سرویس اخبار برقرار نشد.');
      const payload = await response.json() as { items?: NewsItem[]; updatedAt?: string; providerLabel?: string; error?: string };
      if (!Array.isArray(payload.items)) throw new Error(payload.error || 'پاسخ منبع خبر معتبر نیست.');
      setNews(payload.items);
      setNewsProvider(payload.providerLabel || label);
      setNewsUpdated(payload.updatedAt ?? new Date().toISOString());
      setNewsError(false);
      setNewsErrorText('');
    } catch (error) {
      setNewsError(true);
      const message = error instanceof Error ? error.message : '';
      setNewsErrorText(/Failed to fetch|NetworkError|Load failed/i.test(message)
        ? 'اتصال به سرویس اخبار برقرار نشد؛ اینترنت یا دسترسی مرورگر به سرویس اخبار را بررسی کنید.'
        : message || 'دریافت خبر موقتاً ممکن نیست.');
    }
  }, [newsEndpoint, legacyNewsEndpoint, sources]);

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
        if (active) { setPrayers(payload.data.timings); setPrayerError(false); }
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
    setSettingsMessage('');
    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) {
      setSaving(false);
      setSettingsMessage('برای تغییر منبع خبر باید دوباره وارد سامانه شوید.');
      return;
    }
    const customId = String(selectedProvider).startsWith('source:') ? String(selectedProvider).slice(7) : null;
    const builtin = PROVIDERS.some(item => item.id === selectedProvider) ? selectedProvider : 'irna';
    const { error } = await supabase.from('daily_information_settings').upsert({
      id: 'default',
      news_provider: builtin,
      news_source_id: customId,
      updated_by: authData.user.id,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'id' });
    setSaving(false);
    if (error) {
      setSettingsMessage(`ذخیره منبع انجام نشد [${error.code || 'بدون کد'}]: ${error.message}`);
    } else {
      setSettingsMessage('منبع خبر منتخب برای همه کاربران سامانه ذخیره شد.');
      setProvider(selectedProvider);
    }
  }

  async function addSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || addingSource) return;
    const name = sourceDraft.name.trim();
    if (!name) { setSourceMessage('نام کانال را وارد کنید.'); return; }
    const channelUrl = sourceDraft.channel_url.trim();
    const feedUrl = sourceDraft.feed_url.trim();
    if (sourceDraft.platform === 'eitaa' && !eitaaChannelName(channelUrl)) {
      setSourceMessage('برای ایتا، نشانی عمومی کانال مانند https://eitaa.com/channel را وارد کنید.');
      return;
    }
    if (sourceDraft.platform === 'website' && !safeHttpsUrl(channelUrl)) {
      setSourceMessage('نشانی وب‌سایت باید یک آدرس عمومی معتبر با https:// باشد.');
      return;
    }
    if (sourceDraft.platform === 'website' && feedUrl && !safeHttpsUrl(feedUrl)) {
      setSourceMessage('اگر فید RSS وارد می‌کنید، نشانی آن باید با https:// شروع شود.');
      return;
    }
    if (!['eitaa', 'website'].includes(sourceDraft.platform) && !safeHttpsUrl(feedUrl)) {
      setSourceMessage('نشانی فید RSS/Atom باید با https:// شروع شود.');
      return;
    }
    if (sourceDraft.platform === 'soroush' && channelUrl && !safeHttpsUrl(channelUrl)) {
      setSourceMessage('نشانی کانال سروش‌پلاس معتبر نیست.');
      return;
    }
    setAddingSource(true);
    setSourceMessage('');
    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) {
      setAddingSource(false);
      setSourceMessage('نشست کاربری معتبر نیست؛ دوباره وارد شوید.');
      return;
    }
    const { data, error } = await supabase.from('daily_information_sources').insert({
      name,
      platform: sourceDraft.platform,
      feed_url: sourceDraft.platform === 'eitaa' || !feedUrl ? null : safeHttpsUrl(feedUrl),
      channel_url: ['eitaa', 'website'].includes(sourceDraft.platform) ? safeHttpsUrl(channelUrl) : (channelUrl ? safeHttpsUrl(channelUrl) : null),
      created_by: authData.user.id,
      is_enabled: true,
    }).select('id,name,platform,feed_url,channel_url,is_enabled').single();
    setAddingSource(false);
    if (error || !data) {
      setSourceMessage(`ثبت کانال انجام نشد [${error?.code || 'بدون کد'}]: ${error?.message || 'پاسخ ثبت دریافت نشد'}`);
      return;
    }
    const next = data as NewsSource;
    setSources(current => [next, ...current]);
    setSourceDraft(emptySource);
    setShowSourceForm(false);
    setSelectedProvider('source:' + next.id);
    setSourceMessage('کانال اضافه شد. برای نمایش آن، «ذخیره منبع» را بزنید.');
  }

  async function deleteSource(source: NewsSource) {
    if (!canManage || !window.confirm('این منبع خبری حذف شود؟')) return;
    const { error } = await supabase.from('daily_information_sources').delete().eq('id', source.id);
    if (error) {
      setSourceMessage('حذف از منابع ذخیره‌شده انجام نشد؛ فقط مدیر سامانه مجاز به حذف منبع است.');
      return;
    }
    setSources(current => current.filter(item => item.id !== source.id));
    if (selectedProvider === 'source:' + source.id) setSelectedProvider('irna');
    if (provider === 'source:' + source.id) {
      setProvider('irna');
      setSelectedProvider('irna');
    }
    setSourceMessage('منبع از فهرست منابع ذخیره‌شده حذف شد.');
  }

  const selectedSource = String(selectedProvider).startsWith('source:')
    ? sources.find(item => item.id === String(selectedProvider).slice(7))
    : null;

  // Use the same direct-link navigation pattern as the working TV channel section.
  // If the RSS proxy is unreachable, users can still open the selected publisher directly.
  const selectedNewsUrl = selectedSource
    ? (selectedSource.channel_url || selectedSource.feed_url)
    : selectedProvider === 'isna'
      ? 'https://www.isna.ir'
      : selectedProvider === 'mehr'
        ? 'https://www.mehrnews.com'
        : 'https://www.irna.ir';
  const selectedNewsLabel = selectedSource?.name
    ?? PROVIDERS.find(item => item.id === selectedProvider)?.label
    ?? 'منبع خبری';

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
            <span>{newsUpdated ? 'آخرین دریافت: ' + new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' }).format(new Date(newsUpdated)) : 'در انتظار دریافت خبر'}</span>
            <button type="button" className="btn-tiny" onClick={() => void loadNews(provider)} aria-label="به‌روزرسانی اخبار"><RefreshCw size={14} /></button>
          </div>
        </div>
        {canManage && (
          <div className="flex flex-col gap-2 rounded-lg bg-ink-50 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="daily-news-provider" className="text-xs text-ink-600">منبع خبری فعال برای همه کاربران</label>
              <select id="daily-news-provider" className="field-input min-w-[190px] flex-1" value={selectedProvider} onChange={event => setSelectedProvider(event.target.value)}>
                <optgroup label="خبرگزاری‌های آماده">
                  {PROVIDERS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                </optgroup>
                {sources.length > 0 && <optgroup label="کانال‌ها و منابع افزوده‌شده">
                  {sources.map(item => <option key={item.id} value={'source:' + item.id}>{item.name} · {item.platform === 'eitaa' ? 'ایتا' : item.platform === 'soroush' ? 'سروش‌پلاس (RSS)' : item.platform === 'website' ? 'وب‌سایت' : 'RSS/Atom'}</option>)}
                </optgroup>}
              </select>
              <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => void saveProvider()}><Save size={14} />{saving ? 'در حال ذخیره…' : 'ذخیره منبع'}</button>
              <button type="button" className="btn btn-secondary" onClick={() => setShowSourceForm(value => !value)}><Plus size={14} /> افزودن سایت / منبع</button>
            </div>
            {settingsMessage && <p className="w-full text-xs text-amber-800">{settingsMessage}</p>}
            {sourceMessage && <p className="w-full text-xs text-ink-600">{sourceMessage}</p>}
            {showSourceForm && (
              <form onSubmit={event => void addSource(event)} className="grid gap-2 rounded-lg border border-ink-200 bg-white p-3 sm:grid-cols-2">
                <label className="field-wrap"><span>نام سایت / منبع</span><input className="field-input" value={sourceDraft.name} onChange={event => setSourceDraft(current => ({ ...current, name: event.target.value }))} placeholder="مثلاً اخبار تالش" required /></label>
                <label className="field-wrap"><span>نوع منبع</span><select className="field-input" value={sourceDraft.platform} onChange={event => setSourceDraft(current => ({ ...current, platform: event.target.value as Platform }))}><option value="website">وب‌سایت (لینک مستقیم)</option><option value="rss">فید RSS / Atom</option><option value="eitaa">کانال عمومی ایتا</option><option value="soroush">سروش‌پلاس (فقط RSS/Atom)</option></select></label>
                {sourceDraft.platform === 'eitaa' ? (
                  <label className="field-wrap sm:col-span-2"><span>نشانی کانال عمومی ایتا</span><input className="field-input" dir="ltr" type="url" value={sourceDraft.channel_url} onChange={event => setSourceDraft(current => ({ ...current, channel_url: event.target.value }))} placeholder="https://eitaa.com/channel" required /></label>
                ) : sourceDraft.platform === 'website' ? (
                  <>
                    <label className="field-wrap sm:col-span-2"><span>نشانی اصلی وب‌سایت</span><input className="field-input" dir="ltr" type="url" value={sourceDraft.channel_url} onChange={event => setSourceDraft(current => ({ ...current, channel_url: event.target.value }))} placeholder="https://example.com" required /></label>
                    <label className="field-wrap sm:col-span-2"><span>نشانی RSS / Atom (اختیاری؛ برای نمایش خبر داخل سامانه)</span><input className="field-input" dir="ltr" type="url" value={sourceDraft.feed_url} onChange={event => setSourceDraft(current => ({ ...current, feed_url: event.target.value }))} placeholder="https://example.com/rss.xml" /></label>
                  </>
                ) : (
                  <>
                    <label className="field-wrap sm:col-span-2"><span>نشانی RSS / Atom</span><input className="field-input" dir="ltr" type="url" value={sourceDraft.feed_url} onChange={event => setSourceDraft(current => ({ ...current, feed_url: event.target.value }))} placeholder="https://example.com/rss.xml" required /></label>
                    {sourceDraft.platform === 'soroush' && <label className="field-wrap sm:col-span-2"><span>نشانی صفحه کانال (اختیاری)</span><input className="field-input" dir="ltr" type="url" value={sourceDraft.channel_url} onChange={event => setSourceDraft(current => ({ ...current, channel_url: event.target.value }))} placeholder="https://splus.ir/channel" /></label>}
                  </>
                )}
                <p className="text-xs leading-5 text-ink-500 sm:col-span-2">وب‌سایت بدون RSS/Atom در فهرست منابع ذخیره می‌شود و با گزینه «باز کردن مستقیم» قابل مشاهده است؛ با افزودن RSS، خبرها در صورت پشتیبانی فید داخل سامانه نمایش داده می‌شوند. ایتا از صفحه عمومی کانال خوانده می‌شود و سروش‌پلاس فقط با فید RSS/Atom قابل دریافت است.</p>
                <div className="flex flex-wrap gap-2 sm:col-span-2"><button type="submit" className="btn" disabled={addingSource}>{addingSource ? 'در حال ثبت…' : 'ثبت کانال'}</button><button type="button" className="btn btn-secondary" onClick={() => setShowSourceForm(false)}>انصراف</button></div>
              </form>
            )}
            {sources.length > 0 && <div className="flex flex-wrap gap-2">
              {sources.map(source => <span key={source.id} className="inline-flex items-center gap-1 rounded-full border border-ink-200 bg-white px-2 py-1 text-xs">
                {source.name}
                {source.channel_url && <a href={source.channel_url} target="_blank" rel="noopener noreferrer" aria-label="باز کردن سایت / کانال"><ExternalLink size={12} /></a>}
                <button type="button" className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-rose-700 hover:bg-rose-50" onClick={() => void deleteSource(source)} aria-label={'حذف ' + source.name} title="حذف از منابع ذخیره‌شده"><Trash2 size={12} />حذف</button>
              </span>)}
            </div>}
            {selectedSource && <p className="text-xs text-ink-600">منبع انتخاب‌شده: {selectedSource.name}</p>}
          </div>
        )}
        {newsError && news.length > 0 && <p className="text-xs text-amber-700">دریافت جدید انجام نشد؛ آخرین خبرهای قبلی همچنان نمایش داده می‌شوند. {newsErrorText}</p>}
        {newsError && news.length === 0 && <p className="py-5 text-center text-sm text-amber-700">دریافت اخبار ممکن نشد. {newsErrorText}</p>}
        {newsError && selectedNewsUrl && <a href={selectedNewsUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary w-full justify-center"><ExternalLink size={15} /> باز کردن مستقیم {selectedNewsLabel} (مانند شبکه‌های تلویزیونی)</a>}
        {!newsError && news.length === 0 && <p className="py-5 text-center text-sm text-ink-500">در حال دریافت آخرین خبرها…</p>}
        <div className="flex flex-col divide-y divide-ink-100">
          {news.slice(0, 8).map((item, index) => (
            <article key={item.link || item.title + '-' + index} className="py-2.5 first:pt-0">
              <a href={item.link} target="_blank" rel="noopener noreferrer" className="font-semibold leading-6 text-brand-800 hover:underline">{item.title}</a>
              {item.description && <p className="mt-1 line-clamp-2 text-xs leading-5 text-ink-600">{item.description}</p>}
              {item.publishedAt && <p className="mt-1 text-[11px] text-ink-500">{new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'short', timeStyle: 'short' }).format(new Date(item.publishedAt))}</p>}
            </article>
          ))}
        </div>
        <p className="text-[11px] text-ink-500">منبع فعلی: {newsProvider} · به‌روزرسانی خودکار هر ۶۰ ثانیه</p>
      </div>
    </section>
  );
}
