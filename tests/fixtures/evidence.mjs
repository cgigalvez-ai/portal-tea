import { jsPDF } from 'jspdf';
import jpeg from 'jpeg-js';
import { encode as encodePng } from 'fast-png';
export function textPdf(
  lines = ['Documento de prueba sin interpretación semántica.'],
  options = {},
) {
  const pdf = new jsPDF(options);
  if (lines.length) pdf.text(lines, 20, 20);
  return Buffer.from(pdf.output('arraybuffer'));
}
export function photoJpeg() {
  return jpeg.encode(
    {
      width: 2,
      height: 2,
      data: Buffer.from([
        255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
      ]),
    },
    80,
  ).data;
}
export function photoPng() {
  return Buffer.from(
    encodePng({ width: 2, height: 2, data: new Uint8Array(16).fill(255), channels: 4, depth: 8 }),
  );
}
