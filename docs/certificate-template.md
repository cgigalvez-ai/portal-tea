> Plantilla anterior conservada. La versión activa es `PEMP-APPROVED-04`; ver [certificate-approved-design.md](certificate-approved-design.md).

# Documento de acreditación PEMP — plantilla A4

Referencia visual aportada por el propietario; recreación original mediante texto, trazos, polígonos y formas vectoriales de jsPDF. La imagen de referencia no se incorpora al PDF ni a sus recursos. No se agregan dependencias.

## Plantilla `PEMP-A4-2`

Servicio existente `server/certificate-pdf.mjs`. A4 vertical, una página. Paleta desde `src/styles/tokens.css`. Título DOCUMENTO DE ACREDITACIÓN / PARA EL EQUIPO PEMP, estado ACREDITADO, declaración exacta de cumplimiento del instructivo SGSST-I-037, identificación protagonista, datos técnicos, empresa/sede/código y tres fechas de vigencia. Ilustración técnica tenue dibujada por código; no fotografía ni imagen de fabricante.

PORTAL TEA no figura como entidad acreditadora. No aparecen aprobadores, administradores, nombres personales, firma, fundamento privado ni textos legales extensos. La empresa y marca se muestran únicamente como datos del equipo/expediente, sin logotipos ni atribución de la acreditación a esas entidades. La trazabilidad de responsables permanece en el registro interno.

Datos y fechas provienen de la aprobación inmutable. La vigencia comienza en la aprobación final y termina un año después; descargar o actualizar la representación visual no modifica esos datos. Las fechas impresas usan America/Lima; la comprobación de vigencia evita comparar la fecha UTC con la fecha local.

Los campos se ajustan dentro de espacios acotados, con envoltura y tamaño mínimo legible. No se truncan códigos ni series. Si un dato excepcionalmente extenso no cabe, se rechaza la generación con un error explícito: no se emite un documento incompleto o con páginas extra.

## Verificación

`certificateVerification(record)` conserva un descriptor explícito `pending`, y usa el código real registrado en los metadatos del documento. La zona inferior reserva la ubicación del QR, pero muestra QR PENDIENTE y Validación en línea pendiente. No contiene un QR ficticio ni una URL local presentada como verificación pública. Al integrar un servicio de validación real, este descriptor y la representación de QR deben sustituirse conjuntamente.

## Emisión, descarga y versiones

Solo se genera/descarga como válido para un equipo ACREDITADO, con aprobación autorizada, requisitos completos y vigencia consistente/activa. Borrador, presentado, observado, rechazado, suspendido y vencido quedan bloqueados. El endpoint aplica la misma regla aunque se invoque directamente. La UI deshabilita la acción vencida.

La acción visible es Descargar documento de acreditación. Sigue utilizando la sesión autenticada y la infraestructura existente. No hay cambios en Home, sidebar ni otros módulos.

El registro SQLite añade versión de plantilla y una tabla de representaciones versionadas. Los PDF originales archivados se preservan. Un documento de la plantilla anterior obtiene la nueva representación al descargar, usando exactamente su registro aprobado; se cachean sus bytes y SHA-256 sin modificar código, historial o fechas. Los documentos posteriores usan directamente la nueva plantilla. La comprobación de vigencia se repite antes de devolver bytes cacheados.

La vista previa adjunta (`output/pdf/documento-acreditacion-pemp-vista-previa.pdf`) usa datos ficticios y lleva BORRADOR — NO VÁLIDO COMO ACREDITACIÓN. Este parámetro es interno; no habilita emisión pública desde expedientes no acreditados.

## Verificación realizada

Pruebas de una página A4, contenido dinámico, ausencia de imágenes de fondo, ausencia de datos privados de aprobación, estabilidad de bytes/fechas, nombres largos, rechazo sin truncamiento, bloqueo por estado/vigencia, actualización de plantillas anteriores y fechas de Lima. PDF renderizado e inspeccionado visualmente y por extracción de texto. Descarga comprobada en desktop y móvil de 390 px, con datos de demostración aislados de Google.
