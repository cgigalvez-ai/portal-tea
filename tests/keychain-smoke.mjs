// Explicit local integration check: only fake data is written, read and deleted.
import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createKeychainSessionStore } from '../server/session-store.mjs';
const namespace = `SELFTEST-${crypto.randomUUID()}`;
const store = await createKeychainSessionStore(
  join(homedir(), 'Library', 'Application Support', 'PORTAL TEA'),
  namespace,
);
try {
  assert.equal(await store.load(), null);
  await store.save({ test: 'TEST-ONLY-NO-GOOGLE-CREDENTIALS' });
  assert.deepEqual(await store.load(), { test: 'TEST-ONLY-NO-GOOGLE-CREDENTIALS' });
} finally {
  await store.clear();
}
assert.equal(await store.load(), null);
console.log('Llavero: escritura, recuperación y eliminación verificadas con datos ficticios.');
