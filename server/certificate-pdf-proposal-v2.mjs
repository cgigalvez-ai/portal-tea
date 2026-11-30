/** Independent visual proposal only. Not imported by the application or certificate registry. */
import { readFileSync } from 'node:fs';
import { jsPDF } from 'jspdf';
import { accreditationStatement, certificateVerification } from './certificate-pdf.mjs';
const regular = readFileSync(
  new URL('./proposals/fonts/LiberationSans-Regular.ttf', import.meta.url),
).toString('base64');
const bold = readFileSync(
  new URL('./proposals/fonts/LiberationSans-Bold.ttf', import.meta.url),
).toString('base64');
const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const color = (name) =>
  tokens
    .match(new RegExp(`--${name}:\\s*#([0-9a-f]{6})`, 'i'))[1]
    .match(/../g)
    .map((v) => parseInt(v, 16));
const ink = color('neutral-950'),
  gray = color('neutral-600'),
  soft = color('neutral-300'),
  red = color('brand-red');

/** Always a draft for comparison. Never authorizes, accredits, stores or alters a record. */
export function certificatePdfProposalV2(record) {
  const pdf = new jsPDF({ format: 'a4', unit: 'mm', compress: true, putOnlyUsedFonts: true });
  pdf.addFileToVFS('LiberationSans-Regular.ttf', regular);
  pdf.addFont('LiberationSans-Regular.ttf', 'ProposalSans', 'normal');
  pdf.addFileToVFS('LiberationSans-Bold.ttf', bold);
  pdf.addFont('LiberationSans-Bold.ttf', 'ProposalSans', 'bold');
  pdf.setProperties({ title: 'Documento de acreditación PEMP · Propuesta visual V2 · Borrador' });
  function text(
    value,
    x,
    y,
    size = 10,
    weight = 'normal',
    c = ink,
    { align = 'left', spacing = 0 } = {},
  ) {
    pdf.setFont('ProposalSans', weight);
    pdf.setFontSize(size);
    pdf.setTextColor(...c);
    pdf.setCharSpace(spacing);
    pdf.text(String(value), x, y, { align });
    pdf.setCharSpace(0);
  }
  function fit(
    value,
    x,
    y,
    width,
    {
      size = 10,
      min = 8,
      lines = 1,
      weight = 'normal',
      c = ink,
      label = 'Dato',
      leading = 4.2,
    } = {},
  ) {
    const clean = String(value ?? '')
      .replace(/\p{Cc}/gu, ' ')
      .trim();
    if (!clean) throw new Error(`Falta ${label.toLowerCase()} en los datos de la propuesta.`);
    pdf.setFont('ProposalSans', weight);
    for (let point = size; point >= min; point -= 0.25) {
      pdf.setFontSize(point);
      const content = pdf.splitTextToSize(clean, width);
      if (content.length <= lines) {
        pdf.setTextColor(...c);
        pdf.text(content, x, y, { lineHeightFactor: leading / ((point * 25.4) / 72) });
        return;
      }
    }
    throw new Error(`${label} no cabe sin truncar su contenido en la propuesta A4.`);
  }
  function label(value, x, y) {
    text(value, x, y, 7.1, 'normal', gray, { spacing: 0.14 });
  }
  function field(labelText, value, x, y, width = 36, options = {}) {
    label(labelText, x, y);
    fit(value, x, y + 6, width, {
      size: 10.8,
      min: 8.2,
      weight: 'bold',
      label: labelText,
      ...options,
    });
  }
  const date = (value) => {
    const parts = new Intl.DateTimeFormat('es-PE', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'America/Lima',
    }).formatToParts(new Date(value));
    return ['day', 'month', 'year']
      .map((type) =>
        parts
          .find((p) => p.type === type)
          .value.replace('.', '')
          .toUpperCase(),
      )
      .join(' ');
  };
  // Header: one small accent; no frames, bands, illustrations, icons or boxes.
  pdf.setFillColor(...red);
  pdf.rect(21, 24, 1.5, 7, 'F');
  text('DOCUMENTO DE', 27, 31, 22, 'bold');
  text('ACREDITACIÓN', 27, 43, 29, 'bold');
  text('PARA EL EQUIPO PEMP', 27, 52, 9.5, 'normal', gray, { spacing: 0.8 });
  text('BORRADOR', 21, 73, 12.2, 'bold');
  text('NO VÁLIDO COMO ACREDITACIÓN', 189, 73, 7.2, 'normal', gray, {
    align: 'right',
    spacing: 0.15,
  });
  fit(accreditationStatement, 21, 83, 155, {
    size: 10.3,
    min: 10.3,
    lines: 4,
    leading: 5.2,
    label: 'Declaración de cumplimiento',
  });
  label('IDENTIFICACIÓN DEL EQUIPO', 21, 113);
  fit(record.data.equipmentType.toUpperCase(), 21, 126, 168, {
    size: 25,
    min: 17,
    weight: 'bold',
    label: 'Tipo de PEMP',
  });
  fit(`${record.data.brand} · ${record.data.model}`, 21, 137, 168, {
    size: 13,
    min: 10,
    weight: 'normal',
    label: 'Marca y modelo',
  });
  label('N.º DE SERIE', 21, 150);
  fit(record.data.serial, 21, 162, 168, {
    size: 24,
    min: 15,
    weight: 'bold',
    label: 'Número de serie',
  });
  pdf.setDrawColor(...soft);
  pdf.setLineWidth(0.22);
  pdf.line(21, 173, 189, 173);
  text('DATOS DEL EQUIPO', 21, 185, 7.7, 'bold', ink, { spacing: 0.4 });
  text('ACREDITACIÓN', 114, 185, 7.7, 'bold', ink, { spacing: 0.4 });
  field('GRUPO', record.data.group, 21, 195);
  field('TIPO', record.data.pempType, 64, 195);
  field('MARCA', record.data.brand, 21, 212, 36, { lines: 2, leading: 3.7 });
  field('MODELO', record.data.model, 64, 212, 36, { lines: 2, leading: 3.7 });
  field('CAPACIDAD NOMINAL', `${record.data.capacity} kg`, 21, 230);
  text('ALTURA MÁX. DE TRABAJO', 64, 230, 6.4, 'normal', gray);
  fit(`${record.data.height} m`, 64, 236, 36, {
    size: 10.8,
    min: 8.2,
    weight: 'bold',
    label: 'Altura máxima',
  });
  field('CÓDIGO DE ACREDITACIÓN', record.code, 114, 195, 75);
  field('EMPRESA CONTRATISTA', record.data.company, 114, 212, 75, { lines: 2, leading: 3.7 });
  field('SEDE', record.data.site, 114, 230, 32);
  field('FECHA DE APROBACIÓN', date(record.validity.approvedAt), 153, 230, 36, { size: 9.5 });
  label('VIGENTE DESDE', 21, 253);
  text(date(record.validity.accreditedAt), 21, 263, 16, 'bold');
  label('VIGENTE HASTA', 86, 253);
  text(date(record.validity.expiresAt), 86, 263, 16, 'bold', red);
  text('Vigencia de un año desde la aprobación final.', 21, 270, 7.1, 'normal', gray);
  // Existing verification remains pending: a quiet reservation, never a fabricated QR.
  const verification = certificateVerification(record);
  pdf.setDrawColor(...soft);
  pdf.setLineWidth(0.2);
  pdf.rect(167, 251, 22, 22);
  text('QR', 178, 260, 7.5, 'normal', gray, { align: 'center' });
  text('PENDIENTE', 178, 265, 5.6, 'normal', gray, { align: 'center' });
  text('VERIFICACIÓN', 21, 278, 6.6, 'normal', gray, { spacing: 0.2 });
  fit(verification.code ?? 'Pendiente de asignación', 53, 278, 55, {
    size: 7.4,
    min: 6.7,
    label: 'Código de verificación',
  });
  text('Validación en línea pendiente.', 114, 278, 6.7, 'normal', gray);
  return Buffer.from(pdf.output('arraybuffer'));
}
