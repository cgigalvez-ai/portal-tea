import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { createLocalServer } from '../server/app.mjs';
import { createGoogleClient, authorizationUrl, scopes } from '../server/google.mjs';

const credentials = {
  clientId: 'TEST-CLIENT',
  clientSecret: 'TEST-SECRET',
  redirectUri: 'http://localhost:3000/api/google/callback',
  folderId: 'TEST-FOLDER',
  spreadsheetId: 'TEST-SHEET',
};

test('local OAuth requires session, host, CSRF, origin and single-use bound state; never exposes tokens', async () => {
  let exchanged = 0;
  let writeAllowed = true;
  const identity = {
    subject: 'TEST-GOOGLE-SUBJECT',
    name: 'DATOS DE DEMOSTRACIÓN',
    email: 'reviewer@example.test',
  };
  const actor = { ...identity, canReviewPilot: true, allowSelfReviewPilot: true };
  const certificateId = 'a1111111-1111-4111-8111-111111111111';
  const certificateBytes = Buffer.from('%PDF-TEST-IMMUTABLE');
  const config = {
    ...credentials,
    reviewerEmails: [identity.email],
    allowSelfReviewPilot: true,
    certificateRegistry: {
      document: (id) =>
        id === certificateId
          ? {
              record: { code: 'TEA-EQ-2026-000001' },
              bytes: certificateBytes,
              sha256: 'a'.repeat(64),
            }
          : undefined,
    },
  };
  const server = createLocalServer(
    config,
    {
      canWrite: (session) =>
        writeAllowed && (session.tokens?.scope?.includes('/auth/drive') ?? false),
      identify: async () => identity,
      async exchange(code, verifier) {
        assert.equal(code, 'TEST-CODE');
        assert.ok(verifier.length >= 43);
        exchanged++;
        return {
          access_token: 'TEST-ACCESS-TOKEN',
          refresh_token: 'TEST-REFRESH-TOKEN',
          scope: scopes.join(' '),
        };
      },
      async check(session) {
        assert.equal(session.tokens.access_token, 'TEST-ACCESS-TOKEN');
        return { folder: '<script>TEST</script>', spreadsheet: 'TEST-SHEET' };
      },
    },
    {
      load: async () => ({
        records: [],
        relations: [],
        wizards: {},
        revisions: {},
        initialized: true,
      }),
      save: async (_session, input) => {
        assert.equal(input.expectedRevision, 0);
        return { revision: 1 };
      },
    },
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  config.origin = `http://127.0.0.1:${server.address().port}`;
  config.host = new URL(config.origin).host;
  try {
    const invoke = (path, options = {}) =>
      fetch(`${config.origin}${path}`, { redirect: 'manual', ...options });
    const health = await invoke('/api/health');
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { available: true });
    assert.equal(exchanged, 0);
    assert.equal((await invoke('/api/google/callback?code=TEST-CODE')).status, 401);
    const invalidHostStatus = await new Promise((resolve, reject) => {
      const req = request(`${config.origin}/`, { headers: { Host: 'attacker.invalid' } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(invalidHostStatus, 403);
    const home = await invoke('/');
    const cookie = home.headers.get('set-cookie').split(';')[0];
    assert.match(home.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
    assert.equal(home.headers.get('cache-control'), 'no-store');
    assert.equal(home.headers.get('referrer-policy'), 'same-origin');
    assert.match(
      home.headers.get('content-security-policy'),
      /form-action 'self' https:\/\/accounts\.google\.com http:\/\/127\.0\.0\.1:5173;/,
    );
    const html = await home.text();
    const csrf = html.match(/name="csrf" value="([^"]+)"/)[1];
    const post = (path, token = csrf, origin = config.origin) =>
      invoke(path, {
        method: 'POST',
        headers: {
          Cookie: cookie,
          Origin: origin,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ csrf: token }),
      });
    assert.equal((await post('/api/google/connect', 'wrong')).status, 403);
    assert.equal((await post('/api/google/connect', csrf, 'null')).status, 403);
    assert.equal((await post('/api/google/connect', csrf, 'https://attacker.invalid')).status, 403);
    assert.equal(
      (await invoke('/api/google/connect', { headers: { Cookie: cookie } })).status,
      404,
    );
    const connect = await post('/api/google/connect');
    assert.equal(connect.status, 303);
    const authorization = new URL(connect.headers.get('location'));
    assert.equal(authorization.origin, 'https://accounts.google.com');
    assert.equal(authorization.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(authorization.searchParams.get('scope'), scopes.join(' '));
    assert.ok(!authorization.toString().includes('TEST-SECRET'));
    assert.deepEqual(scopes, [
      'https://www.googleapis.com/auth/drive',
      'openid',
      'email',
      'profile',
    ]);
    const state = authorization.searchParams.get('state');
    const callback = (value) =>
      invoke(`/api/google/callback?state=${value}&code=TEST-CODE`, { headers: { Cookie: cookie } });
    assert.equal((await callback('wrong')).status, 400);
    assert.equal((await callback(state)).status, 303);
    assert.equal(exchanged, 1);
    assert.equal((await callback(state)).status, 400);
    assert.equal(exchanged, 1);
    const check = await post('/api/google/check');
    const result = await check.text();
    assert.equal(check.status, 200);
    assert.match(result, /Acceso verificado/);
    assert.match(result, /&lt;script&gt;/);
    assert.ok(!result.includes('TEST-ACCESS-TOKEN'));
    assert.ok(!result.includes('TEST-REFRESH-TOKEN'));
    const open = await post('/api/google/open');
    assert.equal(open.status, 303);
    const ticket = new URL(open.headers.get('location')).searchParams.get('conexion');
    const bridge = () =>
      invoke('/api/persistence/connect', {
        method: 'POST',
        headers: { Origin: config.portalOrigin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket }),
      });
    const bridged = await bridge();
    assert.equal(bridged.status, 200);
    assert.ok(bridged.headers.get('set-cookie').includes('HttpOnly'));
    assert.equal((await bridge()).status, 401);
    assert.equal(
      (
        await invoke('/api/persistence/save', {
          method: 'POST',
          headers: { Cookie: cookie, Origin: 'https://attacker.invalid' },
        })
      ).status,
      403,
    );
    assert.equal((await invoke(`/api/persistence/certificates/${certificateId}`)).status, 401);
    const certificate = await invoke(`/api/persistence/certificates/${certificateId}`, {
      headers: { Cookie: cookie },
    });
    assert.equal(certificate.status, 200);
    assert.equal(certificate.headers.get('content-type'), 'application/pdf');
    assert.deepEqual(Buffer.from(await certificate.arrayBuffer()), certificateBytes);
    assert.equal(
      (
        await invoke('/api/persistence/certificates/b1111111-1111-4111-8111-111111111111', {
          headers: { Cookie: cookie },
        })
      ).status,
      404,
    );
    const status = await invoke('/api/persistence/status', { headers: { Cookie: cookie } });
    assert.deepEqual(await status.json(), {
      connected: true,
      canWrite: true,
      csrf,
      actor: { ...actor, canAccreditEquipment: false },
    });
    assert.equal(
      (await invoke('/api/persistence/state', { headers: { Cookie: cookie } })).status,
      200,
    );
    const save = () =>
      invoke('/api/persistence/save', {
        method: 'POST',
        headers: {
          Cookie: cookie,
          Origin: config.portalOrigin,
          'Content-Type': 'application/json',
          'X-Tea-Csrf': csrf,
        },
        body: JSON.stringify({ expectedRevision: 0 }),
      });
    assert.deepEqual(await (await save()).json(), { revision: 1 });
    writeAllowed = false;
    assert.equal((await save()).status, 403);
    await post('/api/google/disconnect');
    assert.match(
      await (await invoke('/', { headers: { Cookie: cookie } })).text(),
      /todavía no está conectado/,
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Google adapter refreshes credentials only server-side and reads only configured resources', async () => {
  const calls = [];
  const google = createGoogleClient(credentials, async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/token'))
      return Response.json({ access_token: 'TEST-NEW', expires_in: 3600 });
    if (url.includes('/drive/'))
      return Response.json({ name: 'TEST-FOLDER', mimeType: 'application/vnd.google-apps.folder' });
    return Response.json({ spreadsheetId: 'TEST-SHEET', properties: { title: 'TEST-DATA' } });
  });
  const session = {
    tokens: { access_token: 'TEST-OLD', refresh_token: 'TEST-REFRESH', expiresAt: 0 },
  };
  assert.deepEqual(await google.check(session), {
    folder: 'TEST-FOLDER',
    spreadsheet: 'TEST-DATA',
  });
  assert.equal(session.tokens.refresh_token, 'TEST-REFRESH');
  assert.equal(calls[0].options.body.get('client_secret'), 'TEST-SECRET');
  assert.equal(calls[1].options.headers.Authorization, 'Bearer TEST-NEW');
  assert.ok(calls[1].url.includes('TEST-FOLDER'));
  assert.ok(calls[2].url.includes('TEST-SHEET'));
  assert.ok(calls.slice(1).every((call) => !call.options.method));
});

test('upstream errors do not disclose secret response bodies or accept unavailable resources', async () => {
  const google = createGoogleClient(
    credentials,
    async () => new Response('TEST-UPSTREAM-SECRET', { status: 400 }),
  );
  await assert.rejects(
    google.exchange('code', 'verifier'),
    (e) => !e.message.includes('TEST-UPSTREAM-SECRET'),
  );
  await assert.rejects(google.check({}), /Conecta/);
  const missing = createGoogleClient(credentials, async () =>
    Response.json({ mimeType: 'text/plain' }),
  );
  await assert.rejects(
    missing.check({ tokens: { access_token: 'TEST', expiresAt: Date.now() + 1000000 } }),
    /carpeta/,
  );
  const url = authorizationUrl(credentials, 'TEST-STATE', 'TEST-VERIFIER');
  assert.ok(!url.includes('TEST-SECRET'));
});

test('Google identity requires verified email and stable subject before assigning pilot permissions', async () => {
  const tokens = { access_token: 'TEST', expiresAt: Date.now() + 1000000 };
  const valid = createGoogleClient(credentials, async () =>
    Response.json({
      sub: 'TEST-GOOGLE',
      email: 'REVIEWER@example.test',
      email_verified: true,
      name: 'DATOS DE DEMOSTRACIÓN',
    }),
  );
  assert.deepEqual(await valid.identify({ tokens }), {
    subject: 'TEST-GOOGLE',
    email: 'reviewer@example.test',
    name: 'DATOS DE DEMOSTRACIÓN',
  });
  const invalid = createGoogleClient(credentials, async () =>
    Response.json({ sub: 'TEST', email: 'reviewer@example.test', email_verified: false }),
  );
  await assert.rejects(invalid.identify({ tokens }), /no confirmó/);
});
