import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { onRequestGet } from '../functions/api/news.js';

const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async () => new Response(`<?xml version="1.0"?>
    <rss><channel>
      <item>
        <title><![CDATA[خبر آزمایشی تالش]]></title>
        <link>https://www.irna.ir/news/12345/test</link>
        <description><![CDATA[متن خبر &amp; توضیح]]></description>
        <pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate>
      </item>
      <item><title>پیوند خارج از دامنه</title><link>https://evil.example/fake</link></item>
    </channel></rss>`, { status: 200, headers: { 'Content-Type': 'application/rss+xml' } });

  const response = await onRequestGet({ request: new Request('https://talesh.example/api/news?provider=irna') });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.provider, 'irna');
  assert.equal(payload.items.length, 1, 'Only links on the selected official news host may be displayed');
  assert.equal(payload.items[0].title, 'خبر آزمایشی تالش');
  assert.equal(payload.items[0].description, 'متن خبر & توضیح');
  assert.equal(payload.items[0].link, 'https://www.irna.ir/news/12345/test');

  const invalid = await onRequestGet({ request: new Request('https://talesh.example/api/news?provider=arbitrary') });
  assert.equal(invalid.status, 400, 'Unknown providers must be rejected; arbitrary feed URLs are not accepted');

  const panel = await readFile(new URL('../src/components/DailyInformationPanel.tsx', import.meta.url), 'utf8');
  const newsFunction = await readFile(new URL('../functions/api/news.js', import.meta.url), 'utf8');
  assert.match(panel, /setInterval\(\(\) => void loadNews\(provider\), 60_000\)/);
  assert.match(panel, /daily_information_settings/);
  assert.match(panel, /Asia\/Tehran/);
  assert.match(panel, /Hashtpar&country=Iran&method=7/);
  assert.match(panel, /talesh-taxi-system\.pages\.dev\/api\/news/);
  assert.match(newsFunction, /Access-Control-Allow-Origin/);
  assert.match(newsFunction, /onRequestOptions/);

  const migration = await readFile(new URL('../supabase/migrations/20261202100000_daily_information_and_driver_official_letters.sql', import.meta.url), 'utf8');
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
