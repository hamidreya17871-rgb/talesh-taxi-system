import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Newspaper, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Article = { title: string; link: string; description?: string; publishedAt?: string | null };
type Settings = { news_provider?: string; news_source_id?: string | null };

function hasPredominantlyPersian(value = '') {
  const persian = (value.match(/[\\u0600-\\u06FF]/g) ?? []).length;
  const latin = (value.match(/[A-Za-z]/g) ?? []).length;
  return persian > 0 && persian >= latin * 1.5;
}

export default function NewsPage() {
  const [provider, setProvider] = useState('irna');
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [providerLabel, setProviderLabel] = useState('ایرنا');
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  const endpoint = window.location.hostname === 'localhost' || window.location.protocol === 'capacitor:'
    ? 'https://talesh-taxi-system.pages.dev/api/news'
    : '/api/news';

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data, error: settingsError } = await supabase
        .from('daily_information_settings')
        .select('news_provider,news_source_id')
        .eq('id', 'default')
        .maybeSingle();
      if (!active) return;
      if (!settingsError && data) {
        const settings = data as Settings;
        setProvider(settings.news_provider || 'irna');
        setSourceId(settings.news_source_id || null);
      }
      setSettingsLoaded(true);
    })();
    return () => { active = false; };
  }, []);

  const loadNews = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (sessionError || !token) throw new Error('برای مشاهده اخبار باید وارد سامانه شوید.');
      const params = sourceId ? new URLSearchParams({ sourceId }) : new URLSearchParams({ provider });
      const response = await fetch(endpoint + '?' + params.toString(), {
        headers: { Accept: 'application/json', Authorization: 'Bearer ' + token },
        cache: 'no-store',
      });
      const payload = await response.json() as { items?: Article[]; providerLabel?: string; error?: string };
      if (!response.ok || !Array.isArray(payload.items)) throw new Error(payload.error || 'دریافت خبر فارسی ممکن نشد.');
      const persianItems = payload.items.filter(item => hasPredominantlyPersian(item.title));
      if (!persianItems.length) throw new Error('در منبع انتخاب‌شده خبر فارسی قابل‌نمایشی وجود ندارد.');
      setArticles(persianItems.slice(0, 25));
      setProviderLabel(payload.providerLabel || (sourceId ? 'منبع منتخب سازمان' : provider.toUpperCase()));
    } catch (reason) {
      setArticles([]);
      setError(reason instanceof Error ? reason.message : 'دریافت اخبار موقتاً ممکن نیست.');
    } finally {
      setLoading(false);
    }
  }, [endpoint, provider, sourceId]);

  useEffect(() => {
    if (!settingsLoaded) return;
    void loadNews();
  }, [settingsLoaded, loadNews]);

  return (
    <section dir="rtl" className="flex flex-col gap-5">
      <header className="rounded-2xl border border-brand-100 bg-gradient-to-l from-brand-800 to-brand-600 p-5 text-white shadow-sm">
        <p className="mb-2 text-sm text-brand-100">بخش عمومی سامانه</p>
        <h2 className="flex items-center gap-2 text-2xl font-extrabold"><Newspaper size={25} /> اخبار روز</h2>
        <p className="mt-2 text-sm leading-7 text-brand-100">فقط تیترهای فارسی از منبع خبری منتخب مدیر سامانه نمایش داده می‌شود.</p>
      </header>
      <div className="panel flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-ink-500">منبع فعال</p>
          <p className="font-bold">{providerLabel}</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void loadNews()} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> تازه‌سازی
        </button>
      </div>
      {loading && <div className="panel py-10 text-center text-sm text-ink-600">در حال دریافت خبرهای فارسی…</div>}
      {!loading && error && <div className="panel border-amber-200 bg-amber-50 py-5 text-sm leading-7 text-ink-700">{error}</div>}
      {!loading && articles.length > 0 && (
        <div className="grid gap-3">
          {articles.map((article, index) => (
            <article key={article.link || index} className="panel flex flex-col gap-2">
              <h3 className="font-bold leading-7">{article.title}</h3>
              {article.description && <p className="text-sm leading-7 text-ink-600">{article.description.slice(0, 260)}</p>}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-2">
                <span className="text-xs text-ink-500">{article.publishedAt ? new Date(article.publishedAt).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' }) : 'خبر تازه'}</span>
                <a className="inline-flex items-center gap-1 text-sm font-bold text-brand-700" href={article.link} target="_blank" rel="noopener noreferrer">
                  ادامه خبر <ExternalLink size={14} />
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
