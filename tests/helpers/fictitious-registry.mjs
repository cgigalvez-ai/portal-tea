// Builds FICTITIOUS certificate registries: one historical TEA-EQ row in the pre-template
// schema plus current PEMP issuances. Never use or copy a real registry in tests.
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { createCertificateRegistry } from '../../server/certificate-registry.mjs';
import { equipmentFixture } from '../fixtures/equipment.ts';

export const actor = {
  subject: 'TEST-OWNER',
  name: 'REVISOR DE DEMOSTRACIÓN',
  email: 'owner@example.test',
  canReviewPilot: true,
  allowSelfReviewPilot: true,
  canAccreditEquipment: true,
};
export const LEGACY_CODE = 'TEA-EQ-2025-000184';
export const LEGACY_PDF = Buffer.from('%PDF-1.4 CERTIFICADO HISTÓRICO FICTICIO\n%%EOF');

export function createFictitiousRegistry(path, { current = 2 } = {}) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE counters(year TEXT PRIMARY KEY, value INTEGER NOT NULL);
    CREATE TABLE certificates(dossier TEXT PRIMARY KEY, command TEXT UNIQUE NOT NULL, actor TEXT NOT NULL, code TEXT UNIQUE NOT NULL, identity TEXT UNIQUE NOT NULL, payload TEXT NOT NULL, pdf BLOB NOT NULL, sha256 TEXT NOT NULL);`);
  const legacyId = randomUUID();
  db.prepare('INSERT INTO certificates VALUES(?,?,?,?,?,?,?,?)').run(
    legacyId,
    randomUUID(),
    actor.subject,
    LEGACY_CODE,
    JSON.stringify({ legacy: legacyId }),
    JSON.stringify({ id: legacyId, code: LEGACY_CODE, status: 'Acreditado' }),
    LEGACY_PDF,
    createHash('sha256').update(LEGACY_PDF).digest('hex'),
  );
  db.close();
  const registry = createCertificateRegistry(path);
  const issued = [];
  for (let n = 0; n < current; n++)
    issued.push(
      registry.issue(
        equipmentFixture(),
        {
          id: randomUUID(),
          action: 'acreditar-equipo',
          text: 'Se verificaron todos los requisitos y las evidencias del equipo',
        },
        actor,
        '2026-11-04T15:00:00.000Z',
      ),
    );
  registry.close();
  return { legacyId, issued };
}

/** Every original row exactly as stored: codes, commands and PDF bytes. */
export function originalRows(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return db
      .prepare('SELECT dossier, command, code, pdf, sha256 FROM certificates ORDER BY dossier')
      .all()
      .map((r) => ({ ...r, pdf: Buffer.from(r.pdf).toString('base64') }));
  } finally {
    db.close();
  }
}
