const PROVIDERS = {
  irna: { label: 'ایرنا', url: 'https://www.irna.ir/rss', host: 'www.irna.ir' },
  isna: { label: 'ایسنا', url: 'https://www.isna.ir/rss', host: 'www.isna.ir' },
  mehr: { label: 'مهر', url: 'https://www.mehrnews.com/rss', host: 'www.mehrnews.com' },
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

async function requireNewsManager(user) {
  const query = new URLSearchParams({
    select: 'role,is_active,approval_status',
    user_id: 'eq.' + user.id,
    limit: '1',
  });
  const response = await fetch(SUPABASE_URL + '/rest/v1/profiles?' + query.toString(), {
    headers: { apikey: SUPABASE_PUBLIC_KEY, Authorization: 'Bearer ' + user.token, Accept: 'application/json' },
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) {
    const error = new Error('بررسی سطح دسترسی مدیر انجام نشد');
    error.status = 503;
    throw error;
  }
  const rows = await response.json();
  const profile = Array.isArray(rows) ? rows[0] : null;
  if (!profile || profile.is_active !== true || profile.approval_status !== 'approved' || !['manager', 'admin'].includes(profile.role)) {
    const error = new Error('افزودن و دریافت منبع خبری سفارشی فقط برای مدیر تأییدشده مجاز است');
    error.status = 403;
    throw error;
  }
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
  const headers = { Accept: accept, 'User-Agent': 'TaleshTaxiNews/2.0' };
  let response = await fetch(initial.href, { headers, redirect: 'manual', signal: AbortSignal.timeout(9000) });
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get('Location');
    if (!location) throw new Error('تغییر مسیر منبع نامعتبر است');
    const redirected = new URL(location, initial);
    if (!isSafeHttpsUrl(redirected.href) || redirected.hostname !== initial.hostname) {
      throw new Error('تغییر مسیر به میزبان دیگر مجاز نیست');
    }
    response = await fetch(redirected.href, { headers, redirect: 'manual', signal: AbortSignal.timeout(9000) });
  }
  if (!response.ok || (response.status >= 300 && response.status < 400)) throw new Error('منبع خبر پاسخ معتبر نداد');
  const length = Number(response.headers.get('content-length') || 0);
  if (length > 1500000) throw new Error('حجم منبع خبر بیش از حد مجاز است');
  const body = await response.text();
  if (body.length > 1500000) throw new Error('حجم منبع خبر بیش از حد مجاز است');
  return body;
}
function parseItems(xml, feedUrl, allowedHost = null) {
  const blocks = [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].slice(0, 12);
  return blocks.map(([raw]) => {
    const title = readTag(raw, 'title');
    const description = (readTag(raw, 'description') || readTag(raw, 'summary') || readTag(raw, 'content')).slice(0, 360);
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
  }).filter(item => item.title && item.link);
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
  }).filter(item => item.description || item.link);
}
export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const providerId = url.searchParams.get('provider') || 'irna';
  const platform = url.searchParams.get('platform') || 'rss';
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request(url.href);
  try {
    let items = [];
    let label = '';
    if (!['irna', 'isna', 'mehr'].includes(providerId) && !url.searchParams.has('feedUrl') && platform !== 'eitaa') {
      return json({ error: 'منبع خبر نامعتبر است' }, 400);
    }
    const user = await requireAuthenticatedUser(request);
    if (url.searchParams.has('feedUrl') || platform === 'eitaa') await requireNewsManager(user);
    if (cache) { const cached = await cache.match(cacheKey); if (cached) return cached; }
    if (platform === 'eitaa') {
      const channel = (url.searchParams.get('channel') || '').trim().replace(/^@/, '');
      if (!/^[A-Za-z0-9_]{3,64}$/.test(channel)) return json({ error: 'شناسه کانال عمومی ایتا معتبر نیست' }, 400);
      const pageUrl = 'https://eitaa.com/' + encodeURIComponent(channel);
      const html = await fetchPublicText(pageUrl, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8');
      items = parseEitaaItems(html, channel);
      label = 'کانال ایتا: ' + channel;
    } else if (url.searchParams.has('feedUrl')) {
      const feedUrl = url.searchParams.get('feedUrl') || '';
      const feed = new URL(feedUrl);
      const xml = await fetchPublicText(feed.href, 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8');
      items = parseItems(xml, feed.href);
      label = 'منبع RSS';
    } else {
      const provider = PROVIDERS[providerId];
      if (!provider) return json({ error: 'منبع خبر نامعتبر است' }, 400);
      const xml = await fetchPublicText(provider.url, 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8');
      items = parseItems(xml, provider.url, provider.host);
      label = provider.label;
    }
    if (!items.length) return json({ error: 'منبع در دسترس است، اما خبر قابل‌خواندنی در آن پیدا نشد' }, 502);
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
