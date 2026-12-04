import { useCallback, useEffect, useState } from 'react';
import { Newspaper, RefreshCw } from 'lucide-react';
import { supabase, supabasePublicKey, supabaseUrl } from '@/lib/supabase';

type Article = { title: string; link: string; description?: string; publishedAt?: string | null };
type NewsPayload = { providerLabel?: string; updatedAt?: string; items?: Article[]; error?: string };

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
  const [updatedAt, setUpdatedAt] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadNews = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const provider = FEEDS[activeFeed].provider;
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error('برای دریافت اخبار، ابتدا دوباره وارد سامانه شوید.');

      const endpoint = new URL('/functions/v1/daily-news', supabaseUrl);
      endpoint.searchParams.set('provider', provider);
      const response = await fetch(endpoint.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          apikey: supabasePublicKey,
          Authorization: `Bearer ${accessToken}`,
        },
        cache: 'no-store',
      });
      const data = await response.json() as NewsPayload;
      if (!response.ok) throw new Error(data.error || `دریافت خبرها با خطا روبه‌رو شد (${response.status}).`);
      if (!Array.isArray(data.items)) throw new Error(data.error || 'ساختار پاسخ خبر معتبر نیست.');
      setArticles(data.items.slice(0, 15));
      setUpdatedAt(data.updatedAt || '');
      if (data.items.length === 0) setError('در حال حاضر خبری از این منبع دریافت نشد؛ کمی بعد دوباره تلاش کنید.');
    } catch (requestError) {
      setArticles([]);
      setUpdatedAt('');
      setError(requestError instanceof Error ? requestError.message : 'دریافت خبرها ممکن نشد.');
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
        <p className="mt-2 text-sm leading-7 text-brand-100">خبرها از مسیر امن اتصال سامانه دریافت و متن خلاصه آن‌ها در همین صفحه نمایش داده می‌شود.</p>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-2 rounded-xl border border-ink-200 bg-white p-2">
          {FEEDS.map((feed, index) => (
            <button key={feed.provider} type="button" onClick={() => setActiveFeed(index)} aria-pressed={activeFeed === index}
              className={`rounded-lg px-4 py-2 text-sm ${activeFeed === index ? 'bg-brand-700 font-bold text-white' : 'text-ink-700 hover:bg-brand-50'}`}>
              {feed.label}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void loadNews()} disabled={loading}>
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> تازه‌سازی
        </button>
      </div>

      {loading && <div className="panel py-10 text-center text-sm text-ink-600">در حال دریافت خبرها…</div>}
      {!loading && error && <div className="panel border-amber-200 bg-amber-50 py-5 text-sm leading-7 text-ink-700">{error}</div>}
      {!loading && articles.length > 0 && (
        <div className="grid gap-3">
          {articles.map((article, index) => (
            <article key={article.link || index} className="panel flex flex-col gap-3">
              <h3 className="font-bold leading-7">{cleanText(article.title)}</h3>
              {article.description ? (
                <details className="group">
                  <summary className="cursor-pointer text-sm font-semibold text-brand-700">نمایش متن خبر در همین صفحه</summary>
                  <p className="mt-3 whitespace-pre-line text-sm leading-8 text-ink-700">{cleanText(article.description)}</p>
                </details>
              ) : (
                <p className="text-sm leading-7 text-ink-500">ناشر برای این خبر متن یا خلاصه‌ای در فید منتشر نکرده است.</p>
              )}
              <div className="border-t border-ink-100 pt-2 text-xs text-ink-500">
                {article.publishedAt ? new Date(article.publishedAt).toLocaleString('fa-IR') : 'خبر تازه'}
              </div>
            </article>
          ))}
        </div>
      )}
      {updatedAt && !loading && (
        <p className="text-xs leading-6 text-ink-500">آخرین دریافت خبرها از منبع: {new Date(updatedAt).toLocaleString('fa-IR')}</p>
      )}
      <p className="text-xs leading-6 text-ink-500">اگر خبرگزاری فقط خلاصه خبر را در فید عمومی منتشر کند، متن کامل مقاله از این مسیر قابل نمایش نیست.</p>
    </section>
  );
}
