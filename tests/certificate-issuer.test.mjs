// Single-issuer gate states and local lock with FICTITIOUS registries in temporary folders.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync, unlinkSync } from 'node:fs';
import { tmpdir, hostname } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { registryPaths } from '../server/data-paths.mjs';
import {
  acquireBackendLock,
  BackendLockError,
  loadInstallation,
  openCertificateGate,
  writePrivateJson,
} from '../server/certificate-issuer.mjs';
import { createFictitiousRegistry, actor, LEGACY_CODE } from './helpers/fictitious-registry.mjs';
import { ensurePrivateDirectory } from '../server/file-permissions.mjs';

const NS = '0123456789abcdef';
async function setup({ registry = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'tea-issuer-'));
  const paths = registryPaths(join(root, 'data'), NS);
  await ensurePrivateDirectory(paths.directory);
  const created = registry ? createFictitiousRegistry(paths.registry) : {};
  const installation = loadInstallation(paths.installation);
  const open = () => openCertificateGate({ paths, namespace: NS, installation });
  const issuer = (state, installationId = installation.id) =>
    writePrivateJson(paths.issuer, {
      version: 1,
      namespace: NS,
      installationId,
      state,
      origin: 'test',
    });
  return {
    root,
    paths,
    installation,
    open,
    issuer,
    ...created,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

test('gate states: only an active issuer of this installation may allocate; every state keeps or blocks reads explicitly', async () => {
  const s = await setup();
  try {
    const expectations = [
      [undefined, 'unadopted', true, false, true],
      ['active', 'active', true, true, false],
      ['restored', 'restored', true, false, true],
      ['suspended', 'suspended', true, false, true],
      ['retired', 'retired', true, false, false],
    ];
    for (const [written, state, canRead, canIssue, canEnable] of expectations) {
      if (written) s.issuer(written);
      const gate = await s.open();
      try {
        assert.deepEqual(
          {
            state: gate.status().state,
            canRead: gate.status().canRead,
            canIssue: gate.status().canIssue,
            canEnable: gate.status().canEnable,
          },
          { state, canRead, canIssue, canEnable },
          state,
        );
      } finally {
        gate.close();
      }
    }
    s.issuer('active', randomUUID());
    const foreign = await s.open();
    assert.equal(foreign.status().state, 'foreign');
    assert.throws(() => foreign.assertCanIssue([]), /No se puede emitir/);
    foreign.close();
    s.issuer('active');
    const active = await s.open();
    active.assertCanIssue([{ id: s.legacyId, code: LEGACY_CODE }]);
    assert.throws(
      () => active.assertCanIssue([{ id: randomUUID(), code: 'PEMP-2026-050' }]),
      /no concilia/,
    );
    active.close();
    const before = readFileSync(s.paths.registry);
    unlinkSync(s.paths.registry);
    const missing = await s.open();
    assert.equal(missing.status().state, 'missing');
    assert.equal(missing.status().canRead, false);
    assert.equal(missing.status().canEnable, false);
    await assert.rejects(
      missing.enable({ projection: [], actor, confirm: true }),
      /falta el registro/,
    );
    assert.equal(existsSync(s.paths.registry), false, 'never recreated empty');
    missing.close();
    writeFileSync(s.paths.registry, before, { mode: 0o600 });
    writeFileSync(s.paths.issuer, '{"version":9}', { mode: 0o600 });
    const invalid = await s.open();
    assert.equal(invalid.status().state, 'unverifiable');
    assert.equal(invalid.registry, undefined);
    invalid.close();
  } finally {
    s.cleanup();
  }
});

test('enabling an existing registry needs role, confirmation and full reconciliation; unadopted current issuer keeps its codes', async () => {
  const s = await setup();
  try {
    const gate = await s.open();
    const projection = [
      { id: s.legacyId, code: LEGACY_CODE },
      ...s.issued.map((r) => ({ id: r.id, code: r.code })),
    ];
    await assert.rejects(
      gate.enable({ projection, actor: { ...actor, canAccreditEquipment: false }, confirm: true }),
      /autorizada/,
    );
    await assert.rejects(gate.enable({ projection, actor, confirm: false }), /único emisor/);
    await assert.rejects(
      gate.enable({
        projection: [{ id: randomUUID(), code: 'PEMP-2026-900' }],
        actor,
        confirm: true,
      }),
      /No se habilitó/,
    );
    assert.equal(gate.status().state, 'unadopted');
    assert.equal((await gate.enable({ projection, actor, confirm: true })).state, 'active');
    assert.deepEqual(
      gate.registry
        .records()
        .map((r) => r.code)
        .sort(),
      [LEGACY_CODE, 'PEMP-2026-001', 'PEMP-2026-002'].sort(),
    );
    gate.close();
  } finally {
    s.cleanup();
  }
});

test('backend lock is exclusive per namespace, replaces only dead local holders and is released', async () => {
  const s = await setup({ registry: false });
  try {
    const release = acquireBackendLock(s.paths.lock);
    assert.throws(() => acquireBackendLock(s.paths.lock), BackendLockError);
    release();
    assert.equal(existsSync(s.paths.lock), false);
    writePrivateJson(s.paths.lock, { pid: 2 ** 22 + 12345, host: hostname(), purpose: 'backend' });
    const again = acquireBackendLock(s.paths.lock);
    again();
    writePrivateJson(s.paths.lock, {
      pid: 2 ** 22 + 12345,
      host: 'otro-equipo',
      purpose: 'backend',
    });
    assert.throws(() => acquireBackendLock(s.paths.lock), /Otra instancia/);
  } finally {
    s.cleanup();
  }
});
