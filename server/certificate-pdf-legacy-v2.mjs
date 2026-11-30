import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { jsPDF } from 'jspdf';
import { validityIssue } from '../src/features/accreditations/domain/rules.ts';
import { oneYearAfter } from '../src/features/accreditations/domain/equipmentApproval.ts';
export const CERTIFICATE_TEMPLATE_VERSION = 'PEMP-A4-2';
const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const color = (name) =>
  tokens
    .match(new RegExp(`--${name}:\\s*#([0-9a-f]{6})`, 'i'))[1]
    .match(/../g)
    .map((v) => parseInt(v, 16));
const red = color('brand-red'),
  ink = color('neutral-950'),
  charcoal = color('neutral-800'),
  gray = color('neutral-600'),
  rule = color('neutral-300'),
  pale = color('neutral-100'),
  white = color('brand-white');
export const accreditationStatement =
  'Se acredita que el equipo PEMP identificado en el presente documento cumple con los requisitos del instructivo SGSST-I-037 “Plataformas Elevadoras Móviles de Personas - PEMP”.';

export function assertCertificatePrintable(record, now = Date.now()) {
  if (
    record.type !== 'pemp-equipment' ||
    record.status !== 'Acreditado' ||
    !record.code ||
    !record.validity ||
    validityIssue(record, new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/Lima' }))
  )
    throw new Error(
      'El documento de acreditación solo está disponible para equipos acreditados con vigencia válida.',
    );
  const { approvedAt, accreditedAt, expiresAt } = record.validity;
  if (
    !Number.isFinite(Date.parse(approvedAt)) ||
    approvedAt !== accreditedAt ||
    expiresAt !== oneYearAfter(approvedAt) ||
    Date.parse(approvedAt) > now ||
    Date.parse(expiresAt) <= now
  )
    throw new Error(
      'La acreditación no está vigente o sus fechas no corresponden a un año desde la aprobación final.',
    );
}
/** Verification is an explicit unavailable port until a real validation endpoint exists. No dummy QR. */
export function certificateVerification(record) {
  return {
    status: 'pending',
    code:
      record.documents.find((d) => !d.draft && d.code === record.code)?.verificationCode ?? null,
  };
}

export function certificatePdf(record, { now = Date.now(), draft = false } = {}) {
  assertCertificatePrintable(record, now);
  const pdf = new jsPDF({ format: 'a4', unit: 'mm', compress: true });
  pdf.setCreationDate(new Date(record.validity.approvedAt));
  pdf.setFileId(
    createHash('sha256')
      .update(`${record.id}/${record.code}/${CERTIFICATE_TEMPLATE_VERSION}`)
      .digest('hex')
      .slice(0, 32)
      .toUpperCase(),
  );
  pdf.setProperties({
    title: 'Documento de acreditación para el equipo PEMP',
    subject: record.code,
  });
  const fill = (c) => pdf.setFillColor(...c),
    stroke = (c) => pdf.setDrawColor(...c),
    textColor = (c) => pdf.setTextColor(...c);
  function polygon(points, c) {
    fill(c);
    pdf.lines(
      points.slice(1).map((p, i) => [p[0] - points[i][0], p[1] - points[i][1]]),
      points[0][0],
      points[0][1],
      [1, 1],
      'F',
      true,
    );
  }
  function text(text, x, y, size = 9, bold = false, c = ink, align = 'left') {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(size);
    textColor(c);
    pdf.saveGraphicsState();
    stroke(c);
    pdf.setLineWidth(0.06);
    pdf.text(String(text), x, y, { align, renderingMode: bold ? 'fillThenStroke' : 'fill' });
    pdf.restoreGraphicsState();
  }
  function fitted(
    value,
    x,
    y,
    width,
    { size = 10, min = 7, lines = 1, bold = false, c = ink, label = 'Dato', leading = 3.4 } = {},
  ) {
    const clean = String(value ?? '')
      .replace(/\p{Cc}/gu, ' ')
      .trim();
    if (!clean) throw new Error(`Falta ${label.toLowerCase()} en el expediente acreditado.`);
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    let fittedLines,
      used = size;
    for (; used >= min; used -= 0.25) {
      pdf.setFontSize(used);
      const wrapped = pdf.splitTextToSize(clean, width);
      if (wrapped.length <= lines) {
        fittedLines = wrapped;
        break;
      }
    }
    if (!fittedLines)
      throw new Error(
        `${label} es demasiado extenso para el documento A4 de una página. No se truncaron datos.`,
      );
    textColor(c);
    pdf.saveGraphicsState();
    stroke(c);
    pdf.setLineWidth(0.06);
    pdf.text(fittedLines, x, y, {
      lineHeightFactor: leading / ((used * 25.4) / 72),
      renderingMode: bold ? 'fillThenStroke' : 'fill',
    });
    pdf.restoreGraphicsState();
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
  function platform(x, y, s = 1, c = rule) {
    pdf.saveGraphicsState();
    stroke(c);
    pdf.setLineWidth(0.55 * s);
    const line = (a, b, d, e) => pdf.line(x + a * s, y + b * s, x + d * s, y + e * s);
    const rect = (a, b, w, h) => pdf.rect(x + a * s, y + b * s, w * s, h * s);
    // Generic line illustration, not a manufacturer drawing or an equipment photograph.
    rect(0, 0, 21, 12);
    line(0, 6, 21, 6);
    for (const a of [5, 10.5, 16]) line(a, 0, a, 12);
    line(2, 12, 18, 12);
    line(17, 12, 55, 38);
    line(20, 10, 58, 36);
    line(55, 38, 66, 62);
    line(58, 36, 70, 62);
    line(66, 62, 38, 76);
    line(70, 62, 41, 80);
    line(38, 76, 37, 87);
    line(41, 80, 41, 87);
    rect(36, 87, 36, 7);
    pdf.roundedRect(x + 43 * s, y + 77 * s, 26 * s, 11 * s, 2 * s, 2 * s, 'S');
    for (const a of [41, 68]) {
      pdf.circle(x + a * s, y + 96 * s, 6 * s, 'S');
      pdf.circle(x + a * s, y + 96 * s, 3 * s, 'S');
    }
    pdf.restoreGraphicsState();
  }
  stroke(charcoal);
  pdf.setLineWidth(0.25);
  pdf.rect(4, 4, 202, 289);
  polygon(
    [
      [4, 4],
      [59, 4],
      [39, 14],
      [24, 14],
      [4, 22],
    ],
    red,
  );
  polygon(
    [
      [56, 4],
      [94, 4],
      [85, 10],
      [44, 10],
    ],
    charcoal,
  );
  polygon(
    [
      [133, 293],
      [206, 293],
      [206, 280],
      [191, 280],
      [180, 285],
      [143, 285],
    ],
    red,
  );
  polygon(
    [
      [174, 293],
      [206, 293],
      [206, 287],
      [183, 287],
    ],
    charcoal,
  );
  platform(122, 20, 0.84, color('neutral-200'));
  text('DOCUMENTO DE', 17, 38, 25, true);
  text('ACREDITACIÓN', 17, 49, 28, true);
  text('PARA EL EQUIPO PEMP', 17, 60, 13.5, false, charcoal);
  stroke(red);
  pdf.setLineWidth(1.7);
  pdf.setLineCap('round');
  pdf.line(17, 67, 36, 67);
  pdf.setLineCap('butt');
  polygon(
    [
      [16, 78],
      [19, 74],
      [116, 74],
      [108, 90],
      [16, 90],
    ],
    red,
  );
  fill(white);
  pdf.circle(27, 82, 5.5, 'F');
  stroke(red);
  pdf.setLineWidth(1.2);
  pdf.line(24, 82, 26, 84);
  pdf.line(26, 84, 30.5, 79.5);
  text('ACREDITADO', 40, 85, 20, true, white);
  fitted(accreditationStatement, 17, 100, 116, {
    size: 10.6,
    min: 10.6,
    lines: 5,
    leading: 5.1,
    label: 'Declaración de cumplimiento',
  });
  fill(pale);
  pdf.roundedRect(13, 131, 184, 40, 4, 4, 'F');
  // Compact basket icon, built from lines rather than embedded image assets.
  stroke(charcoal);
  pdf.setLineWidth(0.65);
  pdf.roundedRect(25, 139, 19, 9, 0.8, 0.8, 'S');
  for (const x of [29.8, 34.5, 39.2]) pdf.line(x, 139, x, 148);
  pdf.line(25, 143.5, 44, 143.5);
  pdf.line(33, 148, 20, 162);
  pdf.line(36, 148, 23, 162);
  stroke(red);
  pdf.setLineWidth(0.8);
  pdf.line(57, 135, 57, 167);
  text('EQUIPO PEMP', 66, 137, 8.8);
  fitted(record.data.equipmentType.toUpperCase(), 66, 145, 122, {
    size: 17,
    min: 12,
    bold: true,
    label: 'Tipo de PEMP',
  });
  fitted(`${record.data.brand} · ${record.data.model}`, 66, 153, 122, {
    size: 13,
    min: 8.5,
    lines: 2,
    bold: true,
    label: 'Marca y modelo',
    leading: 3.6,
  });
  fitted(`N.º de serie: ${record.data.serial}`, 66, 164, 122, {
    size: 11.5,
    min: 8,
    lines: 2,
    bold: true,
    label: 'Número de serie',
    leading: 3.2,
  });
  function panel(x, y, w, h, title) {
    fill(pale);
    pdf.roundedRect(x, y, w, 8, 3, 3, 'F');
    stroke(rule);
    pdf.setLineWidth(0.3);
    pdf.roundedRect(x, y, w, h, 3, 3, 'S');
    polygon(
      [
        [x, y + 8],
        [x, y + 4],
        [x + 3, y],
        [x + 9, y],
      ],
      red,
    );
    text(title, x + 9, y + 5.5, 9.5, true);
  }
  panel(13, 179, 79, 71, 'DATOS DEL EQUIPO');
  const rows = [
    ['GRUPO', record.data.group],
    ['TIPO', record.data.pempType],
    ['MARCA', record.data.brand],
    ['MODELO', record.data.model],
    ['N.º DE SERIE', record.data.serial],
    ['CAPACIDAD NOMINAL', `${record.data.capacity} kg`],
    ['ALTURA MÁX. DE TRABAJO', `${record.data.height} m`],
  ];
  rows.forEach(([label, value], i) => {
    const y = 192.5 + i * 9;
    text(label, 17, y, 6.9);
    fitted(value, 57, y, 31, { size: 9, min: 7, lines: 2, bold: true, label, leading: 3 });
    if (i < 6) {
      stroke(rule);
      pdf.setLineWidth(0.2);
      pdf.line(17, y + 3.5, 88, y + 3.5);
    }
  });
  panel(98, 179, 99, 38, 'DATOS DE ACREDITACIÓN');
  const accreditationRows = [
    ['CÓDIGO', record.code, 192.5],
    ['EMPRESA CONTRATISTA', record.data.company, 201],
    ['SEDE', record.data.site, 213.5],
  ];
  accreditationRows.forEach(([label, value, y], i) => {
    text(label, 102, y, 6.7);
    fitted(value, 142, y, 51, {
      size: i === 0 ? 9 : 8.7,
      min: 7,
      lines: i === 1 ? 3 : 1,
      bold: true,
      label,
      leading: 3,
    });
    if (i < 2) {
      stroke(rule);
      pdf.setLineWidth(0.2);
      pdf.line(102, y + (i === 1 ? 8 : 4.5), 193, y + (i === 1 ? 8 : 4.5));
    }
  });
  fill(pale);
  pdf.roundedRect(98, 222, 99, 28, 3, 3, 'F');
  stroke(red);
  pdf.setLineWidth(0.55);
  pdf.roundedRect(103, 225.5, 6, 6, 0.6, 0.6, 'S');
  pdf.line(103, 227.5, 109, 227.5);
  pdf.line(104.5, 224.5, 104.5, 226.5);
  pdf.line(107.5, 224.5, 107.5, 226.5);
  text('VIGENCIA', 112, 229, 9.5, true, red);
  text('Un (1) año desde la aprobación final.', 103, 234, 7.4);
  const dates = [
    ['APROBACIÓN', record.validity.approvedAt],
    ['VIGENTE DESDE', record.validity.accreditedAt],
    ['VIGENTE HASTA', record.validity.expiresAt],
  ];
  dates.forEach(([label, value], i) => {
    const x = 102 + i * 31;
    text(label, x, 240, 6.4);
    text(date(value), x, 246, 8.6, true, i === 2 ? red : ink);
    if (i < 2) {
      stroke(rule);
      pdf.setLineWidth(0.3);
      pdf.line(x + 28, 237, x + 28, 247);
    }
  });
  stroke(rule);
  pdf.setLineWidth(0.3);
  pdf.line(13, 260, 197, 260);
  const verification = certificateVerification(record);
  // Intentionally empty, clearly labelled reservation. No QR-like decorative pattern.
  stroke(rule);
  pdf.setLineWidth(0.5);
  pdf.rect(23, 266, 23, 23);
  text('QR', 34.5, 275, 9, true, gray, 'center');
  text('PENDIENTE', 34.5, 280, 5.8, false, gray, 'center');
  text('VERIFICACIÓN', 56, 271, 10, true);
  text('Validación en línea pendiente.', 56, 277, 8);
  text('Conserve el código para consultar', 56, 281, 7.4);
  text('el expediente de acreditación.', 56, 285, 7.4);
  fill(pale);
  pdf.roundedRect(128, 268, 69, 19, 3, 3, 'F');
  text('Código de verificación', 162.5, 273, 7.4, false, gray, 'center');
  fitted(verification.code ?? 'Pendiente de asignación', 132, 279, 61, {
    size: 8.5,
    min: 7,
    lines: 2,
    bold: true,
    label: 'Código de verificación',
    leading: 3.3,
  });
  if (draft) text('BORRADOR — NO VÁLIDO COMO ACREDITACIÓN', 105, 126, 8.2, true, red, 'center');
  if (pdf.getNumberOfPages() !== 1)
    throw new Error('La plantilla debe conservar una sola página A4.');
  return Buffer.from(pdf.output('arraybuffer'));
}
