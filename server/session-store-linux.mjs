import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { runProcess } from './process-runner.mjs';
import { SecureStoreUnavailableError } from './secure-store-errors.mjs';

const CANDIDATES = ['/usr/bin/secret-tool', '/bin/secret-tool', '/usr/local/bin/secret-tool'];
const LABEL = 'PORTAL TEA Google OAuth';
const MAX = 262144;
const base64 = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Freedesktop Secret Service (GNOME Keyring, KWallet) through secret-tool. ASCII attributes and
 * base64 secrets avoid locale conversion. The secret travels only through stdin/stdout.
 */
export function createLinuxSessionStore(
  namespace,
  { run = runProcess, env = process.env, exists = existsSync, candidates = CANDIDATES } = {},
) {
  const tool = candidates.find((path) => exists(path));
  const attributes = (account) => ['application', 'portal-tea', 'account', account];
  const unavailable = (detail) =>
    new SecureStoreUnavailableError(
      `El llavero del sistema (Secret Service) no está disponible: ${detail} No se guardaron credenciales.`,
    );
  async function call(args, input = '') {
    if (!tool) throw unavailable('falta secret-tool (paquete libsecret-tools).');
    if (!env.DBUS_SESSION_BUS_ADDRESS) throw unavailable('no hay una sesión D-Bus de escritorio.');
    const result = await run(tool, args, { input, timeout: 15000 });
    if (result.timedOut) throw unavailable('el llavero no respondió; puede estar bloqueado.');
    return result;
  }
  async function lookup(account) {
    const result = await call(['lookup', ...attributes(account)]);
    if (result.code === 1 && !result.stdout && !result.stderr.trim()) return null;
    if (result.code !== 0) throw unavailable('no se pudo leer la conexión guardada.');
    return result.stdout.trim();
  }
  async function store(account, text) {
    const result = await call(['store', `--label=${LABEL}`, ...attributes(account)], text);
    if (result.code !== 0) throw unavailable('no se pudo guardar; desbloquea el llavero.');
  }
  async function remove(account) {
    const result = await call(['clear', ...attributes(account)]);
    if (result.code !== 0 && !(result.code === 1 && !result.stderr.trim()))
      throw unavailable('no se pudo eliminar la conexión guardada.');
  }
  let queue = Promise.resolve();
  const serial = (action) => {
    const result = queue.then(action);
    queue = result.catch(() => {});
    return result;
  };
  return {
    label: 'el llavero del sistema (Secret Service)',
    probe: () =>
      serial(async () => {
        const account = `probe-${randomBytes(8).toString('hex')}`;
        const sample = Buffer.from(`PORTAL-TEA-PROBE-${account}`).toString('base64');
        try {
          await store(account, sample);
          if ((await lookup(account)) !== sample) throw unavailable('la prueba no coincide.');
        } finally {
          await remove(account).catch(() => {});
        }
      }),
    load: () =>
      serial(async () => {
        const text = await lookup(namespace);
        if (text === null || text === '') return null;
        try {
          if (!base64.test(text)) throw new Error();
          return JSON.parse(Buffer.from(text, 'base64').toString('utf8'));
        } catch {
          throw new Error(
            'La conexión guardada no es válida. Desconecta y vuelve a autorizar Google.',
          );
        }
      }),
    save: (value) =>
      serial(async () => {
        const plain = Buffer.from(JSON.stringify(value), 'utf8');
        if (plain.length > MAX) throw new Error('La conexión guardada supera el tamaño permitido.');
        await store(namespace, plain.toString('base64'));
      }),
    clear: () => serial(() => remove(namespace)),
  };
}
