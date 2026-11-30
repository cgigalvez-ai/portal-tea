import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrandCatalog } from '../server/brand-catalog.mjs';
function fixture() {
  let sheets = [],
    rows = [],
    writes = 0;
  const google = {
    canWrite: (s) => s.write,
    async api(_s, url, options = {}) {
      if (url.endsWith(':batchUpdate')) {
        writes++;
        for (const r of JSON.parse(options.body).requests) {
          if (r.addSheet) sheets.push({ properties: r.addSheet.properties });
          if (r.updateCells)
            rows = r.updateCells.rows.map((r) =>
              r.values.map((v) => v.userEnteredValue.stringValue),
            );
        }
        return {};
      }
      if (url.includes('values:batchGet')) return { valueRanges: [{ values: rows }] };
      return { sheets };
    },
  };
  return { catalog: createBrandCatalog({ spreadsheetId: 'TEST' }, google), writes: () => writes };
}
const owner = { write: true, actor: { canReviewPilot: true } };
test('brand catalog CRUD preserves used names/history, rejects stale changes and duplicates, disables instead of deleting used brands', async () => {
  const { catalog } = fixture();
  let c = await catalog.read(owner);
  assert.equal(c.persisted, false);
  c = await catalog.mutate(owner, { action: 'add', name: 'MEC', expectedVersion: c.version }, []);
  const mec = c.brands.find((b) => b.name === 'MEC');
  assert.ok(mec);
  assert.equal(c.persisted, true);
  await assert.rejects(
    catalog.mutate(owner, { action: 'add', name: ' mec ', expectedVersion: c.version }, []),
    /ya existe/,
  );
  await assert.rejects(
    catalog.mutate(
      owner,
      { action: 'add', id: mec.id, name: 'MEC', expectedVersion: c.version },
      [],
    ),
    /ya existe/,
  );
  const history = {
    type: 'pemp-equipment',
    data: { brand: 'Otro', brandOther: 'MEC' },
    submittedSnapshots: [{ data: { brand: 'MEC' } }],
  };
  const original = structuredClone(history);
  c = await catalog.mutate(
    owner,
    { action: 'edit', id: mec.id, name: 'MEC Platforms', expectedVersion: c.version },
    [history],
  );
  assert.deepEqual(history, original);
  await assert.rejects(
    catalog.mutate(owner, { action: 'delete', id: mec.id, expectedVersion: c.version }, [history]),
    /desactivarla/,
  );
  c = await catalog.mutate(
    owner,
    { action: 'deactivate', id: mec.id, expectedVersion: c.version },
    [history],
  );
  assert.equal(c.brands.find((b) => b.id === mec.id).active, false);
  await assert.rejects(
    catalog.validate(owner, { brandId: mec.id, brand: 'MEC Platforms' }),
    /activa/,
  );
  await catalog.validate(owner, history.data, history.data);
  const unused = c.brands.find((b) => b.name === 'Aichi');
  c = await catalog.mutate(
    owner,
    { action: 'delete', id: unused.id, expectedVersion: c.version },
    [],
  );
  assert.ok(!c.brands.some((b) => b.id === unused.id));
  assert.deepEqual(await catalog.read(owner), c);
  await assert.rejects(
    catalog.mutate(owner, { action: 'add', name: 'TEST', expectedVersion: 'stale' }, []),
    /cambió/,
  );
});
test('brand administration requires verified role and write permission; reserved Other is not a catalog entry', async () => {
  const f = fixture(),
    c = await f.catalog.read(owner);
  const op = { action: 'add', name: 'Marca de prueba', expectedVersion: c.version };
  for (const actor of [
    { write: false, actor: { canReviewPilot: true } },
    { write: true, actor: { canReviewPilot: false } },
    { write: true },
  ])
    await assert.rejects(f.catalog.mutate(actor, op, []), /permiso/);
  await assert.rejects(f.catalog.mutate(owner, { ...op, name: 'Otro' }, []), /reservado/);
  assert.equal(f.writes(), 0);
});

test('brands used by operator training records cannot be permanently deleted', async () => {
  const { catalog } = fixture();
  const initial = await catalog.read(owner),
    brand = initial.brands.find((b) => b.name === 'JLG');
  await assert.rejects(
    catalog.mutate(owner, { action: 'delete', id: brand.id, expectedVersion: initial.version }, [
      { type: 'pemp-operator', data: { brand: brand.name, brandId: brand.id } },
    ]),
    /desactivarla/,
  );
});
