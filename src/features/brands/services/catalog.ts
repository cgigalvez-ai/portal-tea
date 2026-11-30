import { pempBrands } from '../../accreditations/domain/fields';
export interface Brand {
  id: string;
  name: string;
  active: boolean;
  aliases: string[];
}
export interface BrandCatalog {
  brands: Brand[];
  persisted: boolean;
  version: string;
}
export const initialBrandCatalog: BrandCatalog = {
  brands: pempBrands
    .filter((n) => n !== 'Otro')
    .map((name, i) => ({ id: `brand-${i + 1}`, name, active: true, aliases: [] })),
  persisted: false,
  version: '',
};
export async function brandRequest(body?: unknown): Promise<BrandCatalog> {
  try {
    const headers: Record<string, string> = {};
    if (body !== undefined) {
      const response = await fetch('/api/persistence/status', {
        signal: AbortSignal.timeout(10000),
      });
      const status = await response.json();
      if (!status.connected || !status.canWrite || !status.actor?.canReviewPilot)
        throw Error('Conecta Google con la cuenta autorizada para administrar marcas.');
      headers['Content-Type'] = 'application/json';
      headers['X-Tea-Csrf'] = status.csrf;
    }
    const response = await fetch('/api/persistence/brands', {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(120000),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error ?? 'No se pudo guardar el catálogo.');
    return data;
  } catch (e) {
    throw Error(
      e instanceof TypeError
        ? 'No se pudo contactar con el backend. Conservamos el formulario; comprueba la conexión y reintenta.'
        : e instanceof Error
          ? e.message
          : 'No se pudo cargar el catálogo.',
    );
  }
}
