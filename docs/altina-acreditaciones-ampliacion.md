# PORTAL TEA — Ampliación de Acreditaciones PEMP y Altina

Entrega del 7 de noviembre de 2026. No se han ejecutado prevalidaciones reales ni llamadas reales a OpenAI durante esta implementación.

## Qué ya existía y se conservó

Los Cambios 1–6 estaban implementados: envío indeterminado, progreso por evaluadores, preparación independiente de páginas 1–2 del manual, compatibilidad de PDF cifrado legible, unidades separadas y tolerancias, serie principal y vigencia II.1, resultados separados para manual y fotografía, alcance exclusivamente visual del acceso. No se reconstruyeron. Se extendió el registro de evaluadores y la presentación para los nuevos requisitos, operadores y decisiones humanas sobre alternativas.

Se conservan AltinaAgentService, MockAltinaProvider, OpenAIAltinaProvider, el escritor Google existente, Drive, TEA_Altina, estados y transiciones del workflow. Altina sigue siendo PREVALIDACIÓN: no acredita ni adopta decisiones finales.

## Catálogos e historia

- PEMP-EQUIPO-v1 y PEMP-OPERADOR-v1 conservan exactamente su definición histórica y se siguen validando/cargando.
- Los NUEVOS expedientes utilizan PEMP-EQUIPO-v2 y PEMP-OPERADOR-v2. No se hace migración ni reescritura automática de expedientes guardados. Para probar todas las funciones nuevas debe crearse un expediente nuevo.
- Las presentaciones anteriores, sus archivos, resultados y certificados no se recalculan ni se cambian de catálogo al leerlos.
- Los IDs se mantienen: II-06A se presenta como II.7; II-07 como II.8; II-08 como II.9. DIF-01 se presenta como IV.16 Registro de Difusión. No se recreó el antiguo requisito eliminado con ID IV-16.
- El mapping se utiliza en formulario, resultados, consulta del revisor, selección de requisitos para observaciones y documentos adjuntos. La plantilla del certificado no enumera esos requisitos y queda intacta.

## Registro final de evaluación

| Requisito visible        | ID interno     | Análisis                                                                                                           |
| ------------------------ | -------------- | ------------------------------------------------------------------------------------------------------------------ |
| II.1 Certificado         | PEMP-EQ-II-01  | Preexistente: identidad/fechas/unidades; interpretación solo si hace falta                                         |
| II.2 Manual y foto       | PEMP-EQ-II-02  | Preexistente: PDF máximo páginas 1–2 para IA; foto independiente                                                   |
| II.3 Programa            | PEMP-EQ-II-03  | Archivo/integridad + actividades, programación y aplicabilidad a PEMP/familia/flota                                |
| II.4 Registros           | PEMP-EQ-II-04  | Archivo/integridad + tipo/fechas y datos de identidad expresos; backend compara fechas y periodicidad inequívoca   |
| II.5 Modificaciones      | PEMP-EQ-II-05  | Cumple: autorización expresa documental. No aplica justificado: determinístico, sin archivo ni IA                  |
| II.6 Acceso              | PEMP-EQ-II-06  | Preexistente, solo elementos visibles                                                                              |
| II.7 Conector            | PEMP-EQ-II-06A | Foto del punto y asociación física con plataforma; sin mediciones/resistencia                                      |
| III.9 Rescate            | PEMP-EQ-III-09 | Plan PEMP, aprobación por evidencia equivalente, varios escenarios y modalidades aplicables                        |
| III.15 Plan en equipo    | PEMP-EQ-III-15 | Foto de documento físico y contexto del equipo; sin lectura técnica de todo el plan                                |
| IV.15 Sistema personal   | PEMP-EQ-IV-15  | Recomendación determinística y declaración; IA solo reconoce componentes de fotos; alternativa pendiente de humano |
| IV.16 Difusión           | PEMP-EQ-DIF-01 | Registro, temática PEMP y plan/rescate, participantes y evidencia de asistencia                                    |
| Competencia del operador | PEMP-OP-01     | En ruta independiente: documento/nombre/alcance; comparación backend sin exigir marca/modelo exactos               |

Equipo v2 tiene 11 evaluadores activos; operador v2 tiene uno. Equipo v1 conserva los tres anteriores, evitando reinterpretar su catálogo. El progreso usa el registro filtrado por tipo/catálogo, nunca un número fijo.

II.8, II.9, III.10, III.11, III.12, III.13 y III.14 son declarativos: NO tienen evaluador y NO llaman a OpenAI. III.13 se analiza documentalmente solo dentro de III.9. No cumple y ausencia/archivo objetivamente inválido pueden resolverse sin proveedor; No aplica en II.5 con justificación tampoco invoca IA.

## Reglas documentales nuevas

- II.3 no exige serie individual ni compara automáticamente marca/modelo; acepta familia/flota. No comprueba ejecución ni frecuencias frente al fabricante.
- II.4 extrae fecha reciente/primera y backend verifica futuro/cronología. Marca/modelo/serie solo se comparan cuando son expresos. La periodicidad solo se compara si II.3 identifica inequívocamente un único intervalo de días o meses aplicable globalmente. Múltiples frecuencias por actividad u horas sin información suficiente no se convierten arbitrariamente a días. No se exige firma/responsable.
- II.5 no intenta descubrir físicamente modificaciones. Reconoce únicamente aprobación/autorización/certificación documental expresa; No aplica requiere justificación.
- III.9 no exige cargo del aprobador ni simultáneamente autorescate, asistido y brigadistas. Rescate genérico sin modalidad identificable es Información insuficiente; ausencia inequívoca de modalidades requiere subsanación.
- III.15 acepta bolsa, soporte, compartimiento o equivalente. Portada y ubicación son recomendaciones de captura, no requisitos rígidos.
- IV.16 admite denominaciones equivalentes PEMP/MEWP/manlift/plataformas elevadoras, firma o asistencia digital; no evalúa fecha, perfiles, aprendizaje o certificaciones personales.

## Anexo B: fuente y configuración

Se leyó y verificó visualmente SGSST-I-037 versión 01, páginas 11–12, desde el PDF local suministrado/referenciado. SHA-256: 08e317bd2a9d4a3f6908032fd4b7c5cccbaad69804b16d4de6dbee0f8b55d5ee.

Fuente local: /Users/cesargalvez/Downloads/SGSST-I-037_PlataformasElevadorasMovilesDePersonasPEMP.pdf. Las cuatro copias locales encontradas tenían el mismo hash. No se incorpora su branding al portal ni se copia como recurso de interfaz.

La página 12 indica que Grupo/Tipo/Anclaje no bastan: también importan distancia libre, movilidad, bordes e instrucciones del fabricante. El usuario confirmó añadir dentro de Cumple una selección de configuración aplicable, conservando las tres respuestas del requisito. La recomendación no es aprobación automática ni demuestra distancia libre.

También confirmó expresamente incluir arnés y su fotografía en Grupo B/Tipo 2, pese a la omisión del arnés en esa fila de la tabla. Esta inclusión es una aclaración del propietario, no una cita literal de esa fila.

H = arnés; R = eslinga de restricción corta/regulable. Cada componente genera una fotografía independiente.

| Grupo | Tipo | Anclaje  | Restricción                                  | Configuración combinada y condiciones                                        |
| ----- | ---- | -------- | -------------------------------------------- | ---------------------------------------------------------------------------- |
| A     | 1    | Superior | H + R si contiene al trabajador              | H + R + SRL-P Clase 1; distancia libre suficiente                            |
| A     | 1    | Inferior | H + R si contiene al trabajador              | H + R + SRL-P Clase 2; distancia libre suficiente                            |
| A     | 2    | Superior | H + R preferente                             | H + R + Clase 1; caída controlada y distancia libre                          |
| A     | 2    | Inferior | H + R preferente                             | H + R + Clase 2; caída controlada y distancia libre                          |
| A     | 3    | Superior | H + R cuando se requiera protección personal | H + R + Clase 1; permiso del fabricante y distancia libre                    |
| A     | 3    | Inferior | H + R cuando se requiera protección personal | H + R + Clase 2; distancia libre suficiente                                  |
| B     | 1    | Superior | H + R como mínimo                            | H + R + Clase 1 si lo requiere riesgo de eyección                            |
| B     | 1    | Inferior | H + R como mínimo                            | H + R + Clase 2 si lo requiere riesgo de eyección                            |
| B     | 2    | Superior | H + R según configuración aplicable          | H + R + Clase 1 sin borde; opción Clase 2 con borde expuesto                 |
| B     | 2    | Inferior | H + R según configuración aplicable          | H + R + Clase 2 cuando hay eyección/movilidad                                |
| B     | 3    | Superior | H + R durante operación/desplazamiento       | H + R + Clase 1 como combinación preferente, compatible con fabricante/tarea |
| B     | 3    | Inferior | H + R durante operación/desplazamiento       | H + R + Clase 2 como combinación preferente, según tarea                     |

El caso B/2 con anclaje superior ofrece una configuración específica con borde expuesto y Clase 2. El motor no usa IA y sus reglas están centralizadas en domain/annexB.ts.

## IV.15 y evidencias

- Cumple: selección aplicable dentro de las recomendaciones condicionadas; dos fotos para restricción, tres para combinación. Debe aceptarse la declaración completa solicitada.
- No cumple: no pide declaración ni archivos adicionales; bloquea acreditación en frontend y backend.
- Solución alternativa o excepción técnica: descripción, justificación, declaración y fotografías; puede añadir hasta cinco fotos independientes. Altina nunca la acepta técnicamente. El resultado conserva humanDecisionRequired y deja disponible la acción de continuar a revisión humana. La aceptación/rechazo ocurre solo con decisión del revisor autorizado.
- Si cambia Grupo/Tipo/Anclaje, se invalida la selección y aceptación de IV.15; los componentes que dejaron de corresponder se archivan lógicamente. Se revalida la asociación del slot después de cargas asíncronas para rechazar cargas obsoletas.
- No se infiere Clase 1/2 por apariencia. Si hace falta etiqueta y no se identifica, el resultado es Información insuficiente.

Slots nuevos: anchor-photo; harness; restraint; srl-class-1; srl-class-2; alternative-photo y alternative-photo-2 a -5. Se reutilizan rescue, plan-photo, program, records, modification, dissemination y competence. Todos pasan por la infraestructura existente de archivos, Drive, MIME/tamaño, SHA-256, requisito/slot, versiones y snapshots. No hay sistema de archivos paralelo ni duplicación de certificados del operador dentro del expediente de equipo.

## Ruta de operadores

No se trasladó su certificado al equipo. Se usa el mismo AltinaAgentService, ejecución, proveedor, persistencia y revisión humana. Puede seleccionar un equipo registrado; el backend resuelve ese ID contra sus registros y guarda en TEA_Altina el contexto de comparación con ID/versión/grupo/tipo/clase de equipo. Si no selecciona, compara con el alcance declarado. Un ID seleccionado no disponible queda insuficiente, sin simular una comparación.

Nombre inequívocamente distinto o alcance inequívocamente incompatible producen observaciones internas (presentadas como subsanación requerida), nunca una aprobación ni una clasificación insuficiente que esconda la contradicción. Nombre/alcance ambiguos quedan insuficientes. El comparador conserva Ñ; un nombre parcialmente identificable no se convierte en coincidencia ni se declara automáticamente como otra persona. Marca/modelo no se exigen como igualdad rígida para este evaluador. No comprueba entidad emisora, firma/sello, SHI, fechas/vigencia ni evaluación práctica. Los campos opcionales de datos existentes no se eliminan. La habilitación operativa posterior mantiene sus controles independientes y no se confunde con esta prevalidación.

## Persistencia, seguridad, costo y compatibilidad

- TEA_Altina sigue siendo la única persistencia de resultados/trazas de Altina. NO usa SQLite. El registro local de certificados preexistente queda intacto y separado.
- El máximo anterior de cuatro interpretaciones almacenadas se amplió a 30 para soportar los nuevos slots, manteniendo rechazo de duplicados e integridad de estructura.
- Cuando una traza supera el presupuesto de una celda de Sheets, se fragmenta en filas técnicas de TEA_Altina de hasta 40 000 caracteres, con ID de fragmento. Se reconstruye como UNA ejecución lógica; actualizaciones idempotentes, fragmentos faltantes/repetidos rechazados y escritura por el escritor existente. No son múltiples ejecuciones ni copias de los resultados. No editar manualmente esas filas.
- API key exclusivamente backend; sin cambios en clave/modelo/permisos. Interpretaciones estructuradas validadas y hechos con confianza suficiente; comparaciones, cronología, periodicidad, conversiones y recomendaciones siempre backend.
- Se conservan las tolerancias de 0.1 kg y 0.05 m, Node 22, unpdf 1.9.1, manual 50 MB, otras evidencias 10 MB, máximo páginas 1–2 del manual para IA, sin copia recortada permanente.
- Sin dependencias nuevas en esta entrega.
- La configuración combinada estándar puede generar hasta 14 interpretaciones; algunas se evitan por short-circuit. Las alternativas pueden requerir otra cantidad según sus fotos. No hay llamadas declarativas ni reintentos automáticos.
- Se ajusta únicamente ALTINA_TIMEOUT_MS de 180000 a 600000 en la configuración local para el recorrido ampliado. No se cambian las demás variables ni se incrementa el número de solicitudes. El usuario ve progreso real por requisito.

## Resultado visible

Solo Requisito / Resultado / Hallazgo / Acción, con Conforme, Información insuficiente y Subsanación requerida. Se conservan los valores internos del workflow para no romper compatibilidad: las observaciones internas se presentan como subsanación requerida. La alternativa muestra Pendiente de decisión humana hasta la decisión del revisor. Los fallos técnicos conservan sus acciones de reintento/continuidad y no se presentan como juicios sobre el contenido. No se muestran modelos de IA, proveedores, tokens, hashes, prompts ni requiresAI al registrante.

## Verificación y pruebas

Nuevas pruebas en tests/altina-expanded.test.mjs y ampliaciones de tests/google-persistence.test.mjs. Cubren todas las lógicas solicitadas: 24 variantes de matriz/configuración, borde expuesto B/2, fuentes históricas inmutables, IDs y numeración, componentes y declaración, alternativas, No cumple, cargas obsoletas, programas/registros/fechas/periodicidad/identidad, modificaciones No aplica, anclajes, rescate, plan físico, difusión, nombres/alcances de operador, proveedores estructurados por slot, preservación de workflow, persistencia y fragmentación con Unicode.

Se adaptaron fixtures de tests anteriores a declaraciones/componentes del catálogo nuevo y se mantienen fixtures explícitos v1 para comprobar compatibilidad real, en lugar de transformar silenciosamente la historia. Las pruebas usan transporte HTTP inyectado y Google ficticio; no consumen OpenAI real.

QA visual aislado: desktop, tablet 768 px y móvil 390 px; sin desbordamiento; tres respuestas IV.15; fotos dinámicas; alternativa con fotos adicionales; declaración obligatoria; No cumple sin checkbox/fotos; operador en su wizard separado; enlace de salto y controles con área táctil existente de 44 px. El caso adicional de borde expuesto tiene prueba determinística específica.

## Alcance conservado y ajustes necesarios

No se rediseñan Home, sidebar, PortalLayout, navegación, marca ni certificado. Códigos, QR, vigencia de acreditación y registro transaccional de certificados se conservan. No se publican servidores ni se modifican credenciales o permisos. No se han creado expedientes de prueba en Google.

Ajustes adicionales estrictamente necesarios para el alcance: catálogo v2 con validación v1, máximo de trazas y fragmentación dentro de TEA_Altina, contexto verificado del equipo objetivo del operador y límite temporal local ampliado. Selección de configuración y arnés en B/2 fueron confirmados por el usuario. Los originales no se reescriben y la nueva lógica completa se prueba creando un registro nuevo.

## Una prueba real controlada

1. Recargar http://localhost:3000/. No usar un expediente histórico para comprobar los slots nuevos: crear UN nuevo expediente de equipo.
2. Registrar datos reales y unidades correctas. Elegir Grupo/Tipo y ubicación de anclaje. Adjuntar evidencias reales de cada requisito; el modo de pruebas conserva adjuntos opcionales para registro, pero Altina identifica ausencias y la acreditación operativa exige los archivos correspondientes.
3. En IV.15 revisar recomendación y condiciones, seleccionar configuración realmente aplicable, adjuntar cada componente y aceptar la declaración. Si es B/2 superior con borde, utilizar su opción Clase 2. No declarar Cumple para forzar un resultado favorable.
4. Para probar una alternativa, describir y justificarla, adjuntar sus fotos y aceptar la declaración; esperar remisión a decisión humana, sin aprobación de Altina.
5. Pulsar FINALIZAR REGISTRO Y ENVIAR A EVALUACIÓN UNA sola vez. Esperar progreso de los evaluadores activos. El servidor dispone de hasta 10 minutos; no reenviar mientras siga analizando.
6. Revisar el resultado final y cada hallazgo. Altina no debe evaluar II.8/II.9 ni declaraciones de emergencias, ni duplicar III.13. Ante fallo técnico conservar la ejecución y diagnosticar antes de decidir un reintento.
7. Auditar esa única ejecución lógica de TEA_Altina: proveedor real, presentationId/versión, resultados, responseId/consumo de evidencias invocadas, contexto y scope de manual máximo páginas 1–2. Si tiene fragmentos, no confundirlos con ejecuciones distintas ni editarlos manualmente. Comparar consumo con el panel del proyecto OpenAI.
8. Usar CORREGIR EXPEDIENTE o CONTINUAR A REVISIÓN HUMANA según corresponda. INICIAR REVISIÓN sigue siendo explícito y la decisión final es humana.
9. La prueba de operador es separada: cuando termine la primera prueba de equipo, crear su expediente en la ruta de operadores, seleccionar el equipo previsto y presentar su certificado. No reutilizar ni duplicar el certificado dentro del registro del equipo.

## Archivos nuevos

- `docs/altina-acreditaciones-ampliacion.md`
- `src/features/accreditations/components/PersonalSystemFields.tsx`
- `src/features/accreditations/domain/annexB.ts`
- `src/features/accreditations/domain/extendedAltina.ts`
- `tests/altina-expanded.test.mjs`

## Archivos modificados

- `docs/altina-openai.md`
- `docs/altina.md`
- `docs/architecture.md`
- `server/altina-openai-schema.mjs`
- `server/altina-openai.mjs`
- `server/altina.mjs`
- `server/repository.mjs`
- `server/schema.mjs`
- `src/features/accreditations/components/AltinaPanel.tsx`
- `src/features/accreditations/components/EvidenceUpload.tsx`
- `src/features/accreditations/components/Fields.tsx`
- `src/features/accreditations/components/PilotReviewPanel.tsx`
- `src/features/accreditations/components/RecordDetail.tsx`
- `src/features/accreditations/components/RequirementAccordion.tsx`
- `src/features/accreditations/components/RequirementBlock.tsx`
- `src/features/accreditations/components/WorkflowReview.tsx`
- `src/features/accreditations/components/useAltina.ts`
- `src/features/accreditations/domain/altina.ts`
- `src/features/accreditations/domain/altinaEvaluators.ts`
- `src/features/accreditations/domain/models.ts`
- `src/features/accreditations/domain/requirements.ts`
- `src/features/accreditations/domain/rules.ts`
- `src/features/accreditations/services/application.ts`
- `tests/accreditations.test.ts`
- `tests/architecture.test.ts`
- `tests/fixtures/equipment.ts`
- `tests/google-persistence.test.mjs`
- `tests/ui/pilot.tsx`
- `tests/ui/session.fixture.ts`
- `.env.server.local`: únicamente ALTINA_TIMEOUT_MS; no se documentan secretos.

## Validación final

309 tests PASS, 0 FAIL y sin omisiones. Lint, format:check y build: PASS con Node 22.23.4. Prueba visual aislada desktop/tablet/móvil completada. Lectura de compatibilidad real: dos ejecuciones históricas cargadas correctamente y cero trabajos pendientes; sin ejecutar Altina ni OpenAI.
