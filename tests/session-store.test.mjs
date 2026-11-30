import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { rememberedSessions, restoreSessions } from '../server/session-store.mjs';
import { createGoogleClient, nonce, scopes } from '../server/google.mjs';
import { createLocalServer } from '../server/app.mjs';
const identity = {
  subject: 'TEST-GOOGLE',
  name: 'DATOS DE DEMOSTRACIÓN',
  email: 'qa@example.test',
};
const configBase = {
  clientId: 'TEST-CLIENT',
  clientSecret: 'TEST-SECRET',
  redirectUri: 'http://localhost:3000/api/google/callback',
  folderId: 'TEST-FOLDER',
  spreadsheetId: 'TEST-SHEET',
  reviewerEmails: [identity.email],
  accreditationReviewerEmails: [identity.email],
  allowSelfReviewPilot: true,
};
function connected() {
  return {
    csrf: nonce(),
    until: Date.now() + 1000000,
    tokens: {
      access_token: 'TEST-ACCESS-PRIVATE',
      refresh_token: 'TEST-REFRESH-PRIVATE',
      scope: scopes.join(' '),
      expiresAt: Date.now() + 3600000,
    },
    actor: { ...identity, canReviewPilot: true, canAccreditEquipment: true },
    pending: { state: 'DO-NOT-STORE' },
  };
}

test('remembered sessions store only renewable authorization and recompute roles, excluding pending OAuth and access tokens', () => {
  const id = nonce();
  const original = new Map([[id, connected()]]);
  const saved = rememberedSessions(original);
  const encoded = JSON.stringify(saved);
  assert.ok(!encoded.includes('TEST-ACCESS-PRIVATE'));
  assert.ok(!encoded.includes('DO-NOT-STORE'));
  assert.ok(!encoded.includes('canAccreditEquipment'));
  const restored = restoreSessions(saved, {
    ...configBase,
    reviewerEmails: [],
    accreditationReviewerEmails: [],
  });
  assert.equal(restored.get(id).tokens.access_token, '');
  assert.equal(restored.get(id).tokens.expiresAt, 0);
  assert.equal(restored.get(id).actor.canAccreditEquipment, false);
  assert.equal(restored.get(id).actor.canReviewPilot, false);
  assert.equal(restored.get(id).needsIdentityCheck, true);
  assert.equal(restoreSessions(saved, configBase, Date.now() + 2000000).size, 0);
  assert.equal(restoreSessions(null, configBase).size, 0);
  assert.throws(() => restoreSessions({ version: 2, sessions: [] }, configBase), /válida/);
  assert.throws(
    () => restoreSessions({ version: 1, sessions: [{ id: 'FORGED' }] }, configBase),
    /válida/,
  );
});

test('server restart retains known browser session without OAuth; unknown browser is denied and disconnect erases remembered authorization', async () => {
  let vault = null;
  let exchanges = 0;
  let renewals = 0;
  const store = {
    load: async () => structuredClone(vault),
    save: async (value) => {
      vault = structuredClone(value);
    },
    clear: async () => {
      vault = null;
    },
  };
  function start(config) {
    const google = createGoogleClient(config, async (url, options) => {
      if (url.endsWith('/token')) {
        const refresh = options.body.get('grant_type') === 'refresh_token';
        if (refresh) renewals++;
        else exchanges++;
        return Response.json({
          access_token: 'TEST-ACCESS-PRIVATE',
          refresh_token: 'TEST-REFRESH-PRIVATE',
          scope: scopes.join(' '),
          expires_in: 3600,
        });
      }
      return Response.json({
        sub: identity.subject,
        name: identity.name,
        email: identity.email,
        email_verified: true,
      });
    });
    return createLocalServer(config, google, {
      load: async () => ({
        initialized: true,
        records: [],
        relations: [],
        wizards: {},
        revisions: {},
      }),
    });
  }
  async function listen(server, config) {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    config.origin = `http://127.0.0.1:${server.address().port}`;
    config.host = new URL(config.origin).host;
  }
  const config = { ...configBase, sessionStore: store };
  let server = start(config);
  await listen(server, config);
  let cookie, csrf;
  const invoke = (path, options = {}) =>
    fetch(`${config.origin}${path}`, { redirect: 'manual', ...options });
  const post = (path) =>
    invoke(path, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        Origin: config.origin,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ csrf }),
    });
  try {
    const root = await invoke('/');
    cookie = root.headers.get('set-cookie').split(';')[0];
    assert.match(root.headers.get('set-cookie'), /Max-Age=2592000/);
    csrf = (await root.text()).match(/name="csrf" value="([^"]+)"/)[1];
    const authorization = new URL((await post('/api/google/connect')).headers.get('location'));
    const callback = await invoke(
      `/api/google/callback?code=TEST-CODE&state=${authorization.searchParams.get('state')}`,
      { headers: { Cookie: cookie } },
    );
    assert.equal(callback.status, 303);
    assert.equal(vault.sessions.length, 1);
    assert.ok(!JSON.stringify(vault).includes('TEST-ACCESS-PRIVATE'));
    await new Promise((resolve) => server.close(resolve));
    config.reviewerEmails = [];
    config.accreditationReviewerEmails = [];
    config.savedSessions = restoreSessions(await store.load(), config);
    server = start(config);
    await listen(server, config);
    const restored = await invoke('/api/persistence/status', { headers: { Cookie: cookie } });
    const data = await restored.json();
    assert.equal(data.connected, true);
    assert.equal(data.actor.canAccreditEquipment, false);
    assert.equal(exchanges, 1);
    assert.equal(renewals, 1);
    assert.equal((await (await invoke('/api/persistence/status')).json()).connected, false);
    assert.equal((await post('/api/google/disconnect')).status, 200);
    assert.equal(vault, null);
    assert.equal(
      (await (await invoke('/api/persistence/status', { headers: { Cookie: cookie } })).json())
        .connected,
      false,
    );
    await new Promise((resolve) => server.close(resolve));
    config.savedSessions = restoreSessions(await store.load(), config);
    server = start(config);
    await listen(server, config);
    assert.equal(
      (await (await invoke('/api/persistence/status', { headers: { Cookie: cookie } })).json())
        .connected,
      false,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('parallel requests share one refresh; revocation clears remembered credentials and a disconnected refresh cannot resurrect them', async () => {
  let refreshes = 0;
  let saves = 0;
  const session = connected();
  session.tokens.expiresAt = 0;
  const config = {
    ...configBase,
    onGoogleTokensChanged: async () => {
      saves++;
    },
  };
  const client = createGoogleClient(config, async (url) => {
    if (url.endsWith('/token')) {
      refreshes++;
      await Promise.resolve();
      return Response.json({ access_token: 'TEST-NEW', expires_in: 3600 });
    }
    return Response.json(
      url.includes('/drive/')
        ? { name: 'TEST', mimeType: 'application/vnd.google-apps.folder' }
        : { spreadsheetId: config.spreadsheetId, properties: { title: 'TEST' } },
    );
  });
  await Promise.all([client.check(session), client.check(session)]);
  assert.equal(refreshes, 1);
  assert.equal(saves, 1);
  assert.equal(session.tokens.refresh_token, 'TEST-REFRESH-PRIVATE');
  const revoked = createGoogleClient(config, async () =>
    Response.json(
      { error: 'invalid_grant', error_description: 'DO-NOT-DISCLOSE' },
      { status: 400 },
    ),
  );
  session.tokens.expiresAt = 0;
  await assert.rejects(
    revoked.check(session),
    (e) => e.status === 401 && !e.message.includes('DO-NOT-DISCLOSE'),
  );
  assert.equal(session.tokens, undefined);
  assert.equal(session.actor, undefined);
  assert.equal(saves, 2);
  const racing = connected();
  racing.tokens.expiresAt = 0;
  let release;
  const delayed = createGoogleClient(
    config,
    () =>
      new Promise((resolve) => {
        release = () => resolve(Response.json({ access_token: 'TEST-LATE', expires_in: 3600 }));
      }),
  );
  const request = delayed.check(racing);
  delete racing.tokens;
  release();
  await assert.rejects(request, /cambió/);
  assert.equal(racing.tokens, undefined);
  assert.equal(saves, 2);
});

test('an unexpectedly expired access token is refreshed once without repeating OAuth consent', async () => {
  const session = connected();
  let renewals = 0;
  let requests = 0;
  const client = createGoogleClient(configBase, async (url) => {
    if (url.endsWith('/token')) {
      renewals++;
      return Response.json({ access_token: 'TEST-RENEWED', expires_in: 3600 });
    }
    requests++;
    if (requests === 1) return Response.json({ error: 'expired' }, { status: 401 });
    return Response.json(
      url.includes('/drive/')
        ? { name: 'TEST', mimeType: 'application/vnd.google-apps.folder' }
        : { spreadsheetId: configBase.spreadsheetId, properties: { title: 'TEST' } },
    );
  });
  await client.check(session);
  assert.equal(renewals, 1);
  assert.equal(session.tokens.access_token, 'TEST-RENEWED');
  assert.equal(requests, 3);
});
