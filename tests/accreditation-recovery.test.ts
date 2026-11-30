import test from 'node:test';
import assert from 'node:assert/strict';
import { equipmentFixture } from './fixtures/equipment.ts';
import { approveEquipment } from '../src/features/accreditations/domain/equipmentApproval.ts';
import { createMemoryInfrastructure } from '../src/features/accreditations/services/memory.ts';
import { createPersistenceController } from '../src/features/accreditations/services/persistence.ts';
import type {
  PersistenceApi,
  RemoteState,
} from '../src/features/accreditations/services/persistence.ts';
const actor = {
  subject: 'TEST-OWNER',
  name: 'QA',
  email: 'qa@example.test',
  canReviewPilot: true,
  allowSelfReviewPilot: true,
  canAccreditEquipment: true,
};
const wizard = { step: 0, visited: 0, expanded: null, finalizedVersion: null };
function setup() {
  const infrastructure = createMemoryInfrastructure();
  const record = equipmentFixture();
  const remote: RemoteState = {
    initialized: true,
    records: [record],
    relations: [],
    revisions: { [record.id]: 1 },
    wizards: {},
  };
  let offline = false,
    calls = 0;
  const api: PersistenceApi = {
    connect: async () => {},
    status: async () => ({ connected: true, canWrite: true, actor, csrf: 'QA' }),
    load: async () => {
      if (offline) throw new Error('NETWORK');
      return structuredClone(remote);
    },
    upload: async () => {
      throw new Error('UNUSED');
    },
    save: async () => {
      throw new Error('UNUSED');
    },
    review: async ({ command }) => {
      calls++;
      assert.equal(command.action, 'acreditar-equipo');
      if (command.action !== 'acreditar-equipo') throw new Error('UNUSED');
      remote.records = [
        approveEquipment(
          remote.records[0],
          command,
          actor,
          'PEMP-2026-001',
          new Date().toISOString(),
        ),
      ];
      remote.revisions[record.id]++;
      throw new Error('RESPONSE LOST');
    },
  };
  const controller = createPersistenceController({
    ...infrastructure,
    api,
    readWizard: () => wizard,
    restoreWizard: () => {},
  });
  return {
    controller,
    infrastructure,
    record,
    api,
    remote,
    calls: () => calls,
    offline: (value: boolean) => {
      offline = value;
    },
  };
}
test('lost accreditation response recovers the canonical result without another issuance or replacing unrelated local edits', async () => {
  const f = setup();
  await f.controller.initialize();
  const other = equipmentFixture();
  other.id = crypto.randomUUID();
  f.infrastructure.store.save(other);
  await f.controller.review(f.record.id, { action: 'acreditar-equipo', text: '' });
  assert.equal(f.calls(), 1);
  assert.equal(f.infrastructure.store.get(f.record.id)!.code, 'PEMP-2026-001');
  assert.ok(f.controller.isRecordSaved(f.record.id));
  assert.ok(f.infrastructure.store.get(other.id));
  assert.equal(f.controller.certificateState(f.record.id), undefined);
});
test('unconfirmed result blocks another issuance until the user checks the server and recovers the certificate', async () => {
  const f = setup();
  await f.controller.initialize();
  f.offline(true);
  await assert.rejects(
    f.controller.review(f.record.id, { action: 'acreditar-equipo', text: '' }),
    /Comprobar resultado/,
  );
  assert.equal(f.controller.certificateState(f.record.id), 'uncertain');
  await assert.rejects(
    f.controller.review(f.record.id, { action: 'acreditar-equipo', text: '' }),
    /Comprueba primero/,
  );
  assert.equal(f.calls(), 1);
  f.offline(false);
  assert.equal(await f.controller.reconcileCertificate(f.record.id), true);
  assert.equal(f.infrastructure.store.get(f.record.id)!.status, 'Acreditado');
  assert.equal(f.controller.certificateState(f.record.id), undefined);
});

test('a failed request without issuance releases progress and retries with the same idempotency command', async () => {
  const f = setup();
  const original = f.api.review;
  const ids: string[] = [];
  f.api.review = async (input, csrf) => {
    ids.push(input.command.id);
    if (ids.length === 1) throw new Error('NETWORK BEFORE WRITE');
    return original(input, csrf);
  };
  await f.controller.initialize();
  await assert.rejects(
    f.controller.review(f.record.id, { action: 'acreditar-equipo', text: '' }),
    /NETWORK BEFORE WRITE/,
  );
  assert.equal(f.controller.certificateState(f.record.id), undefined);
  assert.equal(f.controller.isReviewing(f.record.id), false);
  await f.controller.review(f.record.id, { action: 'acreditar-equipo', text: '' });
  assert.equal(ids.length, 2);
  assert.equal(ids[0], ids[1]);
  assert.equal(f.infrastructure.store.get(f.record.id)!.code, 'PEMP-2026-001');
});
