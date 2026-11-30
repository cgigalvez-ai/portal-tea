import { createMemoryInfrastructure } from '../../src/features/accreditations/services/memory.ts';
import { createAccreditationService } from '../../src/features/accreditations/services/application.ts';
import { fieldsFor } from '../../src/features/accreditations/domain/fields.ts';
import { applyPilotCommand } from '../../src/features/accreditations/domain/reviewWorkflow.ts';
import { equipmentRequirementsV1 } from '../../src/features/accreditations/domain/requirements.ts';
import type { PilotCommand } from '../../src/features/accreditations/domain/reviewWorkflow.ts';
const actor = {
  subject: 'TEST-OWNER',
  name: 'REVISOR DE DEMOSTRACIÓN',
  email: 'qa@example.test',
  canReviewPilot: true,
  allowSelfReviewPilot: true,
  canAccreditEquipment: true,
};
const now = '2026-11-04T15:00:00.000Z';
function command(action: string) {
  return { id: crypto.randomUUID(), action } as PilotCommand;
}
export function equipmentFixture() {
  const app = createAccreditationService(createMemoryInfrastructure());
  const record = app.createDraft('pemp-equipment');
  // Historical fixture intentionally stays on the exact v1 catalog.
  record.requirementsVersion = equipmentRequirementsV1.id;
  record.requirementsSnapshot = structuredClone(equipmentRequirementsV1.requirements);
  for (const f of fieldsFor(record.type))
    record.data[f.key] = f.options?.[0] ?? (f.type === 'number' ? '10' : 'DATOS DE DEMOSTRACIÓN');
  record.data.identity = '12345678';
  record.data.serial = crypto.randomUUID();
  for (const r of record.requirementsSnapshot) {
    record.responses[r.id] = {
      answer: 'Cumple',
      justification: '',
      extra: r.extra === 'anchor' ? 'Por debajo del anillo dorsal del arnés' : '',
    };
    for (const slot of r.evidence)
      record.evidence.push({
        expedienteId: record.id,
        requisitoId: r.id,
        slotId: slot.id,
        archivoId: crypto.randomUUID(),
        filename: slot.format === 'image' ? 'demo.jpg' : 'demo.pdf',
        mimeType: slot.format === 'image' ? 'image/jpeg' : 'application/pdf',
        size: 20,
        uploadedBy: actor.subject,
        uploadedAt: now,
        storageProvider: 'google-drive',
        externalFileId: 'QA-ONLY',
        version: 1,
        archived: false,
      });
  }
  const submitted = applyPilotCommand(record, command('presentar'), actor, now, () =>
    crypto.randomUUID(),
  );
  return applyPilotCommand(submitted, command('iniciar-revision'), actor, now, () =>
    crypto.randomUUID(),
  );
}
