import { DatabaseSync, backup } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import {
  existsSync,
  readFileSync,
  linkSync,
  unlinkSync,
  openSync,
  closeSync,
  writeSync,
  fsyncSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { inspectRegistry } from './registry-integrity.mjs';
import { readIssuer, writePrivateJson } from './certificate-issuer.mjs';
import { assertPrivateFiles, ensurePrivateDirectory } from './file-permissions.mjs';

export class RegistryTransferError extends Error {}
const MANIFEST_KIND = 'portal-tea-certificate-registry-backup';
const fileHash = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

/**
 * Consistent online copy through SQLite's backup API, verified against the source fingerprint.
 * With handover the source issuer is suspended only after the copy was verified.
 */
export async function backupRegistry({
  paths,
  namespace,
  installation,
  out,
  handover = false,
  platform,
  run,
}) {
  if (!existsSync(paths.registry))
    throw new RegistryTransferError('No existe un registro canónico que respaldar en este equipo.');
  const source = inspectRegistry(paths.registry, { full: true });
  if (!source.ok)
    throw new RegistryTransferError(
      `El registro de origen no superó la verificación: ${source.errors.slice(0, 3).join(' ')}`,
    );
  const directory = out ?? paths.backups;
  if (!isAbsolute(directory))
    throw new RegistryTransferError('La carpeta de respaldo debe ser absoluta.');
  await ensurePrivateDirectory(directory, { platform, run });
  const name = `certificates-${namespace}-${stamp()}`;
  const file = join(directory, `${name}.sqlite`);
  const manifestPath = join(directory, `${name}.manifest.json`);
  if (existsSync(file) || existsSync(manifestPath))
    throw new RegistryTransferError('Ya existe un respaldo con ese nombre. No se sobrescribió.');
  // Pre-create privately: SQLite would otherwise create the copy with the process umask.
  closeSync(openSync(file, 'wx', 0o600));
  const db = new DatabaseSync(paths.registry, { readOnly: true });
  try {
    await backup(db, file);
  } catch (error) {
    unlinkSync(file);
    throw error;
  } finally {
    db.close();
  }
  try {
    await assertPrivateFiles([file], { platform, run });
  } catch (error) {
    unlinkSync(file);
    throw error;
  }
  const copy = inspectRegistry(file, { full: true });
  if (!copy.ok || copy.fingerprint !== source.fingerprint) {
    unlinkSync(file);
    throw new RegistryTransferError(
      'La copia no coincide con el registro de origen. Se descartó la copia.',
    );
  }
  const manifest = {
    version: 1,
    kind: MANIFEST_KIND,
    namespace,
    createdAt: new Date().toISOString(),
    sourceInstallation: installation.id,
    file: basename(file),
    sha256: fileHash(file),
    fingerprint: copy.fingerprint,
    certificates: copy.certificates,
    legacy: copy.legacy,
    lastByYear: copy.lastByYear,
    counters: copy.counters,
    handover,
  };
  writePrivateJson(manifestPath, manifest, { exclusive: true });
  if (handover) {
    const issuer = readIssuer(paths.issuer, namespace);
    writePrivateJson(paths.issuer, {
      version: 1,
      namespace,
      installationId: issuer?.installationId ?? installation.id,
      state: 'suspended',
      origin: issuer?.origin ?? 'unadopted',
      updatedAt: new Date().toISOString(),
      fingerprint: copy.fingerprint,
      backup: manifest.sha256,
    });
  }
  return { file, manifest: manifestPath, summary: manifest };
}

/**
 * Restores only a verified backup into an empty destination. Never overwrites or deletes an
 * existing registry. Legacy and current codes, commands and PDF bytes are copied unchanged.
 */
export async function restoreRegistry({
  paths,
  namespace,
  installation,
  backupFile,
  manifestFile,
  platform,
  run,
}) {
  if (!isAbsolute(backupFile ?? '') || !isAbsolute(manifestFile ?? ''))
    throw new RegistryTransferError('Indica rutas absolutas del respaldo y su manifiesto.');
  if (existsSync(paths.registry))
    throw new RegistryTransferError(
      'Ya existe un registro canónico en este equipo. No se sobrescribe ni se elimina; resuelve la situación antes de restaurar.',
    );
  const issuer = readIssuer(paths.issuer, namespace);
  if (issuer?.state === 'retired')
    throw new RegistryTransferError('Este equipo fue retirado como emisor; no se restaura aquí.');
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
  } catch {
    throw new RegistryTransferError('El manifiesto no es legible.');
  }
  if (manifest?.version !== 1 || manifest.kind !== MANIFEST_KIND)
    throw new RegistryTransferError('El manifiesto no corresponde a un respaldo de PORTAL TEA.');
  if (manifest.namespace !== namespace)
    throw new RegistryTransferError('El respaldo pertenece a otra carpeta u hoja de Google.');
  if (fileHash(backupFile) !== manifest.sha256)
    throw new RegistryTransferError('El archivo de respaldo no coincide con su manifiesto.');
  const report = inspectRegistry(backupFile, { full: true });
  if (!report.ok)
    throw new RegistryTransferError(
      `El respaldo no superó la verificación: ${report.errors.slice(0, 3).join(' ')}`,
    );
  if (report.fingerprint !== manifest.fingerprint || report.certificates !== manifest.certificates)
    throw new RegistryTransferError('El contenido del respaldo no coincide con su manifiesto.');
  await ensurePrivateDirectory(paths.directory, { platform, run });
  const temporary = join(dirname(paths.registry), `.restore-${randomBytes(6).toString('hex')}.tmp`);
  const fd = openSync(temporary, 'wx', 0o600);
  try {
    writeSync(fd, readFileSync(backupFile));
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  try {
    await assertPrivateFiles([temporary], { platform, run });
    if (fileHash(temporary) !== manifest.sha256)
      throw new RegistryTransferError('La copia local no coincide con el respaldo.');
    // Hard link is atomic and fails if the destination appeared meanwhile: never overwrites.
    linkSync(temporary, paths.registry);
  } catch (error) {
    if (error.code === 'EEXIST')
      throw new RegistryTransferError(
        'Apareció un registro durante la restauración. No se sobrescribió.',
      );
    throw error;
  } finally {
    unlinkSync(temporary);
  }
  await assertPrivateFiles([paths.registry], { platform, run });
  const placed = inspectRegistry(paths.registry, { full: true });
  if (!placed.ok || placed.fingerprint !== manifest.fingerprint)
    throw new RegistryTransferError(
      'El registro restaurado no superó la verificación final; la emisión queda bloqueada.',
    );
  writePrivateJson(paths.issuer, {
    version: 1,
    namespace,
    installationId: installation.id,
    state: 'restored',
    origin: 'restored',
    updatedAt: new Date().toISOString(),
    fingerprint: placed.fingerprint,
    sourceInstallation: manifest.sourceInstallation,
    backup: manifest.sha256,
  });
  return {
    certificates: placed.certificates,
    legacy: placed.legacy,
    lastByYear: placed.lastByYear,
  };
}

/** Terminal: a retired source never issues again. Requires a prior handover suspension. */
export function retireIssuer({ paths, namespace }) {
  const issuer = readIssuer(paths.issuer, namespace);
  if (issuer?.state !== 'suspended')
    throw new RegistryTransferError(
      'Solo se puede retirar un emisor suspendido por un respaldo de traslado.',
    );
  writePrivateJson(paths.issuer, {
    ...issuer,
    state: 'retired',
    updatedAt: new Date().toISOString(),
  });
}
