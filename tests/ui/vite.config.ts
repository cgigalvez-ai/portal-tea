import { createContractorCatalog } from '../../server/contractor-catalog.mjs';
import { createBrandCatalog } from '../../server/brand-catalog.mjs';
// Isolated, explicit QA entry point; never used by the production build or normal portal.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const root = fileURLToPath(new URL('../../', import.meta.url));
export default defineConfig({
  root,
  optimizeDeps: { entries: ['tests/ui/pilot.html'] },
  plugins: [
    {
      name: 'isolated-review-fixture',
      enforce: 'pre',
      resolveId(source, importer) {
        if (importer?.includes('/src/') && /(?:^|\/)services\/session$/.test(source))
          return `${root}tests/ui/session.fixture.ts`;
      },
      configureServer(server) {
        const tables: {
          properties: {
            title: string;
            sheetId: number;
            gridProperties: { rowCount: number; columnCount: number };
          };
          values: string[][];
        }[] = [];
        const owner = { write: true, actor: { canReviewPilot: true } };
        const google = {
          canWrite: () => true,
          async api(_session: unknown, url: string, options: { body?: string } = {}) {
            if (url.endsWith(':batchUpdate')) {
              for (const request of JSON.parse(options.body ?? '{}').requests) {
                if (request.addSheet)
                  tables.push({ properties: request.addSheet.properties, values: [] });
                if (request.updateCells)
                  tables.find(
                    (t) => t.properties.sheetId === request.updateCells.range.sheetId,
                  )!.values = request.updateCells.rows.map(
                    (row: { values: { userEnteredValue: { stringValue: string } }[] }) =>
                      row.values.map((v) => v.userEnteredValue.stringValue),
                  );
              }
              return {};
            }
            if (url.includes('values:batchGet')) {
              const range = new URL(url).searchParams.get('ranges')!;
              return {
                valueRanges: [
                  {
                    values:
                      tables.find((t) => t.properties.title === range.split("'")[1])?.values ?? [],
                  },
                ],
              };
            }
            return { sheets: tables };
          },
        };
        const brands = createBrandCatalog({ spreadsheetId: 'QA' }, google),
          companies = createContractorCatalog({ spreadsheetId: 'QA' }, google);
        server.middlewares.use('/api/persistence/status', (_req, res) => {
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              connected: true,
              canWrite: true,
              csrf: 'QA',
              actor: { canReviewPilot: true },
            }),
          );
        });
        for (const path of ['brands', 'companies'])
          server.middlewares.use(`/api/persistence/${path}`, async (req, res) => {
            res.setHeader('Content-Type', 'application/json');
            try {
              let body = '';
              if (req.method === 'POST') for await (const chunk of req) body += chunk;
              const input = body ? JSON.parse(body) : null;
              const result =
                path === 'brands'
                  ? input
                    ? await brands.mutate(owner, input, [])
                    : await brands.read(owner)
                  : req.url === '/prepare'
                    ? await companies.prepare(owner)
                    : input
                      ? await companies.mutate(owner, input, [])
                      : await companies.read(owner);
              res.end(JSON.stringify(result));
            } catch (error) {
              res.statusCode = 400;
              res.end(
                JSON.stringify({ error: error instanceof Error ? error.message : 'Error QA' }),
              );
            }
          });
        server.middlewares.use('/api/health', (_req, res) => {
          res.setHeader('Content-Type', 'application/json');
          res.end('{"available":true}');
        });
        server.middlewares.use('/api/persistence', (_req, res) => {
          res.statusCode = 503;
          res.setHeader('Content-Type', 'application/json');
          res.end('{"error":"QA aislado: no se descarga ni emite un certificado real."}');
        });
      },
    },
    react(),
  ],
  server: { host: '127.0.0.1', port: 5175, strictPort: true },
});
