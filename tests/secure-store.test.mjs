// Adapter contracts with SIMULATED processes. These are not real OS checks: see
// tests/secure-store-smoke.mjs and the CI workflow for DPAPI, Secret Service and Keychain.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  chmodSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createWindowsSessionStore,
  DPAPI_PROTECT_SCRIPT,
  DPAPI_UNPROTECT_SCRIPT,
} from '../server/session-store-windows.mjs';
import { createLinuxSessionStore } from '../server/session-store-linux.mjs';
import { createSecureSessionStore } from '../server/session-store.mjs';
import { SecureStoreUnavailableError } from '../server/secure-store-errors.mjs';
import {
  evaluateWindowsAcl,
  ensurePrivateDirectory,
  assertPrivateFiles,
  PrivateStorageError,
  WINDOWS_VERIFY_SCRIPT,
  WINDOWS_PROTECT_SCRIPT,
} from '../server/file-permissions.mjs';
import { dataDirectory, registryNamespace, registryPaths } from '../server/data-paths.mjs';
import { powershellPath } from '../server/process-runner.mjs';

const USER = 'S-1-5-21-1000-2000-3000-1001';
const SECRET = 'TEST-REFRESH-PRIVATE-ñ';
const temp = () => mkdtempSync(join(tmpdir(), 'tea-store-'));
const decode = (args) => Buffer.from(args.at(-1), 'base64').toString('utf16le');

/** Simulated powershell.exe: reversible fake "DPAPI" keyed by entropy, plus Get-Acl reports. */
function fakePowerShell({ language = 'FullLanguage', acl = 'private' } = {}) {
  const calls = [];
  const run = async (file, args, options = {}) => {
    calls.push({ file, args, options });
    const script = decode(args);
    if (language !== 'FullLanguage') return { code: 3, stdout: '', stderr: '' };
    const key = Buffer.from(options.env?.PORTAL_TEA_ENTROPY ?? '');
    const xor = (bytes) => Buffer.from(bytes.map((b, i) => b ^ key[i % key.length] ^ 0x5a));
    if (script === DPAPI_PROTECT_SCRIPT || script === DPAPI_UNPROTECT_SCRIPT)
      return {
        code: 0,
        stdout: xor(Buffer.from(options.input.trim(), 'base64')).toString('base64'),
        stderr: '',
      };
    if (script === WINDOWS_PROTECT_SCRIPT) return { code: 0, stdout: '', stderr: '' };
    if (script === WINDOWS_VERIFY_SCRIPT) {
      const rules =
        acl === 'private'
          ? [
              { sid: USER, type: 'Allow', inherited: true },
              { sid: 'S-1-5-18', type: 'Allow', inherited: true },
            ]
          : [
              { sid: USER, type: 'Allow', inherited: true },
              { sid: 'S-1-5-32-545', type: 'Allow', inherited: true },
            ];
      return {
        code: 0,
        stdout: JSON.stringify({
          language: 'FullLanguage',
          user: USER,
          entries: options.env.PORTAL_TEA_TARGETS.split('|').map((path) => ({
            path,
            owner: USER,
            protected: true,
            rules,
          })),
        }),
        stderr: '',
      };
    }
    return { code: 1, stdout: '', stderr: 'unexpected script' };
  };
  return { run, calls };
}

test('Windows DPAPI adapter: secrets only by stdin, encrypted atomic file, verified ACL and no plaintext fallback', async () => {
  const dir = temp();
  try {
    const fake = fakePowerShell();
    const store = createWindowsSessionStore(dir, 'ns1', { run: fake.run });
    await store.probe();
    assert.equal(await store.load(), null);
    await store.save({ refresh: SECRET });
    assert.deepEqual(await store.load(), { refresh: SECRET });
    const files = readdirSync(dir);
    assert.deepEqual(files, ['session-ns1.dpapi'], 'temporary file replaced atomically');
    const content = readFileSync(join(dir, files[0]), 'utf8');
    assert.match(content, /^PORTAL-TEA-DPAPI-1\n[A-Za-z0-9+/=]+$/);
    assert.ok(!content.includes('TEST-REFRESH'));
    for (const call of fake.calls) {
      assert.equal(call.file, powershellPath());
      assert.deepEqual(call.args.slice(0, 4), [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-EncodedCommand',
      ]);
      const visible = JSON.stringify([call.args, call.options.env]);
      assert.ok(!visible.includes('TEST-REFRESH'), 'secret never in arguments or environment');
    }
    writeFileSync(join(dir, 'session-ns1.dpapi'), 'PORTAL-TEA-DPAPI-1\n!!');
    await assert.rejects(store.load(), /no es válida/);
    await store.clear();
    await store.clear();
    assert.deepEqual(readdirSync(dir), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Windows adapter refuses restricted PowerShell and broad ACLs, keeping the previous file on failure', async () => {
  const dir = temp();
  try {
    const restricted = createWindowsSessionStore(dir, 'ns1', {
      run: fakePowerShell({ language: 'ConstrainedLanguage' }).run,
    });
    await assert.rejects(restricted.probe(), SecureStoreUnavailableError);
    await assert.rejects(restricted.save({ refresh: SECRET }), /modo restringido/);
    assert.deepEqual(readdirSync(dir), [], 'nothing written, no plaintext fallback');
    const good = createWindowsSessionStore(dir, 'ns1', { run: fakePowerShell().run });
    await good.save({ refresh: 'FIRST' });
    const before = readFileSync(join(dir, 'session-ns1.dpapi'));
    const broad = createWindowsSessionStore(dir, 'ns1', {
      run: fakePowerShell({ acl: 'users' }).run,
    });
    await assert.rejects(broad.load(), /otra identidad/);
    const failing = createWindowsSessionStore(dir, 'ns1', {
      run: async (file, args, options) =>
        decode(args) === DPAPI_PROTECT_SCRIPT
          ? { code: 1, stdout: '', stderr: 'boom' }
          : fakePowerShell().run(file, args, options),
    });
    await assert.rejects(failing.save({ refresh: 'SECOND' }), SecureStoreUnavailableError);
    assert.ok(readFileSync(join(dir, 'session-ns1.dpapi')).equals(before));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Windows ACL evaluation accepts only the current user and SYSTEM with protected inheritance', () => {
  const entry = (rules, extra = {}) => ({
    language: 'FullLanguage',
    user: USER,
    entries: [
      {
        path: 'C:\\Users\\demo\\AppData\\Local\\PORTAL TEA',
        owner: USER,
        protected: true,
        rules,
        ...extra,
      },
    ],
  });
  const dir = ['C:\\Users\\demo\\AppData\\Local\\PORTAL TEA'];
  const own = { sid: USER, type: 'Allow' };
  const system = { sid: 'S-1-5-18', type: 'Allow' };
  assert.deepEqual(evaluateWindowsAcl(entry([own, system]), dir), []);
  assert.deepEqual(
    evaluateWindowsAcl(entry([own, system, { sid: 'S-1-1-0', type: 'Deny' }]), dir),
    [],
  );
  assert.match(
    evaluateWindowsAcl(entry([own, { sid: 'S-1-5-11', type: 'Allow' }]), dir)[0],
    /S-1-5-11/,
  );
  assert.match(
    evaluateWindowsAcl(entry([own, { sid: 'S-1-5-32-544', type: 'Allow' }]), dir)[0],
    /S-1-5-32-544/,
  );
  assert.match(evaluateWindowsAcl(entry([own], { protected: false }), dir)[0], /hereda/);
  assert.match(evaluateWindowsAcl(entry([own], { owner: 'S-1-5-32-544' }), dir)[0], /propietario/);
  assert.match(evaluateWindowsAcl(entry([system]), dir)[0], /permiso explícito/);
  assert.match(evaluateWindowsAcl({ language: 'ConstrainedLanguage' })[0], /lenguaje completo/);
});

test('Linux Secret Service adapter: availability checks, base64 secret by stdin only, not-found is empty', async () => {
  const items = new Map();
  const calls = [];
  const run = async (file, args, options) => {
    calls.push({ file, args, input: options.input });
    const account = args.at(-1);
    if (args[0] === 'store') {
      items.set(account, options.input);
      return { code: 0, stdout: '', stderr: '' };
    }
    if (args[0] === 'lookup')
      return items.has(account)
        ? { code: 0, stdout: items.get(account), stderr: '' }
        : { code: 1, stdout: '', stderr: '' };
    if (args[0] === 'clear') {
      const had = items.delete(account);
      return { code: had ? 0 : 1, stdout: '', stderr: '' };
    }
  };
  const env = { DBUS_SESSION_BUS_ADDRESS: 'unix:path=/fake' };
  const store = createLinuxSessionStore('ns1', { run, env, exists: () => true });
  await store.probe();
  assert.equal(items.size, 0, 'probe cleans up');
  assert.equal(await store.load(), null);
  await store.save({ refresh: SECRET });
  assert.deepEqual(await store.load(), { refresh: SECRET });
  for (const call of calls) {
    assert.equal(call.file, '/usr/bin/secret-tool');
    assert.ok(!call.args.join(' ').includes('TEST-REFRESH'));
    assert.ok(
      call.args.every((a) => /^[\x20-\x7e]+$/.test(a)),
      'ASCII attributes only',
    );
  }
  assert.ok(!items.get('ns1').includes('TEST-REFRESH'), 'stored value is base64 text');
  await store.clear();
  await store.clear();
  assert.equal(await store.load(), null);
  const noBus = createLinuxSessionStore('ns1', { run, env: {}, exists: () => true });
  await assert.rejects(noBus.probe(), /sesión D-Bus/);
  const noTool = createLinuxSessionStore('ns1', { run, env, exists: () => false });
  await assert.rejects(noTool.save({}), /libsecret-tools/);
  const locked = createLinuxSessionStore('ns1', {
    run: async () => ({ code: -1, timedOut: true, stdout: '', stderr: '' }),
    env,
    exists: () => true,
  });
  await assert.rejects(locked.probe(), /bloqueado/);
  const broken = createLinuxSessionStore('ns1', {
    run: async () => ({ code: 1, stdout: '', stderr: 'Cannot autolaunch D-Bus' }),
    env,
    exists: () => true,
  });
  await assert.rejects(broken.load(), SecureStoreUnavailableError);
});

test('secure store selection never falls back to files on unsupported or unavailable platforms', async () => {
  await assert.rejects(
    createSecureSessionStore({ platform: 'freebsd', namespace: 'ns1' }),
    SecureStoreUnavailableError,
  );
  await assert.rejects(
    createSecureSessionStore({
      platform: 'linux',
      namespace: 'ns1',
      env: {},
      run: async () => ({}),
    }),
    /sesión D-Bus/,
  );
});

test('POSIX private storage: creates 0700, rejects broad modes, foreign links and never repairs silently', async () => {
  if (process.platform === 'win32') return;
  const root = temp();
  try {
    const dir = join(root, 'data');
    await ensurePrivateDirectory(dir);
    const wide = join(root, 'wide');
    mkdirSync(wide, { mode: 0o700 });
    chmodSync(wide, 0o755);
    await assert.rejects(ensurePrivateDirectory(wide), PrivateStorageError);
    assert.equal((await import('node:fs')).statSync(wide).mode & 0o777, 0o755, 'not repaired');
    symlinkSync(dir, join(root, 'link'));
    await assert.rejects(ensurePrivateDirectory(join(root, 'link')), /enlace simbólico/);
    const file = join(dir, 'certificates.sqlite');
    writeFileSync(file, 'x', { mode: 0o644 });
    chmodSync(file, 0o644);
    await assert.rejects(assertPrivateFiles([file]), /644/);
    chmodSync(file, 0o600);
    await assertPrivateFiles([file, join(dir, 'absent')]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('data directories per platform keep the historical macOS path and reject synced or project folders', () => {
  assert.equal(
    dataDirectory({ platform: 'darwin', env: {}, home: '/Users/demo' }),
    '/Users/demo/Library/Application Support/PORTAL TEA',
  );
  assert.equal(
    dataDirectory({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\Users\\demo\\AppData\\Local' } }),
    'C:\\Users\\demo\\AppData\\Local\\PORTAL TEA',
  );
  assert.throws(
    () =>
      dataDirectory({
        platform: 'win32',
        env: {
          LOCALAPPDATA: 'C:\\Users\\demo\\OneDrive\\Local',
          OneDrive: 'C:\\Users\\demo\\OneDrive',
        },
      }),
    /OneDrive/,
  );
  assert.throws(() => dataDirectory({ platform: 'win32', env: {} }), /LOCALAPPDATA/);
  assert.equal(
    dataDirectory({ platform: 'linux', env: {}, home: '/home/demo' }),
    '/home/demo/.local/share/portal-tea',
  );
  assert.equal(
    dataDirectory({ platform: 'linux', env: { XDG_DATA_HOME: '/data/demo' }, home: '/home/demo' }),
    '/data/demo/portal-tea',
  );
  assert.throws(
    () => dataDirectory({ platform: 'linux', env: { PORTAL_TEA_DATA_DIR: 'relativo' } }),
    /absoluta/,
  );
  assert.throws(
    () =>
      dataDirectory({
        platform: 'linux',
        env: { PORTAL_TEA_DATA_DIR: '/repo/portal-tea/data' },
        projectRoot: '/repo/portal-tea',
      }),
    /dentro del proyecto/,
  );
  assert.equal(registryNamespace('F', 'S'), registryNamespace('F', 'S'));
  assert.match(
    registryPaths(
      '/Users/demo/Library/Application Support/PORTAL TEA',
      registryNamespace('F', 'S'),
      'darwin',
    ).registry,
    /\/PORTAL TEA\/certificates-[0-9a-f]{16}\.sqlite$/,
  );
});
