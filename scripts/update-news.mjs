import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const feeds = {
  irna: { label: 'ایرنا', urls: ['https://www.irna.ir/rss', 'https://www.irna.ir/rss/tp/1018'], host: 'www.irna.ir' },
  isna: { label: 'ایسنا', urls: ['https://www.isna.ir/rss'], host: 'www.isna.ir' },
  mehr: { label: 'مهر', urls: ['https://www.mehrnews.com/rss'], host: 'www.mehrnews.com' },
  yjc: { label: 'باشگاه خبرنگاران جوان', urls: ['https://www.yjc.ir/fa/rss/allnews'], host: 'www.yjc.ir' },
  tabnak: { label: 'تابناک', urls: ['https://www.tabnak.ir/fa/rss/allnews'], host: 'www.tabnak.ir' },
  tasnim: { label: 'تسنیم', urls: ['https://www.tasnimnews.com/fa/rss/feed/0/8/0/مهمترین-اخبار-تسنیم'], host: 'www.tasnimnews.com' },
};

function decode(value = '') {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&apos;/gi, "'");
}
function textContent(value = '') {
  return decode(value).replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function readTag(block, name) {
  const match = block.match(new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>', 'i'));
  return match?.[1] || '';
}
function parse(xml, feedUrl, allowedHost) {
  return [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].slice(0, 15).map(([raw]) => {
    const title = textContent(readTag(raw, 'title')).slice(0, 240);
    const description = textContent(readTag(raw, 'content:encoded') || readTag(raw, 'description') || readTag(raw, 'summary') || readTag(raw, 'content')).slice(0, 12000);
    let href = textContent(readTag(raw, 'link'));
    if (!href) href = raw.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?\s*>/i)?.[1] || '';
    let link = '';
    try {
      const url = new URL(href, feedUrl);
      if (url.protocol === 'https:' && url.hostname === allowedHost) link = url.href;
    } catch { /* malformed link */ }
    const published = textContent(readTag(raw, 'pubDate') || readTag(raw, 'published') || readTag(raw, 'updated'));
    const date = published ? new Date(published) : null;
    return { title, description, link, publishedAt: date && Number.isFinite(date.getTime()) ? date.toISOString() : null };
  }).filter(item => item.title && /[\u0600-\u06FF]/.test(item.title) && item.link);
}
async function fetchXml(url) {
  const response = await fetch(url, {
    headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8', 'User-Agent': 'TaleshTaxiNews/3.0' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const body = await response.text();
  if (body.length > 1500000) throw new Error('Feed exceeds 1.5 MB');
  return body;
}

const directory = join(process.cwd(), 'public', 'news');
await mkdir(directory, { recursive: true });
for (const [id, feed] of Object.entries(feeds)) {
  let items = [];
  let warning = '';
  for (const url of feed.urls) {
    try {
      items = parse(await fetchXml(url), url, feed.host);
      if (items.length) break;
    } catch (error) {
      warning = error instanceof Error ? error.message : String(error);
    }
  }
  const payload = { provider: id, providerLabel: feed.label, updatedAt: new Date().toISOString(), items: items.slice(0, 12), ...(items.length ? {} : { warning: warning || 'خبر فارسی در فید پیدا نشد.' }) };
  await writeFile(join(directory, id + '.json'), JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(id + ': ' + items.length + ' items');
}
