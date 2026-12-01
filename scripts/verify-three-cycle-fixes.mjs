import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const inspection = await readFile(new URL('../src/components/InspectionMissionsPanel.tsx', import.meta.url), 'utf8');
const android = await readFile(new URL('../.github/workflows/android-apk.yml', import.meta.url), 'utf8');
const ci = await readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');

assert.match(inspection, /function tehranDateTimeToIso\(value: string\): string \| null/);
assert.match(inspection, /p_scheduled_for: scheduledAt/);
assert.doesNotMatch(inspection, /new Date\(scheduledFor\)\.toISOString\(\)/);
assert.ok(inspection.includes('return new Date(`${value}:00+03:30`).toISOString();'));
assert.ok(inspection.includes('زمان برنامه‌ریزی‌شده (ساعت رسمی تهران)'));

assert.match(android, /VERSION_CODE=\$\(\(20261201 \+ GITHUB_RUN_NUMBER \* 1000 \+ GITHUB_RUN_ATTEMPT\)\)/);
assert.match(android, /ANDROID_VERSION_CODE=\$\{VERSION_CODE\}/);
assert.match(android, /aapt" dump badging/);
assert.match(android, /versionCode \$\{VERSION_CODE\}/);

assert.match(ci, /node scripts\/verify-three-cycle-fixes\.mjs/);

console.log('Android upgrade-version and Tehran-time regression checks passed.');
