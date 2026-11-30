// Registry verification, backup, restore and retirement with FICTITIOUS data in temporary folders.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  inspectRegistry,
  reconcileRegistry,
  projectionFromData,
} from '../server/registry-integrity.mjs';
import { backupRegistry, restoreRegistry, retireIssuer } from '../server/registry-transfer.mjs';
import { registryPaths } from '../server/data-paths.mjs';
import { loadInstallation, readIssuer } from '../server/certificate-issuer.mjs';
import { createCertificateRegistry } from '../server/certificate-registry.mjs';
import { equipmentFixture } from './fixtures/equipment.ts';
import {
  createFictitiousRegistry,
  originalRows,
  actor,
  LEGACY_CODE,
} from './helpers/fictitious-registry.mjs';
import { ensurePrivateDirectory, assertPrivateFiles } from '../server/file-permissions.mjs';

/** Real effective privacy on this OS: POSIX mode or Windows ACL. */
const assertPrivate = (path) =>
  statSync(path).isDirectory() ? ensurePrivateDirectory(path) : assertPrivateFiles([path]);

const NS = 'a1b2c3d4e5f60718';
function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'tea-registry-'));
  const source = registryPaths(join(root, 'origen'), NS);
  const target = registryPaths(join(root, 'destino'), NS);
  return { root, source, target, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}
async function seeded(w) {
  await ensurePrivateDirectory(w.source.directory);
  const created = createFictitiousRegistry(w.source.registry);
  return { ...created, installation: loadInstallation(w.source.installation) };
}

test('inspection accepts historical TEA-EQ and current PEMP codes without writing and detects tampering', async () => {
  const w = workspace();
  try {
    const { issued } = await seeded(w);
    const before = readFileSync(w.source.registry);
    const report = inspectRegistry(w.source.registry);
    assert.equal(report.ok, true, report.errors.join(' '));
    assert.equal(report.certificates, 3);
    assert.equal(report.legacy, 1);
    assert.deepEqual(report.lastByYear, { 2026: 2 });
    assert.ok(report.codes.some((c) => c.code === LEGACY_CODE));
    assert.deepEqual(
      issued.map((r) => r.code),
      ['PEMP-2026-001', 'PEMP-2026-002'],
    );
    assert.ok(readFileSync(w.source.registry).equals(before), 'inspection never writes');
    const db = new DatabaseSync(w.source.registry);
    db.prepare("UPDATE certificates SET pdf=? WHERE code='PEMP-2026-002'").run(
      Buffer.from('%PDF-ALTERED'),
    );
    db.prepare("UPDATE counters SET value=1 WHERE year='2026'").run();
    db.close();
    const tampered = inspectRegistry(w.source.registry);
    assert.equal(tampered.ok, false);
    assert.ok(tampered.errors.some((e) => /PEMP-2026-002: el PDF no coincide/.test(e)));
    assert.ok(tampered.errors.some((e) => /contador 2026 es inferior/.test(e)));
    writeFileSync(join(w.root, 'garbage.sqlite'), 'NOT A DATABASE');
    assert.equal(inspectRegistry(join(w.root, 'garbage.sqlite')).ok, false);
  } finally {
    w.cleanup();
  }
});

test('reconciliation requires every Sheets code in the canonical registry; registry-only codes stay recoverable', () => {
  const registry = [
    { dossier: 'A', code: LEGACY_CODE },
    { dossier: 'B', code: 'PEMP-2026-001' },
  ];
  assert.deepEqual(reconcileRegistry(registry, [{ id: 'A', code: LEGACY_CODE }]).pending, [
    'PEMP-2026-001',
  ]);
  assert.equal(reconcileRegistry(registry, [{ id: 'A', code: LEGACY_CODE }]).ok, true);
  assert.match(
    reconcileRegistry(registry, [{ id: 'C', code: 'PEMP-2026-009' }]).errors[0],
    /no en el registro/,
  );
  assert.match(
    reconcileRegistry(registry, [{ id: 'C', code: 'PEMP-2026-001' }]).errors[0],
    /otro expediente/,
  );
  assert.match(
    reconcileRegistry(registry, [{ id: 'B', code: 'PEMP-2026-002' }]).errors[0],
    /otro código/,
  );
  assert.deepEqual(projectionFromData(null), []);
  assert.throws(() =>
    projectionFromData({ TEA_Expedientes: [['X', 't', 's', '1', '1', 'd', '{bad']] }),
  );
});

test('backup and restore preserve legacy and current codes, commands and PDF bytes; continue numbering', async () => {
  const w = workspace();
  try {
    const { installation } = await seeded(w);
    const original = originalRows(w.source.registry);
    const backup = await backupRegistry({
      paths: w.source,
      namespace: NS,
      installation,
      handover: true,
    });
    await assertPrivate(backup.file);
    assert.equal(readIssuer(w.source.issuer, NS).state, 'suspended');
    const manifest = JSON.parse(readFileSync(backup.manifest, 'utf8'));
    assert.equal(manifest.certificates, 3);
    assert.equal(manifest.legacy, 1);
    assert.ok(
      !readFileSync(backup.manifest, 'utf8').includes('DEMOSTRACIÓN'),
      'manifest has no personal data',
    );
    await ensurePrivateDirectory(w.target.directory);
    const destination = loadInstallation(w.target.installation);
    const restored = await restoreRegistry({
      paths: w.target,
      namespace: NS,
      installation: destination,
      backupFile: backup.file,
      manifestFile: backup.manifest,
    });
    assert.equal(restored.certificates, 3);
    assert.deepEqual(originalRows(w.target.registry), original);
    const issuer = readIssuer(w.target.issuer, NS);
    assert.equal(issuer.state, 'restored');
    assert.equal(issuer.installationId, destination.id);
    assert.notEqual(destination.id, installation.id);
    const registry = createCertificateRegistry(w.target.registry);
    try {
      const next = registry.issue(
        equipmentFixture(),
        {
          id: crypto.randomUUID(),
          action: 'acreditar-equipo',
          text: 'Se verificaron todos los requisitos y las evidencias del equipo',
        },
        actor,
        '2026-11-04T15:00:00.000Z',
      );
      assert.equal(next.code, 'PEMP-2026-003');
      assert.equal(registry.records().find((r) => r.code === LEGACY_CODE).code, LEGACY_CODE);
    } finally {
      registry.close();
    }
    assert.deepEqual(
      originalRows(w.target.registry).filter((r) => r.code !== 'PEMP-2026-003'),
      original,
      'opening and issuing never rewrites historical rows or bytes',
    );
    retireIssuer({ paths: w.source, namespace: NS });
    assert.equal(readIssuer(w.source.issuer, NS).state, 'retired');
    assert.throws(() => retireIssuer({ paths: w.source, namespace: NS }), /suspendido/);
  } finally {
    w.cleanup();
  }
});

test('restore refuses existing registries, foreign namespaces, altered files and mismatched manifests without side effects', async () => {
  const w = workspace();
  try {
    const { installation } = await seeded(w);
    const backup = await backupRegistry({ paths: w.source, namespace: NS, installation });
    assert.equal(readIssuer(w.source.issuer, NS), null, 'plain backup does not suspend');
    await ensurePrivateDirectory(w.target.directory);
    const destination = loadInstallation(w.target.installation);
    const restore = (extra = {}) =>
      restoreRegistry({
        paths: w.target,
        namespace: NS,
        installation: destination,
        backupFile: backup.file,
        manifestFile: backup.manifest,
        ...extra,
      });
    await assert.rejects(restore({ namespace: 'ffffffffffffffff' }), /otra carpeta u hoja/);
    const altered = join(w.root, 'altered.sqlite');
    writeFileSync(altered, readFileSync(backup.file));
    const db = new DatabaseSync(altered);
    db.prepare("UPDATE certificates SET pdf=? WHERE code='PEMP-2026-002'").run(
      Buffer.from('%PDF-ALTERED'),
    );
    db.close();
    await assert.rejects(restore({ backupFile: altered }), /no coincide con su manifiesto/);
    const manifest = JSON.parse(readFileSync(backup.manifest, 'utf8'));
    const forged = join(w.root, 'forged.manifest.json');
    writeFileSync(forged, JSON.stringify({ ...manifest, sha256: createHashOf(altered) }));
    await assert.rejects(
      restore({ backupFile: altered, manifestFile: forged }),
      /no superó la verificación: PEMP-2026-002: el PDF no coincide/,
    );
    await assert.rejects(restore({ backupFile: 'relativo.sqlite' }), /absolutas/);
    assert.equal(existsSync(w.target.registry), false);
    assert.equal(existsSync(w.target.issuer), false);
    await restore();
    const placed = readFileSync(w.target.registry);
    await assert.rejects(restore(), /No se sobrescribe ni se elimina/);
    assert.ok(readFileSync(w.target.registry).equals(placed), 'existing registry untouched');
  } finally {
    w.cleanup();
  }
});

function createHashOf(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

test('registry command line: status, handover backup, restore and confirmed retirement with fictitious data', async () => {
  const { runRegistryCommand } = await import('../server/registry-cli.mjs');
  const root = mkdtempSync(join(tmpdir(), 'tea-cli-'));
  const lines = [];
  const log = { log: (line) => lines.push(line) };
  const envFor = (dir) => ({
    GOOGLE_DRIVE_FOLDER_ID: 'TEST-FOLDER',
    GOOGLE_SPREADSHEET_ID: 'TEST-SHEET',
    PORTAL_TEA_DATA_DIR: join(root, dir),
  });
  try {
    const { resolveStorage } = await import('../server/backend.mjs');
    const source = resolveStorage({ env: envFor('origen') });
    await ensurePrivateDirectory(source.directory);
    createFictitiousRegistry(source.paths.registry);
    assert.equal(await runRegistryCommand(['status'], { env: envFor('origen'), log }), 0);
    assert.match(lines.at(-1), /^Estado: unadopted/);
    assert.equal(
      await runRegistryCommand(['backup', '--handover'], { env: envFor('origen'), log }),
      0,
    );
    const file = lines.find((l) => l.startsWith('Archivo: ')).slice(9);
    const manifest = lines.find((l) => l.startsWith('Manifiesto: ')).slice(12);
    assert.equal(
      await runRegistryCommand(['restore', '--backup', file, '--manifest', manifest], {
        env: envFor('destino'),
        log,
      }),
      0,
    );
    assert.match(lines.at(-1), /La emisión sigue bloqueada/);
    await assert.rejects(
      runRegistryCommand(['restore', '--backup', file, '--manifest', manifest], {
        env: envFor('destino'),
        log,
      }),
      /No se sobrescribe/,
    );
    assert.equal(await runRegistryCommand(['retire'], { env: envFor('origen'), log }), 64);
    assert.equal(
      await runRegistryCommand(['retire', '--confirm'], { env: envFor('origen'), log }),
      0,
    );
    assert.equal(await runRegistryCommand(['status'], { env: envFor('origen'), log }), 0);
    assert.match(lines.at(-1), /^Estado: retired/);
    assert.ok(!lines.join('\n').includes('DEMOSTRACIÓN'), 'no personal data printed');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
