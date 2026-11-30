import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AltinaOpenAIError } from './altina-openai.mjs';
import { startBackend, BackendConfigurationError } from './backend.mjs';
import { SecureStoreUnavailableError } from './secure-store-errors.mjs';
import { PrivateStorageError } from './file-permissions.mjs';
import { BackendLockError } from './certificate-issuer.mjs';
import { DataDirectoryError } from './data-paths.mjs';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const envFile = fileURLToPath(new URL('../.env.server.local', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
try {
  const { server, gate } = await startBackend({ projectRoot });
  // Exit handlers release the local backend lock; a killed process leaves a stale lock that the
  // next start replaces only after confirming that its PID is no longer running.
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(0));
  const status = gate.status();
  console.log(`Registro de certificados: ${status.message}`);
  server.on('error', () => {
    console.error('No se pudo iniciar el backend local. Comprueba que el puerto 3000 esté libre.');
    process.exitCode = 1;
    server.close();
  });
  server.listen(3000, '127.0.0.1', () =>
    console.log('Conexión Google local: http://localhost:3000/'),
  );
} catch (error) {
  console.error(
    error instanceof AltinaOpenAIError
      ? 'No se pudo configurar Altina. Revisa ALTINA_PROVIDER, OPENAI_API_KEY, OPENAI_MODEL y OPENAI_REASONING_EFFORT en el servidor.'
      : [
            SecureStoreUnavailableError,
            PrivateStorageError,
            BackendLockError,
            DataDirectoryError,
            BackendConfigurationError,
          ].some((type) => error instanceof type)
        ? `No se pudo iniciar el backend: ${error.message}`
        : 'No se pudo iniciar la conexión Google. Revisa la configuración OAuth y que el almacén seguro del sistema esté disponible; no publiques credenciales.',
  );
  process.exitCode = 1;
}
