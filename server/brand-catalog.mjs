import { randomUUID, createHash } from 'node:crypto';
import { pempBrands } from '../src/features/accreditations/domain/fields.ts';
import { PortalError } from './errors.mjs';
const title = 'TEA_Marcas',
  header = ['id', 'marca', 'activa', 'nombres_anteriores'];
const norm = (s) => s.trim().normalize('NFKC').replace(/\s+/g, ' ').toLocaleLowerCase('es');
export const initialBrands = () =>
  pempBrands
    .filter((n) => n !== 'Otro')
    .map((name, i) => ({ id: `brand-${i + 1}`, name, active: true, aliases: [] }));
const version = (brands) => createHash('sha256').update(JSON.stringify(brands)).digest('hex');
export function createBrandCatalog(config, google) {
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${config.spreadsheetId}`;
  async function read(session) {
    const metadata = await google.api(session, `${base}?fields=sheets(properties)`);
    const sheet = metadata.sheets.find((s) => s.properties.title === title)?.properties;
    if (!sheet) {
      const brands = initialBrands();
      return { brands, persisted: false, version: version(brands) };
    }
    const result = await google.api(
      session,
      `${base}/values:batchGet?ranges=${encodeURIComponent(`'${title}'!A:D`)}`,
    );
    const rows = result.valueRanges[0].values ?? [];
    if (JSON.stringify(rows[0]) !== JSON.stringify(header))
      throw new PortalError(
        409,
        'Las columnas de TEA_Marcas cambiaron. No se sobrescribió el catálogo.',
      );
    const brands = rows
      .slice(1)
      .filter((r) => r.some(Boolean))
      .map(([id, name, active, aliases]) => {
        let parsed;
        try {
          parsed = JSON.parse(aliases);
        } catch {
          throw new PortalError(409, 'Catálogo de marcas no válido.');
        }
        if (
          !id ||
          typeof name !== 'string' ||
          !name.trim() ||
          !['true', 'false'].includes(active) ||
          !Array.isArray(parsed) ||
          parsed.some((n) => typeof n !== 'string')
        )
          throw new PortalError(409, 'Catálogo de marcas no válido.');
        return { id, name, active: active === 'true', aliases: parsed };
      });
    if (
      new Set(brands.map((b) => b.id)).size !== brands.length ||
      new Set(brands.map((b) => norm(b.name))).size !== brands.length
    )
      throw new PortalError(409, 'Marcas duplicadas en el catálogo.');
    return { brands, persisted: true, version: version(brands) };
  }
  function used(brand, records) {
    const names = [brand.name, ...brand.aliases].map(norm);
    return records.some(
      (r) =>
        ['pemp-equipment', 'pemp-operator'].includes(r.type) &&
        [
          r.data,
          ...(r.submittedSnapshots ?? []).map((s) => s.data),
          ...(r.snapshots ?? []).map((s) => s.data),
        ].some(
          (d) =>
            d.brandId === brand.id ||
            names.includes(norm(d.brand === 'Otro' ? (d.brandOther ?? '') : (d.brand ?? ''))),
        ),
    );
  }
  async function mutate(session, input, records) {
    if (!session.actor?.canReviewPilot || !google.canWrite(session))
      throw new PortalError(403, 'No tienes permiso para administrar marcas.');
    const current = await read(session);
    if (input?.expectedVersion !== current.version)
      throw new PortalError(409, 'El catálogo cambió. Actualiza la lista antes de guardar.');
    const brands = structuredClone(current.brands),
      item = brands.find((b) => b.id === input.id);
    if (input.action === 'add' || input.action === 'edit') {
      const name = typeof input.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
      if (name.length < 2 || name.length > 100 || norm(name) === 'otro')
        throw new PortalError(400, 'Indica una marca de 2 a 100 caracteres; Otro está reservado.');
      if (
        brands.some(
          (b) =>
            b.id !== (input.action === 'edit' ? input.id : undefined) &&
            [b.name, ...b.aliases].some((n) => norm(n) === norm(name)),
        )
      )
        throw new PortalError(
          409,
          'La marca ya existe o corresponde a un nombre anterior. Si está desactivada, reactívala desde el listado.',
        );
      if (input.action === 'add')
        brands.push({ id: randomUUID(), name, active: true, aliases: [] });
      else {
        if (!item) throw new PortalError(404, 'Marca no disponible.');
        if (item.name !== name) item.aliases = [...new Set([...item.aliases, item.name])];
        item.name = name;
      }
    } else {
      if (!item) throw new PortalError(404, 'Marca no disponible.');
      if (input.action === 'delete') {
        if (used(item, records))
          throw new PortalError(
            409,
            'Esta marca tiene uso en expedientes. Puedes desactivarla, pero no eliminarla.',
          );
        brands.splice(brands.indexOf(item), 1);
      } else if (input.action === 'activate' || input.action === 'deactivate')
        item.active = input.action === 'activate';
      else throw new PortalError(400, 'Acción no válida.');
    }
    const metadata = await google.api(session, `${base}?fields=sheets(properties)`);
    let sheet = metadata.sheets.find((s) => s.properties.title === title)?.properties;
    const requests = [];
    if (!sheet) {
      let id = 22000;
      while (metadata.sheets.some((s) => s.properties.sheetId === id)) id++;
      sheet = { sheetId: id, gridProperties: { rowCount: 100 } };
      requests.push({
        addSheet: {
          properties: {
            title,
            sheetId: id,
            gridProperties: { rowCount: 100, columnCount: 4, frozenRowCount: 1 },
          },
        },
      });
    }
    const rows = [
      header,
      ...brands.map((b) => [b.id, b.name, String(b.active), JSON.stringify(b.aliases)]),
    ];
    if (rows.length > sheet.gridProperties.rowCount)
      requests.push({
        appendDimension: {
          sheetId: sheet.sheetId,
          dimension: 'ROWS',
          length: rows.length - sheet.gridProperties.rowCount,
        },
      });
    requests.push({
      updateCells: {
        range: {
          sheetId: sheet.sheetId,
          startRowIndex: 0,
          endRowIndex: Math.max(rows.length, sheet.gridProperties.rowCount),
          startColumnIndex: 0,
          endColumnIndex: 4,
        },
        rows: rows.map((row) => ({
          values: row.map((stringValue) => ({ userEnteredValue: { stringValue } })),
        })),
        fields: 'userEnteredValue',
      },
    });
    await google.api(session, `${base}:batchUpdate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests }),
    });
    return { brands, persisted: true, version: version(brands) };
  }
  return {
    read,
    mutate,
    async validate(session, data, previous) {
      if (
        !data.brandId ||
        (previous && data.brandId === previous.brandId && data.brand === previous.brand)
      )
        return;
      const catalog = await read(session),
        brand = catalog.brands.find((b) => b.id === data.brandId);
      if (!brand?.active || brand.name !== data.brand)
        throw new PortalError(400, 'Selecciona una marca activa desde el catálogo actualizado.');
    },
  };
}
