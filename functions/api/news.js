const PROVIDERS = {
  irna: { label: 'ایرنا', url: 'https://www.irna.ir/rss', host: 'www.irna.ir' },
  isna: { label: 'ایسنا', url: 'https://www.isna.ir/rss', host: 'www.isna.ir' },
  mehr: { label: 'مهر', url: 'https://www.mehrnews.com/rss', host: 'www.mehrnews.com' },
};

function decodeXml(value) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function readTag(block, tag) {
  const match = block.match(new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + tag + '>', 'i'));
  return match ? decodeXml(match[1]) : '';
}

function parseItems(xml, feedUrl, allowedHost) {
  const blocks = [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].slice(0, 12);
  return blocks.map(([raw, kind]) => {
    const title = readTag(raw, 'title');
    const description = readTag(raw, kind.toLowerCase() === 'entry' ? 'summary' : 'description')
      .replace(/\s+/g, ' ').slice(0, 360);
    let href = readTag(raw, 'link');
    if (!href) href = raw.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?\s*>/i)?.[1] ?? '';
    let link = '';
    try {
      const candidate = new URL(href, feedUrl);
      if (candidate.protocol === 'https:' && candidate.hostname === allowedHost) link = candidate.href;
    } catch { /* malformed item link */ }
    const published = readTag(raw, 'pubDate') || readTag(raw, 'published') || readTag(raw, 'updated');
    const parsedDate = published ? new Date(published) : null;
    return {
      title: title.slice(0, 240),
      link,
      publishedAt: parsedDate && Number.isFinite(parsedDate.getTime()) ? parsedDate.toISOString() : null,
      description,
    };
  }).filter(item => item.title && item.link);
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const providerId = url.searchParams.get('provider') || 'irna';
  const provider = PROVIDERS[providerId];
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request(`${url.origin}/api/news?provider=${providerId}`);
  if (cache && provider) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  }
  if (!provider) {
    return new Response(JSON.stringify({ error: 'منبع خبر نامعتبر است' }), {
      status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Vary': 'Origin' },
    });
  }

  try {
    const upstream = await fetch(provider.url, {
      headers: { Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8', 'User-Agent': 'TaleshTaxiNews/1.0' },
      signal: AbortSignal.timeout(9000),
    });
    if (!upstream.ok) throw new Error('News provider returned ' + upstream.status);
    const xml = await upstream.text();
    const items = parseItems(xml, provider.url, provider.host);
    if (!items.length) throw new Error('News feed contained no usable entries');
    const result = new Response(JSON.stringify({ provider: providerId, providerLabel: provider.label, updatedAt: new Date().toISOString(), items }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=60, s-maxage=60, stale-while-revalidate=300',
        'X-Content-Type-Options': 'nosniff',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Vary': 'Origin',
      },
    });
    if (cache) { try { await cache.put(cacheKey, result.clone()); } catch { /* browser max-age remains as a fallback */ } }
    return result;
  } catch {
    return new Response(JSON.stringify({ error: 'دریافت خبر از منبع انتخاب‌شده موقتاً ممکن نیست' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Accept',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    },
  });
}
