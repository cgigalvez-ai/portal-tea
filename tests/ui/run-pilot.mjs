import { createBrandCatalog } from '../../server/brand-catalog.mjs';
import { equipmentFixture } from '../fixtures/equipment.ts';
import { createCertificateRegistry } from '../../server/certificate-registry.mjs';
import { certificatePdf } from '../../server/certificate-pdf.mjs';
import { initialContractors } from '../../src/features/contractors/data/companies.ts';
const registry = createCertificateRegistry(':memory:', (record, options) =>
  certificatePdf(record, { ...options, draft: true }),
);
const demo = registry.issue(
  equipmentFixture(),
  {
    id: crypto.randomUUID(),
    action: 'acreditar-equipo',
    text: 'DATOS DE DEMOSTRACIÓN. PRUEBA AISLADA.',
  },
  {
    subject: 'TEST-OWNER',
    name: 'REVISOR DE DEMOSTRACIÓN',
    email: 'qa@example.test',
    canAccreditEquipment: true,
  },
);
let brandRows = [],
  brandSheets = [];
const brandOwner = { write: true, actor: { canReviewPilot: true } };
const brandCatalog = createBrandCatalog(
  { spreadsheetId: 'TEST' },
  {
    canWrite: () => true,
    async api(_session, url, options = {}) {
      if (url.endsWith(':batchUpdate')) {
        for (const r of JSON.parse(options.body).requests) {
          if (r.addSheet) brandSheets.push({ properties: r.addSheet.properties });
          if (r.updateCells)
            brandRows = r.updateCells.rows.map((row) =>
              row.values.map((v) => v.userEnteredValue.stringValue),
            );
        }
        return {};
      }
      return url.includes('batchGet')
        ? { valueRanges: [{ values: brandRows }] }
        : { sheets: brandSheets };
    },
  },
);
const certificateQa = {
  name: 'isolated-certificate-qa',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url === '/api/health') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ available: !req.headers.referer?.includes('scenario=offline') }));
        return;
      }
      if (req.url === '/api/persistence/status') {
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            connected: true,
            canWrite: true,
            csrf: 'QA',
            actor: { canReviewPilot: true },
          }),
        );
        return;
      }
      if (req.url === '/api/persistence/brands') {
        res.setHeader('Content-Type', 'application/json');
        if (req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => (body += chunk));
          req.on(
            'end',
            () =>
              void brandCatalog
                .mutate(brandOwner, JSON.parse(body), [])
                .then((data) => res.end(JSON.stringify(data)))
                .catch((e) => {
                  res.statusCode = e.status ?? 400;
                  res.end(JSON.stringify({ error: e.message }));
                }),
          );
        } else void brandCatalog.read(brandOwner).then((data) => res.end(JSON.stringify(data)));
        return;
      }
      if (req.url === '/api/persistence/companies') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ companies: initialContractors, persisted: true }));
        return;
      }
      if (req.url === '/__qa/certificate-record') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(demo));
        return;
      }
      if (req.url === `/api/persistence/certificates/${demo.id}`) {
        const document = registry.document(demo.id);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${demo.code}.pdf"`);
        res.end(document.bytes);
        return;
      }
      next();
    });
  },
};
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.vite-pilot-qa',
  optimizeDeps: { entries: ['tests/ui/pilot.html'] },
  plugins: [react(), certificateQa],
  resolve: {
    alias: [
      {
        find: /^\.\.\/services\/session(?:\.ts)?$/,
        replacement: fileURLToPath(new URL('./session.fixture.ts', import.meta.url)),
      },
    ],
  },
  server: { host: '127.0.0.1', port: 5175, strictPort: true },
});
await server.listen();
console.log('QA AISLADO sin Google: http://127.0.0.1:5175/tests/ui/pilot.html');
