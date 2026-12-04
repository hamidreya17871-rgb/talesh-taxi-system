const PROVIDERS = {
  irna: { label: 'ایرنا', urls: ['https://www.irna.ir/rss', 'https://www.irna.ir/rss/tp/1018'], host: 'www.irna.ir' },
  isna: { label: 'ایسنا', url: 'https://www.isna.ir/rss', host: 'www.isna.ir' },
  mehr: { label: 'مهر', url: 'https://www.mehrnews.com/rss', host: 'www.mehrnews.com' },
  yjc: { label: 'باشگاه خبرنگاران جوان', url: 'https://www.yjc.ir/fa/rss/allnews', host: 'www.yjc.ir' },
  tabnak: { label: 'تابناک', url: 'https://www.tabnak.ir/fa/rss/allnews', host: 'www.tabnak.ir' },
  tasnim: { label: 'تسنیم', url: 'https://www.tasnimnews.com/fa/rss/feed/0/8/0/مهمترین-اخبار-تسنیم', host: 'www.tasnimnews.com' },
};

const SUPABASE_URL = 'https://xrhzsafezpwdztjytkob.supabase.co';
const SUPABASE_PUBLIC_KEY = 'sb_publishable_FNHTbG5T_N3EA3tYDpM3DA_QlONmgXW';

async function requireAuthenticatedUser(request) {
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    const error = new Error('برای دریافت خبر باید وارد سامانه شوید');
    error.status = 401;
    throw error;
  }
  const response = await fetch(SUPABASE_URL + '/auth/v1/user', {
    headers: { apikey: SUPABASE_PUBLIC_KEY, Authorization: 'Bearer ' + token, Accept: 'application/json' },
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) {
    const error = new Error('نشست کاربری معتبر نیست؛ دوباره وارد سامانه شوید');
    error.status = 401;
    throw error;
  }
  const user = await response.json();
  if (!user?.id) {
    const error = new Error('هویت کاربر تأیید نشد');
    error.status = 401;
    throw error;
  }
  return { id: user.id, token };
}

async function loadEnabledNewsSource(user, sourceId) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sourceId)) {
    const error = new Error('شناسه منبع خبری معتبر نیست');
    error.status = 400;
    throw error;
  }
  const query = new URLSearchParams({
    select: 'id,name,platform,feed_url,channel_url',
    id: 'eq.' + sourceId,
    is_enabled: 'eq.true',
    limit: '1',
  });
  const response = await fetch(SUPABASE_URL + '/rest/v1/daily_information_sources?' + query.toString(), {
    headers: { apikey: SUPABASE_PUBLIC_KEY, Authorization: 'Bearer ' + user.token, Accept: 'application/json' },
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) {
    const error = new Error('خواندن منبع خبری از پایگاه داده انجام نشد');
    error.status = 503;
    throw error;
  }
  const rows = await response.json();
  const source = Array.isArray(rows) ? rows[0] : null;
  if (!source) {
    const error = new Error('منبع خبری وجود ندارد یا غیرفعال شده است');
    error.status = 404;
    throw error;
  }
  return source;
}

function eitaaChannelName(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !['eitaa.com', 'www.eitaa.com'].includes(url.hostname.toLowerCase())) return null;
    const channel = url.pathname.split('/').filter(Boolean)[0]?.replace(/^@/, '') ?? '';
    return /^[A-Za-z0-9_]{3,64}$/.test(channel) ? channel : null;
  } catch { return null; }
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Accept, Authorization',
  'Vary': 'Origin',
};
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...headers } });
}
function decodeXml(value) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => { const n = Number(code); return n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' '; })
    .replace(/&#x([\da-f]+);/gi, (_, code) => { const n = parseInt(code, 16); return n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' '; })
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&#160;/g, ' ').replace(/\s+/g, ' ').trim();
}
function readTag(block, tag) {
  const match = block.match(new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + tag + '>', 'i'));
  return match ? decodeXml(match[1]) : '';
}
function isSafeHttpsUrl(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return false;
    if (!host.includes('.') || host === 'localhost' || host.endsWith('.localhost') ||
      host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.test') ||
      host.endsWith('.invalid') || host.endsWith('.example')) return false;
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':') || /^\d+$/.test(host)) return false;
    return true;
  } catch { return false; }
}
async function fetchPublicText(value, accept) {
  if (!isSafeHttpsUrl(value)) throw new Error('نشانی منبع باید HTTPS و متعلق به یک میزبان عمومی معتبر باشد');
  const initial = new URL(value);
  const headers = { Accept: accept, 'User-Agent': 'TaleshTaxiNews/2.1' };
  let current = initial;
  let response = null;
  for (let hop = 0; hop <= 3; hop += 1) {
    response = await fetch(current.href, { headers, redirect: 'manual', signal: AbortSignal.timeout(9000) });
    if (response.status < 300 || response.status >= 400) break;
    const location = response.headers.get('Location');
    if (!location || hop === 3) throw new Error('تغییر مسیر منبع خبری کامل نشد');
    const redirected = new URL(location, current);
    if (!isSafeHttpsUrl(redirected.href) || redirected.hostname !== initial.hostname) {
      throw new Error('تغییر مسیر به میزبان دیگر مجاز نیست');
    }
    current = redirected;
  }
  if (!response || !response.ok || (response.status >= 300 && response.status < 400)) throw new Error('منبع خبر پاسخ معتبر نداد');
  const length = Number(response.headers.get('content-length') || 0);
  if (length > 1500000) throw new Error('حجم منبع خبر بیش از حد مجاز است');
  const body = await response.text();
  if (body.length > 1500000) throw new Error('حجم منبع خبر بیش از حد مجاز است');
  return body;
}
function hasPersianText(value) { return /[\u0600-\u06FF]/.test(String(value || '')); }
function parseItems(xml, feedUrl, allowedHost = null) {
  const blocks = [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].slice(0, 12);
  return blocks.map(([raw]) => {
    const title = readTag(raw, 'title');
    // Prefer the publisher's full RSS/Atom content when available; fall back to its summary.
    const rawDescription = readTag(raw, 'content:encoded') || readTag(raw, 'description') || readTag(raw, 'summary') || readTag(raw, 'content');
    // Keep a generous safety cap while avoiding the previous 360-character truncation.
    const description = hasPersianText(rawDescription) ? rawDescription.slice(0, 12000) : '';
    let href = readTag(raw, 'link');
    if (!href) href = raw.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?\s*>/i)?.[1] ?? '';
    let link = '';
    try {
      const candidate = new URL(href, feedUrl);
      if (candidate.protocol === 'https:' && (!allowedHost || candidate.hostname === allowedHost)) link = candidate.href;
    } catch { /* malformed item link */ }
    const published = readTag(raw, 'pubDate') || readTag(raw, 'published') || readTag(raw, 'updated');
    const parsedDate = published ? new Date(published) : null;
    return { title: title.slice(0, 240), link, publishedAt: parsedDate && Number.isFinite(parsedDate.getTime()) ? parsedDate.toISOString() : null, description };
  }).filter(item => item.title && item.link && hasPersianText(item.title));
}
function parseEitaaItems(html, channel) {
  const wraps = [...html.matchAll(/<div\b(?=[^>]*class=["'][^"']*js-widget_message_wrap)[^>]*>([\s\S]*?)(?=<div\b(?=[^>]*class=["'][^"']*js-widget_message_wrap)|$)/gi)].slice(0, 12);
  return wraps.map(([, block]) => {
    const postId = block.match(/data-post=["']([^"']+)["']/i)?.[1] ?? '';
    const textHtml = block.match(/<[^>]*class=["'][^"']*js-message_text[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i)?.[1] ?? '';
    const text = decodeXml(textHtml).slice(0, 600);
    const timeMatch = block.match(/<time\b[^>]*datetime=["']([^"']+)["'][^>]*>/i);
    const parsedDate = timeMatch?.[1] ? new Date(timeMatch[1]) : null;
    return {
      title: text.slice(0, 180) || 'پیام کانال ایتا',
      description: text,
      link: postId ? 'https://eitaa.com/' + channel + '/' + encodeURIComponent(postId) : 'https://eitaa.com/' + channel,
      publishedAt: parsedDate && Number.isFinite(parsedDate.getTime()) ? parsedDate.toISOString() : null,
    };
  }).filter(item => hasPersianText(item.title) && (item.description || item.link));
}
export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const providerId = url.searchParams.get('provider') || 'irna';
  const sourceId = url.searchParams.get('sourceId') || '';
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request(url.href);
  try {
    let items = [];
    let label = '';
    const isBuiltin = ['irna', 'isna', 'mehr'].includes(providerId);
    if (!isBuiltin && !sourceId) return json({ error: 'منبع خبر نامعتبر است' }, 400);
    if (url.searchParams.has('feedUrl') || url.searchParams.has('channel') || url.searchParams.has('platform')) {
      return json({ error: 'برای منابع سفارشی فقط شناسه منبع ثبت‌شده پذیرفته می‌شود' }, 400);
    }
    // Built-in public news feeds do not require a Supabase auth round-trip.
    // Saved/custom sources remain authenticated and are loaded with the user's token.
    const source = sourceId
      ? await loadEnabledNewsSource(await requireAuthenticatedUser(request), sourceId)
      : null;
    if (cache) { const cached = await cache.match(cacheKey); if (cached) return cached; }
    if (source?.platform === 'website') {
      label = source.name || 'وب‌سایت';
      if (!isSafeHttpsUrl(String(source.channel_url || ''))) throw new Error('نشانی وب‌سایت ذخیره‌شده معتبر نیست');
      if (!source.feed_url) return json({ error: 'برای نمایش خبرهای این وب‌سایت داخل سامانه، ابتدا نشانی RSS یا Atom آن را ثبت کنید.' }, 422);
      if (!isSafeHttpsUrl(String(source.feed_url))) throw new Error('نشانی فید RSS/Atom معتبر نیست');
      const feed = new URL(source.feed_url);
      const xml = await fetchPublicText(feed.href, 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8');
      items = parseItems(xml, feed.href);
    } else if (source?.platform === 'eitaa') {
      const channel = eitaaChannelName(source.channel_url || '');
      if (!channel) throw new Error('نشانی کانال عمومی ایتا معتبر نیست');
      const pageUrl = 'https://eitaa.com/' + encodeURIComponent(channel);
      const html = await fetchPublicText(pageUrl, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8');
      items = parseEitaaItems(html, channel);
      label = source.name || 'کانال ایتا';
    } else if (source && ['rss', 'soroush'].includes(source.platform)) {
      const feedUrl = String(source.feed_url || '');
      const feed = new URL(feedUrl);
      const xml = await fetchPublicText(feed.href, 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8');
      items = parseItems(xml, feed.href);
      label = source.name || 'منبع RSS';
    } else if (source) {
      return json({ error: 'نوع منبع خبری پشتیبانی نمی‌شود' }, 400);
    } else {
      if (!PROVIDERS[providerId]) return json({ error: 'منبع خبر نامعتبر است' }, 400);
      const providerOrder = [providerId, ...Object.keys(PROVIDERS).filter(id => id !== providerId)];
      let lastProviderError = null;
      for (const candidateId of providerOrder) {
        const candidate = PROVIDERS[candidateId];
        for (const feedUrl of (candidate.urls || [candidate.url])) {
          try {
            const xml = await fetchPublicText(feedUrl, 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8');
            const candidateItems = parseItems(xml, feedUrl, candidate.host);
            if (candidateItems.length) {
              items = candidateItems;
              label = candidate.label;
              break;
            }
          } catch (error) {
            lastProviderError = error;
          }
        }
        if (items.length) break;
      }
      if (!items.length && lastProviderError) throw lastProviderError;
    }
    if (!items.length) return json({ error: 'در حال حاضر خبر فارسی از خبرگزاری‌ها دریافت نشد؛ چند دقیقه دیگر دوباره تلاش کنید.' }, 502);
    const result = json({ provider: providerId, providerLabel: label, updatedAt: new Date().toISOString(), items }, 200, {
      'Cache-Control': 'public, max-age=60, s-maxage=60, stale-while-revalidate=300',
    });
    if (cache) { try { await cache.put(cacheKey, result.clone()); } catch { /* browser cache remains a fallback */ } }
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'دریافت خبر از منبع انتخاب‌شده موقتاً ممکن نیست';
    return json({ error: message }, Number.isInteger(error?.status) ? error.status : 502);
  }
}
export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: JSON_HEADERS });
}
