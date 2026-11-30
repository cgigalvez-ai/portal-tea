import { randomUUID, randomBytes } from 'node:crypto';
import {
  existsSync,
  openSync,
  writeSync,
  closeSync,
  readFileSync,
  unlinkSync,
  renameSync,
  fsyncSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { hostname } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createCertificateRegistry } from './certificate-registry.mjs';
import { inspectRegistry, reconcileRegistry } from './registry-integrity.mjs';
import { assertPrivateFiles } from './file-permissions.mjs';
import { PortalError } from './errors.mjs';

export class BackendLockError extends Error {}

function recoverJournal(path) {
  try {
    const db = new DatabaseSync(path);
    try {
      db.prepare('PRAGMA quick_check').all();
    } finally {
      db.close();
    }
  } catch {
    // Inspection below reports the registry as unverifiable.
  }
}

/** Atomic private JSON replacement inside the private data directory. */
export function writePrivateJson(path, value, { exclusive = false } = {}) {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  if (exclusive) {
    const fd = openSync(path, 'wx', 0o600);
    try {
      writeSync(fd, text);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    return;
  }
  const temporary = join(dirname(path), `.${randomBytes(6).toString('hex')}.tmp`);
  const fd = openSync(temporary, 'wx', 0o600);
  try {
    writeSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(temporary, path);
}
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

/** Random identity of this data directory. It is not a machine binding: copying the folder copies it. */
export function loadInstallation(path) {
  if (!existsSync(path)) {
    try {
      writePrivateJson(
        path,
        { version: 1, id: randomUUID(), createdAt: new Date().toISOString() },
        { exclusive: true },
      );
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  const value = readJson(path);
  if (value?.version !== 1 || !/^[0-9a-f-]{36}$/.test(value.id ?? ''))
    throw new Error('installation.json no es válido.');
  return value;
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};
/** One backend or registry tool per namespace and data directory. Stale locks of dead PIDs are replaced. */
export function acquireBackendLock(path, purpose = 'backend') {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writePrivateJson(
        path,
        { pid: process.pid, host: hostname(), purpose, startedAt: new Date().toISOString() },
        { exclusive: true },
      );
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        try {
          if (readJson(path).pid === process.pid) unlinkSync(path);
        } catch {
          // The lock already disappeared; nothing to release.
        }
      };
      process.once('exit', release);
      return release;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let holder;
      try {
        holder = readJson(path);
      } catch {
        throw new BackendLockError(
          'El bloqueo del backend no es legible. Comprueba que no haya otra instancia en ejecución.',
        );
      }
      if (holder.host === hostname() && Number.isSafeInteger(holder.pid) && !alive(holder.pid)) {
        unlinkSync(path);
        continue;
      }
      throw new BackendLockError(
        `Otra instancia (${holder.purpose ?? 'backend'}, PID ${holder.pid}) usa este registro. Detenla antes de continuar.`,
      );
    }
  }
  throw new BackendLockError('No se pudo obtener el bloqueo del backend.');
}

const STATES = new Set(['active', 'restored', 'suspended', 'retired']);
export function readIssuer(path, namespace) {
  if (!existsSync(path)) return null;
  const value = readJson(path);
  if (
    value?.version !== 1 ||
    value.namespace !== namespace ||
    !STATES.has(value.state) ||
    !/^[0-9a-f-]{36}$/.test(value.installationId ?? '')
  )
    throw new Error('El estado del emisor no es válido.');
  return value;
}

export const STATE_TEXT = {
  active: 'Emisión habilitada en este equipo. Cada emisión se concilia con Sheets.',
  unadopted:
    'Registro canónico verificado, pero la emisión aún no se habilitó en este equipo. Consultas y descargas disponibles; para emitir, verifica el registro y habilita la emisión.',
  restored:
    'Registro restaurado y verificado. Consultas y descargas disponibles; concilia con Sheets y habilita la emisión para emitir.',
  suspended:
    'Emisión suspendida por un respaldo de traslado. Consultas y descargas disponibles. No la reactives si el registro ya se restauró en otro equipo.',
  foreign:
    'El estado del emisor pertenece a otra instalación. Consultas y descargas disponibles; la emisión permanece bloqueada hasta confirmarla en este equipo.',
  retired:
    'Este equipo fue retirado como emisor. Consultas y descargas disponibles; nunca volverá a emitir.',
  absent:
    'No existe registro canónico en este equipo. Si Sheets tiene certificados, no se cargan expedientes ni descargas: restaura un respaldo verificado. Si no hay certificados, puedes crear un registro nuevo.',
  missing:
    'Este equipo era el emisor, pero falta el registro canónico. Emisión, consultas y descargas bloqueadas: restaura el respaldo verificado. No se creará un registro vacío.',
  unverifiable:
    'El registro canónico no pudo verificarse. Emisión, consultas y descargas de certificados bloqueadas; no se usan datos de Sheets como sustituto.',
};

/**
 * Canonical registry access with a single-issuer gate. Local markers prevent accidents in one
 * data directory; they do NOT guarantee uniqueness across two independent machines.
 */
export async function openCertificateGate({
  paths,
  namespace,
  installation,
  platform = process.platform,
  run,
  openRegistry = createCertificateRegistry,
}) {
  let state;
  let registry;
  let issuer = null;
  let details = [];
  const sensitive = () => [
    paths.registry,
    `${paths.registry}-journal`,
    paths.issuer,
    paths.installation,
  ];
  try {
    await assertPrivateFiles(sensitive(), { platform, run });
    issuer = readIssuer(paths.issuer, namespace);
  } catch (error) {
    state = 'unverifiable';
    details = [error.message];
  }
  if (!state) {
    if (!existsSync(paths.registry))
      state = issuer?.state === 'retired' ? 'retired' : issuer ? 'missing' : 'absent';
    else {
      // A hot journal left by an interrupted transaction is rolled back by SQLite on first
      // read-write access (standard recovery; committed rows are untouched) before inspection.
      if (existsSync(`${paths.registry}-journal`)) recoverJournal(paths.registry);
      const report = inspectRegistry(paths.registry, { full: false });
      if (!report.ok) {
        state = 'unverifiable';
        details = report.errors.slice(0, 5);
      } else {
        registry = openRegistry(paths.registry);
        state = !issuer
          ? 'unadopted'
          : issuer.state === 'retired'
            ? 'retired'
            : issuer.installationId !== installation.id
              ? 'foreign'
              : issuer.state;
      }
    }
  }
  const status = () => ({
    state,
    message: STATE_TEXT[state],
    details,
    canRead: !!registry,
    canIssue: state === 'active' && !!registry,
    canEnable: ['unadopted', 'restored', 'suspended', 'foreign', 'absent'].includes(state),
  });
  function currentCodes() {
    return registry.records().map((r) => ({ dossier: r.id, code: r.code }));
  }
  return {
    get registry() {
      return registry;
    },
    status,
    /** Synchronous: called with the Sheets data already read by the review operation. */
    assertCanIssue(projection) {
      if (state !== 'active' || !registry)
        throw new PortalError(503, `No se puede emitir en este equipo. ${STATE_TEXT[state]}`);
      const result = reconcileRegistry(currentCodes(), projection);
      if (!result.ok)
        throw new PortalError(
          503,
          `Emisión bloqueada: el registro canónico no concilia con Sheets. ${result.errors.slice(0, 3).join(' ')}`,
        );
    },
    reconcile(projection) {
      if (!registry) return { ok: false, errors: [STATE_TEXT[state]], pending: [] };
      const report = inspectRegistry(paths.registry, { full: true });
      if (!report.ok) return { ok: false, errors: report.errors.slice(0, 5), pending: [] };
      return {
        ...reconcileRegistry(report.codes, projection),
        certificates: report.certificates,
        legacy: report.legacy,
      };
    },
    /** Explicit owner action after Google authorization and reconciliation. Never overwrites a registry. */
    async enable({ projection, actor, confirm }) {
      if (!actor?.canAccreditEquipment)
        throw new PortalError(403, 'Tu cuenta no está autorizada para acreditar equipos.');
      if (confirm !== true)
        throw new PortalError(400, 'Confirma que este equipo será el único emisor.');
      if (!status().canEnable) throw new PortalError(409, STATE_TEXT[state]);
      let origin = state;
      if (state === 'absent') {
        if (
          projection.some(
            (p) => p.code || (p.type === 'pemp-equipment' && p.status === 'Acreditado'),
          )
        )
          throw new PortalError(
            409,
            'Sheets ya contiene certificados emitidos. Restaura el respaldo verificado del registro original; no se crea un registro vacío.',
          );
        if (existsSync(paths.registry))
          throw new PortalError(409, 'Apareció un registro inesperado. No se sobrescribió.');
        registry = openRegistry(paths.registry);
        await assertPrivateFiles(sensitive(), { platform, run });
        origin = 'new';
      } else {
        const result = this.reconcile(projection);
        if (!result.ok)
          throw new PortalError(
            409,
            `No se habilitó la emisión: ${result.errors.slice(0, 3).join(' ')}`,
          );
      }
      const report = inspectRegistry(paths.registry, { full: true });
      if (!report.ok) throw new PortalError(409, 'El registro no superó la verificación final.');
      writePrivateJson(paths.issuer, {
        version: 1,
        namespace,
        installationId: installation.id,
        state: 'active',
        origin,
        updatedAt: new Date().toISOString(),
        by: actor.subject,
        fingerprint: report.fingerprint,
      });
      await assertPrivateFiles([paths.issuer], { platform, run });
      issuer = readIssuer(paths.issuer, namespace);
      state = 'active';
      details = [];
      return status();
    },
    close: () => registry?.close(),
  };
}
