import { randomUUID, createHash } from 'node:crypto';
import { initialContractors } from '../src/features/contractors/data/companies.ts';
import { PortalError } from './errors.mjs';

const title = 'TEA_Empresas';
const header = ['id', 'empresa', 'sedes'];
const version = (companies) => createHash('sha256').update(JSON.stringify(companies)).digest('hex');
const normalize = (name) =>
  name.normalize('NFD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ').toUpperCase();

export function createContractorCatalog(config, google) {
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${config.spreadsheetId}`;
  async function read(session) {
    const metadata = await google.api(session, `${base}?fields=sheets(properties)`);
    const sheet = metadata.sheets.find((s) => s.properties.title === title)?.properties;
    if (!sheet)
      return {
        companies: structuredClone(initialContractors),
        persisted: false,
        version: version(initialContractors),
      };
    const result = await google.api(
      session,
      `${base}/values:batchGet?ranges=${encodeURIComponent(`'${title}'!A:C`)}`,
    );
    const rows = result.valueRanges[0].values ?? [];
    if (JSON.stringify(rows[0]) !== JSON.stringify(header))
      throw new PortalError(
        409,
        'Las columnas de TEA_Empresas cambiaron. No se sobrescribió el catálogo.',
      );
    const companies = rows
      .slice(1)
      .filter((row) => row.some(Boolean))
      .map(([id, name, sites]) => {
        let parsed;
        try {
          parsed = JSON.parse(sites);
        } catch {
          throw new PortalError(409, 'Catálogo de empresas no válido.');
        }
        const extra = !Array.isArray(parsed) ? parsed : null;
        if (extra) parsed = extra.sites;
        if (
          !id ||
          typeof name !== 'string' ||
          !name.trim() ||
          !Array.isArray(parsed) ||
          !parsed.length ||
          parsed.some((site) => !['Lima', 'Junín'].includes(site))
        )
          throw new PortalError(409, 'Catálogo de empresas no válido.');
        if (
          extra &&
          (typeof extra.active !== 'boolean' ||
            !Array.isArray(extra.aliases) ||
            extra.aliases.some((v) => typeof v !== 'string'))
        )
          throw new PortalError(409, 'Catálogo de empresas no válido.');
        return {
          id,
          name,
          sites: parsed,
          ...(extra ? { active: extra.active, aliases: extra.aliases } : {}),
        };
      });
    if (
      new Set(companies.map((c) => c.id)).size !== companies.length ||
      new Set(companies.map((c) => normalize(c.name))).size !== companies.length
    )
      throw new PortalError(409, 'Hay empresas duplicadas en el catálogo.');
    return { companies, persisted: true, version: version(companies) };
  }
  async function write(session, companies) {
    if (!google.canWrite(session)) throw new PortalError(403, 'Faltan permisos de escritura.');
    const metadata = await google.api(session, `${base}?fields=sheets(properties)`);
    let sheet = metadata.sheets.find((s) => s.properties.title === title)?.properties;
    const requests = [];
    if (!sheet) {
      const ids = new Set(metadata.sheets.map((s) => s.properties.sheetId));
      let sheetId = 20000;
      while (ids.has(sheetId)) sheetId++;
      sheet = { sheetId, gridProperties: { rowCount: 100 } };
      requests.push({
        addSheet: {
          properties: {
            title,
            sheetId,
            gridProperties: { rowCount: 100, columnCount: 3, frozenRowCount: 1 },
          },
        },
      });
    }
    const rows = [
      header,
      ...companies.map((c) => [
        c.id,
        c.name,
        JSON.stringify(
          c.active !== undefined || c.aliases
            ? { sites: c.sites, active: c.active !== false, aliases: c.aliases ?? [] }
            : c.sites,
        ),
      ]),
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
          endColumnIndex: 3,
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
    return { companies, persisted: true, version: version(companies) };
  }
  return {
    read,
    async mutate(session, input, records) {
      if (!session.actor?.canReviewPilot || !google.canWrite(session))
        throw new PortalError(403, 'No tienes permiso para administrar empresas.');
      const current = await read(session);
      if (input.expectedVersion !== current.version)
        throw new PortalError(409, 'El catálogo cambió. Actualiza la lista antes de guardar.');
      const companies = structuredClone(current.companies),
        item = companies.find((c) => c.id === input.id);
      if (['add', 'edit'].includes(input.action)) {
        const name = typeof input.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
        if (
          name.length < 2 ||
          name.length > 200 ||
          !Array.isArray(input.sites) ||
          !input.sites.length ||
          input.sites.some((v) => !['Lima', 'Junín'].includes(v))
        )
          throw new PortalError(400, 'Indica la empresa y al menos una sede válida.');
        const duplicate = companies.find(
          (c) =>
            c.id !== (input.action === 'edit' ? input.id : null) &&
            [c.name, ...(c.aliases ?? [])].some((n) => normalize(n) === normalize(name)),
        );
        if (duplicate)
          throw new PortalError(
            409,
            duplicate.active === false
              ? 'Esta empresa está desactivada. Reactívala desde el listado.'
              : 'Esta empresa ya está registrada.',
          );
        if (input.action === 'add')
          companies.push({
            id: randomUUID(),
            name,
            sites: [...new Set(input.sites)],
            active: true,
            aliases: [],
          });
        else {
          if (!item) throw new PortalError(404, 'Empresa no disponible.');
          if (item.name !== name) item.aliases = [...new Set([...(item.aliases ?? []), item.name])];
          item.name = name;
          item.sites = [...new Set(input.sites)];
        }
      } else {
        if (!item) throw new PortalError(404, 'Empresa no disponible.');
        if (input.action === 'delete') {
          const names = [item.name, ...(item.aliases ?? [])].map(normalize);
          const used = records.some((r) =>
            [
              r.data,
              ...(r.submittedSnapshots ?? []).map((s) => s.data),
              ...(r.snapshots ?? []).map((s) => s.data),
            ].some((d) => d.companyId === item.id || names.includes(normalize(d.company ?? ''))),
          );
          if (used)
            throw new PortalError(
              409,
              'Esta empresa tiene expedientes asociados. Puedes desactivarla, pero no eliminarla.',
            );
          companies.splice(companies.indexOf(item), 1);
        } else if (['activate', 'deactivate'].includes(input.action))
          item.active = input.action === 'activate';
        else throw new PortalError(400, 'Acción no válida.');
      }
      companies.sort((a, b) => a.name.localeCompare(b.name, 'es'));
      return write(session, companies);
    },
    async prepare(session) {
      const data = await read(session);
      return data.persisted ? data : write(session, data.companies);
    },
    async add(session, input) {
      if (
        typeof input?.name !== 'string' ||
        input.name.trim().length < 2 ||
        input.name.length > 200 ||
        !Array.isArray(input.sites) ||
        !input.sites.length ||
        input.sites.some((s) => !['Lima', 'Junín'].includes(s))
      )
        throw new PortalError(400, 'Indica la empresa y al menos una sede válida.');
      const data = await read(session);
      const name = input.name.trim().replace(/\s+/g, ' ');
      const existing = data.companies.find((c) => normalize(c.name) === normalize(name));
      if (existing) {
        const sites = [...new Set([...existing.sites, ...input.sites])];
        existing.sites = sites;
      } else data.companies.push({ id: randomUUID(), name, sites: [...new Set(input.sites)] });
      data.companies.sort((a, b) => a.name.localeCompare(b.name, 'es'));
      return write(session, data.companies);
    },
    async validate(session, data, previous) {
      if (previous && ['company', 'companyId', 'site'].every((k) => data[k] === previous[k]))
        return;
      if (!data.company || !data.site) {
        if (data.companyId)
          throw new PortalError(400, 'Selecciona la sede y la empresa contratista.');
        return;
      }
      const catalog = await read(session);
      const company = catalog.companies.find((c) =>
        data.companyId ? c.id === data.companyId : c.name === data.company,
      );
      if (
        !company ||
        company.active === false ||
        company.name !== data.company ||
        !company.sites.includes(data.site)
      )
        throw new PortalError(
          400,
          'La empresa contratista no pertenece a la sede seleccionada. Selecciónala desde el catálogo.',
        );
    },
  };
}
