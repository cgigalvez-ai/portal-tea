import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

/** Historical and current formats. Legacy codes are preserved exactly; never renumbered. */
export const LEGACY_CODE = /^TEA-EQ-(\d{4})-(\d{6,})$/;
export const CURRENT_CODE = /^PEMP-(\d{4})-(\d{3,})$/;
const REQUIRED_COLUMNS = [
  'dossier',
  'command',
  'actor',
  'code',
  'identity',
  'payload',
  'pdf',
  'sha256',
];
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/**
 * Read-only verification of a certificate registry file. It never writes, migrates or renders.
 * Messages carry codes or row positions only, never personal data or PDF content.
 */
export function inspectRegistry(path, { full = true } = {}) {
  const errors = [];
  let db;
  try {
    db = new DatabaseSync(path, { readOnly: true });
  } catch {
    return { ok: false, errors: ['El archivo no se pudo abrir como base SQLite.'] };
  }
  try {
    let check;
    try {
      check = db.prepare(full ? 'PRAGMA integrity_check' : 'PRAGMA quick_check').all();
    } catch {
      return { ok: false, errors: ['El archivo no es una base SQLite válida.'] };
    }
    if (check.length !== 1 || Object.values(check[0])[0] !== 'ok')
      return { ok: false, errors: ['La comprobación de integridad SQLite falló.'] };
    const tables = new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type='table'")
        .all()
        .map((r) => r.name),
    );
    for (const name of ['counters', 'certificates'])
      if (!tables.has(name)) errors.push(`Falta la tabla ${name}.`);
    if (errors.length) return { ok: false, errors };
    const columns = db
      .prepare('PRAGMA table_info(certificates)')
      .all()
      .map((c) => c.name);
    for (const column of REQUIRED_COLUMNS)
      if (!columns.includes(column)) errors.push(`Falta la columna certificates.${column}.`);
    if (errors.length) return { ok: false, errors };
    const counters = {};
    for (const row of db.prepare('SELECT year, value FROM counters').all()) {
      if (
        !/^\d{4}$/.test(String(row.year)) ||
        !Number.isSafeInteger(Number(row.value)) ||
        row.value < 0
      )
        errors.push('Hay un contador anual no válido.');
      else counters[row.year] = Number(row.value);
    }
    const rows = db
      .prepare(
        'SELECT dossier, command, code, payload, pdf, sha256 FROM certificates ORDER BY rowid',
      )
      .all();
    const codes = [];
    const lastByYear = {};
    const seen = { dossier: new Set(), code: new Set(), command: new Set() };
    let legacy = 0;
    rows.forEach((row, index) => {
      const at = `fila ${index + 1}`;
      const code = String(row.code ?? '');
      const legacyMatch = code.match(LEGACY_CODE);
      const currentMatch = code.match(CURRENT_CODE);
      if (!legacyMatch && !currentMatch) errors.push(`${at}: formato de código no reconocido.`);
      if (legacyMatch) legacy++;
      if (currentMatch) {
        const [, year, sequence] = currentMatch;
        lastByYear[year] = Math.max(lastByYear[year] ?? 0, Number(sequence));
      }
      for (const key of ['dossier', 'code', 'command']) {
        if (seen[key].has(row[key])) errors.push(`${at}: ${key} duplicado.`);
        seen[key].add(row[key]);
      }
      const bytes = row.pdf instanceof Uint8Array ? row.pdf : null;
      if (!bytes?.length) errors.push(`${code || at}: falta el PDF original.`);
      else if (sha256(bytes) !== row.sha256)
        errors.push(`${code || at}: el PDF no coincide con su huella registrada.`);
      let payload;
      try {
        payload = JSON.parse(row.payload);
      } catch {
        errors.push(`${code || at}: datos de acreditación ilegibles.`);
      }
      if (payload && (payload.code !== code || payload.id !== row.dossier))
        errors.push(`${code || at}: el código o expediente no coincide con sus datos.`);
      codes.push({ dossier: row.dossier, code });
    });
    for (const [year, last] of Object.entries(lastByYear))
      if ((counters[year] ?? 0) < last)
        errors.push(`El contador ${year} es inferior al último correlativo emitido.`);
    if (tables.has('certificate_templates'))
      for (const row of db
        .prepare('SELECT dossier, pdf, sha256 FROM certificate_templates')
        .all()) {
        if (!seen.dossier.has(row.dossier))
          errors.push('Hay una plantilla de certificado sin acreditación asociada.');
        if (!(row.pdf instanceof Uint8Array) || sha256(row.pdf) !== row.sha256)
          errors.push('Una plantilla de certificado no coincide con su huella.');
      }
    const fingerprint = sha256(
      JSON.stringify({
        certificates: rows
          .map((r) => [r.dossier, r.code, r.command, r.sha256])
          .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
        counters: Object.entries(counters).sort(),
      }),
    );
    return {
      ok: errors.length === 0,
      errors,
      certificates: rows.length,
      legacy,
      codes,
      counters,
      lastByYear,
      fingerprint,
    };
  } finally {
    db.close();
  }
}

/** Certificate codes as projected in TEA_Expedientes. Unparseable rows make it unverifiable. */
export function projectionFromData(data) {
  return (data?.TEA_Expedientes ?? []).map((row) => {
    let code;
    try {
      code = JSON.parse(row[6]).code;
    } catch {
      throw new Error('No se pudo leer la proyección de certificados en Sheets.');
    }
    return {
      id: row[0],
      type: row[1],
      status: row[2],
      code: typeof code === 'string' && code ? code : undefined,
    };
  });
}

/**
 * Every Sheets code must exist in the canonical registry for the same dossier. A registry
 * certificate missing in Sheets is a recoverable projection, reported as pending.
 */
export function reconcileRegistry(registryCodes, projection) {
  const errors = [];
  const pending = [];
  const byDossier = new Map(registryCodes.map((c) => [c.dossier, c.code]));
  const byCode = new Map(registryCodes.map((c) => [c.code, c.dossier]));
  const projected = new Map();
  for (const item of projection) {
    if (!item.code) continue;
    if (projected.has(item.code) && projected.get(item.code) !== item.id)
      errors.push(`${item.code}: aparece en más de un expediente de Sheets.`);
    projected.set(item.code, item.id);
    if (!byDossier.has(item.id))
      errors.push(
        byCode.has(item.code)
          ? `${item.code}: en el registro pertenece a otro expediente.`
          : `${item.code}: está en Sheets pero no en el registro canónico.`,
      );
    else if (byDossier.get(item.id) !== item.code)
      errors.push(`${item.code}: el registro canónico tiene otro código para ese expediente.`);
  }
  for (const { dossier, code } of registryCodes)
    if (projection.find((p) => p.id === dossier)?.code !== code) pending.push(code);
  return {
    ok: errors.length === 0,
    errors,
    pending,
    sheetsCertificates: projected.size,
    registryCertificates: registryCodes.length,
  };
}
