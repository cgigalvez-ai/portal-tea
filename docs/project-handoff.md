# PORTAL TEA - Traspaso para Claude y Copilot

Corte funcional: 29 de noviembre de 2026. Este documento conserva decisiones
del propietario y el estado del código; no es autorización para conectar
servicios reales, modificar datos o implementar todos los pendientes.

## Lectura inicial

1. `AGENTS.md`: reglas del proyecto, identidad y arquitectura.
2. `CLAUDE.md`: reglas de continuidad y limitaciones actuales.
3. Este documento y `docs/github-and-portability.md`.
4. Archivos de dominio/servicio/componentes y tests del cambio concreto.

Existe un informe local detallado de 83 páginas:
`output/pdf/PORTAL_TEA_Traspaso_Integral_IA_2026-11-29.pdf`. Está excluido de Git
como artefacto local. El propietario puede entregarlo por un canal autorizado;
la copia del repositorio debe poder entenderse sin depender de ese PDF.

## Producto y límites

PORTAL TEA tiene identidad propia. Inicio, Técnica, Conocimiento, Analítica y
Gestión estructuran la navegación. El desarrollo operativo se concentra en
Acreditaciones PEMP y mantenimiento de catálogos. Las áreas generales de
herramientas/cálculos/conocimiento/analítica muestran capacidad pendiente,
sin cálculos de seguridad ni KPIs ficticios.

React 19, Vite, TypeScript estricto y React Router v7 Data Mode. Todas las rutas
usan PortalLayout; sidebar desde 1025 px y drawer hasta 1024 px. Home conserva
composición editorial, imágenes conceptuales y contenidos. Marca #FF0000,
negro/antracita, blanco y grises; verde exclusivamente positivo semántico.

## Separación de capas

- `src/features/accreditations/domain`: modelos/reglas puras, requisitos,
  compatibilidad, revisión, aprobación, Altina y cantidades técnicas.
- `services/application.ts`: casos de uso con infraestructura inyectada.
- `services/contracts.ts`: puertos; `memory.ts`: store observable y binarios
  de sesión; `session.ts`: composición; `persistence.ts`: cliente asíncrono.
- `components` y `pages`: React, foco, navegación, diálogos y descargas DOM.
- `server`: HTTP, identidad OAuth, Google, repositorio, Altina y certificados.
- `features/contractors` y `features/brands`: catálogos.

No confundir store local con repositorio remoto. Cambios sin guardar pueden
perderse al recargar. Guardado confirmado conserva datos en Sheets y archivos
en Drive. La navegación del wizard se conserva por expediente en la sesión.

## Expedientes, versiones e historial

Equipo y operador son independientes. El UUID es clave interna; el código
visible del equipo no lo sustituye. Se conservan requisitos v1/v2 y snapshots.
No renombrar IDs internos para alinearlos con numeración visible.

Distinguir versión de contenido, revisión optimista remota, versión de
requisitos, ID de presentación, ID de ejecución Altina y versión de plantilla
PDF. Cada una resuelve un problema distinto.

Las presentaciones son inmutables. Corregir genera nueva versión y presentación,
con referencias a evidencias vigentes y trazabilidad de cambios. Se suben solo
binarios nuevos/reemplazados; el nuevo snapshot sí representa el expediente
completo. No duplicar todos los documentos por presentación.

## Equipos PEMP

Cinco etapas: Datos, Equipo, Emergencias, Protección y Revisión. Sede filtra
contratistas; marcas provienen de catálogo con Otro. Modelo admite S y letras
en mayúsculas. Serie es texto: preservar ceros y diferencia O/0. Capacidad y
altura separan número/unidad (kg/lb, m/ft), con un decimal.

Coincidencia marca/serie advierte y permite continuar o cancelar: mismo activo
puede alquilarse a otra empresa o volver años después. No bloquear un nuevo
expediente de equipo por esa coincidencia. No aplicar esa excepción al DNI del
operador.

PEMP-EQUIPO-v2 tiene 18 requisitos. II.7 mantiene ID PEMP-EQ-II-06A;
II.8/II.9 conservan IDs históricos II-07/II-08. IV.16 difusión mantiene DIF-01.
La matriz exacta de preguntas, texto y slots vive en `domain/requirements.ts`.

IV.15 deriva evidencias de configuración restricción o combinada, grupo/tipo
y posición de anclaje. Fuente Anexo B de SGSST-I-037 v01, páginas 11-12.
El propietario confirmó arnés también para Grupo B/Tipo 2. La selección no
sustituye criterio técnico sobre distancia libre, bordes, movilidad y fabricante.
Alternativas requieren justificación, declaración, fotos y decisión humana.

## Revisión y subsanación

Antes de INICIAR REVISIÓN, consulta en lectura. El comando inicia formalmente
revisión humana y registra quién/cuándo. Navegar preguntas no edita evidencias.
Las observaciones se agregan en el requisito correspondiente; se quitó el
selector global redundante. Se preparan en lista y se envían juntas.

Sin observaciones: rechazar con motivo/cierre definitivo o acreditar sujeto a
controles. Con observaciones: enviar para subsanación; no acreditar a la vez.
Las acciones finales van después de la revisión, no antes de las correcciones.

Al subsanar se muestran primero requisitos observados y cambios. Cada
observación permite Marcar como corregido o Solicitar corrección. Todas deben
revisarse: si todas corregidas y sin bloqueos, acreditar; si alguna se devuelve,
enviar para corrección con detalle. Mantener mismo ID, replyHistory y
correctionRequests. Las decisiones preparadas no son confirmación remota.

El registrante puede explicar cambios junto al requisito. Comentario opcional
si hay cambios de datos/archivo; aclaración sin cambio material requiere texto
según UI actual. Conservar resumen automático y comentario humano.

Acreditar usa diálogo pequeño, casilla obligatoria, Cancelar y bloqueo durante
envío. Sin fundamento escrito redundante. Los permisos/adjuntos/vigencia se
vuelven a validar en backend. La UI no debe ocultar errores de red.

## Operadores: decisiones más recientes

Dos etapas: Datos y certificado; Revisión y envío. Se eliminó Competencia con
Cumple/No cumple. El certificado PEMP-OP-01/competence es obligatorio al enviar,
incluso en piloto, con PDF/JPG/PNG hasta 10 MB. Borrador incompleto permitido.
No generar respuesta Cumple automática.

Formación admite varias clases de PEMP y combinaciones grupo/tipo. Datos
múltiples usan JSON string en `trainingEquipmentTypes`, `trainingScopes` y
`targetEquipmentIds`, con primeros valores legacy preservados. Nombre/cargo
en mayúsculas sin tildes; modelo en mayúsculas; contacto opcional.

La acreditación requiere al menos un equipo concreto acreditado vigente,
alcance compatible y certificado persistido/verificado. Estado final Acreditado,
sin paso intermedio de conformidad documental. No emite PDF de operador ni usa
correlativo de equipos. Autorizaciones protegidas en operatorAuthorizations
guardan id/código/versión de equipo, actor y fecha.

Si certificado indica vencimiento, se respeta hasta fin de día America/Lima.
Si no indica, es indefinida por respuesta expresa del propietario. Esto no
extiende la vigencia del equipo. Consulta dinámica: ambos vigentes y asociación
concreta coherente; cambio de código/versión requiere validación técnica.
Otros equipos autorizados válidos no se deshabilitan por uno vencido.

## Altina

Una única experiencia visible: ALTINA · Agente de Prevalidación TEA. Internamente
controles determinísticos -> provider si hace falta -> reglas -> resultado.
IA interpreta evidencias; backend compara exactitud, fechas y condiciones.
Nunca aprobar por texto libre, porcentaje ni respuesta favorable del modelo.

Mock soporta conforme, observaciones, subsanacion, insuficiente, falla, timeout.
ALTINA_PROVIDER sin valor usa mock; valor inválido falla, sin fallback silencioso.
Activación Altina en aplicación es independiente de selección provider en entorno.

OpenAI usa Responses API backend-only, store:false, tools:[], schema estricto,
transporte inyectable y solo evidencia necesaria. Campos value/status/confidence/
page; desconocidos/ambiguos null. Documento es dato no confiable, no instrucción.
Sin claves en Vite, navegador, Sheets o logs. Defaults del código:
gpt-6.1-terra / medium; no supone acceso vivo comprobado al modelo.

Equipo v2: 11 evaluadores activos, desde II.1/II.2/II.6 hasta programa, registros,
modificaciones, anclaje, rescate, plan disponible, sistema personal y difusión.
Operador v2 incorpora competence. Cada requisito puede producir varias llamadas.
II.6 no verifica autocierre funcional mediante foto; esa comprobación es humana.

Clasificación: ausencia/archivo corrupto/formato inválido/discrepancia inequívoca/
vencimiento = Subsanación requerida. Evidencia válida pero ambigua/poco clara =
Información insuficiente si no se resuelve. PDF sin texto requiere interpretación,
no insuficiencia automática. Fallo de preparar archivo = técnico, no ilegibilidad.

Manual hasta 50 MB; solo páginas 1-2 para IA, independientemente del límite de
lectura textual de 200 páginas. pdf-lib primero, fallback unpdf-render + canvas
local para cifrado legible. Sin OCR, servicios externos nuevos o recorte permanente.
pdfProtected no equivale a contraseña requerida. Errores técnicos trazables.

Resultados solo en TEA_Altina, fragmentados si hace falta. Guardar responseId,
modelo, tiempos, uso, versiones, hash y alcance. Reutilizar solo extracciones
OpenAI compatibles, con referencia a fuente; no contabilizar tokens antiguos como
nuevos ni reutilizar Mock como lectura real. Coste desconocido es null, no cero.

Conforme deja disponible para revisión humana, sin iniciarla. Hallazgos permiten
corregir o continuar; fallo/timeout permiten reintentar o continuar. Continuar
preserva hallazgos y no obliga otra llamada. Desactivada no ejecuta provider.

## Persistencia y emisión

Backend local del propietario, un escritor, cola, revisión optimista e
idempotencia. Google OAuth con identidad, CSRF, PKCE/state, origen y ticket de
un solo uso. Archivo privado vinculado a expediente/carpeta/slot/hash; no compartir
Drive públicamente para evitar validaciones.

Pestañas: TEA_Config, TEA_Altina, TEA_Expedientes, TEA_Respuestas, TEA_Evidencias,
TEA_Historial, TEA_Relaciones, TEA_Navegacion, TEA_Revision, TEA_Presentaciones,
TEA_Empresas y TEA_Marcas. No editar manualmente. Sin binarios base64 en Sheets.

SQLite privado es canónico para certificado de equipo: correlativo, comando,
payload, bytes PDF y hash en transacción. Proyección Sheets recuperable si falla;
no emitir otro código. Formato PEMP-año-contador con mínimo 3 dígitos, sin reinicio
en 999. Legacy preservado. Código actualmente al acreditar, no al presentar.

Equipo: un año desde aprobación. PDF activo PEMP-APPROVED-05, A4, una página,
composición programática, fuente incrustada y QR real. QR contiene identificadores,
sin PII ni URL pública inventada. No es firma ni verificación pública.
Descarga automática una vez después de confirmar, botón para consultas futuras.
Fallo de descarga no revierte aprobación ni genera otro certificado.

## Administración

Tarjetas Altina y Módulos de mantenimiento; dentro, contratistas y marcas.
Buscar/crear/editar/eliminar/desactivar/reactivar. UI advierte duplicados y backend
rechaza normalizados/alias. Elementos usados en equipo, operador o snapshots no
se borran: desactivar. No reescribir nombres históricos al renombrar catálogo.

## Pendientes confirmados, sin corregir en el traspaso

1. `domain/altinaEvaluators.ts`, deterministicAltinaResult: exige
   `!response?.answer` incluso PEMP-OP-01. El nuevo operador no genera answer.
   Sonda pura con evidencia competence presente y sin answer devolvió
   Subsanación requerida / Información o evidencia requerida ausente. No hizo
   HTTP. Corregir con alcance específico y prueba que refleje formulario real;
   no introducir Cumple ficticio. Suite existente no cubrió esta combinación.
2. Solicitud de código desde primer envío aún no implementada. Diseñar reserva
   transaccional/semántica sin renumerar certificados ni simular código en tabla.
3. Portabilidad backend: implementada con datos ficticios (docs/backend-portability.md).
   Pendiente verificar en equipos reales; las marcas locales no garantizan
   unicidad entre máquinas independientes: solo un emisor operativo.
4. Publicación multiusuario, identidad empresarial y custodia de tokens no resueltas.
5. Verificación pública/firma, renovación/ampliación de asociaciones y auditoría
   integral de accesibilidad pendientes de alcance.
6. Política corporativa de uso OpenAI por Altina pendiente de aclarar. El
   propietario indicó NO cambiar Altina durante esta preparación.

## Validación de referencia

Node 22.23.5; unpdf 1.9.1 fijado. Última suite funcional verificada: 346 PASS,
0 FAIL; lint, format:check y build correctos. Aviso de bundle 532,82 kB no
bloqueante. Usar `npm ci --include=optional` y `npm run check:pdf` en destino.
No copiar node_modules Mac a Windows/Linux. No actualizar Node global a ciegas.

No hay respaldo de Google/Drive/SQLite dentro de Git. Un clon contiene código,
no expedientes ni permisos. La migración de datos reales es otra operación.

## Primer mensaje sugerido al continuar

> Lee CLAUDE.md, AGENTS.md, docs/project-handoff.md y
> docs/github-and-portability.md. Conserva el proyecto existente. Primero
> confirma arquitectura, pendientes y limitaciones Windows; no conectes
> servicios reales ni cambies workflow. Explica el plan del objetivo que te
> indique antes de ampliar su alcance. Nunca muestres secretos.
