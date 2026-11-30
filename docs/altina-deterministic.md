# Capa determinística de Altina

> Actualización vigente: [CAMBIOS 01–06](altina-cambios-01-06.md). Incluye progreso, preparación independiente de páginas 1–2, unidades, serie principal, vigencia desde inspección y resultados separados. Las reglas anteriores que se contradigan con esa actualización quedan sustituidas.

Implementada antes del proveedor y sin conectar OpenAI. No incorpora OCR, visión propia, búsquedas semánticas, otra base de datos, servicios externos ni otro ejecutor.

## Orden de ejecución

1. Recuperar las evidencias activas del snapshot presentado con el lector autorizado existente.
2. Validar asociación, versión, existencia, contenido, formato, tamaño, integridad y límites locales.
3. Calcular SHA-256 y detectar reutilización exacta entre slots/requisitos del mismo expediente.
4. Extraer texto accesible del PDF sin OCR; buscar campos con etiquetas explícitas.
5. Aplicar comparaciones exactas y fechas inequívocas mediante programación.
6. Si existe un defecto objetivo, terminar ese requisito sin llamar al proveedor.
7. Si queda interpretación pendiente, conservar `requiresAI: true` y utilizar el proveedor configurado. Actualmente sigue siendo Mock y su interpretación se identifica como simulada.
8. Conservar las reglas posteriores al proveedor y las decisiones humanas existentes.

## Controles y alcance de lo comprobado

- **Asociación:** expediente, requisito, slot, ID, versión y metadatos coinciden con la evidencia activa del snapshot. Una evidencia ajena o de otra versión no se lee.
- **Lectura remota:** conserva comprobaciones de carpeta/propiedad de Drive y SHA-256 almacenado al cargar. Un 404 identificable es archivo inexistente; errores de red, cuota y autenticación siguen siendo fallas técnicas, sin inventar ausencia.
- **Archivo:** firma del contenido frente a MIME y extensión, tamaño declarado frente a bytes reales, vacío y máximo de 10 MB; excepción exclusiva del manual PDF II.2: 50 MB.
- **PDF:** apertura y lectura de la estructura y texto de las páginas, detección de protección/contraseña, cantidad de páginas y capa textual. No se renderizan todas las imágenes internas ni se afirma autenticidad del documento. `validationScope: pdf_structure_and_text` identifica este alcance.
- **PNG:** estructura de chunks, terminador, CRC, descompresión limitada y decodificación de píxeles. **JPEG:** decodificación no tolerante, dimensiones y controles de memoria. Se informa `validationScope: image_decode`. Esto no identifica personas, manuales, puertas ni condiciones operativas.
- **Límites locales:** 200 páginas PDF, 200 000 caracteres extraídos, 24 megapíxeles, ancho/alto PNG de hasta 20 000 píxeles y límites de descompresión/memoria. Exceder el presupuesto produce Información insuficiente con un código de límite; no se etiqueta como archivo corrupto ni se analiza una parte presentándola como completa.
- **Duplicidad:** `DUPLICATE_EVIDENCE` incluye referencias a las otras evidencias con el mismo hash, únicamente en el snapshot del expediente actual. Es informativo y no genera por sí solo rechazo o subsanación. No hay índice global ni copia de archivos.

## Requisitos piloto

| Requisito            | Controles determinísticos                                                                                                                                                                        | Interpretación pendiente                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| II.1 Certificado     | Validación del archivo; texto accesible; marca/modelo/serie con etiquetas explícitas; fechas con rol y formato inequívocos; coincidencias exactas; excepciones de datos generales ya existentes. | Tipo documental definitivo, autenticidad, texto escaneado o ambiguo y criterio técnico del fabricante.               |
| II.2 Manual PDF      | PDF legible por el lector, páginas, capa de texto, marca/modelo, títulos e indicadores literales, denominación etiquetada y comparación exacta.                                                  | Si constituye realmente el manual correcto y su alcance.                                                             |
| II.2 Foto del manual | Formato, integridad, dimensiones, hash, duplicidad y asociación.                                                                                                                                 | Presencia física del manual en la PEMP.                                                                              |
| II.6 Foto del acceso | Formato, integridad, dimensiones, hash, duplicidad y asociación correcta.                                                                                                                        | Identificación visual de canastillo, acceso y puerta. Funcionamiento del cierre: siempre comprobación humana/física. |

### Extracción conservadora

- Se extraen campos a partir de etiquetas explícitas como `Marca:`, `Modelo:` o `Número de serie:`. Encontrar el valor esperado suelto en otro lugar no establece coincidencia.
- La serie permanece como texto. Conserva ceros iniciales, guiones, barras y caracteres significativos; no se convierte a número ni se confunden O y 0. Solo se normalizan representación Unicode, espacios y mayúsculas.
- Valores distintos para un mismo campo o listas/anotaciones de serie se marcan ambiguos, no se selecciona el que coincide con el expediente.
- Fechas: ISO `AAAA-MM-DD`, mes escrito en español o formato numérico inequívoco. `03/04/2026` se reserva para interpretación. Una fecha no etiquetada no se asigna automáticamente a emisión o vencimiento.
- Palabras como certificado, operatividad o manual, y los posibles títulos, son indicadores textuales. No establecen tipo documental, cumplimiento ni conformidad.
- No se guarda el texto completo del PDF: se conservan únicamente candidatos acotados y hechos relevantes para la trazabilidad.

## Resultados y persistencia

Los campos nuevos son opcionales y se guardan una sola vez dentro del payload de `TEA_Altina`:

- `deterministicVersion` identifica la lógica aplicada.
- `deterministicChecks` contiene resultados por evidencia, señales, dimensiones/páginas, hash, comparaciones, candidatos y necesidad de interpretación.
- `results[].requiresAI` distingue una resolución objetiva de la interpretación todavía simulada.

Los registros históricos sin estos campos continúan cargándose sin migración y no se reevalúan si ya finalizaron. No se escribe en otra base de datos ni se duplican documentos/fotografías/resultados. Los IDs de evidencia enlazan las comprobaciones con los archivos y el snapshot existentes.

La capa determinística no acredita equipos. Para II.1 y II.6, sin una falla objetiva devuelve interpretación pendiente. Exclusivamente para el PDF del manual II.2, un título explícito y marca/modelo únicos con comparación exacta MATCH/MATCH permiten resolver esa correspondencia sin IA; su fotografía continúa siendo independiente. Ambigüedad, múltiples modelos o tipo desconocido requieren interpretación limitada a páginas 1–2, sin analizar luego más páginas automáticamente. El resultado global sigue pasando por los evaluadores existentes y las decisiones humanas. Alcance y trazabilidad: [manual II.2](altina-openai.md#ajuste-exclusivo-del-manual-ii2).

## Short-circuit

Sin llamar al proveedor del requisito:

- Archivo inexistente o evidencia obligatoria ausente → Subsanación requerida.
- Vacío, formato inconsistente, estructura corrupta, serie/marca/modelo inequívocamente diferentes o fechas incompatibles → Subsanación requerida.
- PDF inaccesible por protección que exige desbloqueo o reemplazo → Subsanación requerida.
- Evidencia válida cuya información no permite determinar responsablemente una condición, o límite de análisis excedido → Información insuficiente.
- PDF válido sin capa de texto → `requiresAI: true`, sin clasificarlo automáticamente como Información insuficiente ni crear una etapa visible.

La falta de capa textual y la duplicidad no bloquean automáticamente una interpretación posterior. Un archivo válido o una coincidencia de serie tampoco certifican por sí mismos el requisito.

## Dependencias

Se comprobó el inventario previo: `jspdf` genera PDF, pero no es un lector general; `html2canvas` no valida imágenes en el backend.

- **unpdf 1.9.1 (fijada exactamente):** cubre apertura de PDF, lectura de texto accesible, `numPages`, `getPermissions`, detección de contraseña y liberación mediante `loadingTask.destroy`. Requiere Node >=22; las 127 pruebas, lint, formato y build se verificaron con Node 22.23.4 en un entorno temporal aislado, sin cambiar Node global. No se necesita unpdf 2.1.0 ni exigir Node 24 para este alcance. No se usa renderizado, OCR ni canvas nativo.
- **jpeg-js 0.4.4:** nueva dependencia JavaScript para verificar decodificación JPEG; comprobar únicamente el encabezado no detecta truncamiento o corrupción del cuerpo.
- **fast-png 6.4.0:** ya estaba instalada como dependencia transitiva de jsPDF. Se declara directamente porque ahora la utiliza el backend para decodificación y CRC; no se instala una segunda implementación PNG.

Fuentes: [unpdf](https://github.com/unjs/unpdf), [jpeg-js](https://github.com/jpeg-js/jpeg-js), [fast-png](https://github.com/image-js/fast-png).

## Pruebas

`tests/deterministic-evidence.test.mjs` valida lectura independiente del proveedor, PDF textual/escaneado/corrupto/protegido, páginas, fotografías, CRC, MIME/extensión/tamaño, asociación, serie textual, fechas y duplicidad.

`tests/google-persistence.test.mjs` comprueba el short-circuit con un espía del proveedor, persistencia exclusiva en TEA_Altina, compatibilidad histórica y continuidad de los seis escenarios Mock y sus acciones. Las fixtures ahora contienen archivos PDF/JPEG completos en lugar de encabezados falsos.

Comandos de verificación: `npm run test`, `npm run lint`, `npm run format:check`, `npm run build`. No se utilizan credenciales ni documentos operativos del propietario en estas pruebas.

## Archivos nuevos

- `docs/altina-deterministic.md`
- `server/altina-evidence.mjs`
- `src/features/accreditations/domain/deterministicEvidence.ts`
- `tests/deterministic-evidence.test.mjs`
- `tests/fixtures/evidence.mjs`

## Archivos modificados

- `docs/altina.md`
- `package-lock.json`
- `package.json`
- `server/altina.mjs`
- `server/google.mjs`
- `server/repository.mjs`
- `src/features/accreditations/components/AltinaPanel.tsx`
- `src/features/accreditations/domain/altina.ts`
- `src/features/accreditations/domain/altinaEvaluators.ts`
- `tests/google-persistence.test.mjs`

## Resultado de entrega

Suite ampliada: 127 tests aprobados, sin fallos. Lint, formato y build correctos. Se comprobó la interfaz conservada en escritorio y móvil de 390 px, sin desbordamiento horizontal. El backend local fue reiniciado con la capa instalada. Las pruebas usan archivos válidos y corruptos generados como fixtures y adaptadores de Sheets/Drive simulados; no se analizan ni acreditan expedientes operativos reales para esta verificación.

OpenAI NO está conectado. El Mock sigue activo como proveedor de simulación, y los controles determinísticos no sustituyen la interpretación documental/visual ni la decisión humana.

## Experiencia de usuario

La separación entre controles programados, interpretación y reglas finales es exclusivamente interna. El registrante ve una única prevalidación: ALTINA · Agente de Prevalidación TEA. Todos los hallazgos se presentan como resultados de Altina, con lenguaje funcional y sin mencionar motores, capas, validación local, fases IA, deterministic checks ni requiresAI. El progreso visible es por requisitos. Los metadatos técnicos permanecen en la trazabilidad interna; no crean pasos nuevos. La indicación de simulación se conserva mientras el proveedor sea Mock.

## Precisión de clasificación

Subsanación requerida identifica una deficiencia objetiva corregible por el registrante: ausencia de evidencia obligatoria, archivo inexistente/vacío/corrupto, formato inconsistente, protección que impide analizar el documento, identificadores inequívocamente distintos o vencimiento claro. Información insuficiente se reserva para evidencia válida sin una conclusión responsable. La falta de texto en un PDF válido solo indica interpretación pendiente internamente y conserva `requiresAI: true`. No se modifica el workflow, los estados, el contrato, el Mock, las pestañas ni la interfaz.
