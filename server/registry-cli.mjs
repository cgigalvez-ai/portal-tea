// Offline registry tools for the single local issuer. They never contact Google or OpenAI and
// never print personal data, tokens or PDF content. Stop the backend before using them.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { resolveStorage } from './backend.mjs';
import { ensurePrivateDirectory } from './file-permissions.mjs';
import {
  acquireBackendLock,
  loadInstallation,
  openCertificateGate,
} from './certificate-issuer.mjs';
import { backupRegistry, restoreRegistry, retireIssuer } from './registry-transfer.mjs';

const USAGE = `Uso:
  npm run registry -- status
  npm run registry -- backup [--out <carpeta absoluta>] [--handover]
  npm run registry -- restore --backup <archivo.sqlite> --manifest <archivo.manifest.json>
  npm run registry -- retire --confirm`;

export async function runRegistryCommand(
  argv,
  { env = process.env, projectRoot, log = console } = {},
) {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      handover: { type: 'boolean', default: false },
      backup: { type: 'string' },
      manifest: { type: 'string' },
      confirm: { type: 'boolean', default: false },
    },
  });
  const command = positionals[0];
  if (!['status', 'backup', 'restore', 'retire'].includes(command)) {
    log.log(USAGE);
    return 64;
  }
  const storage = resolveStorage({ env, projectRoot });
  await ensurePrivateDirectory(storage.directory);
  const release = acquireBackendLock(storage.paths.lock, `registro:${command}`);
  try {
    const installation = loadInstallation(storage.paths.installation);
    const context = { paths: storage.paths, namespace: storage.namespace, installation };
    if (command === 'status') {
      const gate = await openCertificateGate(context);
      try {
        const status = gate.status();
        log.log(`Estado: ${status.state}. ${status.message}`);
        for (const detail of status.details) log.log(`- ${detail}`);
      } finally {
        gate.close();
      }
    } else if (command === 'backup') {
      const result = await backupRegistry({
        ...context,
        out: values.out,
        handover: values.handover,
      });
      log.log(
        `Respaldo verificado: ${result.summary.certificates} certificados (${result.summary.legacy} con formato histórico).`,
      );
      log.log(`Archivo: ${result.file}`);
      log.log(`Manifiesto: ${result.manifest}`);
      if (values.handover)
        log.log(
          'Emisión suspendida en este equipo. No reinicies la emisión aquí si restauras en otro equipo; después ejecuta retire --confirm.',
        );
    } else if (command === 'restore') {
      const result = await restoreRegistry({
        ...context,
        backupFile: values.backup,
        manifestFile: values.manifest,
      });
      log.log(
        `Registro restaurado y verificado: ${result.certificates} certificados (${result.legacy} con formato histórico). La emisión sigue bloqueada: inicia el backend, conecta Google, verifica el registro con Sheets y habilita la emisión desde la pantalla local.`,
      );
    } else {
      if (!values.confirm) {
        log.log('Retirar es definitivo. Repite con --confirm cuando el destino ya esté emitiendo.');
        return 64;
      }
      retireIssuer(context);
      log.log('Emisor retirado: este equipo no volverá a emitir certificados.');
    }
    return 0;
  } finally {
    release();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const projectRoot = fileURLToPath(new URL('..', import.meta.url));
  const envFile = fileURLToPath(new URL('../.env.server.local', import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  try {
    process.exitCode = await runRegistryCommand(process.argv.slice(2), { projectRoot });
  } catch (error) {
    console.error(`No se completó la operación: ${error.message}`);
    process.exitCode = 1;
  }
}
