import { randomBytes } from 'node:crypto';
import { open, readFile, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { runPowerShell } from './process-runner.mjs';
import { assertPrivateFiles } from './file-permissions.mjs';
import { SecureStoreUnavailableError } from './secure-store-errors.mjs';

const HEADER = 'PORTAL-TEA-DPAPI-1';
const MAX = 262144;

// DPAPI, CurrentUser scope. Input and output are base64 by stdin/stdout; plaintext never touches disk.
const prelude = `$ErrorActionPreference = 'Stop'
if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') { exit 3 }
Add-Type -AssemblyName System.Security
$entropy = [System.Text.Encoding]::UTF8.GetBytes($env:PORTAL_TEA_ENTROPY)
$scope = [System.Security.Cryptography.DataProtectionScope]::CurrentUser
$data = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())
`;
export const DPAPI_PROTECT_SCRIPT = `${prelude}$out = [System.Security.Cryptography.ProtectedData]::Protect($data, $entropy, $scope)
[Console]::Out.Write([Convert]::ToBase64String($out))
`;
export const DPAPI_UNPROTECT_SCRIPT = `${prelude}$out = [System.Security.Cryptography.ProtectedData]::Unprotect($data, $entropy, $scope)
[Console]::Out.Write([Convert]::ToBase64String($out))
`;

const base64 = /^[A-Za-z0-9+/]+={0,2}$/;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Encrypted file in the private data directory; atomic replacement, no plaintext fallback. */
export function createWindowsSessionStore(directory, namespace, { run, platform = 'win32' } = {}) {
  const file = join(directory, `session-${namespace}.dpapi`);
  const transform = async (script, payload) => {
    const result = await runPowerShell(
      script,
      { input: payload, env: { PORTAL_TEA_ENTROPY: `PORTAL TEA/${namespace}` }, timeout: 30000 },
      run,
    );
    if (result.code === 3)
      throw new SecureStoreUnavailableError(
        'PowerShell está en modo restringido; DPAPI no está disponible. No se guardaron credenciales.',
      );
    const output = result.stdout.trim();
    if (result.code !== 0 || !base64.test(output))
      throw new SecureStoreUnavailableError(
        'No se pudo usar la protección de datos de Windows (DPAPI). No se guardaron credenciales.',
      );
    return output;
  };
  const protect = (bytes) => transform(DPAPI_PROTECT_SCRIPT, bytes.toString('base64'));
  const unprotect = async (text) =>
    Buffer.from(await transform(DPAPI_UNPROTECT_SCRIPT, text), 'base64');
  let queue = Promise.resolve();
  const serial = (action) => {
    const result = queue.then(action);
    queue = result.catch(() => {});
    return result;
  };
  async function replace(temporary) {
    for (let attempt = 0; ; attempt++)
      try {
        return await rename(temporary, file);
      } catch (error) {
        if (attempt >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
        await sleep(50 * (attempt + 1));
      }
  }
  return {
    label: 'la protección de datos de Windows (DPAPI) de tu usuario',
    async probe() {
      const sample = Buffer.from(`PORTAL-TEA-PROBE-${randomBytes(8).toString('hex')}`);
      const restored = await unprotect(await protect(sample));
      if (!restored.equals(sample))
        throw new SecureStoreUnavailableError('DPAPI no devolvió los datos de prueba.');
    },
    load: () =>
      serial(async () => {
        let text;
        try {
          text = await readFile(file, 'utf8');
        } catch (error) {
          if (error.code === 'ENOENT') return null;
          throw new SecureStoreUnavailableError('No se pudo leer la conexión guardada.');
        }
        await assertPrivateFiles([file], { platform, run });
        const [header, payload, rest] = text.split('\n');
        if (header !== HEADER || !base64.test(payload ?? '') || rest)
          throw new Error(
            'La conexión guardada no es válida. Desconecta y vuelve a autorizar Google.',
          );
        try {
          return JSON.parse((await unprotect(payload)).toString('utf8'));
        } catch (error) {
          if (error instanceof SecureStoreUnavailableError) throw error;
          throw new Error(
            'La conexión guardada no es válida. Desconecta y vuelve a autorizar Google.',
          );
        }
      }),
    save: (value) =>
      serial(async () => {
        const plain = Buffer.from(JSON.stringify(value), 'utf8');
        if (plain.length > MAX) throw new Error('La conexión guardada supera el tamaño permitido.');
        const content = `${HEADER}\n${await protect(plain)}`;
        const temporary = join(
          directory,
          `.session-${namespace}-${randomBytes(6).toString('hex')}.tmp`,
        );
        const handle = await open(temporary, 'wx', 0o600);
        try {
          await handle.writeFile(content, 'utf8');
          await handle.sync();
        } finally {
          await handle.close();
        }
        try {
          await replace(temporary);
        } catch {
          await unlink(temporary).catch(() => {});
          throw new SecureStoreUnavailableError('No se pudo reemplazar la conexión guardada.');
        }
        await assertPrivateFiles([file], { platform, run });
      }),
    clear: () =>
      serial(async () => {
        try {
          await unlink(file);
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }),
  };
}
