import { downloadBlob } from './download.ts';
export async function downloadCertificate(
  id: string,
  code: string,
  transport = {
    request: fetch,
    save: downloadBlob,
  },
) {
  const response = await transport.request(`/api/persistence/certificates/${id}`);
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || 'No se pudo recuperar el documento de acreditación.');
  }
  if (!response.headers.get('Content-Type')?.includes('application/pdf'))
    throw new Error('El servidor no devolvió un PDF válido.');
  transport.save(await response.blob(), `${code}.pdf`);
}
