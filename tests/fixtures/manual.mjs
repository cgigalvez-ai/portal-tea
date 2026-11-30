import { randomBytes } from 'node:crypto';
import { PDFDocument, StandardFonts } from 'pdf-lib';
export async function manualPdf(
  pages = ['Manual del fabricante\nMarca: JLG\nModelo: 450AJ'],
  attachmentBytes = 0,
) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const text of pages)
    pdf.addPage([400, 600]).drawText(text, { font, size: 12, x: 30, y: 550 });
  if (attachmentBytes)
    await pdf.attach(randomBytes(attachmentBytes), 'synthetic-padding.bin', {
      mimeType: 'application/octet-stream',
    });
  return Buffer.from(await pdf.save());
}
