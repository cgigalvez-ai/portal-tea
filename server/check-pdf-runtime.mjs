import { checkPdfRuntime } from './canvas-runtime.mjs';
import { PDFDocument } from 'pdf-lib';
import { firstManualPages } from './altina-manual.mjs';
const runtime = await checkPdfRuntime();
if (!runtime.available) {
  console.error(
    'FAIL: procesamiento PDF no disponible. Ejecuta npm ci --include=optional en el servidor de destino.',
  );
  process.exitCode = 1;
} else {
  const pdf = await PDFDocument.create();
  for (let n = 0; n < 3; n++) pdf.addPage();
  const prepared = await firstManualPages(await pdf.save());
  if (
    prepared.scope.pages.join(',') !== '1,2' ||
    (await PDFDocument.load(prepared.bytes)).getPageCount() !== 2
  )
    throw new Error('PDF_SCOPE_CHECK_FAILED');
  console.log(
    `PASS: motor PDF disponible en ${process.platform}/${process.arch}; preparación limitada a páginas 1–2. Sin OpenAI.`,
  );
}
