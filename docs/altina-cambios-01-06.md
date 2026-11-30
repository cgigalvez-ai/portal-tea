# ALTINA — Cambios 01–06

Implementación del 7 de noviembre de 2026. Esta entrega no ejecuta una prevalidación real ni consume OpenAI. La interpretación real se realizará cuando el propietario envíe su siguiente expediente.

## Cambios implementados

1. Envío con indicador indeterminado, mensaje ENVIANDO EXPEDIENTE y controles de envío/guardado bloqueados mientras se procesa. Altina cuenta evaluadores terminados del registro vigente: X de Y y porcentaje redondeado, nunca requisitos aprobados ni llamadas HTTP. Mientras está pendiente/procesando no muestra resultados parciales. Al terminar, esa zona presenta resultado global, resultado por evidencia, hallazgo y acción. No duplica el banner anterior ni muestra proveedor/modelo/consumo a registrantes. La simulación sigue identificada como prevalidación de prueba.
2. El presupuesto de texto completo (200 páginas/200 000 caracteres) es independiente de preparar páginas 1–2. Primero se intenta copiar esas páginas con pdf-lib. Para documentos cifrados legibles o incompatibles con esa copia se renderizan localmente solo esas dos páginas con unpdf y canvas, y se empaquetan en un PDF transitorio en memoria. No hay OCR, archivos temporales persistentes ni subida de copias recortadas a Drive. No se envía el original como fallback. El PDF resultante no incluye anotaciones/acciones del original. Se registran método, condición, páginas, hash original y causa concreta de fallo en TEA_Altina. Un fallo de preparación queda Fallida, sin resultado sobre legibilidad/contenido; conserva reintento y continuidad humana.
3. Capacidad y altura guardan valor original y unidad en campos separados: capacity/capacityUnit, height/heightUnit. Un selector permite kg/lb y m/ft. Lectura compatible con históricos como 453.5 kg., 1000 lbs, 18 m., 60 ft, sin migrar ni reescribirlos al cargar. Consulta y documentos muestran la unidad real; el certificado conserva íntegro su diseño y solo formatea esos dos valores correctamente.
4. Certificado II.1: serie textual como identidad principal, sin eliminar ceros ni confundir O/0. Marca/modelo son complementarios. Serie diferente requiere subsanación; contradicción complementaria inequívoca genera observaciones, aunque la serie coincida. Valores secundarios ausentes son NO DISPONIBLE EN EL CERTIFICADO en trazabilidad, no MISMATCH. Fecha de inspección prioritaria; emisión inequívoca solo si no hay inspección. Un año calendario desde la fecha base, inclusive hasta el día límite; fecha de Lima. Recomendaciones no se transforman en vencimientos. Se conserva la regla previa de respetar un vencimiento explícito más corto. Se corrigió la causa del falso modelo 600S: la extracción incorporaba la columna vecina SERIE NO: dentro del modelo.
5. II.2: dos resultados separados, Manual del fabricante y Fotografía del manual físico. Texto explícito puede resolver marca/modelos incluidos; listas como 600S / 660SJ se evalúan por pertenencia exacta. Rango de serie solo si está declarado, inclusivo y comparado conservando ceros; rango ausente no penaliza. Si sus extremos no son comparables o son ambiguos, no se adivinan. Para la foto se admite bolsa, soporte, compartimiento u otra ubicación razonable; portada/primera página y ubicación son recomendación. Contexto incierto es información insuficiente; ausencia clara del manual requiere subsanación. La fotografía continúa analizándose aunque el PDF tenga un hallazgo objetivo propio.
6. II.6: solo se interpretan canastillo/plataforma, acceso y elemento visible de cierre; también barras móviles/abatibles/pivotantes o equivalentes. No se determina funcionamiento, resorte, gravedad, bloqueo o cierre automático. Acceso claro sin cierre visible inequívocamente: subsanación. Acceso/cierre no determinable: información insuficiente. Se incorpora orientación para fotografiar la zona completa. Las comprobaciones funcionales humanas existentes no se muestran como parte del resultado de Altina.

## Conversiones y tolerancias

| Campo     | Unidad canónica | Conversión           | Tolerancia absoluta |
| --------- | --------------- | -------------------- | ------------------- |
| Capacidad | kg              | 1 lb = 0.45359237 kg | 0.1 kg              |
| Altura    | m               | 1 ft = 0.3048 m      | 0.05 m              |

Son tolerancias de comparación documental para redondeos; no habilitan sobrecarga ni modifican límites operativos del fabricante. OpenAI extrae valor/unidad y nunca convierte. 1000 lb y 453.5 kg coinciden; 60 ft y 18.3 m coinciden; 60 ft y 18 m no coinciden. Una unidad desconocida no se presume kg/m en la evidencia. Valores ausentes, ambiguos y contradictorios son distintos.

## Clasificación y trazabilidad

| Condición                                                                                         | Tratamiento                                                              |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Evidencia obligatoria ausente, vacía, corrupta, incompatible o realmente bloqueada por contraseña | Subsanación requerida                                                    |
| Serie distinta o certificado vencido                                                              | Subsanación requerida                                                    |
| Serie coincidente, marca/modelo contradictorio o medición secundaria discordante                  | Prevalidación con observaciones                                          |
| Evidencia válida que no permite determinar responsablemente un dato crítico                       | Información insuficiente                                                 |
| PDF válido sin texto o lectura completa fuera de presupuesto                                      | requiresAI interno; preparación independiente de páginas 1–2 para manual |
| PDF cifrado pero legible                                                                          | ENCRYPTED_BUT_READABLE; intentar preparación compatible                  |
| Error técnico al preparar páginas                                                                 | Fallida, no juicio sobre el contenido                                    |

Causas técnicas de preparación: PASSWORD_REQUIRED, INVALID_PDF_STRUCTURE, PAGE_EXTRACTION_UNSUPPORTED, PDF_LIBRARY_ERROR. Los detalles permanecen en backend/TEA_Altina. El registrante recibe un mensaje de Altina y opciones de continuidad, sin conceptos de arquitectura.

Se conserva TEA_Altina como única persistencia de resultados de Altina. No usa SQLite. La consulta de compatibilidad real leyó el registro de certificados ya existente exclusivamente para reconstruir expedientes acreditados; no es persistencia de Altina. No se crean tablas ni documentos adicionales. Los resultados anteriores con esquemas/prompts v1 se siguen leyendo y no se recalculan. Las nuevas ejecuciones registran altina-pilot-2/evidence-checks-2 y evaluadores v2. Los hechos locales inequívocos conservan prioridad sobre inferencias del proveedor.

## Dependencias y límites

- Node 22 conservado; unpdf 1.9.1 y pdf-lib 1.17.1 conservados.
- Nueva dependencia fijada @napi-rs/canvas 1.1.0, únicamente backend, para renderizar localmente las dos páginas cuando pdf-lib no puede copiarlas. No requiere servicio de pago ni OCR. Es un paquete nativo: el entorno futuro debe instalar sus dependencias opcionales para su plataforma.
- Manual II.2 máximo 50 MB; las demás evidencias conservan sus límites de 10 MB.
- Máximo dos páginas por interpretación del manual; render de respaldo acotado a 1500 × 2200 píxeles por página. Sin fallback que transmita el manual completo.

## Verificaciones

- Suite completa con transporte HTTP inyectado y Google ficticio; sin solicitudes reales de OpenAI.
- Nuevos tests: technical-quantities.test.ts, altina-rules-v2.test.mjs y altina-progress.test.ts; ampliaciones de altina-openai.test.mjs y google-persistence.test.mjs.
- Cobertura: cantidades/unidades históricas y separadas, tolerancias, ausencia/unidad desconocida, roles de fechas, un año calendario, regresión 600S, listas de modelos, rango de serie, manual físico, barras de acceso, cifrado legible con 382 páginas, contraseña/corrupción, preparación sin HTTP, fallo persistido con retry/bypass, fuente intacta y compatibilidad v1.
- Comprobación local sobre el manual REAL guardado: 37 713 222 bytes, 382 páginas, hash original verificado. PASS: páginas 1–2 preparadas en memoria con unpdf-render, ENCRYPTED_BUT_READABLE, 75 116 bytes transmitibles; cero llamadas OpenAI y cero escrituras en Drive/Sheets. No constituye una nueva prevalidación ni determina que el manual corresponda al equipo.
- QA de interfaz aislada: desktop, tablet 768 px y móvil 390 px; 1/3 → 33 %, sin resultado parcial, resultados PDF/foto separados, unidades seleccionables, targets de acciones de 44 px, sin desbordamiento; envío indeterminado y botones deshabilitados. CSS respeta movimiento reducido.

## Elementos conservados y desviaciones

Home, PortalLayout, sidebar, rutas, operadores, catálogo, códigos y vigencia de acreditación no se alteran. MockAltinaProvider y AltinaAgentService no se sustituyen. Workflow, corrección, reintento y revisión humana conservan sus transiciones. No se ejecutó ni se reemitió ningún certificado real.

Único ajuste en PDF: presentación de capacidad/altura con su unidad real, necesario para no rotular libras como kg o pies como metros. No cambia diseño, plantilla, QR, códigos ni vigencia. Se añade canvas únicamente por la limitación comprobada de pdf-lib ante cifrado legible. No hay ampliación funcional fuera de los seis cambios.

## Una nueva prueba real controlada

1. Abrir el portal conectado. Recargar para recibir esta versión.
2. Usar UN expediente nuevo o corregir explícitamente el de prueba; no modificar una presentación histórica ni el certificado ya emitido.
3. Comprobar marca/modelo/serie exactos y las unidades reales. No retirar ceros iniciales para forzar coincidencias.
4. Adjuntar certificado vigente, manual completo (hasta 50 MB), foto del manual ubicado en la PEMP y foto completa del acceso. No sustituir el original por un recorte.
5. Pulsar una sola vez FINALIZAR REGISTRO Y ENVIAR A EVALUACIÓN. Verificar primero ENVIANDO EXPEDIENTE; después Altina y su avance por requisitos, sin resultados parciales.
6. Esperar PREVALIDACIÓN DE ALTINA FINALIZADA o el aviso técnico de fallo. Revisar por separado manual y foto, y comprobar que II.6 no afirme funcionamiento del cierre.
7. No reenviar/reintentar mientras la ejecución siga procesando. Ante un fallo técnico conservar el run ID y diagnosticar la causa; reintentar solo de forma deliberada.
8. Auditar esa única fila de TEA_Altina: proveedor openai/simulated false, presentationId/versión, preparations para el manual, responseId real y usage por evidencia invocada, scope.pages como máximo [1,2], consumo registrado. Los requisitos resueltos localmente pueden no generar responseId ni gasto. Comparar el consumo registrado con el panel del proyecto OpenAI.
9. La prevalidación no acredita: la revisión humana comienza únicamente mediante INICIAR REVISIÓN. Se conservan CORREGIR EXPEDIENTE y CONTINUAR A REVISIÓN HUMANA según resultado, y REINTENTAR ALTINA ante fallo.

## Archivos nuevos

- `docs/altina-cambios-01-06.md`
- `src/features/accreditations/components/altinaProgress.ts`
- `src/features/accreditations/domain/altinaAssessment.ts`
- `src/features/accreditations/domain/certificateRules.ts`
- `src/features/accreditations/domain/technicalQuantities.ts`
- `tests/altina-progress.test.ts`
- `tests/altina-rules-v2.test.mjs`
- `tests/technical-quantities.test.ts`

## Archivos modificados

- `docs/altina-deterministic.md`
- `docs/altina-openai.md`
- `package-lock.json`
- `package.json`
- `server/altina-evidence.mjs`
- `server/altina-manual.mjs`
- `server/altina-openai-schema.mjs`
- `server/altina-openai.mjs`
- `server/altina.mjs`
- `server/certificate-pdf.mjs`
- `src/features/accreditations/components/AltinaPanel.tsx`
- `src/features/accreditations/components/EvidenceUpload.tsx`
- `src/features/accreditations/components/Fields.tsx`
- `src/features/accreditations/components/NumberWithUnit.tsx`
- `src/features/accreditations/components/PilotReviewPanel.tsx`
- `src/features/accreditations/components/RecordDetail.tsx`
- `src/features/accreditations/components/RecordWizard.tsx`
- `src/features/accreditations/components/SubmissionFeedback.tsx`
- `src/features/accreditations/components/WorkflowReview.tsx`
- `src/features/accreditations/components/usePilotActions.ts`
- `src/features/accreditations/domain/altina.ts`
- `src/features/accreditations/domain/altinaEvaluators.ts`
- `src/features/accreditations/domain/deterministicEvidence.ts`
- `src/features/accreditations/domain/rules.ts`
- `src/features/accreditations/services/documents.ts`
- `src/features/accreditations/styles.css`
- `tests/altina-manual.test.mjs`
- `tests/altina-openai.test.mjs`
- `tests/altina.test.ts`
- `tests/fixtures/openai.mjs`
- `tests/google-persistence.test.mjs`
- `tests/ui/session.fixture.ts`

## Resultado final de validación

232 tests PASS, 0 FAIL, sin omisiones. `npm run lint`, `npm run format:check` y `npm run build`: PASS con Node 22.23.4. Se verificaron las rutas locales del portal y se reinició el backend con la versión nueva sin trabajos de Altina pendientes.
