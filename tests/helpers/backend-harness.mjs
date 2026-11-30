// Simulated Google and local backend harness. Fictitious data only; no real network access.
import { once } from 'node:events';
import { startBackend } from '../../server/backend.mjs';
import { scopes } from '../../server/google.mjs';

export const identity = {
  sub: 'TEST-GOOGLE-OWNER',
  email: 'owner@example.test',
  email_verified: true,
  name: 'PROPIETARIO DE DEMOSTRACIÓN',
};
export const TEST_ACCESS = 'TEST-ACCESS-PRIVATE';
export const TEST_REFRESH = 'TEST-REFRESH-PRIVATE';

const reply = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** In-memory OAuth, userinfo, Drive check and Sheets values API with the shapes the backend uses. */
export function createFakeGoogle({ folderId = 'TEST-FOLDER', spreadsheetId = 'TEST-SHEET' } = {}) {
  let sheets = [
    {
      properties: {
        title: 'Hoja 1',
        sheetId: 0,
        gridProperties: { rowCount: 100, columnCount: 10 },
      },
      values: [['DATOS AJENOS AL PORTAL']],
    },
  ];
  const calls = [];
  let issued = 0;
  async function request(raw, options = {}) {
    const url = new URL(raw);
    calls.push({ url: url.toString(), method: options.method ?? 'GET' });
    if (!url.hostname.endsWith('googleapis.com'))
      throw new Error(`Host no simulado: ${url.hostname}`);
    if (url.hostname === 'oauth2.googleapis.com') {
      const body = new URLSearchParams(options.body.toString());
      if (body.get('grant_type') === 'authorization_code' && body.get('code') !== 'TEST-CODE')
        return reply({ error: 'invalid_grant' }, 400);
      if (body.get('grant_type') === 'refresh_token' && body.get('refresh_token') !== TEST_REFRESH)
        return reply({ error: 'invalid_grant' }, 400);
      issued++;
      return reply({
        access_token: `${TEST_ACCESS}-${issued}`,
        ...(body.get('grant_type') === 'authorization_code' ? { refresh_token: TEST_REFRESH } : {}),
        expires_in: 3600,
        scope: scopes.join(' '),
      });
    }
    if (!options.headers?.Authorization?.startsWith(`Bearer ${TEST_ACCESS}`))
      return reply({ error: 'unauthorized' }, 401);
    if (url.hostname === 'openidconnect.googleapis.com') return reply(identity);
    if (url.hostname === 'www.googleapis.com' && url.pathname.endsWith(`/files/${folderId}`))
      return reply({
        id: folderId,
        name: 'CARPETA DE PRUEBA',
        mimeType: 'application/vnd.google-apps.folder',
        trashed: false,
      });
    if (url.hostname === 'sheets.googleapis.com') {
      if (url.pathname.endsWith(':batchUpdate')) {
        const next = structuredClone(sheets);
        for (const r of JSON.parse(options.body).requests) {
          if (r.addSheet) next.push({ properties: r.addSheet.properties, values: [] });
          if (r.appendDimension)
            next.find(
              (s) => s.properties.sheetId === r.appendDimension.sheetId,
            ).properties.gridProperties.rowCount += r.appendDimension.length;
          if (r.updateCells) {
            const id = (r.updateCells.start ?? r.updateCells.range).sheetId;
            next.find((s) => s.properties.sheetId === id).values = r.updateCells.rows.map((row) =>
              row.values.map((v) => v.userEnteredValue.stringValue),
            );
          }
        }
        sheets = next;
        return reply({});
      }
      if (url.pathname.endsWith('/values:batchGet'))
        return reply({
          valueRanges: url.searchParams.getAll('ranges').map((range) => ({
            values: sheets.find((s) => s.properties.title === range.split("'")[1]).values,
          })),
        });
      if (url.searchParams.get('fields')?.startsWith('spreadsheetId'))
        return reply({ spreadsheetId, properties: { title: 'HOJA DE PRUEBA' } });
      return reply({ sheets: sheets.map(({ properties }) => ({ properties })) });
    }
    return reply({ error: 'not_found' }, 404);
  }
  return {
    request,
    calls,
    /** Simulates an already projected certificate row in TEA_Expedientes (fictitious payload). */
    projectCertificate(id, code) {
      const tab = sheets.find((s) => s.properties.title === 'TEA_Expedientes');
      tab.values.push([
        id,
        'pemp-equipment',
        'Acreditado',
        '1',
        '1',
        '2026-01-01',
        JSON.stringify({ id, type: 'pemp-equipment', status: 'Acreditado', code }),
      ]);
    },
  };
}

export const quietLog = { error() {}, log() {} };

export async function bootBackend({ dataDir, google, createStore, env = {}, run }) {
  const backend = await startBackend({
    env: {
      GOOGLE_DRIVE_FOLDER_ID: 'TEST-FOLDER',
      GOOGLE_SPREADSHEET_ID: 'TEST-SHEET',
      GOOGLE_PILOT_REVIEWERS: identity.email,
      GOOGLE_ACCREDITATION_REVIEWERS: identity.email,
      PORTAL_TEA_DATA_DIR: dataDir,
      ALTINA_PROVIDER: 'mock',
      // Only the desktop bus address is taken from the host, for the real Secret Service check.
      ...(process.env.DBUS_SESSION_BUS_ADDRESS
        ? { DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS }
        : {}),
      ...env,
    },
    request: google.request,
    createStore,
    run,
    credentials: {
      client_id: 'TEST-CLIENT',
      client_secret: 'TEST-CLIENT-SECRET',
      redirect_uris: ['http://localhost:3000/api/google/callback'],
    },
    pdfRuntime: async () => ({ available: true }),
    log: quietLog,
  });
  backend.server.listen(0, '127.0.0.1');
  await once(backend.server, 'listening');
  backend.config.origin = `http://127.0.0.1:${backend.server.address().port}`;
  backend.config.host = new URL(backend.config.origin).host;
  const invoke = (path, options = {}) =>
    fetch(`${backend.config.origin}${path}`, { redirect: 'manual', ...options });
  backend.invoke = invoke;
  backend.stop = async () => {
    backend.server.close();
    await once(backend.server, 'close');
  };
  return backend;
}

/** Local page session: cookie, CSRF and POST helper with the same-origin header. */
export async function localSession(backend, cookie) {
  const home = await backend.invoke('/', cookie ? { headers: { Cookie: cookie } } : {});
  cookie ??= home.headers.get('set-cookie').split(';')[0];
  const html = await home.text();
  const csrf = html.match(/name="csrf" value="([^"]+)"/)[1];
  const post = (path, fields = {}) =>
    backend.invoke(path, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        Origin: backend.config.origin,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ csrf, ...fields }),
    });
  return { cookie, csrf, html, post };
}

/** Full local OAuth flow against the simulated Google: state, PKCE and CSRF are exercised. */
export async function connectOwner(backend) {
  const local = await localSession(backend);
  const connect = await local.post('/api/google/connect');
  if (connect.status !== 303) throw new Error(`connect ${connect.status}`);
  const state = new URL(connect.headers.get('location')).searchParams.get('state');
  const callback = await backend.invoke(`/api/google/callback?state=${state}&code=TEST-CODE`, {
    headers: { Cookie: local.cookie },
  });
  if (callback.status !== 303) throw new Error(`callback ${callback.status}`);
  return localSession(backend, local.cookie);
}

export function memoryStore() {
  const state = { value: null, saves: 0, fail: false };
  return {
    state,
    create: async () => ({
      label: 'almacén seguro simulado',
      load: async () => structuredClone(state.value),
      save: async (value) => {
        if (state.fail) throw new Error('STORE UNAVAILABLE');
        state.saves++;
        state.value = structuredClone(value);
      },
      clear: async () => {
        if (state.fail) throw new Error('STORE UNAVAILABLE');
        state.value = null;
      },
    }),
  };
}
