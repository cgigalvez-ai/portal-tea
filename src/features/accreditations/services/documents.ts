import { fieldsFor } from '../domain/fields.ts';
import { displayTechnicalQuantity } from '../domain/technicalQuantities.ts';
import type { AuthorizationService, DocumentGenerationService } from './contracts';
import { validityIssue } from '../domain/rules.ts';
export const safetyNote =
  'La acreditación NO sustituye la inspección previa al uso, evaluación de riesgos, IPERC, permiso de trabajo, controles operativos ni demás requisitos aplicables.';
export function createDocumentGenerationService(
  authorization: AuthorizationService,
): DocumentGenerationService {
  return {
    generate: async (record, official) => {
      if (official) {
        if (validityIssue(record) || !authorization.isAuthenticated())
          throw new Error(
            'Documento oficial bloqueado: requiere acreditación válida, autorización y backend.',
          );
        throw new Error('Emisión oficial pendiente de integración y firma verificable.');
      }
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({ format: 'a4', unit: 'mm' });
      let y = 43;
      const header = () => {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(20);
        pdf.setTextColor(0);
        pdf.text('PORTAL', 16, 20);
        pdf.setTextColor(255, 0, 0);
        pdf.text('TEA', 48, 20);
        pdf.setDrawColor(255, 0, 0);
        pdf.line(16, 25, 194, 25);
        pdf.setFillColor(245, 245, 245);
        pdf.rect(16, 29, 178, 9, 'F');
        pdf.setFontSize(9);
        pdf.setTextColor(0);
        pdf.text('BORRADOR - NO VÁLIDO COMO ACREDITACIÓN', 20, 35);
      };
      header();
      const text = (value: string, bold = false, size = 9) => {
        pdf.setFont('helvetica', bold ? 'bold' : 'normal');
        pdf.setFontSize(size);
        pdf.setTextColor(25);
        const lines = pdf.splitTextToSize(value, 176) as string[];
        for (const line of lines) {
          if (y > 266) {
            pdf.addPage();
            header();
            y = 45;
          }
          pdf.text(line, 17, y);
          y += size * 0.43;
        }
        y += 1.7;
      };
      text(
        record.type === 'pemp-equipment'
          ? 'DOCUMENTO DE ACREDITACIÓN PARA EL EQUIPO'
          : 'DOCUMENTO DE ACREDITACIÓN DE OPERADORES',
        true,
        15,
      );
      text(`Referencia temporal: ${record.id}`);
      text(`Código definitivo: ${record.code ?? 'Pendiente de backend'}`);
      text(`Estado del expediente: ${record.status} (sesión temporal)`);
      text(`Requisitos: ${record.requirementsVersion} / Versión de expediente: ${record.version}`);
      for (const field of fieldsFor(record.type))
        text(
          `${field.label}: ${field.key === 'capacity' || field.key === 'height' ? displayTechnicalQuantity(record.data, field.key) : record.data[field.key] || 'Sin definir'}`,
        );
      text(`Fecha de acreditación: ${record.validity?.accreditedAt ?? 'Sin acreditar'}`);
      text(`Fecha de vencimiento: ${record.validity?.expiresAt ?? 'Sin definir'}`);
      text(`Responsable de aprobación: ${record.validity?.approvedBy ?? 'Sin aprobación'}`);
      text(`Fecha de emisión: ${new Date().toLocaleString('es-PE')}`);
      text('Código de verificación: no emitido / URL y QR: pendientes de integración');
      text(`Versión documental: ${record.documents.length + 1}`);
      text(
        record.type === 'pemp-equipment'
          ? 'Este documento acredita exclusivamente al equipo identificado mediante el número de serie indicado. La acreditación del equipo no acredita automáticamente a sus operadores.'
          : 'La acreditación del operador no implica que cualquier equipo PEMP se encuentre acreditado. La habilitación operativa depende también de la vigencia y compatibilidad del equipo correspondiente.',
        true,
      );
      text(
        'NOTA: la declaración anterior es parte de la plantilla. Este borrador no acredita a ningún equipo ni operador. Consultar Verificar Habilitación PEMP.',
        true,
      );
      text(safetyNote);
      text(
        'Datos y archivos temporales en memoria. No existe registro oficial ni validación de autenticidad.',
      );
      const pages = pdf.getNumberOfPages();
      for (let page = 1; page <= pages; page++) {
        pdf.setPage(page);
        pdf.setFontSize(8);
        pdf.setTextColor(80);
        pdf.text(`PORTAL TEA | BORRADOR NO VÁLIDO | ${page} / ${pages}`, 16, 285);
      }
      return {
        blob: pdf.output('blob'),
        metadata: {
          id: crypto.randomUUID(),
          version: record.documents.length + 1,
          issuedAt: new Date().toISOString(),
          draft: true,
        },
      };
    },
  };
}
