import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [packageJson, lock] = await Promise.all([
  readFile('package.json', 'utf8').then(JSON.parse),
  readFile('package-lock.json', 'utf8').then(JSON.parse),
]);
const expectedIntegrity = 'sha512-8BPK2r+sKWC8sDinRwLwrFMq2lXTBBwzYYEB9LiCznfMurOi4FOvQflq3XOLGG+HPdMSVpe+k/s96+AtDEOgPg==';
assert.equal(packageJson.overrides?.['cross-spawn'], '7.1.2');
assert.equal(lock.packages?.['node_modules/cross-spawn']?.version, '7.1.2');
assert.equal(lock.packages?.['node_modules/cross-spawn']?.integrity, expectedIntegrity);
console.log('Patched cross-spawn dependency and lockfile integrity verified.');
