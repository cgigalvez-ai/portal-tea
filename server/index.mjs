import {
  createKeychainSessionStore,
  restoreSessions,
  rememberedSessions,
} from './session-store.mjs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createCertificateRegistry } from './certificate-registry.mjs';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createAltinaExecutor } from './altina.mjs';
import { createAltinaProvider } from './altina-provider.mjs';
import { AltinaOpenAIError } from './altina-openai.mjs';
import { createLocalServer } from './app.mjs';
import { createGoogleClient } from './google.mjs';
import { createGoogleRepository } from './repository.mjs';
import { checkPdfRuntime } from './canvas-runtime.mjs';

if (existsSync('.env.server.local')) process.loadEnvFile('.env.server.local');
try {
  const runtime = await checkPdfRuntime();
  if (!runtime.available)
    console.error(
      'Altina: procesamiento alternativo de PDF no disponible. Instala las dependencias opcionales para este servidor; las preparaciones afectadas se registrarán como fallo técnico.',
    );
  const provider = createAltinaProvider();
  const credentials = JSON.parse(
    await readFile(process.env.GOOGLE_OAUTH_CREDENTIALS_FILE, 'utf8'),
  ).web;
  const redirectUri = 'http://localhost:3000/api/google/callback';
  if (
    !credentials?.client_id ||
    !credentials.client_secret ||
    !credentials.redirect_uris?.includes(redirectUri)
  )
    throw new Error('configuration');
  const config = {
    clientId: credentials.client_id,
    clientSecret: credentials.client_secret,
    redirectUri,
    origin: 'http://localhost:3000',
    host: 'localhost:3000',
    folderId: process.env.GOOGLE_DRIVE_FOLDER_ID,
    spreadsheetId: process.env.GOOGLE_SPREADSHEET_ID,
    reviewerEmails: (process.env.GOOGLE_PILOT_REVIEWERS ?? '')
      .split(',')
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean),
    accreditationReviewerEmails: (process.env.GOOGLE_ACCREDITATION_REVIEWERS ?? '')
      .split(',')
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean),
    allowSelfReviewPilot: process.env.GOOGLE_PILOT_SELF_REVIEW === 'true',
  };
  if (![config.folderId, config.spreadsheetId].every((v) => /^[A-Za-z0-9_-]+$/.test(v ?? '')))
    throw new Error('configuration');
  const namespace = createHash('sha256')
    .update(`${config.folderId}/${config.spreadsheetId}`)
    .digest('hex')
    .slice(0, 16);
  config.certificateRegistry = createCertificateRegistry(
    join(
      homedir(),
      'Library',
      'Application Support',
      'PORTAL TEA',
      `certificates-${namespace}.sqlite`,
    ),
  );
  const connectionNamespace = createHash('sha256')
    .update(`${config.clientId}/${config.folderId}/${config.spreadsheetId}`)
    .digest('hex');
  config.sessionStore = await createKeychainSessionStore(
    join(homedir(), 'Library', 'Application Support', 'PORTAL TEA'),
    connectionNamespace,
  );
  const saved = await config.sessionStore.load();
  config.savedSessions = restoreSessions(saved, config);
  if (saved && config.savedSessions.size !== saved.sessions.length) {
    if (config.savedSessions.size)
      await config.sessionStore.save(rememberedSessions(config.savedSessions));
    else await config.sessionStore.clear();
  }
  const google = createGoogleClient(config);
  config.altinaProvider = provider;
  const repository = createGoogleRepository(config, google);
  config.altinaExecutor = createAltinaExecutor(repository, provider, {
    timeoutMs: Number(process.env.ALTINA_TIMEOUT_MS ?? (provider.simulated ? 30000 : 180000)),
    onError: () =>
      console.error(
        'Altina: no se pudo actualizar Sheets; se reintentará la consulta. Comprueba la conexión Google.',
      ),
  });
  const server = createLocalServer(config, google, repository);
  server.on('close', () => config.altinaExecutor.stop());
  for (const session of config.savedSessions.values())
    if (session.actor && google.canWrite(session)) {
      config.altinaExecutor.wake(session);
      break;
    }
  server.on('error', () => {
    console.error('No se pudo iniciar el backend local. Comprueba que el puerto 3000 esté libre.');
    process.exitCode = 1;
  });
  server.listen(3000, '127.0.0.1', () =>
    console.log('Conexión Google local: http://localhost:3000/'),
  );
} catch (error) {
  console.error(
    error instanceof AltinaOpenAIError
      ? 'No se pudo configurar Altina. Revisa ALTINA_PROVIDER, OPENAI_API_KEY, OPENAI_MODEL y OPENAI_REASONING_EFFORT en el servidor.'
      : 'No se pudo iniciar la conexión Google. Revisa la configuración OAuth y que el Llavero de macOS esté disponible; no publiques credenciales.',
  );
  process.exitCode = 1;
}
