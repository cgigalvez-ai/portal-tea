import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, mkdir, chmod, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
const execute = promisify(execFile);

/** macOS Keychain only. No plaintext-file fallback for OAuth credentials. */
export async function createKeychainSessionStore(directory, namespace) {
  if (process.platform !== 'darwin')
    throw new Error('La conexión guardada requiere el Llavero de macOS.');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const source = new URL('./native/keychain.swift', import.meta.url);
  const hash = createHash('sha256')
    .update(await readFile(source))
    .digest('hex')
    .slice(0, 16);
  const binary = join(directory, `keychain-${hash}`);
  try {
    await access(binary);
  } catch {
    const cache = join(directory, 'swift-cache');
    await mkdir(cache, { recursive: true, mode: 0o700 });
    await execute(
      '/usr/bin/xcrun',
      [
        'swiftc',
        '-O',
        '-module-cache-path',
        cache,
        '-framework',
        'Security',
        fileURLToPath(source),
        '-o',
        binary,
      ],
      { timeout: 120000, maxBuffer: 65536 },
    );
    await chmod(binary, 0o700);
  }
  let queue = Promise.resolve();
  function run(operation, value) {
    const result = queue.then(
      () =>
        new Promise((resolve, reject) => {
          const child = execFile(
            binary,
            [operation, namespace],
            { timeout: 30000, maxBuffer: 262144 },
            (error, stdout) => {
              if (error)
                return reject(
                  new Error(
                    'No se pudo acceder a la conexión guardada en el Llavero de macOS. Desbloquea el llavero y vuelve a intentar.',
                  ),
                );
              try {
                resolve(operation === 'read' && stdout ? JSON.parse(stdout) : null);
              } catch {
                reject(
                  new Error(
                    'La conexión guardada no es válida. Desconecta y vuelve a autorizar Google.',
                  ),
                );
              }
            },
          );
          child.stdin.on('error', () => {});
          child.stdin.end(value === undefined ? '' : JSON.stringify(value));
        }),
    );
    queue = result.catch(() => {});
    return result;
  }
  return {
    load: () => run('read'),
    save: (value) => run('write', value),
    clear: () => run('delete'),
  };
}

export function rememberedSessions(sessions, now = Date.now()) {
  return {
    version: 1,
    sessions: [...sessions.entries()]
      .filter(([, s]) => s.until > now && s.tokens?.refresh_token && s.actor?.subject)
      .slice(-16)
      .map(([id, s]) => ({
        id,
        csrf: s.csrf,
        until: s.until,
        identity: { subject: s.actor.subject, name: s.actor.name, email: s.actor.email },
        tokens: {
          refresh_token: s.tokens.refresh_token,
          scope: s.tokens.scope,
          access_token: '',
          expiresAt: 0,
        },
      })),
  };
}
export function restoreSessions(value, config, now = Date.now()) {
  const sessions = new Map();
  if (value === null || value === undefined) return sessions;
  if (value.version !== 1 || !Array.isArray(value.sessions) || value.sessions.length > 16)
    throw new Error('Conexión guardada no válida.');
  for (const entry of value.sessions) {
    if (
      !/^[A-Za-z0-9_-]{43}$/.test(entry.id ?? '') ||
      !/^[A-Za-z0-9_-]{43}$/.test(entry.csrf ?? '') ||
      !Number.isFinite(entry.until) ||
      !entry.identity?.subject ||
      typeof entry.identity.email !== 'string' ||
      typeof entry.identity.name !== 'string' ||
      typeof entry.tokens?.refresh_token !== 'string' ||
      typeof entry.tokens.scope !== 'string'
    )
      throw new Error('Conexión guardada no válida.');
    if (entry.until <= now) continue;
    sessions.set(entry.id, {
      csrf: entry.csrf,
      until: entry.until,
      remembered: true,
      needsIdentityCheck: true,
      tokens: {
        refresh_token: entry.tokens.refresh_token,
        scope: entry.tokens.scope,
        access_token: '',
        expiresAt: 0,
      },
      actor: actorFor(entry.identity, config),
    });
  }
  return sessions;
}
export function actorFor(identity, config) {
  return {
    ...identity,
    canAccreditEquipment: (config.accreditationReviewerEmails ?? []).includes(identity.email),
    canReviewPilot: (config.reviewerEmails ?? []).includes(identity.email),
    allowSelfReviewPilot: config.allowSelfReviewPilot === true,
  };
}
