import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { jsPDF } from 'jspdf';
import qrcode from 'qrcode-generator';
import { validityIssue } from '../src/features/accreditations/domain/rules.ts';
import { displayBrand } from '../src/features/accreditations/domain/display.ts';
import { displayTechnicalQuantity } from '../src/features/accreditations/domain/technicalQuantities.ts';
import { oneYearAfter } from '../src/features/accreditations/domain/equipmentApproval.ts';
export const CERTIFICATE_TEMPLATE_VERSION = 'PEMP-APPROVED-05';
const asset = (name) => readFileSync(new URL(`../src/assets/brand/pemp/${name}`, import.meta.url));
const regular = asset('fonts/LiberationSans-Regular.ttf').toString('base64');
const bold = asset('fonts/LiberationSans-Bold.ttf').toString('base64');
const illustration = asset('equipment-illustration.png');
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
  'Se acredita que el equipo PEMP indicado cumple con los requisitos del instructivo SGSST-I-037 “Plataformas Elevadoras Móviles de Personas”.';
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

/** A scannable identifier, not a public validation URL. No personal data or credentials. */
export function certificateVerification(record) {
  const code =
    record.documents.find((d) => !d.draft && d.code === record.code)?.verificationCode ?? null;
  return {
    status: code ? 'identifier' : 'pending',
    code,
    payload: code
      ? JSON.stringify({ type: 'PEMP', accreditation: record.code, verification: code })
      : null,
  };
}
export function certificateQr(record) {
  const verification = certificateVerification(record);
  if (!verification.payload)
    throw new Error('Falta el código de verificación del documento aprobado.');
  const qr = qrcode(0, 'M');
  qr.addData(verification.payload, 'Byte');
  qr.make();
  return {
    payload: verification.payload,
    size: qr.getModuleCount(),
    isDark: (row, column) => qr.isDark(row, column),
  };
}
export function certificatePdf(record, { now = Date.now(), draft = false } = {}) {
  assertCertificatePrintable(record, now);
  const qr = certificateQr(record);
  const pdf = new jsPDF({ format: 'a4', unit: 'mm', compress: true, putOnlyUsedFonts: true });
  pdf.addFileToVFS('LiberationSans-Regular.ttf', regular);
  pdf.addFont('LiberationSans-Regular.ttf', 'PempSans', 'normal');
  pdf.addFileToVFS('LiberationSans-Bold.ttf', bold);
  pdf.addFont('LiberationSans-Bold.ttf', 'PempSans', 'bold');
  pdf.setCreationDate(new Date(record.validity.approvedAt));
  pdf.setFileId(
    createHash('sha256')
      .update(`${record.id}/${record.code}/${CERTIFICATE_TEMPLATE_VERSION}/${draft}`)
      .digest('hex')
      .slice(0, 32)
      .toUpperCase(),
  );
  pdf.setProperties({
    title: draft ? 'Equipo PEMP · vista previa no válida' : 'Equipo PEMP acreditado',
    subject: record.code,
  });
  const fill = (c) => pdf.setFillColor(...c),
    stroke = (c) => pdf.setDrawColor(...c);
  function text(value, x, y, size = 10, weight = 'normal', c = ink, align = 'left') {
    pdf.setFont('PempSans', weight);
    pdf.setFontSize(size);
    pdf.setTextColor(...c);
    pdf.text(String(value), x, y, { align });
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
      leading = 3.8,
    } = {},
  ) {
    const clean = String(value ?? '')
      .replace(/\p{Cc}/gu, ' ')
      .trim();
    if (!clean) throw new Error(`Falta ${label.toLowerCase()} en el expediente acreditado.`);
    pdf.setFont('PempSans', weight);
    for (let point = size; point >= min; point -= 0.25) {
      pdf.setFontSize(point);
      const parts = pdf.splitTextToSize(clean, width);
      if (parts.length <= lines) {
        pdf.setTextColor(...c);
        pdf.text(parts, x, y, { lineHeightFactor: leading / ((point * 25.4) / 72) });
        return;
      }
    }
    throw new Error(
      `${label} es demasiado extenso para el documento A4 de una página. No se truncaron datos.`,
    );
  }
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
  // Page edges and status are vector graphics, never a flattened mockup background.
  stroke(charcoal);
  pdf.setLineWidth(0.28);
  pdf.rect(4, 4, 202, 289);
  polygon(
    [
      [4, 4],
      [59, 4],
      [41, 14],
      [24, 14],
      [4, 22],
    ],
    red,
  );
  polygon(
    [
      [59, 4],
      [96, 4],
      [88, 10],
      [48, 10],
    ],
    charcoal,
  );
  polygon(
    [
      [117, 293],
      [206, 293],
      [206, 278],
      [189, 278],
      [177, 285],
      [128, 285],
    ],
    red,
  );
  polygon(
    [
      [160, 293],
      [206, 293],
      [206, 286],
      [178, 286],
    ],
    charcoal,
  );
  pdf.saveGraphicsState();
  pdf.setGState(new pdf.GState({ opacity: 0.7 }));
  pdf.addImage(illustration, 'PNG', 104, 29, 96, 112, 'pemp-illustration', 'FAST');
  pdf.restoreGraphicsState();
  text('EQUIPO PEMP', 14, 40, 23.5, 'bold');
  fill(red);
  pdf.roundedRect(14, 49, 52.5, 9.6, 1.7, 1.7, 'F');
  polygon(
    [
      [18, 49],
      [70.2, 49],
      [66, 58.6],
      [18, 58.6],
    ],
    red,
  );
  polygon(
    [
      [71.2, 49],
      [72.7, 49],
      [68.5, 58.6],
      [67, 58.6],
    ],
    red,
  );
  fill(white);
  pdf.circle(19.8, 53.8, 3.5, 'F');
  stroke(red);
  pdf.setLineWidth(0.75);
  pdf.setLineCap('round');
  pdf.line(18.2, 53.8, 19.4, 55);
  pdf.line(19.4, 55, 21.7, 52.4);
  pdf.setLineCap('butt');
  text(draft ? 'BORRADOR' : 'ACREDITADO', 27.8, 55.8, 15.2, 'bold', white);
  if (draft) text('NO VÁLIDO COMO ACREDITACIÓN', 14, 64, 7.2, 'normal', gray);
  fit(accreditationStatement, 14, 73, 99, {
    size: 11.2,
    min: 11.2,
    lines: 5,
    leading: 5.8,
    label: 'Declaración de cumplimiento',
  });
  stroke(rule);
  pdf.setLineWidth(0.24);
  pdf.line(14, 99, 123, 99);
  fill(red);
  pdf.rect(14.5, 107, 1.4, 15.5, 'F');
  const type =
    record.data.equipmentType === 'Telescópico'
      ? 'BRAZO TELESCÓPICO'
      : record.data.equipmentType.toUpperCase();
  fit(type, 20, 113, 98, { size: 19.5, min: 13, lines: 1, weight: 'bold', label: 'Tipo de PEMP' });
  fit(`${displayBrand(record.data)} · ${record.data.model}`, 20, 121, 98, {
    size: 14.2,
    min: 9.5,
    lines: 1,
    weight: 'bold',
    c: gray,
    label: 'Marca y modelo',
  });
  text('N.º DE SERIE', 14, 132, 8.8, 'normal', gray);
  fit(record.data.serial, 14, 141, 101, {
    size: 20.8,
    min: 12,
    lines: 1,
    weight: 'bold',
    label: 'Número de serie',
  });
  stroke(rule);
  pdf.setLineWidth(0.24);
  pdf.line(14, 150.5, 197, 150.5);
  fill(red);
  pdf.rect(14.5, 156, 1.1, 6, 'F');
  pdf.rect(107.5, 156, 1.1, 6, 'F');
  text('DATOS DEL EQUIPO', 18.5, 161, 12.3, 'bold');
  text('ACREDITACIÓN', 111.5, 161, 12.3, 'bold');
  stroke(rule);
  pdf.setLineWidth(0.2);
  pdf.line(100, 156, 100, 216);
  const rows = [
    ['GRUPO', record.data.group.replace(/^Grupo\s+/i, '')],
    ['TIPO', record.data.pempType.replace(/^Tipo\s+/i, '')],
    ['MARCA', displayBrand(record.data)],
    ['MODELO', record.data.model],
    ['CAPACIDAD NOMINAL', displayTechnicalQuantity(record.data, 'capacity')],
    ['ALTURA MÁXIMA\nDE TRABAJO', displayTechnicalQuantity(record.data, 'height')],
  ];
  rows.forEach(([label, value], i) => {
    const y = 173 + i * 7.6;
    text(label, 15.5, y, 8.8, 'normal', gray);
    fit(value, 65.5, y + (i === 5 ? 1.5 : 0), 31, {
      size: 10.6,
      min: 7.4,
      lines: 2,
      weight: 'bold',
      label: label.replace('\n', ' '),
      leading: 3.2,
    });
  });
  text('CÓDIGO', 109, 173, 8.8, 'normal', gray);
  fit(record.code, 147, 173, 48, {
    size: 10.2,
    min: 7.8,
    weight: 'bold',
    label: 'Código de acreditación',
  });
  text('EMPRESA\nCONTRATISTA', 109, 184, 8.8, 'normal', gray);
  fit(record.data.company, 147, 184, 48, {
    size: 10.3,
    min: 7.8,
    lines: 3,
    weight: 'bold',
    label: 'Empresa contratista',
    leading: 3.5,
  });
  text('SEDE', 109, 198, 8.8, 'normal', gray);
  fit(record.data.site, 147, 198, 48, { size: 10.5, min: 8, weight: 'bold', label: 'Sede' });
  text('FECHA DE\nAPROBACIÓN', 109, 209, 8.8, 'normal', gray);
  text(date(record.validity.approvedAt), 147, 211, 10.8, 'bold');
  stroke(rule);
  pdf.setLineWidth(0.24);
  pdf.line(14, 222.5, 197, 222.5);
  fill(pale);
  pdf.rect(14, 230, 183, 14, 'F');
  fill(red);
  pdf.rect(21, 234, 1.2, 6, 'F');
  text('VIGENCIA', 27, 239, 11.6, 'bold');
  stroke(rule);
  pdf.setLineWidth(0.2);
  pdf.line(67.5, 234, 67.5, 241);
  text(date(record.validity.accreditedAt), 92, 239, 14, 'bold');
  text('—', 130, 239, 12, 'normal');
  text(date(record.validity.expiresAt), 140, 239, 14, 'bold', red);
  stroke(rule);
  pdf.setLineWidth(0.24);
  pdf.line(14, 252, 197, 252);
  // The QR carries only the already visible registered codes, with a four-module quiet zone.
  const qrX = 17,
    qrY = 256,
    qrSize = 31,
    module = qrSize / (qr.size + 8);
  fill(white);
  pdf.rect(qrX, qrY, qrSize, qrSize, 'F');
  fill(ink);
  for (let row = 0; row < qr.size; row++)
    for (let col = 0; col < qr.size; col++)
      if (qr.isDark(row, col))
        pdf.rect(
          qrX + (col + 4) * module,
          qrY + (row + 4) * module,
          module + 0.002,
          module + 0.002,
          'F',
        );
  stroke(rule);
  pdf.setLineWidth(0.24);
  pdf.line(55, 263, 55, 279);
  fit(record.code, 62, 272, 128, {
    size: 9.3,
    min: 7,
    weight: 'normal',
    label: 'Código de verificación',
  });
  if (pdf.getNumberOfPages() !== 1)
    throw new Error('La plantilla debe conservar una sola página A4.');
  return Buffer.from(pdf.output('arraybuffer'));
}
