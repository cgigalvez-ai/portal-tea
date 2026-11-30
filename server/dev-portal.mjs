import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { createConnection } from 'node:net';
const root = dirname(dirname(fileURLToPath(import.meta.url)));
// Optional private Node 22 for macOS/Linux; Windows uses an authorised Node 22 installation.
const privateNode =
  process.platform === 'win32'
    ? undefined
    : join(homedir(), '.cache', 'portal-tea', 'node22', 'node_modules', 'node', 'bin', 'node');
const node = process.versions.node.startsWith('22.') ? process.execPath : privateNode;
if (!node || !existsSync(node)) {
  console.error(
    process.platform === 'win32'
      ? 'Falta Node 22. Instala Node 22.23.5 con el mecanismo autorizado del equipo y vuelve a ejecutar npm run dev:portal.'
      : 'Falta Node 22. Instálalo sin cambiar el Node global: npm install --prefix "$HOME/.cache/portal-tea/node22" node@22',
  );
  process.exit(1);
}
const busy = (port) =>
  new Promise((resolve) => {
    const s = createConnection({ host: '127.0.0.1', port });
    s.on('connect', () => {
      s.destroy();
      resolve(true);
    });
    s.on('error', () => resolve(false));
  });
if ((await busy(3000)) || (await busy(5173))) {
  console.error(
    'Ya hay un proceso en 3000 o 5173. Conservamos los procesos existentes; comprueba el portal antes de abrir otra instancia.',
  );
  process.exit(1);
}
const children = [
  spawn(node, ['server/index.mjs'], { cwd: root, stdio: 'inherit' }),
  spawn(
    node,
    ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5173', '--strictPort'],
    { cwd: root, stdio: 'inherit' },
  ),
];
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  // On Windows kill() terminates the process; both children are direct Node processes.
  for (const child of children) if (child.exitCode === null) child.kill('SIGTERM');
}
for (const child of children) {
  child.on('error', () => {
    console.error('No se pudo iniciar uno de los servicios.');
    process.exitCode = 1;
    stop();
  });
  child.on('exit', (code) => {
    if (!stopping) {
      console.error(
        `Uno de los servicios se detuvo (${code ?? 'señal'}). Vuelve a iniciar npm run dev:portal.`,
      );
      process.exitCode = 1;
      stop();
    }
  });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop);
console.log(
  'PORTAL TEA: frontend y backend juntos. Abre http://127.0.0.1:5173/ y mantén esta terminal abierta.',
);
