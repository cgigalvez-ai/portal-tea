import { rememberedSessions, actorFor } from './session-store.mjs';
import { createServer } from 'node:http';
import { authorizationUrl, nonce } from './google.mjs';
import { persistenceRoute, readBody, json } from './persistence-api.mjs';
import { PortalError } from './errors.mjs';

const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const lifetime = 8 * 60 * 60 * 1000;
const registryRoutes = ['/api/google/registry/check', '/api/google/registry/enable'];
/** Local owner connection only. Never expose this server to the network or deploy as public auth. */
export function createLocalServer(config, google, repository) {
  const sessions = config.savedSessions ?? new Map();
  const sessionLifetime = config.sessionStore ? 30 * 24 * 60 * 60 * 1000 : lifetime;
  const storeLabel = () => config.sessionStore?.label ?? 'el almacén seguro del sistema';
  function registrySection(session) {
    const gate = config.certificateGate;
    if (!gate || !session.tokens || !session.actor?.canAccreditEquipment) return '';
    const status = gate.status();
    const form = (path, label, extra = '') =>
      `<form action="${path}" method="post"><input type="hidden" name="csrf" value="${session.csrf}">${extra}<button>${label}</button></form>`;
    return `<section aria-labelledby="registro"><h2 id="registro">Registro de certificados de equipos</h2><p>${escape(status.message)}</p>${status.details.length ? `<ul>${status.details.map((d) => `<li>${escape(d)}</li>`).join('')}</ul>` : ''}<p>Solo debe existir un emisor operativo. Las marcas locales de este equipo no impiden que otra máquina independiente emita con una copia del registro.</p>${form('/api/google/registry/check', 'Verificar registro con Sheets')}${status.canEnable ? form('/api/google/registry/enable', status.state === 'absent' ? 'Crear registro nuevo y habilitar emisión' : 'Habilitar emisión en este equipo', '<p><label><input type="checkbox" name="confirm" value="single-issuer" required> Confirmo que este equipo será el único emisor y que cualquier emisor anterior está detenido o retirado.</label></p>') : ''}</section>`;
  }
  const persistSessions = async () => {
    if (!config.sessionStore) return;
    try {
      await config.sessionStore.save(rememberedSessions(sessions));
      for (const session of sessions.values())
        if (session.tokens?.refresh_token) session.remembered = true;
    } catch {
      throw new PortalError(
        503,
        `No se pudo guardar la conexión en ${storeLabel()}. Comprueba que esté disponible y desbloqueado y vuelve a conectar; no se guardaron credenciales en archivos.`,
      );
    }
  };
  config.onGoogleTokensChanged = persistSessions;
  const tickets = new Map();
  config.portalOrigin ??= 'http://127.0.0.1:5173';
  function page(session, message = '') {
    return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Conexión Google — PORTAL TEA</title><body><main><h1>PORTAL TEA · Conexión Google</h1><p>Configuración local del propietario. El portal conserva su diseño actual.</p><p>${session.tokens ? `Google conectado. ${escape(session.actor?.name ?? '')} · ${escape(session.actor?.email ?? '')}${session.actor?.canReviewPilot ? ' · Revisor documental del piloto' : ''}` : 'Google todavía no está conectado.'}</p>${message ? `<p role="status">${escape(message)}</p>` : ''}<p>Para guardar borradores se requiere volver a autorizar Google con permiso de lectura y escritura de Drive, que también permite operar en Sheets. Google mostrará acceso amplio a tus archivos; este backend limita sus operaciones a la hoja configurada y a la carpeta del portal. La emisión de certificados de equipos requiere permiso específico del servidor y evidencias completas. Se solicitarán también nombre y correo verificados para registrar quién presenta y revisa.</p><form action="/api/google/connect" method="post"><input type="hidden" name="csrf" value="${session.csrf}"><button>Conectar con Google</button></form>${session.tokens ? `<p>${google.canWrite(session) ? 'Permisos de escritura disponibles.' : 'La conexión actual es de lectura: vuelve a conectar para guardar.'}</p><form action="/api/google/prepare" method="post"><input type="hidden" name="csrf" value="${session.csrf}"><button>Preparar hoja para borradores</button></form><form action="/api/google/open" method="post"><input type="hidden" name="csrf" value="${session.csrf}"><button>Abrir portal conectado</button></form><form action="/api/google/check" method="post"><input type="hidden" name="csrf" value="${session.csrf}"><button>Verificar carpeta y hoja</button></form><form action="/api/google/disconnect" method="post"><input type="hidden" name="csrf" value="${session.csrf}"><button>Desconectar sesión local</button></form>` : ''}<p>${config.sessionStore ? (session.tokens && !session.remembered ? 'La conexión actual no tiene autorización renovable guardada. Vuelve a conectar Google para recordarla.' : `La autorización renovable se conserva en ${escape(storeLabel())}. La sesión recordada de este navegador dura 30 días y sobrevive a reinicios del servidor.`) : 'La conexión dura mientras el servidor esté encendido.'} Desconectar elimina la autorización guardada de este equipo y todas sus sesiones locales; no revoca el consentimiento en Google.</p>${registrySection(session)}<a href="http://127.0.0.1:5173/">Volver al portal</a></main></body></html>`;
  }
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    // Native form POSTs need their same-origin Origin header for the CSRF check.
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'none'; form-action 'self' https://accounts.google.com ${config.portalOrigin}; frame-ancestors 'none'; base-uri 'none'`,
    );
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(body);
    };
    if (req.headers.host !== config.host)
      return send(403, 'Host no permitido. Abre http://localhost:3000/.');
    const url = new URL(req.url, config.origin);
    if (req.method === 'GET' && url.pathname === '/api/health') {
      json(res, 200, { available: true });
      return;
    }
    const cookie = req.headers.cookie?.match(/(?:^|;\s*)tea_local=([A-Za-z0-9_-]+)/)?.[1];
    for (const [key, session] of sessions) if (session.until < Date.now()) sessions.delete(key);
    let session = sessions.get(cookie);
    for (const [key, value] of tickets) if (value.until < Date.now()) tickets.delete(key);
    if (url.pathname === '/api/persistence/connect') {
      try {
        if (
          req.method !== 'POST' ||
          req.headers.origin !== config.portalOrigin ||
          !req.headers['content-type']?.startsWith('application/json')
        )
          throw new PortalError(403, 'Solicitud no permitida.');
        const { ticket } = JSON.parse((await readBody(req, 2048)).toString());
        const entry = tickets.get(ticket);
        tickets.delete(ticket);
        if (!entry || !sessions.get(entry.sessionId)?.tokens)
          throw new PortalError(
            401,
            'El enlace de conexión venció. Usa Abrir portal conectado de nuevo.',
          );
        res.setHeader(
          'Set-Cookie',
          `tea_local=${entry.sessionId}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionLifetime / 1000}`,
        );
        return json(res, 200, { connected: true });
      } catch (e) {
        return json(res, e instanceof PortalError ? e.status : 400, {
          error: e instanceof PortalError ? e.message : 'Conexión no válida.',
        });
      }
    }
    if (!session && url.pathname.startsWith('/api/persistence/')) {
      return json(
        res,
        url.pathname.endsWith('/status') ? 200 : 401,
        url.pathname.endsWith('/status')
          ? { connected: false, canWrite: false }
          : { error: 'Conecta Google para recuperar los borradores.' },
      );
    }
    if (!session) {
      if (url.pathname !== '/' || req.method !== 'GET')
        return send(401, 'Abre http://localhost:3000/ para iniciar una sesión local.');
      session = { csrf: nonce(), until: Date.now() + sessionLifetime };
      if (sessions.size >= 256) sessions.delete(sessions.keys().next().value);
      const id = nonce();
      sessions.set(id, session);
      res.setHeader(
        'Set-Cookie',
        `tea_local=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionLifetime / 1000}`,
      );
    }
    try {
      if (
        session.needsIdentityCheck &&
        session.tokens &&
        session.actor &&
        req.method === 'GET' &&
        (url.pathname === '/' || url.pathname.startsWith('/api/persistence/'))
      ) {
        const expected = session.actor.subject;
        const identity = await google.identify(session);
        if (identity.subject !== expected) {
          delete session.tokens;
          delete session.actor;
          await persistSessions();
          throw new PortalError(401, 'La identidad Google cambió. Vuelve a conectar la cuenta.');
        }
        session.actor = actorFor(identity, config);
        delete session.needsIdentityCheck;
        await persistSessions();
      }
      if (await persistenceRoute({ req, res, url, session, config, google, repository })) return;
      if (req.method === 'GET' && url.pathname === '/') return send(200, page(session));
      if (req.method === 'GET' && url.pathname === '/api/google/callback') {
        const pending = session.pending;
        if (
          !pending ||
          pending.until < Date.now() ||
          url.searchParams.get('state') !== pending.state
        )
          return send(
            400,
            page(
              session,
              'Este enlace de retorno requiere una autorización iniciada desde Conectar con Google.',
            ),
          );
        delete session.pending;
        if (url.searchParams.has('error'))
          return send(400, page(session, 'Autorización cancelada. Puedes volver a conectar.'));
        const code = url.searchParams.get('code');
        if (!code) return send(400, page(session, 'Google no devolvió un código de autorización.'));
        const tokens = await google.exchange(code, pending.verifier);
        const identity = await google.identify({ tokens });
        // Permissions are configured on the server. Google access alone is not a reviewer role.
        session.actor = actorFor(identity, config);
        session.tokens = tokens;
        session.until = Date.now() + sessionLifetime;
        await persistSessions();
        if (config.sessionStore)
          res.setHeader(
            'Set-Cookie',
            `tea_local=${cookie}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionLifetime / 1000}`,
          );
        res.writeHead(303, { Location: '/' });
        return res.end();
      }
      if (
        req.method !== 'POST' ||
        ![
          '/api/google/connect',
          '/api/google/check',
          '/api/google/disconnect',
          '/api/google/open',
          '/api/google/prepare',
          ...registryRoutes,
        ].includes(url.pathname)
      )
        return send(
          404,
          page(session, 'Ruta no disponible. Abre Conectar con Google para iniciar.'),
        );
      if (
        req.headers.origin !== config.origin ||
        !req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')
      )
        return send(403, 'Solicitud no permitida.');
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 2048) return send(413, 'Solicitud demasiado grande.');
      }
      if (new URLSearchParams(body).get('csrf') !== session.csrf)
        return send(403, 'Solicitud no permitida.');
      if (registryRoutes.includes(url.pathname)) {
        if (!session.tokens) throw new PortalError(401, 'Conecta Google primero.');
        if (!session.actor?.canAccreditEquipment || !config.certificateGate)
          throw new PortalError(403, 'Tu cuenta no está autorizada para acreditar equipos.');
        const projection = await repository.certificateProjection(session);
        if (url.pathname.endsWith('/check')) {
          const result = config.certificateGate.reconcile(projection);
          return send(
            result.ok ? 200 : 409,
            page(
              session,
              result.ok
                ? `Registro verificado y conciliado: ${result.registryCertificates} certificados en el registro (${result.legacy} con formato histórico), ${result.sheetsCertificates} en Sheets${result.pending.length ? `; ${result.pending.length} pendientes de proyectar en Sheets, recuperables` : ''}. No se realizaron cambios.`
                : `El registro no concilia: ${result.errors.slice(0, 5).join(' ')} La emisión permanece bloqueada.`,
            ),
          );
        }
        const status = await config.certificateGate.enable({
          projection,
          actor: session.actor,
          confirm: new URLSearchParams(body).get('confirm') === 'single-issuer',
        });
        return send(200, page(session, status.message));
      }
      if (url.pathname === '/api/google/connect') {
        session.pending = { state: nonce(), verifier: nonce(), until: Date.now() + 10 * 60 * 1000 };
        res.writeHead(303, {
          Location: authorizationUrl(config, session.pending.state, session.pending.verifier),
        });
        return res.end();
      }
      if (url.pathname === '/api/google/open') {
        if (!session.tokens) throw new PortalError(401, 'Conecta Google primero.');
        const ticket = nonce();
        tickets.set(ticket, { sessionId: cookie, until: Date.now() + 60000 });
        res.writeHead(303, {
          Location: `${config.portalOrigin}/acreditaciones?conexion=${ticket}`,
        });
        return res.end();
      }
      if (url.pathname === '/api/google/prepare') {
        await repository.prepare(session);
        return send(
          200,
          page(
            session,
            'Estructura preparada. Se conservaron las pestañas y datos ajenos a PORTAL TEA. Ya puedes abrir el portal conectado.',
          ),
        );
      }
      if (url.pathname === '/api/google/disconnect') {
        try {
          await config.sessionStore?.clear();
        } catch {
          throw new PortalError(
            503,
            `No se pudo eliminar la autorización guardada de ${storeLabel()}. Comprueba que esté disponible y vuelve a pulsar Desconectar.`,
          );
        }
        for (const connected of sessions.values()) {
          delete connected.tokens;
          delete connected.actor;
          delete connected.pending;
          delete connected.needsIdentityCheck;
          connected.remembered = false;
        }
        tickets.clear();
        delete session.tokens;
        delete session.actor;
        delete session.pending;
        session.csrf = nonce();
        return send(
          200,
          page(
            session,
            'Conexión eliminada del servidor y del almacenamiento seguro de este equipo.',
          ),
        );
      }
      const result = await google.check(session);
      return send(
        200,
        page(
          session,
          `Acceso verificado. Carpeta: ${result.folder}. Hoja: ${result.spreadsheet}. No se realizaron cambios.`,
        ),
      );
    } catch (error) {
      if (url.pathname.startsWith('/api/persistence/'))
        return json(
          res,
          error instanceof PortalError
            ? error.status
            : error.status === 401 || error.status === 429
              ? error.status
              : 502,
          {
            error:
              error instanceof PortalError
                ? error.message
                : 'No se pudo completar el guardado o la carga con Google. Tus cambios locales se conservan; verifica la conexión y vuelve a intentar.',
          },
        );
      if (error instanceof PortalError) return send(error.status, page(session, error.message));
      return send(
        502,
        page(
          session,
          'No se pudo completar la operación con Google. Revisa tu cuenta, las API habilitadas y los permisos; si la autorización venció, vuelve a conectar.',
        ),
      );
    }
  });
  server.headersTimeout = 15000;
  server.requestTimeout = 120000;
  server.on('close', () => {
    sessions.clear();
    tickets.clear();
  });
  return server;
}
