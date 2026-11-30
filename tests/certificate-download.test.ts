import test from 'node:test';
import assert from 'node:assert/strict';
import { downloadCertificate } from '../src/features/accreditations/components/downloadCertificate.ts';
test('certificate download retrieves the existing authorized PDF exactly once and saves using the existing code', async () => {
  const calls: string[] = [],
    saved: { blob: Blob; filename: string }[] = [];
  await downloadCertificate('known-record', 'PEMP-2026-007', {
    request: async (url) => {
      calls.push(String(url));
      return new Response('%PDF-1.4\nQA ONLY', { headers: { 'Content-Type': 'application/pdf' } });
    },
    save: (blob, filename) => {
      saved.push({ blob, filename });
    },
  });
  assert.deepEqual(calls, ['/api/persistence/certificates/known-record']);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].filename, 'PEMP-2026-007.pdf');
  assert.equal(await saved[0].blob.text(), '%PDF-1.4\nQA ONLY');
});
test('failed or non-PDF download never reissues approval and never saves an error page as certificate', async () => {
  let saved = 0,
    calls = 0;
  for (const response of [
    new Response('{"error":"Conexión no disponible"}', { status: 503 }),
    new Response('<html>Error</html>', { headers: { 'Content-Type': 'text/html' } }),
  ]) {
    await assert.rejects(
      downloadCertificate('known-record', 'PEMP-2026-007', {
        request: async (url) => {
          assert.equal(url, '/api/persistence/certificates/known-record');
          calls++;
          return response;
        },
        save: () => {
          saved++;
        },
      }),
      /Conexión no disponible|PDF válido/,
    );
  }
  assert.equal(calls, 2);
  assert.equal(saved, 0);
});
