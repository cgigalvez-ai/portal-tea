import { homedir } from 'node:os';
import { readFile } from 'node:fs/promises';
import { createSecureSessionStore, restoreSessions, rememberedSessions } from './session-store.mjs';
import { createAltinaExecutor } from './altina.mjs';
import { createAltinaProvider } from './altina-provider.mjs';
import { createLocalServer } from './app.mjs';
import { createGoogleClient } from './google.mjs';
import { createGoogleRepository } from './repository.mjs';
import { checkPdfRuntime } from './canvas-runtime.mjs';
import {
  dataDirectory,
  registryNamespace,
  connectionNamespace,
  registryPaths,
} from './data-paths.mjs';
import { ensurePrivateDirectory } from './file-permissions.mjs';
import {
  acquireBackendLock,
  loadInstallation,
  openCertificateGate,
} from './certificate-issuer.mjs';

export class BackendConfigurationError extends Error {}

const emails = (value) =>
  (value ?? '')
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);

/** Private configuration shared by the backend and the registry tools. Never reads secrets. */
export function resolveStorage({
  env = process.env,
  platform = process.platform,
  home = homedir(),
  projectRoot,
} = {}) {
  const folderId = env.GOOGLE_DRIVE_FOLDER_ID;
  const spreadsheetId = env.GOOGLE_SPREADSHEET_ID;
  if (![folderId, spreadsheetId].every((v) => /^[A-Za-z0-9_-]+$/.test(v ?? '')))
    throw new BackendConfigurationError(
      'Configura GOOGLE_DRIVE_FOLDER_ID y GOOGLE_SPREADSHEET_ID.',
    );
  const directory = dataDirectory({ platform, env, home, projectRoot });
  const namespace = registryNamespace(folderId, spreadsheetId);
  return {
    folderId,
    spreadsheetId,
    directory,
    namespace,
    paths: registryPaths(directory, namespace, platform),
  };
}

/**
 * Composes the single local backend. Every external effect is injectable so the real startup
 * path can be exercised with simulated Google, secure store and process runner.
 */
export async function startBackend({
  env = process.env,
  platform = process.platform,
  home = homedir(),
  projectRoot,
  request = fetch,
  createStore = createSecureSessionStore,
  run,
  credentials,
  port = 3000,
  provider,
  pdfRuntime = checkPdfRuntime,
  log = console,
} = {}) {
  const runtime = await pdfRuntime();
  if (!runtime.available)
    log.error(
      'Altina: procesamiento alternativo de PDF no disponible. Instala las dependencias opcionales para este servidor; las preparaciones afectadas se registrarán como fallo técnico.',
    );
  provider ??= createAltinaProvider(env);
  const oauth =
    credentials ??
    JSON.parse(await readFile(env.GOOGLE_OAUTH_CREDENTIALS_FILE ?? '', 'utf8').catch(() => 'null'))
      ?.web;
  const redirectUri = `http://localhost:${port}/api/google/callback`;
  if (!oauth?.client_id || !oauth.client_secret || !oauth.redirect_uris?.includes(redirectUri))
    throw new BackendConfigurationError('Configuración OAuth no válida.');
  const storage = resolveStorage({ env, platform, home, projectRoot });
  const config = {
    clientId: oauth.client_id,
    clientSecret: oauth.client_secret,
    redirectUri,
    origin: `http://localhost:${port}`,
    host: `localhost:${port}`,
    folderId: storage.folderId,
    spreadsheetId: storage.spreadsheetId,
    reviewerEmails: emails(env.GOOGLE_PILOT_REVIEWERS),
    accreditationReviewerEmails: emails(env.GOOGLE_ACCREDITATION_REVIEWERS),
    allowSelfReviewPilot: env.GOOGLE_PILOT_SELF_REVIEW === 'true',
  };
  await ensurePrivateDirectory(storage.directory, { platform, run });
  const release = acquireBackendLock(storage.paths.lock, 'backend');
  let gate;
  try {
    const installation = loadInstallation(storage.paths.installation);
    gate = await openCertificateGate({
      paths: storage.paths,
      namespace: storage.namespace,
      installation,
      platform,
      run,
    });
    config.certificateGate = gate;
    Object.defineProperty(config, 'certificateRegistry', {
      get: () => gate.registry,
      enumerable: true,
    });
    config.sessionStore = await createStore({
      platform,
      directory: storage.directory,
      namespace: connectionNamespace(config.clientId, config.folderId, config.spreadsheetId),
      run,
      env,
    });
    const saved = await config.sessionStore.load();
    config.savedSessions = restoreSessions(saved, config);
    if (saved && config.savedSessions.size !== saved.sessions.length) {
      if (config.savedSessions.size)
        await config.sessionStore.save(rememberedSessions(config.savedSessions));
      else await config.sessionStore.clear();
    }
    const google = createGoogleClient(config, request);
    config.altinaProvider = provider;
    const repository = createGoogleRepository(config, google);
    config.altinaExecutor = createAltinaExecutor(repository, provider, {
      timeoutMs: Number(env.ALTINA_TIMEOUT_MS ?? (provider.simulated ? 30000 : 180000)),
      onError: () =>
        log.error(
          'Altina: no se pudo actualizar Sheets; se reintentará la consulta. Comprueba la conexión Google.',
        ),
    });
    const server = createLocalServer(config, google, repository);
    server.on('close', () => {
      config.altinaExecutor.stop();
      gate.close();
      release();
    });
    for (const session of config.savedSessions.values())
      if (session.actor && google.canWrite(session)) {
        config.altinaExecutor.wake(session);
        break;
      }
    return { server, config, gate, repository, storage };
  } catch (error) {
    gate?.close();
    release();
    throw error;
  }
}
