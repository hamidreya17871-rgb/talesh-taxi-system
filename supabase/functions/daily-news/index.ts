const PROVIDERS = {
  irna: { label: 'ایرنا', urls: ['https://www.irna.ir/rss', 'https://www.irna.ir/rss/tp/1018'], host: 'www.irna.ir' },
  isna: { label: 'ایسنا', url: 'https://www.isna.ir/rss', host: 'www.isna.ir' },
  mehr: { label: 'مهر', url: 'https://www.mehrnews.com/rss', host: 'www.mehrnews.com' },
  yjc: { label: 'باشگاه خبرنگاران جوان', url: 'https://www.yjc.ir/fa/rss/allnews', host: 'www.yjc.ir' },
  tabnak: { label: 'تابناک', url: 'https://www.tabnak.ir/fa/rss/allnews', host: 'www.tabnak.ir' },
  tasnim: { label: 'تسنیم', url: 'https://www.tasnimnews.com/fa/rss/feed/0/8/0/مهمترین-اخبار-تسنیم', host: 'www.tasnimnews.com' },
};
const SUPABASE_URL = 'https://xrhzsafezpwdztjytkob.supabase.co';
const SUPABASE_KEY = 'sb_publishable_FNHTbG5T_N3EA3tYDpM3DA_QlONmgXW';
type NewsItem = { title: string; link: string; publishedAt: string | null; description: string };
const HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'private, max-age=45',
  'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Accept, Authorization, apikey',
};
const cache = new Map<string, { expires: number; body: unknown }>();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: HEADERS });
function decodeXml(value: string) {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, c) => { const n = Number(c); return n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' '; })
    .replace(/&#x([\da-f]+);/gi, (_, c) => { const n = parseInt(c, 16); return n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' '; })
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}
function readTag(block: string, tag: string) {
  const match = block.match(new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + tag + '>', 'i'));
  return match ? decodeXml(match[1]) : '';
}
const hasPersian = (s: string) => /[\u0600-\u06FF]/.test(String(s || ''));
function parseItems(xml: string, feedUrl: string, allowedHost: string | null = null) {
  return [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].slice(0, 12).map(([raw]) => {
    const title = readTag(raw, 'title');
    const desc = readTag(raw, 'description') || readTag(raw, 'summary') || readTag(raw, 'content');
    const href = readTag(raw, 'link') || raw.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?\s*>/i)?.[1] || '';
    let link = '';
    try {
      const u = new URL(href, feedUrl);
      if (u.protocol === 'https:' && (!allowedHost || u.hostname === allowedHost)) link = u.href;
    } catch { /* ignore malformed links */ }
    const published = readTag(raw, 'pubDate') || readTag(raw, 'published') || readTag(raw, 'updated');
    const d = published ? new Date(published) : null;
    return { title: title.slice(0, 240), link, publishedAt: d && Number.isFinite(d.getTime()) ? d.toISOString() : null, description: hasPersian(desc) ? desc.slice(0, 360) : '' };
  }).filter(x => x.title && x.link && hasPersian(x.title));
}
function safeUrl(value: string) {
  try {
    const u = new URL(value);
    const h = u.hostname.toLowerCase();
    return u.protocol === 'https:' && !u.username && !u.password && (!u.port || u.port === '443') &&
      h.includes('.') && !['localhost'].includes(h) && !/\.(local|internal|test|invalid|example)$/.test(h) &&
      !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h) && !h.includes(':') && !/^\d+$/.test(h);
  } catch { return false; }
}
async function fetchFeed(url: string, accept = 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8') {
  if (!safeUrl(url)) throw new Error('نشانی منبع خبری معتبر نیست');
  const initial = new URL(url);
  let current = initial;
  let response: Response | null = null;
  for (let hop = 0; hop <= 3; hop += 1) {
    response = await fetch(current.href, { headers: { Accept: accept, 'User-Agent': 'TaleshTaxiNews/2.2' }, redirect: 'manual', signal: AbortSignal.timeout(9000) });
    if (response.status < 300 || response.status >= 400) break;
    const location = response.headers.get('Location');
    if (!location || hop === 3) throw new Error('تغییر مسیر منبع خبری کامل نشد');
    const redirected = new URL(location, current);
    if (!safeUrl(redirected.href) || redirected.hostname !== initial.hostname) throw new Error('تغییر مسیر به میزبان دیگر مجاز نیست');
    current = redirected;
  }
  if (!response || !response.ok || (response.status >= 300 && response.status < 400)) throw new Error('منبع خبر پاسخ معتبر نداد');
  const body = await response.text();
  if (body.length > 1500000) throw new Error('حجم منبع خبر بیش از حد مجاز است');
  return body;
}
function eitaaChannelName(value: string) {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || !['eitaa.com', 'www.eitaa.com'].includes(u.hostname.toLowerCase())) return null;
    const channel = u.pathname.split('/').filter(Boolean)[0]?.replace(/^@/, '') ?? '';
    return /^[A-Za-z0-9_]{3,64}$/.test(channel) ? channel : null;
  } catch { return null; }
}
function parseEitaaItems(html: string, channel: string) {
  const blocks = html.split('js-widget_message_wrap').slice(1, 13);
  return blocks.map(block => {
    const postId = block.match(/data-post=["']([^"']+)["']/i)?.[1] ?? '';
    const textHtml = block.match(/js-message_text[^>]*>([\s\S]*?)<\/[^>]+>/i)?.[1] ?? '';
    const message = decodeXml(textHtml).slice(0, 600);
    const rawTime = block.match(/<time[^>]*datetime=["']([^"']+)["']/i)?.[1] ?? '';
    const date = rawTime ? new Date(rawTime) : null;
    return { title: message.slice(0, 180) || 'پیام کانال ایتا', description: message, link: postId ? 'https://eitaa.com/' + channel + '/' + encodeURIComponent(postId) : 'https://eitaa.com/' + channel, publishedAt: date && Number.isFinite(date.getTime()) ? date.toISOString() : null };
  }).filter(item => hasPersian(item.title) && (item.description || item.link));
}
async function getUser(token: string) {
  const r = await fetch(SUPABASE_URL + '/auth/v1/user', { headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(7000) });
  if (!r.ok) throw new Response('نشست کاربری معتبر نیست؛ دوباره وارد سامانه شوید', { status: 401 });
  const user = await r.json();
  if (!user?.id) throw new Response('هویت کاربر تأیید نشد', { status: 401 });
  return user;
}
async function getCustomSource(token: string, id: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) throw new Response('شناسه منبع خبری معتبر نیست', { status: 400 });
  const q = new URLSearchParams({ select: 'id,name,platform,feed_url', id: 'eq.' + id, is_enabled: 'eq.true', limit: '1' });
  const r = await fetch(SUPABASE_URL + '/rest/v1/daily_information_sources?' + q, { headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(7000) });
  if (!r.ok) throw new Response('خواندن منبع خبری از پایگاه داده انجام نشد', { status: 503 });
  const rows = await r.json();
  if (!Array.isArray(rows) || !rows[0]) throw new Response('منبع خبری وجود ندارد یا غیرفعال شده است', { status: 404 });
  return rows[0];
}
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  if (req.method !== 'GET') return json({ error: 'روش درخواست پشتیبانی نمی‌شود' }, 405);
  try {
    const auth = req.headers.get('Authorization') || '';
    const token = auth.replace(/^Bearer\s+/i, '').trim();
    if (!token) throw new Response('برای دریافت خبر باید وارد سامانه شوید', { status: 401 });
    await getUser(token);
    const url = new URL(req.url);
    const providerId = url.searchParams.get('provider') || 'irna';
    const sourceId = url.searchParams.get('sourceId') || '';
    if (url.searchParams.has('feedUrl') || url.searchParams.has('channel') || url.searchParams.has('platform')) return json({ error: 'نشانی مستقیم منبع مجاز نیست' }, 400);
    if (!sourceId && !Object.prototype.hasOwnProperty.call(PROVIDERS, providerId)) return json({ error: 'منبع خبر نامعتبر است' }, 400);
    const key = sourceId ? 'source:' + sourceId : 'provider:' + providerId;
    const saved = cache.get(key);
    if (saved && saved.expires > Date.now()) return json(saved.body);
    let items: NewsItem[] = [];
    let label = '';
    if (sourceId) {
      const source = await getCustomSource(token, sourceId);
      if (source.platform === 'eitaa') {
        const channel = eitaaChannelName(String(source.channel_url || ''));
        if (!channel) throw new Response('نشانی کانال عمومی ایتا معتبر نیست', { status: 400 });
        const pageUrl = 'https://eitaa.com/' + encodeURIComponent(channel);
        items = parseEitaaItems(await fetchFeed(pageUrl, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8'), channel);
        label = source.name || 'کانال ایتا';
      } else if (['rss', 'soroush'].includes(source.platform)) {
        const feedUrl = String(source.feed_url || '');
        items = parseItems(await fetchFeed(feedUrl), feedUrl);
        label = source.name || 'منبع RSS';
      } else {
        throw new Response('نوع منبع خبری پشتیبانی نمی‌شود', { status: 400 });
      }
    } else {
      const order = [providerId, ...Object.keys(PROVIDERS).filter(x => x !== providerId)];
      let lastError: unknown = null;
      for (const id of order) {
        const p = PROVIDERS[id as keyof typeof PROVIDERS];
        const feeds: string[] = (p as { urls?: string[]; url?: string }).urls ?? [(p as { url?: string }).url ?? ''];
        for (const feedUrl of feeds) {
          try {
            const found = parseItems(await fetchFeed(feedUrl), feedUrl, p.host);
            if (found.length) { items = found; label = p.label; break; }
          } catch (e) { lastError = e; }
        }
        if (items.length) break;
      }
      if (!items.length && lastError) throw lastError;
    }
    if (!items.length) throw new Response('در حال حاضر خبر فارسی دریافت نشد؛ چند دقیقه دیگر دوباره تلاش کنید.', { status: 502 });
    const body = { provider: providerId, providerLabel: label, updatedAt: new Date().toISOString(), items };
    cache.set(key, { expires: Date.now() + 45000, body });
    return json(body);
  } catch (error) {
    if (error instanceof Response) return json({ error: await error.text() }, error.status);
    return json({ error: error instanceof Error ? error.message : 'دریافت خبر موقتاً ممکن نیست' }, 502);
  }
});