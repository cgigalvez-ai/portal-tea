import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { approveEquipment } from '../src/features/accreditations/domain/equipmentApproval.ts';
import {
  certificatePdf,
  CERTIFICATE_TEMPLATE_VERSION,
  assertCertificatePrintable,
} from './certificate-pdf.mjs';
import { PortalError } from './errors.mjs';
import { equipmentIdentityKey } from '../src/features/accreditations/domain/identity.ts';
/** Canonical immutable approvals. Sheets is a recoverable projection, never the code allocator. */
export function createCertificateRegistry(path, render = certificatePdf) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  if (path !== ':memory:') chmodSync(path, 0o600);
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS counters(year TEXT PRIMARY KEY, value INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS certificates(dossier TEXT PRIMARY KEY, command TEXT UNIQUE NOT NULL, actor TEXT NOT NULL, code TEXT UNIQUE NOT NULL, identity TEXT UNIQUE NOT NULL, payload TEXT NOT NULL, pdf BLOB NOT NULL, sha256 TEXT NOT NULL);`);
  if (
    !db
      .prepare('PRAGMA table_info(certificates)')
      .all()
      .some((column) => column.name === 'template_version')
  )
    db.exec("ALTER TABLE certificates ADD COLUMN template_version TEXT NOT NULL DEFAULT 'legacy'");
  db.exec(
    'CREATE TABLE IF NOT EXISTS certificate_templates(dossier TEXT NOT NULL, template_version TEXT NOT NULL, pdf BLOB NOT NULL, sha256 TEXT NOT NULL, PRIMARY KEY(dossier,template_version))',
  );
  const decode = (row) =>
    row
      ? { record: JSON.parse(row.payload), bytes: Buffer.from(row.pdf), sha256: row.sha256 }
      : undefined;
  const get = (id) => decode(db.prepare('SELECT * FROM certificates WHERE dossier=?').get(id));
  return {
    get,
    document(id, now = Date.now()) {
      const row = db.prepare('SELECT * FROM certificates WHERE dossier=?').get(id);
      if (!row) return undefined;
      const result = decode(row);
      try {
        assertCertificatePrintable(result.record, now);
      } catch (e) {
        throw new PortalError(409, e.message);
      }
      if (row.template_version === CERTIFICATE_TEMPLATE_VERSION) return result;
      let template = db
        .prepare(
          'SELECT pdf,sha256 FROM certificate_templates WHERE dossier=? AND template_version=?',
        )
        .get(id, CERTIFICATE_TEMPLATE_VERSION);
      if (!template) {
        let bytes;
        try {
          bytes = render(result.record, { now });
        } catch (e) {
          throw new PortalError(422, e.message);
        }
        const digest = createHash('sha256').update(bytes).digest('hex');
        db.prepare('INSERT OR IGNORE INTO certificate_templates VALUES(?,?,?,?)').run(
          id,
          CERTIFICATE_TEMPLATE_VERSION,
          bytes,
          digest,
        );
        template = db
          .prepare(
            'SELECT pdf,sha256 FROM certificate_templates WHERE dossier=? AND template_version=?',
          )
          .get(id, CERTIFICATE_TEMPLATE_VERSION);
      }
      return { ...result, bytes: Buffer.from(template.pdf), sha256: template.sha256 };
    },
    records: () =>
      db
        .prepare('SELECT payload FROM certificates')
        .all()
        .map((r) => JSON.parse(r.payload)),
    issue(record, command, actor, now = new Date().toISOString()) {
      if (!actor?.canAccreditEquipment)
        throw new PortalError(403, 'Tu cuenta no está autorizada para acreditar equipos.');
      const previous = db
        .prepare('SELECT * FROM certificates WHERE dossier=? OR command=?')
        .get(record.id, command.id);
      if (previous) {
        const event = JSON.parse(previous.payload).workflow.events.find((e) => e.id === command.id);
        if (
          previous.dossier === record.id &&
          previous.command === command.id &&
          previous.actor === actor.subject &&
          JSON.stringify(event?.command) === JSON.stringify(command)
        )
          return decode(previous).record;
        throw new PortalError(
          409,
          'El equipo ya tiene una acreditación. Recarga para consultar el certificado.',
        );
      }
      db.exec('BEGIN IMMEDIATE');
      try {
        const year = new Intl.DateTimeFormat('en', {
          year: 'numeric',
          timeZone: 'America/Lima',
        }).format(new Date(now));
        db.prepare(
          'INSERT INTO counters(year,value) VALUES(?,1) ON CONFLICT(year) DO UPDATE SET value=value+1',
        ).run(year);
        const count = db.prepare('SELECT value FROM counters WHERE year=?').get(year).value;
        const code = `PEMP-${year}-${String(count).padStart(3, '0')}`;
        const approved = approveEquipment(record, command, actor, code, now);
        const bytes = render(approved);
        // Keep legacy rows/indexes untouched; uniqueness now belongs to this dossier's issuance.
        const identity = JSON.stringify({
          equipment: equipmentIdentityKey(record),
          dossier: record.id,
        });
        db.prepare(
          'INSERT INTO certificates(dossier,command,actor,code,identity,payload,pdf,sha256,template_version) VALUES(?,?,?,?,?,?,?,?,?)',
        ).run(
          record.id,
          command.id,
          actor.subject,
          code,
          identity,
          JSON.stringify(approved),
          bytes,
          createHash('sha256').update(bytes).digest('hex'),
          CERTIFICATE_TEMPLATE_VERSION,
        );
        db.exec('COMMIT');
        return JSON.parse(JSON.stringify(approved));
      } catch (e) {
        db.exec('ROLLBACK');
        if (e.code?.startsWith('ERR_SQLITE'))
          throw new PortalError(
            409,
            'El registro de acreditaciones no pudo confirmar la emisión; comprueba que el equipo no esté acreditado.',
          );
        throw new PortalError(400, e.message);
      }
    },
    close: () => db.close(),
  };
}
