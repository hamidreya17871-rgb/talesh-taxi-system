import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Newspaper, RefreshCw } from 'lucide-react';

type Article = { title: string; link: string; description?: string; pubDate?: string; author?: string };

const SOURCE_KEY = 'talesh-dashboard-news-source-v1';
const FEEDS = [
  { id: 'irna', label: 'ایرنا', query: 'site:irna.ir' },
  { id: 'isna', label: 'ایسنا', query: 'site:isna.ir' },
  { id: 'mehr', label: 'خبرگزاری مهر', query: 'site:mehrnews.com' },
  { id: 'talesh', label: 'گیلان و تالش', query: 'تالش OR گیلان' },
];

function getSavedSource() {
  try {
    const saved = window.localStorage.getItem(SOURCE_KEY);
    return FEEDS.some(feed => feed.id === saved) ? saved! : 'irna';
  } catch {
    return 'irna';
  }
}

function feedUrl(id: string) {
  const feed = FEEDS.find(item => item.id === id) ?? FEEDS[0];
  return `https://news.google.com/rss/search?q=${encodeURIComponent(feed.query)}&hl=fa&gl=IR&ceid=IR:fa`;
}

function cleanText(value = '') {
  return value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

function hasPersianText(value = '') {
  return /[\u0600-\u06FF]/.test(value);
}

function parseRss(xmlText: string): Article[] {
  const xml = new DOMParser().parseFromString(xmlText, 'text/xml');
  if (xml.querySelector('parsererror')) return [];
  return Array.from(xml.querySelectorAll('item')).map(item => ({
    title: item.querySelector('title')?.textContent ?? '',
    link: item.querySelector('link')?.textContent ?? '',
    description: item.querySelector('description')?.textContent ?? '',
    pubDate: item.querySelector('pubDate')?.textContent ?? '',
  })).filter(item => item.title && item.link);
}

export default function NewsPage() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [activeFeed, setActiveFeed] = useState(getSavedSource);
  const [selectedFeed, setSelectedFeed] = useState(getSavedSource);
  const [savedMessage, setSavedMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const syncSource = (event: Event) => {
      const next = (event as CustomEvent<string>).detail;
      if (!FEEDS.some(feed => feed.id === next)) return;
      setSelectedFeed(next);
      setActiveFeed(next);
    };
    window.addEventListener('talesh-news-source-change', syncSource);
    return () => window.removeEventListener('talesh-news-source-change', syncSource);
  }, []);

  const loadNews = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rssUrl = feedUrl(activeFeed);
      let rows: Article[] = [];
      try {
        const response = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`);
        if (!response.ok) throw new Error('news-feed-unavailable');
        const data = await response.json() as { status?: string; items?: Article[] };
        if (data.status !== 'ok' || !Array.isArray(data.items)) throw new Error('news-feed-invalid');
        rows = data.items;
      } catch {
        const response = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(rssUrl)}`);
        if (!response.ok) throw new Error('news-feed-fallback-unavailable');
        rows = parseRss(await response.text());
      }
      const persianRows = rows.filter(article => hasPersianText(cleanText(article.title)));
      if (!persianRows.length) throw new Error('no-persian-news');
      setArticles(persianRows.slice(0, 25));
    } catch {
      setArticles([]);
      setError('در حال حاضر خبر فارسی از این منبع دریافت نشد. منبع دیگری انتخاب کنید یا دوباره تازه‌سازی کنید.');
    } finally {
      setLoading(false);
    }
  }, [activeFeed]);

  useEffect(() => { void loadNews(); }, [loadNews]);

  function saveSource() {
    try {
      window.localStorage.setItem(SOURCE_KEY, selectedFeed);
      setActiveFeed(selectedFeed);
      window.dispatchEvent(new CustomEvent('talesh-news-source-change', { detail: selectedFeed }));
      setSavedMessage('منبع خبری ذخیره شد.');
      window.setTimeout(() => setSavedMessage(''), 3000);
    } catch {
      setSavedMessage('ذخیره منبع در این مرورگر امکان‌پذیر نیست.');
    }
  }

  return (
    <section dir="rtl" className="flex flex-col gap-5">
      <header className="rounded-2xl border border-brand-100 bg-gradient-to-l from-brand-800 to-brand-600 p-5 text-white shadow-sm">
        <p className="mb-2 text-sm text-brand-100">بخش عمومی سامانه</p>
        <h2 className="flex items-center gap-2 text-2xl font-extrabold"><Newspaper size={25} /> اخبار روز</h2>
        <p className="mt-2 text-sm leading-7 text-brand-100">خبرهای فارسی از خبرگزاری‌های ایران و اخبار مرتبط با گیلان و تالش.</p>
      </header>

      <div className="panel flex flex-wrap items-end justify-between gap-3">
        <label className="flex min-w-[220px] flex-1 flex-col gap-2 text-sm">
          <span className="font-bold">منبع خبر</span>
          <select className="field-input" value={selectedFeed} onChange={event => setSelectedFeed(event.target.value)}>
            {FEEDS.map(feed => <option key={feed.id} value={feed.id}>{feed.label}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn" onClick={saveSource}><CheckCircle2 size={16} /> ذخیره منبع</button>
          <button type="button" className="btn btn-secondary" onClick={() => void loadNews()} disabled={loading}>
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> تازه‌سازی
          </button>
        </div>
        {savedMessage && <p role="status" className="w-full text-xs text-brand-700">{savedMessage}</p>}
      </div>

      {loading && <div className="panel py-10 text-center text-sm text-ink-600">در حال دریافت تازه‌ترین خبرهای فارسی…</div>}
      {!loading && error && <div className="panel border-amber-200 bg-amber-50 py-5 text-sm leading-7 text-ink-700">{error}</div>}
      {!loading && articles.length > 0 && (
        <div className="grid gap-3">
          {articles.map((article, index) => (
            <article key={article.link || index} className="panel flex flex-col gap-2">
              <h3 className="font-bold leading-7">{cleanText(article.title)}</h3>
              {article.description && <p className="text-sm leading-7 text-ink-600">{cleanText(article.description).slice(0, 260)}</p>}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-2">
                <span className="text-xs text-ink-500">{article.pubDate ? new Date(article.pubDate).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' }) : 'خبر تازه'}</span>
                <a className="inline-flex items-center gap-1 text-sm font-bold text-brand-700" href={article.link} target="_blank" rel="noopener noreferrer">
                  ادامه خبر <ExternalLink size={14} />
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
      <section className="panel">
        <h3 className="mb-3 font-bold">وب‌سایت خبرگزاری‌ها</h3>
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {[
            ['ایرنا', 'https://www.irna.ir'], ['ایسنا', 'https://www.isna.ir'], ['مهر', 'https://www.mehrnews.com'],
            ['تسنیم', 'https://www.tasnimnews.com/fa'], ['فارس', 'https://www.farsnews.ir'], ['خبرآنلاین', 'https://www.khabaronline.ir'],
          ].map(([name, url]) => <a key={name} href={url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 hover:underline">{name}</a>)}
        </div>
      </section>
      <p className="text-xs leading-6 text-ink-500">تیترهای نمایش‌داده‌شده از خوراک خبری دریافت می‌شوند؛ فقط تیترهای دارای متن فارسی نشان داده می‌شوند و متن کامل در وب‌سایت ناشر در دسترس است.</p>
    </section>
  );
}
