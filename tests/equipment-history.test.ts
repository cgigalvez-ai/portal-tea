import test from 'node:test';
import assert from 'node:assert/strict';
import {
  equipmentIdentityKey,
  equipmentHistory,
  findDuplicate,
} from '../src/features/accreditations/domain/identity.ts';
import { createMemoryInfrastructure } from '../src/features/accreditations/services/memory.ts';
import { createAccreditationService } from '../src/features/accreditations/services/application.ts';
import {
  updateWizardSession,
  readWizardSession,
} from '../src/features/accreditations/services/wizardSession.ts';
test('physical equipment uses brand and full serial; companies, model labels and years do not create a different physical identity', () => {
  const app = createAccreditationService(createMemoryInfrastructure()),
    a = app.createDraft('pemp-equipment'),
    b = app.createDraft('pemp-equipment');
  a.data = {
    brand: 'JLG',
    model: '600S',
    serial: '0300012345',
    company: 'EMPRESA A',
    site: 'Lima',
  };
  b.data = {
    brand: ' jlg ',
    model: 'OTRA DESCRIPCIÓN',
    serial: '0300012345',
    company: 'EMPRESA B',
    site: 'Junín',
  };
  b.createdAt = '2029-01-01T00:00:00Z';
  assert.equal(equipmentIdentityKey(a), equipmentIdentityKey(b));
  assert.deepEqual(equipmentHistory(b, [a, b]), [a]);
  assert.equal(findDuplicate(b, [a, b])?.id, a.id);
  b.data.serial = '300012345';
  assert.notEqual(equipmentIdentityKey(a), equipmentIdentityKey(b));
  assert.equal(findDuplicate(b, [a, b]), undefined);
  b.data.serial = a.data.serial;
  b.data.brand = 'GENIE';
  assert.equal(findDuplicate(b, [a, b]), undefined);
  a.data.brand = 'Otro';
  a.data.brandOther = 'JLG';
  b.data.brand = 'JLG';
  assert.equal(equipmentIdentityKey(a), equipmentIdentityKey(b));
});
test('cancel discards the new temporary draft without changing antecedents or submitted dossiers', () => {
  const memory = createMemoryInfrastructure(),
    app = createAccreditationService(memory),
    a = app.createDraft('pemp-equipment'),
    b = app.createDraft('pemp-equipment');
  a.data = { brand: 'JLG', serial: '000123' };
  b.data = { ...a.data };
  const before = JSON.stringify(a);
  app.discardTemporaryDraft(b.id);
  assert.equal(app.getRecord(b.id), undefined);
  assert.equal(JSON.stringify(app.getRecord(a.id)), before);
  a.status = 'Presentado';
  app.discardTemporaryDraft(a.id);
  assert.ok(app.getRecord(a.id));
});
test('confirmation remains scoped to dossier and equipment identity throughout wizard navigation', () => {
  const app = createAccreditationService(createMemoryInfrastructure()),
    r = app.createDraft('pemp-equipment');
  r.data = { brand: 'JLG', serial: '00123' };
  updateWizardSession(r.id, { equipmentAcknowledgement: equipmentIdentityKey(r) });
  updateWizardSession(r.id, { step: 1, visited: 1 });
  assert.equal(readWizardSession(r.id).equipmentAcknowledgement, equipmentIdentityKey(r));
  r.data.serial = '00124';
  assert.notEqual(readWizardSession(r.id).equipmentAcknowledgement, equipmentIdentityKey(r));
  const other = app.createDraft('pemp-equipment');
  assert.equal(readWizardSession(other.id).equipmentAcknowledgement, undefined);
});
test('operator identity duplicate detection is unchanged', () => {
  const app = createAccreditationService(createMemoryInfrastructure()),
    a = app.createDraft('pemp-operator'),
    b = app.createDraft('pemp-operator');
  a.data.identity = '12345678';
  b.data.identity = ' 12345678 ';
  assert.equal(findDuplicate(b, [a, b])?.id, a.id);
  assert.equal(equipmentIdentityKey(a), undefined);
});
