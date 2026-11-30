// Real backend composition (startBackend + HTTP server + repository + registry gate) with
// SIMULATED Google and secure store. Fictitious data only; no real Google, OpenAI or files.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  rmSync,
  readdirSync,
  readFileSync,
  statSync,
  existsSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  bootBackend,
  connectOwner,
  createFakeGoogle,
  memoryStore,
  TEST_ACCESS,
  TEST_REFRESH,
} from './helpers/backend-harness.mjs';
import {
  createFictitiousRegistry,
  originalRows,
  LEGACY_CODE,
} from './helpers/fictitious-registry.mjs';
import { resolveStorage } from '../server/backend.mjs';
import { backupRegistry, restoreRegistry } from '../server/registry-transfer.mjs';
import { loadInstallation, readIssuer, BackendLockError } from '../server/certificate-issuer.mjs';
import { SecureStoreUnavailableError } from '../server/secure-store-errors.mjs';
import { ensurePrivateDirectory, assertPrivateFiles } from '../server/file-permissions.mjs';

/** Real effective privacy on this OS: POSIX mode or Windows ACL. */
const assertPrivate = (path) =>
  statSync(path).isDirectory() ? ensurePrivateDirectory(path) : assertPrivateFiles([path]);

const workspace = () => mkdtempSync(join(tmpdir(), 'tea-backend-'));
const storageFor = (dataDir) =>
  resolveStorage({
    env: {
      GOOGLE_DRIVE_FOLDER_ID: 'TEST-FOLDER',
      GOOGLE_SPREADSHEET_ID: 'TEST-SHEET',
      PORTAL_TEA_DATA_DIR: dataDir,
    },
  });
function filesUnder(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath ?? e.path, e.name));
}

test('backend startup with simulated Google: OAuth, secure store only, restart restores, disconnect clears; no empty registry created', async () => {
  const root = workspace();
  const dataDir = join(root, 'data');
  const google = createFakeGoogle();
  const store = memoryStore();
  try {
    let backend = await bootBackend({ dataDir, google, createStore: store.create });
    try {
      await assertPrivate(dataDir);
      assert.equal(backend.gate.status().state, 'absent');
      const local = await connectOwner(backend);
      assert.match(local.html, /Google conectado/);
      assert.match(local.html, /almacén seguro simulado/);
      assert.match(local.html, /Registro de certificados de equipos/);
      assert.match(local.html, /Crear registro nuevo y habilitar emisión/);
      assert.match(local.html, /no impiden que otra máquina independiente emita/);
      const saved = JSON.stringify(store.state.value);
      assert.ok(saved.includes(TEST_REFRESH));
      assert.ok(!saved.includes(TEST_ACCESS), 'access tokens never persisted');
      for (const file of filesUnder(dataDir)) {
        const text = readFileSync(file, 'latin1');
        assert.ok(
          !text.includes('TEST-REFRESH') && !text.includes('TEST-ACCESS'),
          `${file} has no tokens`,
        );
      }
      assert.equal(
        existsSync(storageFor(dataDir).paths.registry),
        false,
        'no registry auto-created',
      );
      await assert.rejects(
        bootBackend({ dataDir, google, createStore: store.create }),
        BackendLockError,
        'one backend per data directory',
      );
      const cookie = local.cookie;
      await backend.stop();
      backend = await bootBackend({ dataDir, google, createStore: store.create });
      const restored = await backend.invoke('/', { headers: { Cookie: cookie } });
      assert.match(await restored.text(), /Google conectado/);
      const again = await connectOwner(backend);
      assert.equal((await again.post('/api/google/disconnect')).status, 200);
      assert.equal(store.state.value, null);
    } finally {
      await backend.stop();
    }
    const failing = memoryStore();
    await assert.rejects(
      bootBackend({
        dataDir: join(root, 'other'),
        google,
        createStore: async () => {
          throw new SecureStoreUnavailableError('ALMACÉN NO DISPONIBLE');
        },
      }),
      SecureStoreUnavailableError,
    );
    assert.equal(failing.state.saves, 0);
    assert.ok(google.calls.every((c) => new URL(c.url).hostname.endsWith('googleapis.com')));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('absent registry with certificates in Sheets: no Sheets-only state, downloads or issuance; creation refused', async () => {
  const root = workspace();
  const dataDir = join(root, 'data');
  const google = createFakeGoogle();
  const backend = await bootBackend({ dataDir, google, createStore: memoryStore().create });
  try {
    const local = await connectOwner(backend);
    assert.equal((await local.post('/api/google/prepare')).status, 200);
    google.projectCertificate('b1111111-1111-4111-8111-111111111111', LEGACY_CODE);
    const enable = await local.post('/api/google/registry/enable', { confirm: 'single-issuer' });
    assert.equal(enable.status, 409);
    assert.match(await enable.text(), /Sheets ya contiene certificados emitidos/);
    assert.equal(existsSync(storageFor(dataDir).paths.registry), false);
    const check = await local.post('/api/google/registry/check');
    assert.equal(check.status, 409);
    const open = await local.post('/api/google/open');
    const ticket = new URL(open.headers.get('location')).searchParams.get('conexion');
    const bridge = await backend.invoke('/api/persistence/connect', {
      method: 'POST',
      headers: { Origin: backend.config.portalOrigin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket }),
    });
    const portalCookie = bridge.headers.get('set-cookie').split(';')[0];
    const state = await backend.invoke('/api/persistence/state', {
      headers: { Cookie: portalCookie },
    });
    assert.equal(state.status, 503);
    assert.match(
      (await state.json()).error,
      /registro canónico de certificados no está disponible/,
    );
    const pdf = await backend.invoke(
      '/api/persistence/certificates/b1111111-1111-4111-8111-111111111111',
      {
        headers: { Cookie: portalCookie },
      },
    );
    assert.equal(pdf.status, 503);
  } finally {
    await backend.stop();
    rmSync(root, { recursive: true, force: true });
  }
});

test('enabling requires CSRF, accreditation role and explicit single-issuer confirmation; new namespace creates registry once', async () => {
  const root = workspace();
  const dataDir = join(root, 'data');
  const google = createFakeGoogle();
  const backend = await bootBackend({ dataDir, google, createStore: memoryStore().create });
  try {
    const local = await connectOwner(backend);
    const forged = await backend.invoke('/api/google/registry/enable', {
      method: 'POST',
      headers: {
        Cookie: local.cookie,
        Origin: backend.config.origin,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ csrf: 'WRONG', confirm: 'single-issuer' }),
    });
    assert.equal(forged.status, 403);
    assert.equal((await local.post('/api/google/registry/enable')).status, 400);
    assert.equal(existsSync(storageFor(dataDir).paths.registry), false);
    const enabled = await local.post('/api/google/registry/enable', { confirm: 'single-issuer' });
    assert.equal(enabled.status, 200);
    assert.match(await enabled.text(), /Emisión habilitada en este equipo/);
    const paths = storageFor(dataDir).paths;
    await assertPrivate(paths.registry);
    assert.equal(readIssuer(paths.issuer, storageFor(dataDir).namespace).origin, 'new');
    assert.equal(
      (await local.post('/api/google/registry/enable', { confirm: 'single-issuer' })).status,
      409,
    );
  } finally {
    await backend.stop();
    rmSync(root, { recursive: true, force: true });
  }
});

test('destination start: restored registry is readable, authorise Google, reconcile, then enable; corrupt registry stays blocked and untouched', async () => {
  const root = workspace();
  const source = storageFor(join(root, 'origen'));
  const target = storageFor(join(root, 'destino'));
  const google = createFakeGoogle();
  try {
    await ensurePrivateDirectory(source.directory);
    const { legacyId, issued } = createFictitiousRegistry(source.paths.registry);
    const original = originalRows(source.paths.registry);
    const backup = await backupRegistry({
      paths: source.paths,
      namespace: source.namespace,
      installation: loadInstallation(source.paths.installation),
      handover: true,
    });
    await ensurePrivateDirectory(target.directory);
    await restoreRegistry({
      paths: target.paths,
      namespace: target.namespace,
      installation: loadInstallation(target.paths.installation),
      backupFile: backup.file,
      manifestFile: backup.manifest,
    });
    let backend = await bootBackend({
      dataDir: target.directory,
      google,
      createStore: memoryStore().create,
    });
    try {
      const status = backend.gate.status();
      assert.equal(status.state, 'restored');
      assert.equal(status.canRead, true);
      assert.equal(status.canIssue, false);
      assert.throws(() => backend.gate.assertCanIssue([]), /No se puede emitir/);
      const local = await connectOwner(backend);
      assert.match(local.html, /Registro restaurado y verificado/);
      await local.post('/api/google/prepare');
      google.projectCertificate(legacyId, LEGACY_CODE);
      google.projectCertificate(issued[0].id, 'PEMP-2026-999');
      const mismatch = await local.post('/api/google/registry/enable', {
        confirm: 'single-issuer',
      });
      assert.equal(mismatch.status, 409);
      assert.match(await mismatch.text(), /PEMP-2026-999/);
      assert.equal(backend.gate.status().state, 'restored');
    } finally {
      await backend.stop();
    }
    const fresh = createFakeGoogle();
    backend = await bootBackend({
      dataDir: target.directory,
      google: fresh,
      createStore: memoryStore().create,
    });
    try {
      const local = await connectOwner(backend);
      await local.post('/api/google/prepare');
      fresh.projectCertificate(legacyId, LEGACY_CODE);
      fresh.projectCertificate(issued[0].id, issued[0].code);
      const check = await local.post('/api/google/registry/check');
      const report = await check.text();
      assert.equal(check.status, 200);
      assert.match(
        report,
        /3 certificados en el registro \(1 con formato histórico\), 2 en Sheets; 1 pendientes/,
      );
      const enabled = await local.post('/api/google/registry/enable', { confirm: 'single-issuer' });
      assert.equal(enabled.status, 200);
      assert.equal(backend.gate.status().state, 'active');
      backend.gate.assertCanIssue([{ id: legacyId, code: LEGACY_CODE }]);
      assert.throws(
        () => backend.gate.assertCanIssue([{ id: 'otro', code: 'PEMP-2026-777' }]),
        /no concilia/,
      );
      assert.deepEqual(originalRows(target.paths.registry), original);
    } finally {
      await backend.stop();
    }
    const corruptDir = join(root, 'corrupto');
    const corrupt = storageFor(corruptDir);
    await ensurePrivateDirectory(corruptDir);
    writeFileSync(corrupt.paths.registry, 'NOT A DATABASE', { mode: 0o600 });
    backend = await bootBackend({
      dataDir: corruptDir,
      google: createFakeGoogle(),
      createStore: memoryStore().create,
    });
    try {
      const status = backend.gate.status();
      assert.equal(status.state, 'unverifiable');
      assert.equal(status.canRead, false);
      assert.equal(status.canEnable, false);
      const local = await connectOwner(backend);
      assert.equal(
        (await local.post('/api/google/registry/enable', { confirm: 'single-issuer' })).status,
        409,
      );
      assert.equal(
        readFileSync(corrupt.paths.registry, 'utf8'),
        'NOT A DATABASE',
        'never overwritten or deleted',
      );
    } finally {
      await backend.stop();
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
