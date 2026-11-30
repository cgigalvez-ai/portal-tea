// REAL operating-system check (not part of npm test): uses this machine's secure store
// (macOS Keychain, Windows DPAPI, Linux Secret Service) and real file permissions with
// FICTITIOUS data in a temporary folder. Google is simulated; nothing real is contacted.
// Every entry it writes is deleted before finishing.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createSecureSessionStore } from '../server/session-store.mjs';
import {
  ensurePrivateDirectory,
  assertPrivateFiles,
  PrivateStorageError,
} from '../server/file-permissions.mjs';
import {
  bootBackend,
  connectOwner,
  createFakeGoogle,
  TEST_REFRESH,
} from './helpers/backend-harness.mjs';

const root = mkdtempSync(join(tmpdir(), 'tea-os-smoke-'));
const report = [];
try {
  // 1. Private directory with real permissions.
  const dataDir = join(root, 'data');
  await ensurePrivateDirectory(dataDir);
  await ensurePrivateDirectory(dataDir);
  report.push(`permisos privados del directorio verificados (${process.platform})`);
  const broad = join(root, 'amplio');
  mkdirSync(broad, process.platform === 'win32' ? {} : { mode: 0o755 });
  // Existing folder with inherited (Windows) or 0755 (POSIX) permissions must be refused.
  await assert.rejects(ensurePrivateDirectory(broad), PrivateStorageError);
  report.push('directorio con permisos heredados o amplios rechazado');

  // 2. Secure store: write, read, delete with fictitious data.
  const namespace = `SELFTEST-${randomUUID()}`;
  const store = await createSecureSessionStore({ directory: dataDir, namespace });
  try {
    assert.equal(await store.load(), null);
    await store.save({ test: 'TEST-ONLY-NO-GOOGLE-CREDENTIALS-ñ' });
    assert.deepEqual(await store.load(), { test: 'TEST-ONLY-NO-GOOGLE-CREDENTIALS-ñ' });
    for (const name of readdirSync(dataDir)) {
      const path = join(dataDir, name);
      try {
        assert.ok(
          !readFileSync(path, 'latin1').includes('TEST-ONLY-NO-GOOGLE'),
          `${name} sin texto plano`,
        );
      } catch (error) {
        if (error.code !== 'EISDIR') throw error;
      }
    }
    if (process.platform === 'win32') {
      await assertPrivateFiles(readdirSync(dataDir).map((n) => join(dataDir, n)));
      report.push('ACL efectivas del archivo DPAPI: solo usuario actual y SYSTEM');
    }
  } finally {
    await store.clear();
  }
  assert.equal(await store.load(), null);
  report.push(`almacén seguro real (${store.label}): escritura, lectura y eliminación`);

  // 3. Real backend startup with the real store and simulated Google.
  const google = createFakeGoogle();
  const env = { GOOGLE_DRIVE_FOLDER_ID: `SELFTEST-${randomUUID()}` };
  let backend = await bootBackend({ dataDir, google, env });
  let cookie;
  try {
    const local = await connectOwner(backend);
    cookie = local.cookie;
    for (const name of readdirSync(dataDir, { recursive: true })) {
      try {
        assert.ok(!readFileSync(join(dataDir, name), 'latin1').includes(TEST_REFRESH));
      } catch (error) {
        if (error.code !== 'EISDIR') throw error;
      }
    }
  } finally {
    await backend.stop();
  }
  backend = await bootBackend({ dataDir, google, env });
  try {
    const restored = await backend.invoke('/', { headers: { Cookie: cookie } });
    assert.match(await restored.text(), /Google conectado/);
    const local = await connectOwner(backend);
    assert.equal((await local.post('/api/google/disconnect')).status, 200);
    assert.equal(await backend.config.sessionStore.load(), null);
  } finally {
    await backend.stop();
  }
  report.push(
    'backend real con almacén real: conexión simulada, reinicio restaurado y desconexión',
  );
  console.log(`PASS ${process.platform}/${process.arch}:\n- ${report.join('\n- ')}`);
} finally {
  rmSync(root, { recursive: true, force: true });
}
