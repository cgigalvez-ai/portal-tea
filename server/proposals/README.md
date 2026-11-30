# Propuesta visual PEMP V2

Propuesta independiente, **no activada** y sin importación desde el registro o las rutas de producción. No sustituye `server/certificate-pdf.mjs` ni modifica modelos, autorizaciones, códigos, QR, fechas, almacenamiento o emisión.

`certificatePdfProposalV2(record)` genera únicamente un borrador A4. Su estado visible siempre es BORRADOR / NO VÁLIDO COMO ACREDITACIÓN, sin mostrar simultáneamente ACREDITADO. Solo lee los datos que recibe. Usa el texto de cumplimiento y el descriptor de verificación existentes. No dibuja un QR ficticio: conserva su estado pendiente.

Diseño de cinco zonas, sin ilustración, tarjetas, bandas, marcos ni iconos decorativos. Tipografía Liberation Sans incrustada (regular y bold, SIL OFL incluida), para que la composición mantenga los pesos al imprimir. Colores desde los tokens existentes. Márgenes de 21 mm y una sola línea de separación. La vigencia usa las fechas recibidas; no las calcula desde la descarga.

Los datos del ejemplo son ficticios. Su código `PEMP-EQ-000184` ilustra la nomenclatura solicitada; los identificadores operativos existentes no se alteran ni se reformatean. Adoptar otra nomenclatura en producción requerirá un cambio autorizado aparte.

Las fuentes provienen del paquete pdfjs-dist del runtime local; su licencia original se conserva en `fonts/LICENSE_LIBERATION`. No se añadieron dependencias npm.

Comparación: `output/pdf/documento-acreditacion-pemp-vista-previa.pdf` conserva la propuesta anterior; `output/pdf/documento-acreditacion-pemp-propuesta-v2.pdf` es esta nueva alternativa. Ambas permanecen separadas para revisión del propietario.
