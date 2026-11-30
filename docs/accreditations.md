# Acreditaciones PEMP — implementación local

## Alcance y rutas

Módulo funcional en memoria. Sin backend, autenticación, base de datos ni conexiones externas. No emite acreditaciones oficiales. Los datos y archivos se pierden al recargar; tampoco se usa localStorage para datos personales.

- `/acreditaciones`: categorías y disponibilidad.
- `/acreditaciones/pemp`: accesos a Equipo, Operador y Verificación.
- `/acreditaciones/pemp/equipos`: consulta y filtros de equipos temporales.
- `/acreditaciones/pemp/equipos/nuevo`: inicio explícito de expediente temporal.
- `/acreditaciones/pemp/equipos/:id`: formulario, consulta y expediente digital.
- `/acreditaciones/pemp/operadores`: consulta y filtros de operadores temporales.
- `/acreditaciones/pemp/operadores/nuevo`: inicio explícito de expediente temporal.
- `/acreditaciones/pemp/operadores/:id`: formulario, consulta y expediente digital.
- `/acreditaciones/pemp/verificar`: cruce determinista entre equipo y operador.
- `/acreditaciones/andamios`, `/acreditaciones/proteccion-caidas`, `/acreditaciones/andamieros`: pantallas de próxima implementación; sin formularios.

La navegación incorpora Acreditaciones bajo Técnica sin alterar las colecciones que consume Home. El sidebar y drawer existentes se reutilizan; la selección activa se conserva en rutas anidadas. No cambian páginas, imágenes, tokens ni estilos de Home.

## Fronteras de arquitectura

`src/features/accreditations` contiene:

- `domain`: modelos, catálogo versionado de requisitos, campos y reglas puras.
- `services`: contratos, repositorio/storage de sesión y generación PDF desacoplada.
- `components`: Fields, EvidenceUpload, RequirementBlock, RecordWizard y RecordDetail.
- `pages`: categorías, PEMP, listados, inicio/consulta de expedientes y habilitación.
- `routes.tsx` y estilos acotados por `.acc-page`.

Modelos: Accreditation, AccreditationType, AccreditationStatus, Equipment, PempEquipment, Operator, PempOperator, Requirement, RequirementVersion, RequirementResponse, Evidence, Review, ReviewObservation, AccreditationDecision, AccreditationDocument, EquipmentOperatorRelation y AuditEvent. TypeScript estricto, sin `any`.

Contratos: AccreditationRepository, StorageService, ReviewService, DocumentGenerationService, AltinaAgentService y AuthorizationService. GoogleDriveStorageAdapter y SharePointStorageAdapter quedan definidos como contratos de proveedor; no hay adaptadores remotos operativos ni credenciales.

## Equipo

Datos generales obligatorios, DNI de 8 dígitos, selección de sede/clasificación/tipo y valores positivos para capacidad/altura. Prevención local de duplicados por marca, modelo y serie normalizados. Secciones multipaso, progreso de completitud y validación contextual antes de avanzar.

Catálogo `PEMP-EQUIPO-v1`: 18 requisitos únicos, incluyendo II.6A y III.15, sin IV.16. Conserva los textos técnicos suministrados. No aplica solo en II.1/II.5; justificación obligatoria. II.1 exige equipo nuevo menor de un año (fecha de fabricación) y certificado de fábrica, y advierte validación institucional pendiente. II.5 exige justificación sin evidencia. Manual requiere dos archivos independientes (PDF y fotografía). Anclaje exige posición dorsal. Requisitos propuestos se identifican expresamente. IV.15 muestra Grupo/Tipo/anclaje sin aprobar claridad ni compatibilidad. Difusión pertenece al equipo.

III.10–III.14 y demás declaraciones registran declarante local, fecha/hora y expediente. Sin autenticación, el declarante es información proporcionada por el solicitante; no una identidad verificada.

## Operador y relaciones

Expediente, UUID temporal, documentos, estado, historial y futura vigencia independientes. `PEMP-OPERADOR-v1` contiene únicamente OP.1, con certificado y campos de entidad capacitadora/fechas/alcance/grupo/tipo/marca/modelo. No se impone vigencia universal. Se previenen duplicados locales por documento de identidad.

Relaciones muchos-a-muchos en memoria. No alteran el estado ni la versión evaluada de los expedientes. No sustituyen la verificación de habilitación.

## Evidencias y trazabilidad

PDF/JPG/JPEG/PNG, máximo 10 MB por archivo, control de MIME/extensión y formato específico por slot. Selector, arrastre, nombre/tamaño/tipo, preview de imagen, reemplazo, descarga y eliminación lógica. No se comprueba contenido malicioso: será responsabilidad del backend futuro.

Metadatos: expedienteId, requisitoId, slotId, archivoId, filename, mimeType, size, uploadedBy, uploadedAt, storageProvider, externalFileId opcional, version y archived. Archivos guardados como objetos File/Blob en memoria, nunca dentro del bundle ni en servicios externos.

Cambiar una respuesta archiva las evidencias anteriores; no se consideran activas para completitud. Reemplazos conservan versión y archivo anterior mientras dura la sesión. Eliminación en borrador revoca el objeto de descarga, conservando metadatos. El historial almacena antes/después de respuestas. El modelo conserva snapshots de expedientes presentados al modificarlos; la UI actual no permite enviar oficialmente.

## Habilitación, estados y gobernanza

Se incluyen todos los estados solicitados. No se usa porcentaje para acreditar. Las reglas exigen conformidad de todo requisito aplicable, evidencias, excepciones revisadas, ausencia de observaciones abiertas y revisión humana autorizada sobre la versión vigente.

Verificación: estado Acreditado, fechas/política de vigencia, conformidad/revisión, comparación exacta normalizada de Grupo/Tipo/Marca/Modelo. Datos incompletos o compatibilidad sin validar → Requiere validación técnica. Estado inválido, vencimiento o alcance incompatible → No habilitado. La UI local solo crea borradores; no puede producir una habilitación oficial.

Sin autorización real, Aprobar/Observar/Subsanar/Rechazar/Suspender y envío definitivo están bloqueados. Agente TEA muestra exclusivamente Pendiente de integración. No hay resultados de IA simulados ni revisión humana ficticia.

## Documentos PDF

Única dependencia nueva: `jspdf`, importada bajo demanda para salida PDF real en navegador. Plantillas A4 separadas con títulos exactos de equipo y operador, datos, código/fechas/responsable/verificación/versión y notas solicitadas. No incluye lista de operadores en PDF del equipo.

Descarga local de borrador disponible, con BORRADOR - NO VÁLIDO COMO ACREDITACIÓN en todas las páginas. Metadatos de emisión y versión guardados en la sesión. Documento oficial bloqueado en UI y servicio. QR, URL pública y código de autenticidad quedan en el modelo sin emitir valores que aparenten ser reales. Sin firma digital ni página pública de autenticidad activa.

Se renderizaron y revisaron visualmente las dos plantillas con Poppler. Ambas caben en una página A4 con datos de prueba normales; la paginación conserva cabecera de borrador y pie en cada hoja para textos largos.

## Pendientes explícitos

- Backend transaccional: códigos secuenciales definitivos no reutilizables, deduplicación global, persistencia, reglas/versiones de revisión, control de acceso y emisión oficial.
- Google Drive/Sheets: implementaciones seguras de contratos, evidencias y registros estructurados. No hay conexión real.
- SharePoint: futuros adaptadores de bibliotecas/listas, sin cambios de UI.
- Agente TEA: prevalidación documental real y observaciones, sin facultad de aprobación.
- Reglas institucionales: validación de requisitos propuestos, excepción II.1, política de vigencia y compatibilidad, por responsables autorizados.
- Autenticidad/QR, PDF oficial y políticas de retención de datos: pendientes de infraestructura confiable.

## Validación

`npm run test` usa el runner de Node con TypeScript nativo (Node 22.18+ recomendado para pruebas). Fixtures aislados en tests, identificados como DATOS DE DEMOSTRACIÓN; no se importan desde la aplicación.

Pruebas: catálogo, dos evidencias del manual, No cumple, No aplica, anclaje, campos, archivos, bloqueo oficial, compatibilidad/vencimiento, revisión autorizada, historial, duplicados, relaciones y snapshots presentados.

QA navegador: datos obligatorios; navegación de equipo por todas las secciones; archivos PDF e imagen, preview y archivado condicional; formulario de operador con certificado; relación equipo–operador; descarga real de PDF; resultado No habilitado en borradores; vistas desktop/tablet/móvil y drawer existente.

Comandos requeridos: lint, format:check, build y test. No existe servidor ni despliegue productivo en esta entrega.

### Resultado final

- Lint: correcto, sin advertencias.
- Format check: correcto.
- Build de producción: correcto.
- Tests: 13/13 correctos.
- Integridad de Home: HomePage.tsx y home.css verificados por hash, sin cambios.
- Rutas nuevas verificadas; formularios y verificación revisados en desktop 1440 px, tablet 768 px y móvil 390 px, sin desbordamiento horizontal.
- Fechas operativas por día y registro inicial usan America/Lima; marcas de auditoría se almacenan en ISO UTC.
- DTO público de autenticidad preparado como allowlist: solo código, tipo, sujeto, estado y fechas. No incluye DNI, evidencias ni observaciones.

## Mejora de experiencia guiada PEMP

El equipo usa cinco pasos: Datos del equipo; Requisitos del equipo (9); Emergencias (7); Protección y difusión (2); Revisión y envío. El operador conserva tres etapas apropiadas para sus campos y OP.1. No se agregaron ni eliminaron requisitos.

Stepper con etapa actual roja, completadas en antracita, navegación a etapas visitadas y revalidación al avanzar. La barra calcula completitud de campos obligatorios y requisitos con sus evidencias; una respuesta No cumple puede estar completa documentalmente, pero sigue impidiendo acreditación.

Requisitos en acordeón accesible: botón nativo con aria-expanded/aria-controls, foco visible y campo de respuesta/evidencias conservado al plegar. Se mantiene un bloque abierto para reducir longitud percibida. El primer requisito incompleto se abre al intentar avanzar. La cabecera refleja tipo de PEMP/operador, empresa, serie, estado y conteo real del catálogo (18 para equipo).

Revisión final: datos, respuestas, archivos, No cumple, No aplica, evidencias y observaciones pendientes. Finalizar revisión local solo confirma que se revisó la información en esta sesión; no modifica el estado ni implica envío, prevalidación o aprobación. Cambiar datos o respuestas invalida esa confirmación local. El flujo posterior muestra Agente TEA pendiente de integración y aprobación humana pendiente de revisión autorizada. Envío real deshabilitado.

Tokens de apoyo: coral #FC8787 y superficie institucional suave. Solo usados dentro de PEMP para avisos institucionales, sin cambiar la identidad general.

Verificación adicional: 15 tests correctos; navegación de cinco etapas, bloqueo de faltantes, doble evidencia del manual, excepción II.1, retorno a pasos completos, invalidación al editar, teclado del acordeón y vistas 1366/768/390 px sin desbordamientos. Catálogo, campos, reglas, repositorio, PDF y Home verificados por hash sin cambios respecto del inicio de esta corrección. Sin nuevas dependencias.

## Refactorización arquitectónica posterior

La separación actual de servicios, contratos y estado, así como la validación vigente de 24 pruebas, se documentan en [architecture.md](architecture.md). Esa actualización sustituye el detalle de organización de servicios anterior, sin cambiar catálogo, rutas, diseño ni alcance temporal de los datos.

Altina para equipos PEMP se integra con Sheets y el backend local mediante proveedor Mock. Flujo, persistencia y pruebas: `docs/altina.md`.
