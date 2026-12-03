import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Newspaper, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Article = { title: string; link: string; description?: string; publishedAt?: string | null };

const FEEDS = [
  { label: 'ایرنا', provider: 'irna' },
  { label: 'ایسنا', provider: 'isna' },
  { label: 'مهر', provider: 'mehr' },
  { label: 'باشگاه خبرنگاران', provider: 'yjc' },
  { label: 'تابناک', provider: 'tabnak' },
  { label: 'تسنیم', provider: 'tasnim' },
];

function cleanText(value = '') {
  return value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

export default function NewsPage() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [activeFeed, setActiveFeed] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadNews = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (sessionError || !accessToken) throw new Error('برای دریافت خبر باید دوباره وارد سامانه شوید.');
      const query = `?provider=${encodeURIComponent(FEEDS[activeFeed].provider)}`;
      const localEndpoint = window.location.hostname === 'localhost' || window.location.protocol === 'capacitor:'
        ? 'https://talesh-taxi-system.pages.dev/api/news'
        : new URL('/api/news', window.location.href).toString();
      const endpoints = [...new Set([
        localEndpoint + query,
        'https://talesh-taxi-system.pages.dev/api/news' + query,
      ])];
      let response: Response | null = null;
      let networkError: unknown = null;
      for (const endpoint of endpoints) {
        try {
          response = await fetch(endpoint, {
            headers: { Accept: 'application/json', Authorization: 'Bearer ' + accessToken },
            cache: 'no-store',
          });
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
      const data = await response.json() as { items?: Article[]; error?: string };
      if (!Array.isArray(data.items)) throw new Error(data.error || 'پاسخ سرویس خبر معتبر نیست.');
      setArticles(data.items.slice(0, 25));
    } catch (requestError) {
      setArticles([]);
      const message = requestError instanceof Error ? requestError.message : '';
      setError(/Failed to fetch|NetworkError|Load failed/i.test(message)
        ? 'اتصال به سرویس اخبار برقرار نشد. اینترنت گوشی یا دسترسی مرورگر به سرویس اخبار را بررسی کنید.'
        : message || 'در حال حاضر دریافت خودکار خبرها ممکن نیست.');
    } finally {
      setLoading(false);
    }
  }, [activeFeed]);

  useEffect(() => { void loadNews(); }, [loadNews]);

  return (
    <section dir="rtl" className="flex flex-col gap-5">
      <header className="rounded-2xl border border-brand-100 bg-gradient-to-l from-brand-800 to-brand-600 p-5 text-white shadow-sm">
        <p className="mb-2 text-sm text-brand-100">بخش عمومی سامانه</p>
        <h2 className="flex items-center gap-2 text-2xl font-extrabold"><Newspaper size={25} /> اخبار روز</h2>
        <p className="mt-2 text-sm leading-7 text-brand-100">تیترهای تازه از منابع خبری ایران و خبرهای فارسی از خبرگزاری‌های معتبر ایران.</p>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-2 rounded-xl border border-ink-200 bg-white p-2">
          {FEEDS.map((feed, index) => (
            <button key={feed.label} type="button" onClick={() => setActiveFeed(index)} aria-pressed={activeFeed === index}
              className={`rounded-lg px-4 py-2 text-sm ${activeFeed === index ? 'bg-brand-700 font-bold text-white' : 'text-ink-700 hover:bg-brand-50'}`}>
              {feed.label}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void loadNews()} disabled={loading}>
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> تازه‌سازی
        </button>
      </div>

      {loading && <div className="panel py-10 text-center text-sm text-ink-600">در حال دریافت تازه‌ترین خبرها…</div>}
      {!loading && error && <div className="panel border-amber-200 bg-amber-50 py-5 text-sm leading-7 text-ink-700">{error}</div>}
      {!loading && articles.length > 0 && (
        <div className="grid gap-3">
          {articles.map((article, index) => (
            <article key={article.link || index} className="panel flex flex-col gap-2">
              <h3 className="font-bold leading-7">{cleanText(article.title)}</h3>
              {article.description && <p className="text-sm leading-7 text-ink-600">{cleanText(article.description).slice(0, 260)}</p>}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-2">
                <span className="text-xs text-ink-500">{article.publishedAt ? new Date(article.publishedAt).toLocaleString('fa-IR') : 'خبر تازه'}</span>
                <a className="inline-flex items-center gap-1 text-sm font-bold text-brand-700" href={article.link} target="_blank" rel="noopener noreferrer">
                  ادامه خبر <ExternalLink size={14} />
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
      <section className="panel">
        <h3 className="mb-3 font-bold">منابع خبری</h3>
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {[
            ['ایرنا', 'https://www.irna.ir'], ['ایسنا', 'https://www.isna.ir'], ['مهر', 'https://www.mehrnews.com'],
            ['تسنیم', 'https://www.tasnimnews.com/fa'], ['فارس', 'https://www.farsnews.ir'], ['خبرآنلاین', 'https://www.khabaronline.ir'],
          ].map(([name, url]) => <a key={name} href={url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 hover:underline">{name}</a>)}
        </div>
      </section>
      <p className="text-xs leading-6 text-ink-500">خبرها از فیدهای فارسی خبرگزاری‌ها دریافت می‌شوند و برای مطالعه متن کامل، به وب‌سایت ناشر خبر منتقل می‌شوید.</p>
    </section>
  );
}
