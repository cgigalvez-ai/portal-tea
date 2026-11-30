import test from 'node:test';
import assert from 'node:assert/strict';
import {
  equipmentRequirements,
  equipmentRequirementsV1,
  requirementTitle,
  requirementsFor,
} from '../src/features/accreditations/domain/requirements.ts';
import {
  annexBMatrix,
  annexBRecommendation,
  alternativeAnswer,
} from '../src/features/accreditations/domain/annexB.ts';
import { assessExtended } from '../src/features/accreditations/domain/extendedAltina.ts';
import {
  activeAltinaEvaluators,
  deterministicAltinaResult,
  evaluatorEvidence,
} from '../src/features/accreditations/domain/altinaEvaluators.ts';
import { evidenceSlots, requirementErrors } from '../src/features/accreditations/domain/rules.ts';
import { equipmentApprovalBlockers } from '../src/features/accreditations/domain/equipmentApproval.ts';
import { createMemoryInfrastructure } from '../src/features/accreditations/services/memory.ts';
import { createAccreditationService } from '../src/features/accreditations/services/application.ts';
import { evidenceTask } from '../server/altina-openai-schema.mjs';
import { OpenAIAltinaProvider, validInterpretations } from '../server/altina-openai.mjs';
import { validateDraft } from '../server/schema.mjs';
import { newAltinaRun, putAltina, decodeAltina } from '../server/altina.mjs';
import { cell } from '../server/schema.mjs';
import { applyAltinaAction } from '../src/features/accreditations/domain/altina.ts';
import { applyPilotCommand } from '../src/features/accreditations/domain/reviewWorkflow.ts';
import { equipmentFixture } from './fixtures/equipment.ts';
import { photoJpeg, textPdf } from './fixtures/evidence.mjs';
import { openAIResponse, jsonResponse, identified, unknown } from './fixtures/openai.mjs';

const today = '2026-11-07',
  eqVersion = 'PEMP-EQUIPO-v2';
function draft(type = 'pemp-equipment') {
  const infra = createMemoryInfrastructure(),
    app = createAccreditationService(infra),
    r = app.createDraft(type);
  r.data = {
    ...equipmentFixture().data,
    group: 'Grupo B',
    pempType: 'Tipo 3',
    name: 'CESAR GALVEZ INGA',
    scope: 'Brazo articulado',
    equipmentType: 'Brazo articulado',
    brand: 'JLG',
    model: '600S',
    serial: '0300076412',
  };
  for (const req of r.requirementsSnapshot)
    r.responses[req.id] = {
      answer: 'Cumple',
      justification: '',
      extra: req.extra === 'anchor' ? 'Por debajo del anillo dorsal del arnés' : '',
      ...(req.personalSystem
        ? { systemConfiguration: 'restraint', declarationAccepted: true }
        : {}),
    };
  infra.store.save(r);
  return { infra, app, r };
}
function assessment(facts) {
  return { evidenceId: 'E', analyzed: true, legible: true, matchesDocumentType: true, facts };
}
const outcome = (slot, facts, s = draft().r) =>
  assessExtended(slot, assessment(facts), s, today).outcome;
const program = {
  isMaintenanceProgram: true,
  hasMaintenanceActivities: true,
  hasSchedule: true,
  appliesToPempFamilyOrFleet: true,
};
const rescue = {
  isPempRescuePlan: true,
  hasApprovalEvidence: true,
  hasMultipleScenarios: true,
  hasApplicableRescueModalities: true,
};
const dissemination = {
  isDisseminationRecord: true,
  coversPemp: true,
  coversRescueOrEmergencyPlan: true,
  hasParticipants: true,
  hasParticipationEvidence: true,
};
test('Anexo B Grupo B/Tipo 2 with an exposed edge selects Class 2 even with upper anchorage', () => {
  const data = { group: 'Grupo B', pempType: 'Tipo 2' };
  assert.deepEqual(
    annexBRecommendation(data, 'Por encima del anillo dorsal del arnés', 'combined', true)
      .components,
    ['harness', 'restraint', 'srl-class-2'],
  );
  assert.deepEqual(
    annexBRecommendation(data, 'Por encima del anillo dorsal del arnés', 'combined', false)
      .components,
    ['harness', 'restraint', 'srl-class-1'],
  );
});

test('catalog v1 stays byte-for-byte historical while visible numbering maps stable IDs and v2 introduces evidence safely', () => {
  const old = equipmentFixture(),
    before = JSON.stringify(old);
  assert.doesNotThrow(() => validateDraft(old));
  assert.equal(old.requirementsVersion, equipmentRequirementsV1.id);
  for (const [id, prefix] of [
    ['II-06A', 'II.7.'],
    ['II-07', 'II.8.'],
    ['II-08', 'II.9.'],
    ['DIF-01', 'IV.16.'],
  ])
    assert.ok(
      requirementTitle(old.requirementsSnapshot.find((r) => r.id === 'PEMP-EQ-' + id)).startsWith(
        prefix,
      ),
    );
  assert.equal(JSON.stringify(old), before);
  assert.equal(requirementsFor('pemp-equipment', old.requirementsVersion), equipmentRequirementsV1);
  assert.equal(equipmentRequirements.requirements.length, 18);
  assert.ok(!equipmentRequirements.requirements.some((r) => r.id === 'PEMP-EQ-IV-16'));
  assert.equal(
    draft().r.requirementsSnapshot.find((r) => r.id === 'PEMP-EQ-II-06A').evidence[0].id,
    'anchor-photo',
  );
});
for (const row of annexBMatrix)
  for (const position of ['above', 'below'])
    for (const configuration of ['restraint', 'combined'])
      test(`Anexo B ${row.group}/${row.type}/${position}/${configuration}: components and scoped recommendation`, () => {
        const { r } = draft();
        Object.assign(r.data, { group: row.group, pempType: row.type });
        r.responses['PEMP-EQ-II-06A'].extra =
          position === 'above'
            ? 'Por encima del anillo dorsal del arnés'
            : 'Por debajo del anillo dorsal del arnés';
        r.responses['PEMP-EQ-IV-15'].systemConfiguration = configuration;
        const rec = annexBRecommendation(
          r.data,
          r.responses['PEMP-EQ-II-06A'].extra,
          configuration,
        );
        assert.equal(rec.srl, position === 'above' ? 'srl-class-1' : 'srl-class-2');
        assert.match(rec.conditions, /no bastan/);
        const slots = evidenceSlots(
          r.requirementsSnapshot.find((q) => q.personalSystem),
          r.responses['PEMP-EQ-IV-15'],
          r,
        );
        assert.deepEqual(
          slots.map((s) => s.id),
          ['harness', 'restraint', ...(configuration === 'combined' ? [rec.srl] : [])],
        );
        assert.ok(slots.every((s) => s.format === 'image'));
      });
test('IV.15 declaration mandatory; alternative has description/justification/evidence and never yields automatic conformity; No cumple blocks accreditation', () => {
  const { r } = draft(),
    req = r.requirementsSnapshot.find((q) => q.personalSystem),
    response = r.responses[req.id];
  assert.deepEqual(requirementErrors(r, req, true), []);
  response.declarationAccepted = false;
  assert.match(requirementErrors(r, req, true).join(' '), /declaración/);
  response.answer = alternativeAnswer;
  response.declarationAccepted = true;
  assert.match(requirementErrors(r, req, true).join(' '), /Describe/);
  response.alternativeDescription = 'Sistema propuesto';
  response.justification = 'Justificación técnica';
  assert.deepEqual(requirementErrors(r, req, true), []);
  assert.deepEqual(
    evidenceSlots(req, response, r).map((s) => s.id),
    ['alternative-photo'],
  );
  const e = {
    archivoId: 'E',
    slotId: 'alternative-photo',
    requisitoId: req.id,
    version: 1,
    mimeType: 'image/jpeg',
    archived: false,
  };
  r.evidence = [e];
  const def = activeAltinaEvaluators({ requirementsVersion: eqVersion }).find(
      (d) => d.requirementId === req.id,
    ),
    result = def.evaluate(r, [e], [assessment({ showsRequestedComponent: true })], today);
  assert.equal(result.humanDecisionRequired, true);
  assert.equal(result.outcome, 'Información insuficiente');
  assert.match(result.findings.join(' '), /Pendiente de decisión humana/);
  response.answer = 'No cumple';
  assert.equal(evidenceSlots(req, response, r).length, 0);
  assert.ok(equipmentApprovalBlockers(r).some((x) => x.includes('No cumple')));
  assert.equal(deterministicAltinaResult(def, r).outcome, 'Subsanación requerida');
});
test('changing group/type/anchor invalidates the selection and declaration, archives obsolete components, and rejects stale slots', async () => {
  const { r, app } = draft();
  await app.attachEvidence(
    r.id,
    'PEMP-EQ-IV-15',
    'harness',
    new File([photoJpeg()], 'test.jpg', { type: 'image/jpeg' }),
  );
  const next = app.updateData(r.id, { ...r.data, group: 'Grupo A' });
  assert.equal(next.responses['PEMP-EQ-IV-15'].declarationAccepted, false);
  assert.equal(next.responses['PEMP-EQ-IV-15'].systemConfiguration, undefined);
  assert.ok(next.evidence.every((e) => e.archived));
  await assert.rejects(
    app.attachEvidence(
      r.id,
      'PEMP-EQ-IV-15',
      'srl-class-2',
      new File([photoJpeg()], 'test.jpg', { type: 'image/jpeg' }),
    ),
    /no corresponde/,
  );
});
for (const [label, facts, expected] of [
  ['family/fleet program', program, 'Prevalidación conforme'],
  ['wrong document', { ...program, isMaintenanceProgram: false }, 'Subsanación requerida'],
  ['unknown schedule', { ...program, hasSchedule: null }, 'Información insuficiente'],
  ['no maintenance', { ...program, hasMaintenanceActivities: false }, 'Subsanación requerida'],
])
  test(`II.3 ${label}`, () => assert.equal(outcome('program', facts), expected));
for (const [label, facts, expected] of [
  [
    'recent record',
    { isMaintenanceRecord: true, latestDate: '2026-11-01' },
    'Prevalidación conforme',
  ],
  ['future date', { isMaintenanceRecord: true, latestDate: '2027-01-01' }, 'Subsanación requerida'],
  [
    'incoherent chronology',
    { isMaintenanceRecord: true, latestDate: '2026-10-01', earliestDate: '2026-11-01' },
    'Subsanación requerida',
  ],
  [
    'program is not record',
    { isMaintenanceRecord: false, latestDate: '2026-11-01' },
    'Subsanación requerida',
  ],
  ['unknown date', { isMaintenanceRecord: true, latestDate: null }, 'Información insuficiente'],
])
  test(`II.4 ${label}`, () => assert.equal(outcome('records', facts), expected));
test('II.4 optional explicit identity and unambiguous II.3 periodicity are compared by backend', () => {
  const { r } = draft(),
    a = assessment({ isMaintenanceRecord: true, latestDate: '2026-11-01' });
  a.serial = 'OTHER';
  assert.equal(assessExtended('records', a, r, today).outcome, 'Subsanación requerida');
  delete a.serial;
  r.priorFacts = { program: { ...program, intervalDays: '30' } };
  a.facts.latestDate = '2026-09-01';
  assert.equal(assessExtended('records', a, r, today).outcome, 'Subsanación requerida');
  r.priorFacts.program.intervalDays = null;
  assert.equal(assessExtended('records', a, r, today).outcome, 'Prevalidación conforme');
});
test('II.5 Cumple needs authorization evidence; justified No aplica bypasses provider with no evidence', () => {
  const { r } = draft(),
    d = activeAltinaEvaluators({ requirementsVersion: eqVersion }).find(
      (d) => d.requirementId === 'PEMP-EQ-II-05',
    );
  assert.equal(deterministicAltinaResult(d, r).outcome, 'Subsanación requerida');
  assert.equal(
    outcome('modification', { isModificationAuthorization: true }),
    'Prevalidación conforme',
  );
  r.responses[d.requirementId] = {
    answer: 'No aplica',
    justification: 'No se han efectuado modificaciones.',
    extra: '',
  };
  assert.equal(deterministicAltinaResult(d, r).outcome, 'Prevalidación conforme');
  assert.equal(evaluatorEvidence(d, r).length, 0);
  r.responses[d.requirementId].justification = '';
  assert.ok(
    requirementErrors(
      r,
      r.requirementsSnapshot.find((q) => q.id === d.requirementId),
      true,
    ).length,
  );
});
test('II.7 visual anchor and platform association only, never height or strength', () => {
  assert.equal(
    outcome('anchor-photo', { showsAnchor: true, showsPlatformAssociation: true }),
    'Prevalidación conforme',
  );
  assert.equal(
    outcome('anchor-photo', { showsAnchor: null, showsPlatformAssociation: true }),
    'Información insuficiente',
  );
  assert.equal(
    outcome('anchor-photo', { showsAnchor: false, showsPlatformAssociation: true }),
    'Subsanación requerida',
  );
});
for (const [key, value, expected] of [
  ['valid', true, 'Prevalidación conforme'],
  ['hasApprovalEvidence', false, 'Subsanación requerida'],
  ['hasMultipleScenarios', false, 'Subsanación requerida'],
  ['hasApplicableRescueModalities', null, 'Información insuficiente'],
  ['hasApplicableRescueModalities', false, 'Subsanación requerida'],
])
  test(`III.9 ${key}/${value}`, () =>
    assert.equal(
      outcome('rescue', key === 'valid' ? rescue : { ...rescue, [key]: value }),
      expected,
    ));
test('III.15 accepts physical plan in equipment but insufficient context remains unknown', () => {
  assert.equal(
    outcome('plan-photo', { showsPhysicalEmergencyPlan: true, showsPlanOnEquipment: true }),
    'Prevalidación conforme',
  );
  assert.equal(
    outcome('plan-photo', { showsPhysicalEmergencyPlan: true, showsPlanOnEquipment: null }),
    'Información insuficiente',
  );
});
for (const key of Object.keys(dissemination))
  test(`IV.16 requires ${key}, supports attendance evidence without date/profile rules`, () => {
    assert.equal(outcome('dissemination', dissemination), 'Prevalidación conforme');
    assert.equal(
      outcome('dissemination', { ...dissemination, [key]: false }),
      'Subsanación requerida',
    );
  });
test('component photograph never infers SRL class from appearance', () => {
  assert.equal(
    outcome('srl-class-2', { showsRequestedComponent: true, identifiedClass: null }),
    'Información insuficiente',
  );
  assert.equal(
    outcome('srl-class-2', { showsRequestedComponent: true, identifiedClass: '1' }),
    'Subsanación requerida',
  );
  assert.equal(
    outcome('srl-class-2', { showsRequestedComponent: true, identifiedClass: '2' }),
    'Prevalidación conforme',
  );
});
test('operator certificate uses its independent route, names and scope; definite incompatibility is an observation, not insufficient information', () => {
  const { r } = draft('pemp-operator'),
    facts = {
      isPempCompetenceCertificate: true,
      operatorName: 'César Gálvez Inga',
      scopeGroups: ['B'],
      scopeTypes: ['3'],
      equipmentKinds: ['boom'],
      coversAllPemp: false,
    };
  assert.equal(outcome('competence', facts, r), 'Prevalidación conforme');
  assert.equal(
    outcome('competence', { ...facts, operatorName: 'OTRA PERSONA' }, r),
    'Prevalidación con observaciones',
  );
  r.intendedEquipment = [{ group: 'Grupo A', pempType: 'Tipo 3', equipmentType: 'Tijera' }];
  assert.equal(outcome('competence', facts, r), 'Prevalidación con observaciones');
  assert.equal(activeAltinaEvaluators({ requirementsVersion: 'PEMP-OPERADOR-v2' }).length, 1);
  assert.equal(
    activeAltinaEvaluators({ requirementsVersion: 'PEMP-OPERADOR-v2' })[0].requirementId,
    'PEMP-OP-01',
  );
});
test('registry excludes declarations and III.13: no evaluator/provider request; legacy registry stays at three', () => {
  const ids = activeAltinaEvaluators({ requirementsVersion: eqVersion }).map(
    (e) => e.requirementId,
  );
  assert.equal(ids.length, 11);
  for (const id of ['II-07', 'II-08', 'III-10', 'III-11', 'III-12', 'III-13', 'III-14'])
    assert.ok(!ids.includes('PEMP-EQ-' + id));
  assert.equal(activeAltinaEvaluators({ requirementsVersion: 'PEMP-EQUIPO-v1' }).length, 3);
});
test('operator findings allow correction, preserve previous presentation and produce a new version/presentation/run on resubmission', () => {
  const { r, app, infra } = draft('pemp-operator');
  r.data.registeredOn = '2026-11-07';
  r.evidence.push({
    expedienteId: r.id,
    requisitoId: 'PEMP-OP-01',
    slotId: 'competence',
    archivoId: crypto.randomUUID(),
    filename: 'capacitacion.pdf',
    mimeType: 'application/pdf',
    size: 20,
    uploadedBy: 'OWNER',
    uploadedAt: '2026-11-07T12:00:00Z',
    storageProvider: 'google-drive',
    externalFileId: 'QA-ONLY',
    version: 1,
    archived: false,
  });
  const actor = {
    subject: 'OWNER',
    email: 'test@example.test',
    name: 'OWNER',
    canReviewPilot: true,
    allowSelfReviewPilot: true,
  };
  let submitted = applyPilotCommand(
    r,
    { id: crypto.randomUUID(), action: 'presentar' },
    actor,
    '2026-11-07T12:00:00Z',
    () => crypto.randomUUID(),
  );
  const run = newAltinaRun(submitted, crypto.randomUUID(), true, { id: 'mock', simulated: true });
  Object.assign(run, { state: 'Completada', outcome: 'Prevalidación con observaciones' });
  submitted.workflow.altinaRunId = run.id;
  submitted.status = 'En prevalidación';
  const before = JSON.stringify(run),
    corrected = applyAltinaAction(
      submitted,
      run,
      { id: crypto.randomUUID(), action: 'corregir-altina', runId: run.id },
      actor,
      '2026-11-07T12:01:00Z',
      () => crypto.randomUUID(),
    );
  assert.equal(corrected.status, 'Borrador');
  assert.deepEqual(corrected.submittedSnapshots, submitted.submittedSnapshots);
  infra.store.save(corrected);
  const changed = app.updateData(corrected.id, { ...corrected.data, scope: 'Alcance corregido' });
  assert.ok(changed.version > run.expedienteVersion);
  const resent = applyPilotCommand(
    changed,
    { id: crypto.randomUUID(), action: 'presentar' },
    actor,
    '2026-11-07T12:02:00Z',
    () => crypto.randomUUID(),
  );
  const next = newAltinaRun(
    resent,
    crypto.randomUUID(),
    true,
    { id: 'mock', simulated: true },
    run.id,
  );
  assert.equal(resent.submittedSnapshots.length, 2);
  assert.notEqual(next.presentationId, run.presentationId);
  assert.equal(next.previousRunId, run.id);
  assert.equal(next.state, 'Pendiente');
  assert.equal(JSON.stringify(run), before);
});
test('operator names preserve Ñ and incomplete names stay insufficient rather than falsely matching or declaring a different person', () => {
  const { r } = draft('pemp-operator');
  r.data.name = 'CESAR PEÑA INGA';
  const f = {
    isPempCompetenceCertificate: true,
    operatorName: 'César Peña Inga',
    coversAllPemp: true,
  };
  assert.equal(outcome('competence', f, r), 'Prevalidación conforme');
  assert.equal(
    outcome('competence', { ...f, operatorName: 'CESAR PENA INGA' }, r),
    'Prevalidación con observaciones',
  );
  assert.equal(
    outcome('competence', { ...f, operatorName: 'CESAR PEÑA' }, r),
    'Información insuficiente',
  );
});
test('large structured traces stay in TEA_Altina, round-trip as one execution, update idempotently and reject missing fragments', () => {
  const r = equipmentFixture(),
    run = newAltinaRun(r, 'COMMAND', true, { id: 'mock', simulated: true });
  run.results = [
    {
      requirementId: 'PEMP-EQ-II-03',
      logicVersion: '1',
      outcome: 'Información insuficiente',
      findings: ['x'.repeat(39900) + '🛠'.repeat(23000)],
      evidence: [],
    },
  ];
  const data = { TEA_Altina: [] };
  putAltina(data, run, cell);
  assert.equal(data.TEA_Altina.length, 3);
  assert.ok(data.TEA_Altina.every((row) => row[6].length <= 40000));
  assert.deepEqual(decodeAltina(data.TEA_Altina), [run]);
  putAltina(data, run, cell);
  assert.equal(data.TEA_Altina.length, 3);
  assert.throws(() => decodeAltina(data.TEA_Altina.slice(1)), /Fragmentos/);
  run.results = [];
  putAltina(data, run, cell);
  assert.equal(data.TEA_Altina.length, 1);
  assert.deepEqual(decodeAltina(data.TEA_Altina), [run]);
});
for (const def of activeAltinaEvaluators({ requirementsVersion: eqVersion })
  .concat(activeAltinaEvaluators({ requirementsVersion: 'PEMP-OPERADOR-v2' }))
  .filter((d) => d.introducedIn))
  for (const slot of def.evidenceSlots)
    test(`structured OpenAI HTTP fixture ${def.requirementId}/${slot}: validated facts and trace, no real API`, async () => {
      const image = def.evidenceFormats?.[slot] === 'image',
        fields = Object.fromEntries(
          Object.keys(
            evidenceTask(def.requirementId, slot).schema.properties.fields.properties,
          ).map((k) => [k, k === 'legible' ? identified(true, image ? null : 1) : unknown()]),
        );
      let calls = 0;
      const traces = [];
      const provider = new OpenAIAltinaProvider({
        apiKey: 'TEST-ONLY',
        transport: async (url, options) => {
          calls++;
          assert.equal(url, 'https://api.openai.com/v1/responses');
          assert.ok(!options.body.includes('CESAR'));
          return jsonResponse(
            openAIResponse({ fields, issues: [], explanation: 'Prueba estructurada.' }),
          );
        },
      });
      const [a] = await provider.inspect(
        {
          evaluator: def,
          evidence: [
            {
              archivoId: 'E',
              slotId: slot,
              mimeType: image ? 'image/jpeg' : 'application/pdf',
              version: 1,
            },
          ],
          readEvidence: async () => (image ? photoJpeg() : textPdf()),
          onInterpretation: async (i) => traces.push(i),
        },
        new AbortController().signal,
      );
      assert.equal(calls, 1);
      assert.ok(a.facts);
      assert.equal(validInterpretations(traces), true);
    });
