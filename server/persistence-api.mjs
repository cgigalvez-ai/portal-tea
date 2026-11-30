import { PortalError } from './errors.mjs';
import { MAX_MANUAL_FILE_SIZE, fileError } from '../src/features/accreditations/domain/rules.ts';
export async function readBody(req, limit = 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new PortalError(413, 'La solicitud supera el tamaño permitido.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}
export async function persistenceRoute({ req, res, url, session, config, google, repository }) {
  if (!url.pathname.startsWith('/api/persistence/')) return false;
  if (req.method === 'GET' && url.pathname === '/api/persistence/status') {
    json(res, 200, {
      connected: !!session?.tokens,
      canWrite: google.canWrite(session ?? {}),
      csrf: session?.tokens ? session.csrf : undefined,
      actor: session?.actor,
    });
    return true;
  }
  if (!session?.tokens)
    throw new PortalError(
      401,
      'Conecta Google desde la pantalla local y abre el portal conectado.',
    );
  if (session.actor && google.canWrite(session)) config.altinaExecutor?.wake(session);
  const altinaMatch = url.pathname.match(/^\/api\/persistence\/altina\/([a-f\d-]+)$/i);
  if (req.method === 'GET' && altinaMatch) {
    const state = await repository.load(session);
    const id = altinaMatch[1],
      record = state.records.find((r) => r.id === id);
    if (!record) throw new PortalError(404, 'Expediente no disponible.');
    json(res, 200, {
      record,
      revision: state.revisions[id],
      runs: state.altinaRuns?.filter((r) => r.expedienteId === id) ?? [],
    });
    return true;
  }
  if (req.method === 'GET' && url.pathname === '/api/persistence/altina/config') {
    json(res, 200, await repository.altinaConfig(session));
    return true;
  }
  if (req.method === 'GET' && url.pathname === '/api/persistence/state') {
    json(res, 200, await repository.load(session));
    return true;
  }
  if (req.method === 'GET' && url.pathname === '/api/persistence/brands') {
    json(res, 200, await repository.brands(session));
    return true;
  }
  if (req.method === 'GET' && url.pathname === '/api/persistence/companies') {
    json(res, 200, await repository.companies(session));
    return true;
  }
  const certificate = url.pathname.match(/^\/api\/persistence\/certificates\/([a-f\d-]+)$/i);
  if (req.method === 'GET' && certificate) {
    if (!config.certificateRegistry)
      throw new PortalError(
        503,
        'El registro canónico de certificados no está disponible o no pudo verificarse en este equipo. No se generan ni entregan certificados usando solo Sheets.',
      );
    const item = config.certificateRegistry.document(certificate[1]);
    if (!item)
      throw new PortalError(404, 'No existe un certificado emitido en el registro del servidor.');
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Length': item.bytes.length,
      'Content-Disposition': `attachment; filename="${item.record.code}.pdf"`,
      'Cache-Control': 'private, no-store',
      ETag: `"${item.sha256}"`,
    });
    res.end(item.bytes);
    return true;
  }
  const match = url.pathname.match(/^\/api\/persistence\/files\/([a-f\d-]+)$/i);
  if (req.method === 'GET' && match) {
    const file = await repository.download(session, match[1]);
    res.writeHead(200, {
      'Content-Type': file.mimeType,
      'Content-Length': file.bytes.length,
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    });
    res.end(file.bytes);
    return true;
  }
  if (
    req.method !== 'POST' ||
    req.headers.origin !== config.portalOrigin ||
    req.headers['x-tea-csrf'] !== session.csrf
  )
    throw new PortalError(403, 'Solicitud no permitida.');
  if (!google.canWrite(session))
    throw new PortalError(403, 'Faltan permisos de escritura. Vuelve a conectar Google.');
  if (url.pathname === '/api/persistence/brands') {
    if (!session.actor?.canReviewPilot)
      throw new PortalError(403, 'Solo el propietario autorizado puede administrar marcas.');
    let input;
    try {
      input = JSON.parse((await readBody(req)).toString());
    } catch {
      throw new PortalError(400, 'Datos no válidos.');
    }
    json(res, 200, await repository.mutateBrand(session, input));
    return true;
  }
  if (url.pathname === '/api/persistence/altina/config') {
    let input;
    try {
      input = JSON.parse((await readBody(req)).toString());
    } catch {
      throw new PortalError(400, 'Configuración no válida.');
    }
    json(res, 200, await repository.setAltinaConfig(session, input.enabled));
    return true;
  }
  if (['/api/persistence/companies', '/api/persistence/companies/prepare'].includes(url.pathname)) {
    if (!session.actor?.canReviewPilot)
      throw new PortalError(403, 'Solo el propietario autorizado puede administrar empresas.');
    let input;
    try {
      input = JSON.parse((await readBody(req)).toString());
    } catch {
      throw new PortalError(400, 'Datos no válidos.');
    }
    json(
      res,
      200,
      url.pathname.endsWith('/prepare')
        ? await repository.prepareCompanies(session)
        : await repository.addCompany(session, input),
    );
    return true;
  }
  if (
    url.pathname === '/api/persistence/review' &&
    req.headers['content-type']?.startsWith('application/json')
  ) {
    if (!session.actor)
      throw new PortalError(401, 'Vuelve a conectar Google para identificar al responsable.');
    let input;
    try {
      input = JSON.parse((await readBody(req)).toString());
    } catch (e) {
      if (e instanceof PortalError) throw e;
      throw new PortalError(400, 'Datos no válidos.');
    }
    const result = await repository.review(session, input);
    config.altinaExecutor?.wake(session, true);
    json(res, 200, result);
    return true;
  }
  if (
    url.pathname === '/api/persistence/save' &&
    req.headers['content-type']?.startsWith('application/json')
  ) {
    let input;
    try {
      input = JSON.parse((await readBody(req)).toString());
    } catch (e) {
      if (e instanceof PortalError) throw e;
      throw new PortalError(400, 'Datos no válidos.');
    }
    json(res, 200, await repository.save(session, input));
    return true;
  }
  if (
    url.pathname === '/api/persistence/upload' &&
    req.headers['content-type']?.startsWith('multipart/form-data')
  ) {
    const bytes = await readBody(req, MAX_MANUAL_FILE_SIZE + 2 * 1024 * 1024);
    const form = await new Request(config.origin, {
      method: 'POST',
      headers: { 'Content-Type': req.headers['content-type'] },
      body: bytes,
    }).formData();
    const file = form.get('file');
    if (
      !(file instanceof File) ||
      file.size > MAX_MANUAL_FILE_SIZE ||
      typeof form.get('record') !== 'string'
    )
      throw new PortalError(400, 'Archivo no válido.');
    let record;
    try {
      record = JSON.parse(form.get('record'));
    } catch {
      throw new PortalError(400, 'Expediente no válido.');
    }
    const evidence = Array.isArray(record?.evidence)
      ? record.evidence.find((e) => e?.archivoId === form.get('evidenceId'))
      : undefined;
    const invalid = fileError(file, undefined, {
      requirementId: evidence?.requisitoId,
      slotId: evidence?.slotId,
    });
    if (invalid) throw new PortalError(400, invalid);
    json(res, 200, await repository.upload(session, record, form.get('evidenceId'), file));
    return true;
  }
  throw new PortalError(404, 'Operación no disponible.');
}
