import { randomBytes, createHash } from 'node:crypto';

export const scopes = ['https://www.googleapis.com/auth/drive', 'openid', 'email', 'profile'];
export const nonce = () => randomBytes(32).toString('base64url');
export function authorizationUrl(config, state, verifier) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: scopes.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString();
  return url.toString();
}
export function createGoogleClient(config, request = fetch) {
  async function token(parameters) {
    const response = await request('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        ...parameters,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      const error = new Error('Google no pudo renovar o autorizar la conexión. Vuelve a conectar.');
      error.status = result.error === 'invalid_grant' ? 401 : 502;
      throw error;
    }
    const result = await response.json();
    if (typeof result.access_token !== 'string' || !Number.isFinite(result.expires_in))
      throw new Error('Respuesta de autorización no válida.');
    return { ...result, expiresAt: Date.now() + result.expires_in * 1000 };
  }
  const refreshing = new WeakMap();
  async function access(session) {
    if (!session.tokens) throw new Error('Conecta tu cuenta de Google primero.');
    if (session.tokens.expiresAt < Date.now() + 60000) {
      if (!session.tokens.refresh_token)
        throw new Error('La sesión venció. Vuelve a conectar Google.');
      let refresh = refreshing.get(session);
      if (!refresh) {
        const previous = session.tokens;
        refresh = (async () => {
          try {
            const updated = await token({
              grant_type: 'refresh_token',
              refresh_token: previous.refresh_token,
            });
            if (session.tokens !== previous)
              throw new Error('La conexión cambió durante la renovación.');
            session.tokens = { ...previous, ...updated };
            await config.onGoogleTokensChanged?.();
          } catch (error) {
            if (error.status === 401 && session.tokens === previous) {
              delete session.tokens;
              delete session.actor;
              delete session.needsIdentityCheck;
              session.remembered = false;
              await config.onGoogleTokensChanged?.();
            }
            throw error;
          }
        })().finally(() => refreshing.delete(session));
        refreshing.set(session, refresh);
      }
      await refresh;
    }
    if (!session.tokens) throw new Error('La conexión fue eliminada. Vuelve a conectar Google.');
    return session.tokens.access_token;
  }
  async function api(session, url, options = {}) {
    const send = (token) =>
      request(url, {
        ...options,
        headers: { ...options.headers, Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(30000),
      });
    const used = await access(session);
    let response = await send(used);
    if (response.status === 401 && session.tokens?.refresh_token) {
      await response.body?.cancel();
      if (session.tokens.access_token === used) session.tokens.expiresAt = 0;
      response = await send(await access(session));
    }
    if (!response.ok) {
      const error = new Error(
        response.status === 401
          ? 'La autorización de Google venció. Vuelve a conectar.'
          : response.status === 429
            ? 'Google alcanzó su cuota temporal. Espera y vuelve a intentar.'
            : 'Google no pudo completar la operación. Comprueba permisos y recursos.',
      );
      error.resourceMissing = response.status === 404;
      error.status = response.status === 401 ? 401 : response.status === 429 ? 429 : 502;
      throw error;
    }
    return options.binary ? response : response.status === 204 ? undefined : response.json();
  }
  return {
    api,
    async identify(session) {
      const user = await api(session, 'https://openidconnect.googleapis.com/v1/userinfo');
      if (!user.sub || typeof user.email !== 'string' || user.email_verified !== true)
        throw new Error('Google no confirmó tu identidad y correo. Vuelve a conectar.');
      return { subject: user.sub, email: user.email.toLowerCase(), name: user.name || user.email };
    },
    canWrite: (session) =>
      session.tokens?.scope?.split(' ').includes('https://www.googleapis.com/auth/drive') ?? false,
    exchange: (code, verifier) =>
      token({
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri: config.redirectUri,
      }),
    async check(session) {
      const read = (url) => api(session, url);
      const folder = await read(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(config.folderId)}?fields=id,name,mimeType,trashed`,
      );
      if (folder.mimeType !== 'application/vnd.google-apps.folder' || folder.trashed)
        throw new Error('El recurso configurado no es una carpeta disponible.');
      const sheet = await read(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.spreadsheetId)}?fields=spreadsheetId,properties(title)`,
      );
      if (
        sheet.spreadsheetId !== config.spreadsheetId ||
        typeof sheet.properties?.title !== 'string'
      )
        throw new Error('La hoja configurada no está disponible.');
      return { folder: folder.name, spreadsheet: sheet.properties.title };
    },
  };
}
