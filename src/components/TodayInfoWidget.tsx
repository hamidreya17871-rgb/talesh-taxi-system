import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Clock3, ExternalLink, Newspaper, RefreshCw } from 'lucide-react';

type PrayerTimes = { Fajr?: string; Sunrise?: string; Dhuhr?: string; Asr?: string; Maghrib?: string; Isha?: string };
type Article = { title: string; link: string; description?: string; pubDate?: string; author?: string };
type Props = { variant?: 'light' | 'dark' };

const SOURCE_KEY = 'talesh-dashboard-news-source-v1';
const SOURCES = [
  { id: 'irna', label: 'خبرگزاری جمهوری اسلامی (ایرنا)', domain: 'irna.ir' },
  { id: 'isna', label: 'خبرگزاری دانشجویان ایران (ایسنا)', domain: 'isna.ir' },
  { id: 'mehr', label: 'خبرگزاری مهر', domain: 'mehrnews.com' },
  { id: 'talesh', label: 'اخبار گیلان و تالش', domain: 'news.google.com' },
];

function getSavedSource() {
  try {
    const saved = window.localStorage.getItem(SOURCE_KEY);
    return SOURCES.some(source => source.id === saved) ? saved! : 'irna';
  } catch {
    return 'irna';
  }
}

function cleanText(value = '') {
  return value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

function hasPersianText(value = '') {
  return /[\u0600-\u06FF]/.test(value);
}

function formatTime(value?: string) {
  if (!value) return '—';
  return value.split(' ')[0].slice(0, 5);
}

function parseRss(xmlText: string): Article[] {
  const xml = new DOMParser().parseFromString(xmlText, 'text/xml');
  if (xml.querySelector('parsererror')) return [];
  return Array.from(xml.querySelectorAll('item')).map(item => ({
    title: item.querySelector('title')?.textContent ?? '',
    link: item.querySelector('link')?.textContent ?? '',
    description: item.querySelector('description')?.textContent ?? '',
    pubDate: item.querySelector('pubDate')?.textContent ?? '',
  })).filter(item => item.title && item.link).slice(0, 5);
}

export default function TodayInfoWidget({ variant = 'light' }: Props) {
  const [now, setNow] = useState(() => new Date());
  const [prayers, setPrayers] = useState<PrayerTimes | null>(null);
  const [prayerError, setPrayerError] = useState(false);
  const [sourceId, setSourceId] = useState(getSavedSource);
  const [selectedSourceId, setSelectedSourceId] = useState(getSavedSource);
  const [articles, setArticles] = useState<Article[]>([]);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsError, setNewsError] = useState(false);
  const [newsUpdatedAt, setNewsUpdatedAt] = useState<Date | null>(null);
  const [sourceSaved, setSourceSaved] = useState(false);

  const dark = variant === 'dark';
  const card = dark ? 'rounded-2xl border border-white/15 bg-white/10 p-3 text-brand-50' : 'panel p-4';
  const muted = dark ? 'text-brand-200' : 'text-ink-600';
  const divider = dark ? 'border-white/15' : 'border-ink-100';
  const smallCard = dark ? 'rounded-lg bg-black/10 px-2 py-2 text-center' : 'rounded-lg bg-brand-50 px-2 py-2 text-center';
  const selectedSource = SOURCES.find(source => source.id === sourceId) ?? SOURCES[0];

  useEffect(() => {
    const syncSource = (event: Event) => {
      const next = (event as CustomEvent<string>).detail;
      if (!SOURCES.some(source => source.id === next)) return;
      setSourceId(next);
      setSelectedSourceId(next);
    };
    window.addEventListener('talesh-news-source-change', syncSource);
    return () => window.removeEventListener('talesh-news-source-change', syncSource);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('https://api.aladhan.com/v1/timingsByCity?city=Hashtpar&country=Iran&method=7')
      .then(response => {
        if (!response.ok) throw new Error('prayer-times-unavailable');
        return response.json();
      })
      .then((result: { data?: { timings?: PrayerTimes } }) => {
        if (!cancelled && result.data?.timings) setPrayers(result.data.timings);
        else if (!cancelled) setPrayerError(true);
      })
      .catch(() => { if (!cancelled) setPrayerError(true); });
    return () => { cancelled = true; };
  }, []);

  const loadNews = useCallback(async () => {
    const source = SOURCES.find(item => item.id === sourceId) ?? SOURCES[0];
    const query = source.id === 'talesh' ? 'تالش OR گیلان' : `site:${source.domain}`;
    const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=fa&gl=IR&ceid=IR:fa`;
    setNewsLoading(true);
    setNewsError(false);
    try {
      let rows: Article[] = [];
      const jsonUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`;
      try {
        const response = await fetch(jsonUrl);
        if (!response.ok) throw new Error('rss2json-unavailable');
        const data = await response.json() as { status?: string; items?: Article[] };
        if (data.status !== 'ok' || !Array.isArray(data.items)) throw new Error('rss2json-invalid');
        rows = data.items.slice(0, 5);
      } catch {
        const fallback = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(rssUrl)}`);
        if (!fallback.ok) throw new Error('rss-fallback-unavailable');
        rows = parseRss(await fallback.text());
      }
      rows = rows.filter(article => hasPersianText(cleanText(article.title)));
      if (!rows.length) throw new Error('no-persian-news');
      setArticles(rows.slice(0, 5));
      setNewsUpdatedAt(new Date());
    } catch {
      setArticles([]);
      setNewsError(true);
    } finally {
      setNewsLoading(false);
    }
  }, [sourceId]);

  useEffect(() => {
    void loadNews();
    const timer = window.setInterval(() => void loadNews(), 60_000);
    return () => window.clearInterval(timer);
  }, [loadNews]);

  function saveSource() {
    try {
      window.localStorage.setItem(SOURCE_KEY, selectedSourceId);
      setSourceId(selectedSourceId);
      setSourceSaved(true);
      window.setTimeout(() => setSourceSaved(false), 3000);
      window.dispatchEvent(new CustomEvent('talesh-news-source-change', { detail: selectedSourceId }));
    } catch {
      setNewsError(true);
    }
  }

  const dateText = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    timeZone: 'Asia/Tehran', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  }).format(now);
  const clockText = new Intl.DateTimeFormat('fa-IR', {
    timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(now);
  const prayerRows: [string, string | undefined][] = [
    ['اذان صبح', prayers?.Fajr], ['طلوع آفتاب', prayers?.Sunrise], ['اذان ظهر', prayers?.Dhuhr],
    ['اذان عصر', prayers?.Asr], ['اذان مغرب', prayers?.Maghrib], ['اذان عشاء', prayers?.Isha],
  ];

  return (
    <section dir="rtl" className={`${card} flex flex-col gap-3`}>
      <div className="flex items-center gap-2 font-bold">
        <CalendarDays size={17} />
        <span>اطلاعات روز تالش</span>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className={`text-xs ${muted}`}>{dateText}</span>
        <span className="inline-flex items-center gap-1 rounded-lg bg-black/10 px-2 py-1 font-mono text-sm font-bold tabular-nums">
          <Clock3 size={14} /> {clockText}
        </span>
      </div>
      <div className={`border-t ${divider} pt-3`}>
        <p className="mb-2 text-xs font-bold">اوقات شرعی</p>
        {prayers ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {prayerRows.map(([label, value]) => (
              <div key={label} className={smallCard}>
                <span className={`block text-[11px] ${muted}`}>{label}</span>
                <span className="mt-1 block text-sm font-bold tabular-nums">{formatTime(value)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className={`text-xs leading-6 ${muted}`}>{prayerError ? 'دریافت اوقات شرعی موقتاً ممکن نیست.' : 'در حال دریافت اوقات شرعی…'}</p>
        )}
        <p className={`mt-2 text-[10px] leading-5 ${muted}`}>محاسبه برای شهر هشتپر (تالش)، با روش مؤسسه ژئوفیزیک دانشگاه تهران</p>
      </div>
      <div className={`border-t ${divider} pt-3`}>
        <div className="mb-2 flex items-center gap-2 font-bold text-sm"><Newspaper size={16} /> اخبار روز</div>
        <label className="flex flex-col gap-1 text-xs">
          <span className={muted}>خبرگزاری منتخب مدیر سامانه</span>
          <select value={selectedSourceId} onChange={event => setSelectedSourceId(event.target.value)}
            className={dark ? 'w-full rounded-lg border border-white/20 bg-brand-900 px-2 py-2 text-xs text-white' : 'field-input'}>
            {SOURCES.map(source => <option key={source.id} value={source.id}>{source.label}</option>)}
          </select>
        </label>
        <div className="mt-2 flex items-center justify-between gap-2">
          <button type="button" onClick={saveSource} className={dark ? 'rounded-lg bg-white/15 px-3 py-2 text-xs font-bold text-white hover:bg-white/20' : 'btn btn-secondary'}>ذخیره منبع</button>
          <button type="button" onClick={() => void loadNews()} disabled={newsLoading}
            className={dark ? 'inline-flex items-center gap-1 rounded-lg px-2 py-2 text-xs text-brand-100 hover:bg-white/10 disabled:opacity-50' : 'btn btn-secondary'}>
            <RefreshCw size={13} className={newsLoading ? 'animate-spin' : ''} /> تازه‌سازی
          </button>
        </div>
        <p role="status" className={`mt-2 text-[10px] ${sourceSaved ? (dark ? 'text-green-200' : 'text-green-700') : muted}`}>{sourceSaved ? 'منبع خبری با موفقیت ذخیره شد.' : `منبع فعال: ${selectedSource.label}`}</p>
        {newsLoading && articles.length === 0 && <p className={`mt-2 text-xs ${muted}`}>در حال دریافت خبر…</p>}
        {newsError && <p className={`mt-2 text-xs leading-6 ${muted}`}>دریافت اخبار موقتاً ممکن نیست؛ دوباره تلاش کنید.</p>}
        {!newsLoading && !newsError && articles.length === 0 && <p className={`mt-2 text-xs ${muted}`}>در انتظار دریافت خبر</p>}
        {articles.length > 0 && (
          <div className="mt-2 flex flex-col gap-2">
            {articles.map((article, index) => (
              <a key={article.link || index} href={article.link} target="_blank" rel="noopener noreferrer"
                className={`rounded-lg px-2 py-2 text-xs leading-6 transition ${dark ? 'bg-black/10 text-white hover:bg-white/10' : 'bg-ink-50 text-ink-800 hover:bg-brand-50'}`}>
                <span className="block font-bold">{cleanText(article.title)}</span>
                {article.pubDate && <span className={`mt-1 block text-[10px] ${muted}`}>{new Date(article.pubDate).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' })}</span>}
                <span className={`mt-1 inline-flex items-center gap-1 text-[10px] ${dark ? 'text-brand-200' : 'text-brand-700'}`}>ادامه در وب‌سایت خبرگزاری <ExternalLink size={11} /></span>
              </a>
            ))}
          </div>
        )}
        {newsUpdatedAt && <p className={`mt-2 text-[10px] ${muted}`}>آخرین دریافت: {newsUpdatedAt.toLocaleTimeString('fa-IR', { timeZone: 'Asia/Tehran' })}</p>}
        <p className={`mt-2 text-[10px] leading-5 ${muted}`}>اخبار هر ۶۰ ثانیه از منبع انتخاب‌شده دریافت می‌شود؛ برای متن کامل به وب‌سایت خبرگزاری مراجعه کنید.</p>
      </div>
    </section>
  );
}
