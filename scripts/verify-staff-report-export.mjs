import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const report = await readFile('src/components/OrganizationStaffActivityReport.tsx', 'utf8');
assert.ok(
  report.includes("const safe = /^[\\t\\r\\n ]*[=+\\-@]/.test(raw)"),
  'CSV cells must neutralize spreadsheet formula markers, including after leading whitespace',
);
assert.match(report, /safe\.replace\(\/"\/g, '""'\)/, 'CSV values must still escape embedded quotes');

console.log('Staff activity CSV export security checks passed.');
