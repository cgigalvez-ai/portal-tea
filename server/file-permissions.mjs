import { mkdirSync, lstatSync, existsSync } from 'node:fs';
import { runPowerShell } from './process-runner.mjs';

export class PrivateStorageError extends Error {}

const SYSTEM_SID = 'S-1-5-18';

// Fixed scripts. Paths are not secrets; they travel by environment variable, never as code.
export const WINDOWS_PROTECT_SCRIPT = `$ErrorActionPreference = 'Stop'
if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') { exit 3 }
$me = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
$system = New-Object System.Security.Principal.SecurityIdentifier('${SYSTEM_SID}')
$acl = New-Object System.Security.AccessControl.DirectorySecurity
$acl.SetAccessRuleProtection($true, $false)
$inherit = [System.Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'
$none = [System.Security.AccessControl.PropagationFlags]::None
$full = [System.Security.AccessControl.FileSystemRights]::FullControl
$allow = [System.Security.AccessControl.AccessControlType]::Allow
foreach ($sid in @($me, $system)) {
  $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sid, $full, $inherit, $none, $allow)))
}
[System.IO.Directory]::SetAccessControl($env:PORTAL_TEA_TARGET, $acl)
`;

export const WINDOWS_VERIFY_SCRIPT = `$ErrorActionPreference = 'Stop'
$language = $ExecutionContext.SessionState.LanguageMode.ToString()
if ($language -ne 'FullLanguage') { [Console]::Out.Write((@{ language = $language } | ConvertTo-Json -Compress)); exit 0 }
$me = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$sidType = [System.Security.Principal.SecurityIdentifier]
$entries = @()
foreach ($path in ($env:PORTAL_TEA_TARGETS -split '\\|')) {
  if (-not $path) { continue }
  $acl = Get-Acl -LiteralPath $path
  $rules = @()
  foreach ($rule in $acl.GetAccessRules($true, $true, $sidType)) {
    $rules += @{ sid = $rule.IdentityReference.Value; type = $rule.AccessControlType.ToString(); inherited = $rule.IsInherited }
  }
  $entries += @{ path = $path; owner = $acl.GetOwner($sidType).Value; protected = $acl.AreAccessRulesProtected; rules = $rules }
}
[Console]::Out.Write((@{ language = $language; user = $me; entries = $entries } | ConvertTo-Json -Depth 6 -Compress))
`;

const list = (value) => (value === undefined || value === null ? [] : [].concat(value));

/** Pure evaluation of a Get-Acl report: only the current user and SYSTEM may hold any allow rule. */
export function evaluateWindowsAcl(report, directories = []) {
  const problems = [];
  if (report?.language !== 'FullLanguage')
    return ['PowerShell no está en modo de lenguaje completo; no se pueden verificar permisos.'];
  if (!/^S-1-5-21-[\d-]+$/.test(report.user ?? ''))
    return ['No se pudo identificar al usuario de Windows.'];
  const entries = list(report.entries);
  if (!entries.length) problems.push('No se recibieron permisos que verificar.');
  for (const entry of entries) {
    const name =
      String(entry.path ?? '')
        .split('\\')
        .at(-1) || 'directorio';
    if (entry.owner !== report.user)
      problems.push(
        `${name}: el propietario no es el usuario actual. Ejecuta PORTAL TEA sin elevar permisos.`,
      );
    if (directories.includes(entry.path) && entry.protected !== true)
      problems.push(`${name}: hereda permisos de la carpeta superior.`);
    const allows = list(entry.rules).filter((rule) => rule?.type === 'Allow');
    if (!allows.some((rule) => rule.sid === report.user))
      problems.push(`${name}: el usuario actual no tiene un permiso explícito.`);
    for (const rule of allows)
      if (rule.sid !== report.user && rule.sid !== SYSTEM_SID)
        problems.push(`${name}: otra identidad (${rule.sid}) tiene acceso.`);
  }
  return problems;
}

async function verifyWindows(paths, directories, run) {
  const result = await runPowerShell(
    WINDOWS_VERIFY_SCRIPT,
    { env: { PORTAL_TEA_TARGETS: paths.join('|') }, timeout: 30000 },
    run,
  );
  let report;
  try {
    if (result.code !== 0) throw new Error();
    report = JSON.parse(result.stdout);
  } catch {
    throw new PrivateStorageError(
      'No se pudieron leer los permisos de Windows del almacenamiento privado.',
    );
  }
  const problems = evaluateWindowsAcl(report, directories);
  if (problems.length)
    throw new PrivateStorageError(
      `Permisos de Windows demasiado amplios en el almacenamiento privado: ${problems.join(' ')}`,
    );
}

function verifyPosix(path, directory) {
  let stat;
  try {
    stat = lstatSync(path);
  } catch {
    throw new PrivateStorageError('No se pudo comprobar el almacenamiento privado.');
  }
  if (stat.isSymbolicLink())
    throw new PrivateStorageError('El almacenamiento privado no puede ser un enlace simbólico.');
  if (directory ? !stat.isDirectory() : !stat.isFile())
    throw new PrivateStorageError('El almacenamiento privado tiene un tipo de archivo inesperado.');
  if (typeof process.getuid === 'function' && stat.uid !== process.getuid())
    throw new PrivateStorageError('El almacenamiento privado pertenece a otro usuario.');
  if (stat.mode & 0o077)
    throw new PrivateStorageError(
      `Permisos demasiado amplios en el almacenamiento privado (${(stat.mode & 0o777).toString(8)}); se requiere ${directory ? '700' : '600'}. No se corrigieron automáticamente.`,
    );
}

/** Creates the directory privately or verifies an existing one. Never widens or silently repairs. */
export async function ensurePrivateDirectory(directory, { platform = process.platform, run } = {}) {
  const existed = existsSync(directory);
  if (existed && lstatSync(directory).isSymbolicLink())
    throw new PrivateStorageError('El almacenamiento privado no puede ser un enlace simbólico.');
  if (platform !== 'win32') {
    if (!existed) mkdirSync(directory, { recursive: true, mode: 0o700 });
    return verifyPosix(directory, true);
  }
  if (!existed) {
    mkdirSync(directory, { recursive: true });
    const result = await runPowerShell(
      WINDOWS_PROTECT_SCRIPT,
      { env: { PORTAL_TEA_TARGET: directory }, timeout: 30000 },
      run,
    );
    if (result.code !== 0)
      throw new PrivateStorageError(
        result.code === 3
          ? 'PowerShell está restringido; no se pudieron aplicar permisos privados.'
          : 'No se pudieron aplicar permisos privados de Windows al directorio de datos.',
      );
  }
  await verifyWindows([directory], [directory], run);
}

/** Verifies effective privacy of sensitive files (registry, journal, issuer, lock, session). */
export async function assertPrivateFiles(paths, { platform = process.platform, run } = {}) {
  const present = paths.filter((path) => existsSync(path));
  if (!present.length) return;
  if (platform !== 'win32') return present.forEach((path) => verifyPosix(path, false));
  for (const path of present)
    if (lstatSync(path).isSymbolicLink())
      throw new PrivateStorageError('El almacenamiento privado no puede ser un enlace simbólico.');
  await verifyWindows(present, [], run);
}
