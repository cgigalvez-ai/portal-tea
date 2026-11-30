import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { posix, win32 } from 'node:path';

export class DataDirectoryError extends Error {}

const pathFor = (platform) => (platform === 'win32' ? win32 : posix);
const inside = (path, parent, platform) => {
  const p = pathFor(platform);
  const relative = p.relative(p.resolve(parent), p.resolve(path));
  const fold = platform === 'win32' ? (v) => v.toLowerCase() : (v) => v;
  return (
    fold(p.resolve(parent)) === fold(p.resolve(path)) ||
    (!!relative && !relative.startsWith('..') && !p.isAbsolute(relative))
  );
};

/**
 * Private, per-user, non-synchronised data directory of the single local backend.
 * macOS keeps the historical path so existing registries and Keychain helpers are reused.
 */
export function dataDirectory({
  platform = process.platform,
  env = process.env,
  home = homedir(),
  projectRoot,
} = {}) {
  const p = pathFor(platform);
  let directory;
  if (env.PORTAL_TEA_DATA_DIR) {
    if (!p.isAbsolute(env.PORTAL_TEA_DATA_DIR))
      throw new DataDirectoryError('PORTAL_TEA_DATA_DIR debe ser una ruta absoluta.');
    directory = p.resolve(env.PORTAL_TEA_DATA_DIR);
  } else if (platform === 'darwin')
    directory = p.join(home, 'Library', 'Application Support', 'PORTAL TEA');
  else if (platform === 'win32') {
    if (!env.LOCALAPPDATA || !p.isAbsolute(env.LOCALAPPDATA))
      throw new DataDirectoryError('No se encontró LOCALAPPDATA para el usuario de Windows.');
    directory = p.join(env.LOCALAPPDATA, 'PORTAL TEA');
  } else if (platform === 'linux') {
    const base =
      env.XDG_DATA_HOME && p.isAbsolute(env.XDG_DATA_HOME)
        ? env.XDG_DATA_HOME
        : p.join(home, '.local', 'share');
    directory = p.join(base, 'portal-tea');
  } else throw new DataDirectoryError(`Plataforma no soportada: ${platform}.`);
  if (projectRoot && inside(directory, projectRoot, platform))
    throw new DataDirectoryError(
      'El directorio de datos privados no puede estar dentro del proyecto.',
    );
  if (platform === 'win32')
    for (const key of ['OneDrive', 'OneDriveCommercial', 'OneDriveConsumer'])
      if (env[key] && p.isAbsolute(env[key]) && inside(directory, env[key], platform))
        throw new DataDirectoryError(
          'El directorio de datos privados no puede estar dentro de OneDrive.',
        );
  return directory;
}

/** Same derivations as the historical macOS backend: existing files and Keychain entries remain valid. */
export const registryNamespace = (folderId, spreadsheetId) =>
  createHash('sha256').update(`${folderId}/${spreadsheetId}`).digest('hex').slice(0, 16);
export const connectionNamespace = (clientId, folderId, spreadsheetId) =>
  createHash('sha256').update(`${clientId}/${folderId}/${spreadsheetId}`).digest('hex');

export function registryPaths(directory, namespace, platform = process.platform) {
  const p = pathFor(platform);
  return {
    directory,
    registry: p.join(directory, `certificates-${namespace}.sqlite`),
    issuer: p.join(directory, `issuer-${namespace}.json`),
    lock: p.join(directory, `backend-${namespace}.lock`),
    installation: p.join(directory, 'installation.json'),
    backups: p.join(directory, 'backups'),
  };
}
