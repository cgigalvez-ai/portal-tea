import { execFile } from 'node:child_process';
import { win32 } from 'node:path';

/**
 * Runs a fixed executable without a shell. Secrets travel only through stdin/stdout,
 * never as arguments, environment values or error messages.
 */
export function runProcess(file, args, { input = '', env, timeout = 30000 } = {}) {
  return new Promise((resolve) => {
    const child = execFile(
      file,
      args,
      {
        env: env ? { ...process.env, ...env } : process.env,
        timeout,
        maxBuffer: 1024 * 1024,
        windowsHide: true,
        encoding: 'utf8',
      },
      (error, stdout, stderr) =>
        resolve({
          code: error ? (typeof error.code === 'number' ? error.code : -1) : 0,
          timedOut: !!error?.killed,
          stdout: stdout ?? '',
          stderr: stderr ?? '',
        }),
    );
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

export function powershellPath(env = process.env) {
  const root = env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows';
  return win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

/** Fixed script, no profile, non-interactive; data only by stdin and environment names below. */
export function runPowerShell(script, options = {}, run = runProcess) {
  return run(
    powershellPath(options.systemEnv),
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
      Buffer.from(script, 'utf16le').toString('base64'),
    ],
    options,
  );
}
