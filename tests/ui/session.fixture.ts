import { approveOperator } from '../../src/features/accreditations/domain/operatorApproval';
import { applyAltinaAction } from '../../src/features/accreditations/domain/altina';
import type { AltinaPrevalidationResult } from '../../src/features/accreditations/domain/altina';
import {
  altinaEvaluators,
  activeAltinaEvaluators,
} from '../../src/features/accreditations/domain/altinaEvaluators';
import { equipmentFixture } from '../fixtures/equipment';
import { initialContractors } from '../../src/features/contractors/data/companies';
import { approveEquipment } from '../../src/features/accreditations/domain/equipmentApproval';
// Isolated browser QA only. No OAuth, network provider or real dossier is used.
import { createMemoryInfrastructure } from '../../src/features/accreditations/services/memory';
import { createAccreditationService } from '../../src/features/accreditations/services/application';
import { createPersistenceController } from '../../src/features/accreditations/services/persistence';
import type {
  PersistenceApi,
  RemoteState,
} from '../../src/features/accreditations/services/persistence';
import { applyPilotCommand } from '../../src/features/accreditations/domain/reviewWorkflow';
import {
  readWizardSession,
  updateWizardSession,
} from '../../src/features/accreditations/services/wizardSession';
const infrastructure = createMemoryInfrastructure();
const app = createAccreditationService(infrastructure);
const scenario = new URLSearchParams(window.location.search).get('scenario');
const record = [
  'draft',
  'ready-draft',
  'system-draft',
  'operator-draft',
  'equipment-history',
].includes(scenario ?? '')
  ? app.createDraft(scenario === 'operator-draft' ? 'pemp-operator' : 'pemp-equipment')
  : equipmentFixture();
if (
  scenario === 'ready-draft' ||
  scenario === 'system-draft' ||
  scenario === 'operator-draft' ||
  scenario === 'equipment-history'
) {
  record.data = {
    ...equipmentFixture().data,
    brand: 'JLG',
    company: initialContractors[0].name,
    companyId: initialContractors[0].id,
    site: initialContractors[0].sites[0],
  };
  record.responses =
    scenario === 'operator-draft' ? {} : structuredClone(equipmentFixture().responses);
  if (scenario === 'operator-draft')
    Object.assign(record.data, {
      name: 'PERSONA DE DEMOSTRACIÓN',
      identity: '12345678',
      registeredOn: '2026-11-07',
      scope: 'Brazo articulado',
    });
}
const actor = {
  subject: 'TEST-OWNER',
  email: 'qa@example.test',
  name: 'DATOS DE DEMOSTRACIÓN',
  canReviewPilot: true,
  canAccreditEquipment: true,
  allowSelfReviewPilot: true,
};
const remote: RemoteState = {
  initialized: true,
  records: [structuredClone(record)],
  relations: [],
  revisions: { [record.id]: 1 },
  wizards: {},
};
if (['operator-draft', 'operator-review', 'operator-correction'].includes(scenario ?? '')) {
  const equipment = approveEquipment(
    equipmentFixture(),
    { id: crypto.randomUUID(), action: 'acreditar-equipo', text: '' },
    actor,
    'PEMP-2026-900',
    new Date().toISOString(),
  );
  let op = scenario === 'operator-draft' ? remote.records[0] : app.createDraft('pemp-operator');
  Object.assign(op.data, {
    name: 'PERSONA DE DEMOSTRACIÓN',
    identity: '12345678',
    position: 'OPERADOR',
    registeredOn: '2026-11-28',
    site: initialContractors[0].sites[0],
    company: initialContractors[0].name,
    companyId: initialContractors[0].id,
    scope: equipment.data.equipmentType,
    group: equipment.data.group,
    pempType: equipment.data.pempType,
    brand: '',
    model: '',
    certificateExpiry: '',
    targetEquipmentIds: JSON.stringify([equipment.id]),
  });
  if (scenario !== 'operator-draft') {
    op.evidence = [
      {
        ...equipment.evidence[0],
        expedienteId: op.id,
        requisitoId: 'PEMP-OP-01',
        slotId: 'competence',
        archivoId: crypto.randomUUID(),
        filename: 'capacitacion-demo.pdf',
      },
    ];
    op = applyPilotCommand(
      op,
      { id: crypto.randomUUID(), action: 'presentar' },
      actor,
      new Date().toISOString(),
      () => crypto.randomUUID(),
    );
    if (scenario === 'operator-correction') {
      op = applyPilotCommand(
        op,
        { id: crypto.randomUUID(), action: 'iniciar-revision' },
        actor,
        new Date().toISOString(),
        () => crypto.randomUUID(),
      );
      op = applyPilotCommand(
        op,
        {
          id: crypto.randomUUID(),
          action: 'observar',
          text: 'Aclara el alcance del certificado.',
          requirementId: 'PEMP-OP-01',
        },
        actor,
        new Date().toISOString(),
        () => crypto.randomUUID(),
      );
    }
  }
  remote.records = [op, equipment];
  remote.revisions[op.id] = 1;
  remote.revisions[equipment.id] = 1;
}
if (scenario === 'equipment-history') {
  const previous = equipmentFixture();
  previous.data = { ...record.data, company: 'EMPRESA ANTERIOR DE DEMOSTRACIÓN' };
  remote.records.push(previous);
  remote.revisions[previous.id] = 1;
}
if (scenario === 'correction') {
  const r = remote.records[0];
  r.status = 'Observado';
  r.observations = [
    {
      id: crypto.randomUUID(),
      requirementId: 'PEMP-EQ-II-06',
      text: 'Reemplaza la fotografía para mostrar la puerta completa.',
      resolved: false,
      createdBy: actor,
      createdAt: new Date().toISOString(),
      contentVersion: r.version,
    },
  ];
}
if (scenario === 'subsanation-review') {
  let r = remote.records[0];
  r = applyPilotCommand(
    r,
    {
      id: crypto.randomUUID(),
      action: 'observar',
      text: 'QA: revisar dos requisitos',
      observations: [
        { requirementId: 'PEMP-EQ-II-01', text: 'Renueva el certificado de operatividad.' },
        { requirementId: 'PEMP-EQ-II-06', text: 'Muestra la puerta de acceso completa.' },
      ],
    },
    actor,
    new Date().toISOString(),
    () => crypto.randomUUID(),
  );
  r = applyPilotCommand(
    r,
    {
      id: crypto.randomUUID(),
      action: 'responder',
      observationId: r.observations[0].id,
      text: 'Se adjuntó el certificado actualizado para el equipo.',
    },
    actor,
    new Date().toISOString(),
    () => crypto.randomUUID(),
  );
  r = applyPilotCommand(
    r,
    { id: crypto.randomUUID(), action: 'presentar' },
    actor,
    new Date().toISOString(),
    () => crypto.randomUUID(),
  );
  remote.records[0] = r;
}
if (scenario === 'list') {
  remote.records = ['Borrador', 'En revisión humana', 'Observado', 'Acreditado'].map(
    (status, i) => {
      const r = equipmentFixture();
      r.status = status as typeof r.status;
      r.data = {
        ...r.data,
        brand: 'JLG',
        model: `600S-${i + 1}`,
        serial: `0001234${i}`,
        company: 'EMPRESA DE DEMOSTRACIÓN',
        site: i % 2 ? 'Junín' : 'Lima',
      };
      if (status === 'Acreditado') {
        r.code = 'PEMP-2026-004';
        r.validity = { expiresAt: '2027-11-16T15:00:00Z' };
      }
      return r;
    },
  );
  for (const r of remote.records) remote.revisions[r.id] = 1;
}
function fixtureRun(
  state: AltinaPrevalidationResult['state'],
  outcome: AltinaPrevalidationResult['outcome'],
): AltinaPrevalidationResult {
  const snapshot = remote.records[0].submittedSnapshots!.at(-1)!;
  return {
    id: crypto.randomUUID(),
    expedienteId: record.id,
    presentationId: snapshot.id!,
    expedienteVersion: record.version,
    requirementsVersion: record.requirementsVersion,
    state,
    requestedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    provider: { id: 'mock', simulated: true },
    logicVersion: 'altina-pilot-2',
    outcome,
    consumption: null,
    commandId: crypto.randomUUID(),
    results: outcome
      ? activeAltinaEvaluators({
          type: record.type,
          requirementsVersion: record.requirementsVersion,
        }).map((e) => ({
          requirementId: e.requirementId,
          logicVersion: e.version,
          outcome,
          findings:
            outcome === 'Prevalidación conforme'
              ? []
              : ['Hallazgo simulado: verifica la identificación del equipo.'],
          evidence: snapshot.evidence
            .filter((item) => item.requisitoId === e.requirementId && !item.archived)
            .map((item) => ({
              evidenceId: item.archivoId,
              slotId: item.slotId,
              evidenceVersion: item.version,
              analyzed: false,
            })),
        }))
      : [],
    ...(state === 'Fallida'
      ? {
          error: {
            code: 'PROVIDER_ERROR',
            message: 'El proveedor no pudo completar la prevalidación.',
          },
        }
      : {}),
  };
}
if (scenario?.startsWith('altina-')) {
  const r = remote.records[0];
  r.workflow!.events = r.workflow!.events.filter((e) => e.command.action !== 'iniciar-revision');
  const mode = scenario.slice(7);
  const run = fixtureRun(
    mode === 'processing'
      ? 'Procesando'
      : mode === 'falla'
        ? 'Fallida'
        : mode === 'disabled'
          ? 'No ejecutada por configuración'
          : 'Completada',
    mode === 'conforme'
      ? 'Prevalidación conforme'
      : mode === 'observaciones'
        ? 'Prevalidación con observaciones'
        : null,
  );
  if (mode === 'processing') {
    run.results = [
      {
        requirementId: altinaEvaluators[0].requirementId,
        logicVersion: altinaEvaluators[0].version,
        outcome: 'Prevalidación con observaciones',
        findings: ['ESTE RESULTADO PARCIAL NO DEBE MOSTRARSE'],
        evidence: [],
      },
    ];
    run.activeRequirement = altinaEvaluators[1].requirementId;
  }
  if (mode === 'observaciones') {
    const manual = run.results.find((r) => r.requirementId === 'PEMP-EQ-II-02')!;
    manual.parts = [
      {
        slotId: 'manual',
        label: 'Manual del fabricante',
        outcome: 'Prevalidación conforme',
        findings: [],
      },
      {
        slotId: 'manual-photo',
        label: 'Fotografía del manual físico',
        outcome: 'Información insuficiente',
        findings: ['No se pudo identificar con claridad el manual físico dentro del equipo.'],
        action:
          'Adjunte una fotografía donde el manual sea visible en su ubicación dentro de la PEMP.',
      },
    ];
  }
  r.workflow!.altinaRunId = run.id;
  r.status = ['conforme', 'disabled'].includes(mode) ? 'Presentado' : 'En prevalidación';
  remote.altinaRuns = [run];
  remote.altinaEnabled = mode !== 'disabled';
}
if (scenario === 'system-draft')
  remote.wizards[record.id] = {
    step: 3,
    visited: 3,
    expanded: 'PEMP-EQ-IV-15',
    finalizedVersion: null,
  };
const api: PersistenceApi = {
  altina: async (id) => ({
    record: structuredClone(remote.records[0]),
    revision: remote.revisions[id],
    runs: structuredClone(remote.altinaRuns ?? []),
  }),
  configureAltina: async (enabled) => {
    remote.altinaEnabled = enabled;
    return { enabled };
  },
  connect: async () => {},
  status: async () => ({ connected: true, canWrite: true, csrf: 'QA-ONLY', actor }),
  load: async () => structuredClone(remote),
  upload: async (_record, evidence) => {
    if (scenario === 'correction')
      return {
        ...evidence,
        externalFileId: `QA-${evidence.archivoId}`,
        storageProvider: 'google-drive',
      };
    throw new Error('La carga de archivos no forma parte de esta fixture de UI.');
  },
  save: async (input) => {
    remote.records = [
      structuredClone(input.record),
      ...remote.records.filter((r) => r.id !== input.record.id),
    ];
    remote.wizards[input.record.id] = input.wizard;
    remote.revisions[input.record.id]++;
    return { revision: remote.revisions[input.record.id], savedAt: new Date().toISOString() };
  },
  review: async ({ id, command, expectedRevision }) => {
    if (scenario === 'review-failure' && command.action === 'observar')
      throw new Error(
        'PRUEBA AISLADA: conexión interrumpida. Conservamos tus observaciones; reintenta.',
      );
    if (scenario === 'review-slow' && command.action === 'observar')
      await new Promise((resolve) => setTimeout(resolve, 8000));
    if (
      ['ready-draft', 'operator-draft', 'operator-correction'].includes(scenario ?? '') &&
      command.action === 'presentar'
    )
      await new Promise((resolve) => setTimeout(resolve, 8000));
    if (scenario === 'slow' && command.action === 'acreditar-equipo')
      await new Promise((resolve) => setTimeout(resolve, 8000));
    if (remote.revisions[id] !== expectedRevision) throw new Error('CONFLICTO QA');
    const next =
      'runId' in command
        ? applyAltinaAction(
            remote.records[0],
            remote.altinaRuns?.find((r) => r.id === command.runId),
            command,
            actor,
            new Date().toISOString(),
            () => crypto.randomUUID(),
          )
        : command.action === 'acreditar-operador'
          ? approveOperator(
              remote.records[0],
              remote.records,
              command,
              actor,
              new Date().toISOString(),
            )
          : command.action === 'acreditar-equipo'
            ? approveEquipment(
                remote.records[0],
                command,
                actor,
                'PEMP-2026-001',
                new Date().toISOString(),
              )
            : applyPilotCommand(remote.records[0], command, actor, new Date().toISOString(), () =>
                crypto.randomUUID(),
              );
    if (command.action === 'reintentar-altina') {
      const attempt = fixtureRun('Pendiente', null);
      remote.altinaRuns!.push(attempt);
      next.workflow!.altinaRunId = attempt.id;
    }
    remote.records = [next, ...remote.records.filter((r) => r.id !== next.id)];
    remote.revisions[id]++;
    return {
      record: structuredClone(next),
      altinaRuns: structuredClone(remote.altinaRuns),
      altinaEnabled: remote.altinaEnabled,
      revision: remote.revisions[id],
      savedAt: new Date().toISOString(),
    };
  },
};
export const persistence = createPersistenceController({
  ...infrastructure,
  api,
  readWizard: readWizardSession,
  restoreWizard: updateWizardSession,
});
export const altinaAgent = persistence.altina;
void persistence.initialize();
export const {
  getRecord,
  createDraft,
  discardTemporaryDraft,
  getSnapshot,
  subscribe,
  listRelations,
  relate,
  duplicate,
  updateData,
  updateResponse,
  attachEvidence,
  waitForAttachments,
  removeEvidence,
} = app;
export const storage = infrastructure.storage;
export async function saveDraft(id: string) {
  await app.waitForAttachments(id);
  app.saveDraft(id);
  return persistence.save(id);
}
export async function generateDraftDocument() {
  throw new Error('No se generan documentos en esta fixture.');
}
