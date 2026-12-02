import assert from 'node:assert/strict';
import { onRequestGet } from '../functions/api/news.js';
import { readFile } from 'node:fs/promises';

const [newsMigration, dashboard, app] = await Promise.all([
  readFile('supabase/migrations/20261203160000_news_sources_and_channel_management.sql', 'utf8'),
  readFile('src/components/Dashboard.tsx', 'utf8'),
  readFile('src/App.tsx', 'utf8'),
]);
assert.ok(newsMigration.includes("CREATE POLICY daily_information_sources_insert_system_admin"), 'News source writes must use system-admin-only policy');
assert.ok(newsMigration.includes("public.current_app_role() = 'admin'"), 'News source management must match the live system-admin permission');
assert.ok(!newsMigration.includes("CREATE POLICY daily_information_sources_insert_manager"), 'Manager role must not gain source-management access');
assert.ok(dashboard.includes("DailyInformationPanel canManage={canManageNews}"), 'Dashboard must use the explicit news permission');
assert.ok(app.includes("canManageNews={profile.role === 'admin'}"), 'Only the system admin should see source-management controls');

const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes('/auth/v1/user')) {
      return new Response(JSON.stringify({ id: '00000000-0000-4000-8000-000000000001' }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url === 'https://www.irna.ir/rss') {
      return new Response(`<?xml version="1.0"?>
        <rss><channel>
          <item><title>خبر فارسی آزمایشی تالش</title><link>https://www.irna.ir/news/1/test</link></item>
          <item><title>Breaking news in English</title><link>https://www.irna.ir/news/2/test</link></item>
        </channel></rss>`, { status: 200, headers: { 'Content-Type': 'application/rss+xml' } });
    }
    throw new Error('Unexpected fetch target: ' + url);
  };

  const response = await onRequestGet({
    request: new Request('https://talesh.example/api/news?provider=irna', {
      headers: { Authorization: 'Bearer test-token' },
    }),
  });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.items.length, 1, 'English-only headlines must be excluded');
  assert.equal(payload.items[0].title, 'خبر فارسی آزمایشی تالش');

  const unauthenticated = await onRequestGet({
    request: new Request('https://talesh.example/api/news?provider=irna'),
  });
  assert.equal(unauthenticated.status, 401, 'News API must reject unauthenticated requests');

  console.log('Persian-only news feed checks passed.');
} finally {
  globalThis.fetch = originalFetch;
}
