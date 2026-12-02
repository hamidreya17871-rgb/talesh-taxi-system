import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { onRequestGet } from '../functions/api/news.js';

const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async (input, init = {}) => {
    const requestUrl = String(input);
    if (requestUrl.includes('/auth/v1/user')) return new Response(JSON.stringify({ id: '00000000-0000-4000-8000-000000000001' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (requestUrl.includes('/rest/v1/daily_information_sources')) {
      const parsed = new URL(requestUrl);
      const sourceId = (parsed.searchParams.get('id') || '').replace('eq.', '');
      const sources = {
        '00000000-0000-4000-8000-000000000003': { id: sourceId, name: 'کانال آزمایشی ایتا', platform: 'eitaa', channel_url: 'https://eitaa.com/test_channel', feed_url: null },
        '00000000-0000-4000-8000-000000000004': { id: sourceId, name: 'فید آزمایشی', platform: 'rss', channel_url: null, feed_url: 'https://news.example.com/rss.xml' },
        '00000000-0000-4000-8000-000000000005': { id: sourceId, name: 'فید نامعتبر', platform: 'rss', channel_url: null, feed_url: 'http://127.0.0.1/private' },
      };
      return new Response(JSON.stringify(sources[sourceId] ? [sources[sourceId]] : []), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (requestUrl.includes('eitaa.com/')) return new Response('<div class="js-widget_message_wrap"><div class="js-widget_message" data-post="42"><div class="js-message_text">خبر آزمایشی ایتا</div><time datetime="2026-12-02T10:00:00Z">امروز</time></div></div>', { status: 200, headers: { 'Content-Type': 'text/html' } });
    return new Response(`<?xml version="1.0"?>
    <rss><channel>
      <item>
        <title><![CDATA[خبر آزمایشی تالش]]></title>
        <link>https://www.irna.ir/news/12345/test</link>
        <description><![CDATA[متن خبر &amp; توضیح]]></description>
        <pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate>
      </item>
      <item><title>پیوند خارج از دامنه</title><link>https://evil.example/fake</link></item>
    </channel></rss>`, { status: 200, headers: { 'Content-Type': 'application/rss+xml' } });
  };

  const response = await onRequestGet({ request: new Request('https://talesh.example/api/news?provider=irna', { headers: { Authorization: 'Bearer test-token' } }) });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.provider, 'irna');
  assert.equal(payload.items.length, 1, 'Only links on the selected official news host may be displayed');
  assert.equal(payload.items[0].title, 'خبر آزمایشی تالش');
  assert.equal(payload.items[0].description, 'متن خبر & توضیح');
  assert.equal(payload.items[0].link, 'https://www.irna.ir/news/12345/test');

  const invalid = await onRequestGet({ request: new Request('https://talesh.example/api/news?provider=arbitrary') });
  assert.equal(invalid.status, 400, 'Unknown providers must be rejected unless a validated custom feed is supplied');

  const eitaa = await onRequestGet({ request: new Request('https://talesh.example/api/news?sourceId=00000000-0000-4000-8000-000000000003', { headers: { Authorization: 'Bearer test-token' } }) });
  assert.equal(eitaa.status, 200);
  const eitaaPayload = await eitaa.json();
  assert.equal(eitaaPayload.items.length, 1, 'Public Eitaa channel messages must be parsed');
  assert.equal(eitaaPayload.items[0].title, 'خبر آزمایشی ایتا');
  assert.equal(eitaaPayload.items[0].link, 'https://eitaa.com/test_channel/42');

  const customFeed = await onRequestGet({ request: new Request('https://talesh.example/api/news?sourceId=00000000-0000-4000-8000-000000000004', { headers: { Authorization: 'Bearer test-token' } }) });
  assert.equal(customFeed.status, 200, 'A validated HTTPS custom RSS feed must be readable');
  const blockedFeed = await onRequestGet({ request: new Request('https://talesh.example/api/news?sourceId=00000000-0000-4000-8000-000000000005', { headers: { Authorization: 'Bearer test-token' } }) });
  assert.equal(blockedFeed.status, 502, 'Non-HTTPS and literal private-network feed targets must be rejected');
  const driverCustomFeed = await onRequestGet({ request: new Request('https://talesh.example/api/news?sourceId=00000000-0000-4000-8000-000000000004', { headers: { Authorization: 'Bearer test-token' } }) });
  assert.equal(driverCustomFeed.status, 200, 'Any authenticated user may read an enabled source through row-level security');
  const arbitraryFeed = await onRequestGet({ request: new Request('https://talesh.example/api/news?feedUrl=https%3A%2F%2Fnews.example.com%2Frss.xml', { headers: { Authorization: 'Bearer test-token' } }) });
  assert.equal(arbitraryFeed.status, 400, 'The endpoint must not accept arbitrary feed URLs from request parameters');
  const unauthenticated = await onRequestGet({ request: new Request('https://talesh.example/api/news?provider=irna') });
  assert.equal(unauthenticated.status, 401, 'News proxy must reject unauthenticated requests');

  const panel = await readFile(new URL('../src/components/DailyInformationPanel.tsx', import.meta.url), 'utf8');
  const newsFunction = await readFile(new URL('../functions/api/news.js', import.meta.url), 'utf8');
  assert.match(panel, /setInterval\(\(\) => void loadNews\(provider\), 60_000\)/);
  assert.match(panel, /daily_information_settings/);
  assert.match(panel, /daily_information_sources/);
  assert.match(panel, /افزودن کانال/);
  assert.match(panel, /سروش‌پلاس/);
  assert.match(panel, /sourceId: source\.id/);
  assert.match(panel, /Asia\/Tehran/);
  assert.match(panel, /Hashtpar&country=Iran&method=7/);
  assert.match(panel, /talesh-taxi-system\.pages\.dev\/api\/news/);
  assert.match(newsFunction, /Access-Control-Allow-Origin/);
  assert.match(newsFunction, /requireAuthenticatedUser/);
  assert.match(newsFunction, /loadEnabledNewsSource/);
  assert.doesNotMatch(newsFunction, /requireNewsManager/);
  assert.match(newsFunction, /if \(cache\)[\s\S]*?const cached = await cache\.match\(cacheKey\)/);
  assert.match(newsFunction, /onRequestOptions/);

  const migration = await readFile(new URL('../supabase/migrations/20261202100000_daily_information_and_driver_official_letters.sql', import.meta.url), 'utf8');
  const sourceMigration = await readFile(new URL('../supabase/migrations/20261202130000_news_sources_and_channel_management.sql', import.meta.url), 'utf8');
  assert.match(sourceMigration, /daily_information_sources/);
  assert.match(sourceMigration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sourceMigration, /daily_information_sources_insert_manager/);
  assert.match(sourceMigration, /news_source_id uuid/);
  const dispatch = await readFile(new URL('../src/components/DriverLetterDispatch.tsx', import.meta.url), 'utf8');
  const driverInbox = await readFile(new URL('../src/components/DriverOfficialLetters.tsx', import.meta.url), 'utf8');
  assert.match(migration, /message_type IN \('message', 'official_letter'\)/);
  assert.match(migration, /p\.is_secretariat_expert = true/);
  assert.match(migration, /COALESCE\(p\.is_disciplinary_committee, false\) = false/);
  assert.match(dispatch, /profile\.is_disciplinary_committee !== true/);
  assert.match(migration, /v_letter\.status <> 'صادر شده'/);
  assert.match(migration, /driver_read_delivered_letter_attachments/);
  assert.match(migration, /news_provider IN \('irna', 'isna', 'mehr'\)/);
  assert.match(migration, /ON DELETE RESTRICT/);
  assert.match(migration, /message_type = 'official_letter'/);
  assert.match(migration, /char_length\(letter_body\) <= 20000/);
  assert.match(migration, /jsonb_array_length\(attachments\) <= 20/);
  assert.match(dispatch, /recipient_driver_id: selectedDriver/);
  assert.match(dispatch, /eq\('role', 'driver'\)/);
  assert.match(dispatch, /eq\('is_active', true\)/);
  assert.match(dispatch, /eq\('approval_status', 'approved'\)/);
  assert.match(dispatch, /message_type: 'official_letter'/);
  assert.match(dispatch, /letter\.status === 'صادر شده'/);
  assert.match(driverInbox, /driver_message_reads/);
  assert.match(driverInbox, /createSignedUrl/);
  assert.match(driverInbox, /letter_body/);
  console.log('Daily information and official driver letter regression checks passed.');
} finally {
  globalThis.fetch = originalFetch;
}
