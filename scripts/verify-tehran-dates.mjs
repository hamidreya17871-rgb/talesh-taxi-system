import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [transfer, missions, assignments, permit, format] = await Promise.all([
  readFile('src/components/VehicleOwnershipTransferPanel.tsx', 'utf8'),
  readFile('src/components/InspectionMissionsPanel.tsx', 'utf8'),
  readFile('src/components/TaxiLineAssignments.tsx', 'utf8'),
  readFile('src/components/TaxiPermitPage.tsx', 'utf8'),
  readFile('src/lib/format.ts', 'utf8'),
]);

assert.match(transfer, /timeZone: 'Asia\/Tehran'/, 'Transfer effective date must use Tehran calendar day');
assert.match(missions, /function tehranDateTimeToIso[\s\S]*?\+03:30/, 'Inspection schedule must interpret datetime-local input in Tehran time');
assert.match(missions, /p_scheduled_for: scheduledAt/, 'Inspection RPC must receive the normalized Tehran timestamp');
assert.doesNotMatch(missions, /p_scheduled_for: new Date\(scheduledFor\)/, 'Browser timezone must not control inspection scheduling');
assert.match(assignments, /toLocaleString\('fa-IR', \{ timeZone: 'Asia\/Tehran' \}\)/, 'Assignment history must display Tehran time');
assert.match(permit, /timeZone: 'Asia\/Tehran'/, 'Permit birth-date validation must use Tehran calendar day');

assert.ok(format.includes("if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(isoDate))"), 'Date-only database values must remain unchanged');
assert.match(format, /timeZone: 'Asia\\/Tehran'/, 'Timestamp rendering must use Tehran calendar date');

console.log('Tehran timezone workflow checks passed.');
