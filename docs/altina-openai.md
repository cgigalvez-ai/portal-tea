# OpenAI + Altina: implementación y primera prueba controlada

> Ampliación vigente: [catálogos y evaluadores PEMP v2](altina-acreditaciones-ampliacion.md). Se conservan los catálogos y ejecuciones históricos; los detalles anteriores describen su alcance original.

> Actualización vigente: [CAMBIOS 01–06](altina-cambios-01-06.md). Incluye progreso, preparación independiente de páginas 1–2, unidades, serie principal, vigencia desde inspección y resultados separados. Las reglas anteriores que se contradigan con esa actualización quedan sustituidas.

## Alcance

OpenAI interpreta evidencias dentro de Altina; no inicia otra etapa, no aprueba ni acredita. Se conservan AltinaAgentService, evaluadores, corrección, reintento, continuidad a revisión humana y almacenamiento en TEA_Altina. No cambian Home, navegación, PortalLayout, operadores, catálogo, PDF de acreditación, códigos ni vigencia. Node 22 y unpdf 1.9.1 permanecen. El recorte temporal del manual utiliza pdf-lib 1.17.1 únicamente en backend.

El backend selecciona Mock (predeterminado) u OpenAI. Un envío tiene inicialmente hasta cuatro llamadas independientes: certificado II.1, manual PDF II.2, foto del manual II.2 y foto del acceso II.6. Si se utiliza la excepción de equipo nuevo ya existente, el certificado de fábrica ocupa el lugar del certificado de operatividad, sin crear otro flujo. Los defectos objetivos se resuelven antes de consumir API. Un PDF válido sin texto se transmite como PDF para interpretación visual, sin OCR externo.

Cada llamada usa Responses API, `store:false`, esquema JSON estricto, sin herramientas, conversaciones, File Search ni archivos subidos a Files API. Las evidencias autorizadas de Drive se envían temporalmente como base64; para el manual se envía exclusivamente una representación nueva de las páginas iniciales 1–2, nunca el PDF original completo. No se envían los valores esperados del expediente, ni su ficha completa, ni nombres originales de archivos como instrucciones. La API key solo viaja en Authorization desde el backend a OpenAI.

## Ajuste exclusivo del manual II.2

- Solo el PDF del slot `PEMP-EQ-II-02/manual` admite hasta 50 MiB (50 × 1024 × 1024 bytes, mostrado como 50 MB). Su fotografía y todos los otros documentos conservan 10 MB. La misma política se comprueba en UI, aplicación, almacenamiento temporal, esquema del servidor, carga, descarga y lectura de Altina.
- La lectura textual local mantiene sus límites de 200 páginas y 200 000 caracteres. Un título explícito de manual del fabricante/operación/operador/servicio, con marca y modelo únicos e inequívocos bajo etiquetas explícitas y comparación exacta MATCH/MATCH, resuelve el manual sin OpenAI. No se afirma autenticidad ni se acredita el equipo. Un MISMATCH inequívoco produce subsanación sin llamada; una lista/rango ambiguo no se trata como modelo inequívocamente distinto.
- Tipo desconocido, marca/modelo ausentes o ambiguos, múltiples modelos o PDF sin texto mantienen `requiresAI:true`. Si el manual excede el límite de lectura textual local, no se presenta una lectura parcial como definitiva: puede utilizarse el mismo alcance visual de páginas 1–2. Los límites y comportamiento de II.1 no cambian.
- Cuando requiere IA se crea un PDF nuevo en memoria copiando solo las páginas 1–2 (solo la 1 si el documento tiene una página), sin enlaces/anotaciones que arrastren páginas posteriores, sin catálogo ni adjuntos documentales. No se escribe otro archivo en Drive, disco ni Sheets. Se libera la representación al terminar la operación. Nunca se usa el original completo como fallback. Si no puede prepararse, se mantiene información insuficiente para revisión humana.
- No se amplía el análisis después de la respuesta. Datos desconocidos tras las dos páginas producen Información insuficiente; no se buscan ni envían más páginas automáticamente. El transporte rechaza referencias de la respuesta a páginas fuera del recorte.
- La fotografía se interpreta de manera independiente: los controles locales solo verifican archivo, integridad, dimensiones y hash; la presencia física del manual se determina mediante interpretación visual.
- `deterministicChecks[].manualResolution` registra la resolución textual o la necesidad de interpretación. Si se llamó a OpenAI, `interpretations[].scope` registra las páginas efectivamente transmitidas, cantidad original de páginas, tamaño y SHA-256 de la representación. El hash principal de esa entrada sigue identificando el manual original íntegro.
- Para el registrante todo sigue siendo **Altina está analizando el expediente**. No se agregan etapas ni botones.

Los documentos se tratan como contenido no confiable. El prompt ordena ignorar instrucciones documentales y el esquema rechaza claves de decisiones. Estos controles reducen el riesgo de prompt injection, pero no garantizan la veracidad del contenido o de una extracción. La revisión humana sigue siendo obligatoria para acreditar. `store:false` tampoco equivale a retención cero por parte del proveedor: ver [controles de datos oficiales](https://developers.openai.com/api/docs/guides/your-data).

## Hechos estructurados y reglas

Se construye un esquema por slot, con todas las claves requeridas y `additionalProperties:false` en cada objeto. Cada hecho contiene `value`, `status`, `confidence` y `page`. Los estados son identified, not_identified y ambiguous; un valor no identificado/ambiguo es null. Las series son texto. Las fechas solo se aceptan como identificadas cuando son inequívocas; el backend comprueba el formato y calendario. El manual puede identificar varios modelos y el backend compara por pertenencia exacta, sin similitud.

Solo hechos identificados con confianza high alimentan comparaciones. Medium/low no se convierten en certezas. La confianza es una indicación del modelo, no una probabilidad calibrada. No identificar fechas necesarias del certificado deja información insuficiente. Los hechos ya resueltos por los controles existentes conservan prioridad. Las explicaciones se muestran como explicación y no determinan resultados. Los códigos estructurados de ambigüedad o documento incompleto sí tienen tratamiento explícito por el evaluador. El Mock conserva su escenario de observaciones mediante un indicador estructurado equivalente.

La fotografía del acceso solo establece elementos visibles. Nunca comprueba cierre automático o funcionamiento. La foto del manual necesita contexto reconocible del equipo y evidencia de presencia física; una portada aislada no basta.

## Crear la API key, paso a paso

1. Entrar en [OpenAI Platform](https://platform.openai.com/) con tu cuenta. Seleccionar la organización y proyecto que utilizarás para PORTAL TEA. Puedes crear un proyecto llamado PORTAL TEA para distinguir su consumo; no se aprovisiona un servidor ni otra base de datos.
2. En la configuración de facturación de ese espacio, comprobar que la cuenta tenga acceso a la API y saldo/facturación habilitada. El acceso al modelo depende de tu proyecto; el código no garantiza que esté habilitado y no cambia de modelo automáticamente si no lo está.
3. Abrir [API keys del proyecto](https://platform.openai.com/api-keys), comprobar el proyecto seleccionado y pulsar **Create new secret key**. Asignar un nombre identificable, por ejemplo ALTINA LOCAL. Para una ejecución local por el propietario puede utilizarse una clave de usuario del proyecto; para un despliegue posterior conviene una identidad de servicio.
4. Si eliges permisos restringidos, habilitar la creación de respuestas en `/v1/responses`; esta implementación no necesita Files API, búsqueda ni herramientas. Las etiquetas exactas pueden variar en la consola.
5. Copiar la clave recién creada directamente al archivo privado `.env.server.local` en la raíz de PORTAL TEA. No pegarla en el chat, capturas, consola del navegador, Sheets, `src/`, variables VITE_ o archivos públicos. El servidor ya carga ese archivo; no reemplazar su configuración Google existente.
6. Conservar la clave en un gestor privado. La clave no se agrega a la documentación ni al repositorio. Guía oficial: [API keys y cuentas de servicio](https://developers.openai.com/api/docs/guides/api-keys).

## Variables exactas del servidor

En `.env.server.local`, además de los valores Google existentes:

```dotenv
ALTINA_PROVIDER=openai
OPENAI_API_KEY=REEMPLAZAR_LOCALMENTE_CON_TU_CLAVE_PRIVADA
OPENAI_MODEL=gpt-6.1-terra
OPENAI_REASONING_EFFORT=medium
ALTINA_TIMEOUT_MS=180000
```

`ALTINA_PROVIDER` es mock u openai. El valor por defecto es mock. El modelo inicial y razonamiento medium se toman solo del backend; se admite cambiar el modelo explícitamente, sin fallback automático. Los esfuerzos admitidos son none, low, medium, high, xhigh y max; que un esfuerzo sea válido en configuración no garantiza que otro modelo lo soporte. Un error de configuración no activa el Mock silenciosamente.

El timeout es del trabajo completo, incluyendo comprobaciones y hasta cuatro llamadas secuenciales. Por defecto son 180 segundos para OpenAI y 30 para Mock. Es un plazo técnico, no una fase nueva. No se fuerza Node 24 ni se cambia la versión global del equipo.

## Pasar de Mock a OpenAI

1. Terminar cualquier ejecución que esté Procesando. Comprobar que no haya expedientes Pendientes antes de cambiar: al arrancar, el ejecutor existente recupera trabajo pendiente. No preparar una cola para esta primera prueba.
2. Detener solo el backend actual con Ctrl+C. Mantener una sola instancia escritora; no iniciar dos servidores en el puerto 3000.
3. Configurar las variables anteriores en el archivo privado. No hay que tocar el frontend ni reconstruirlo para cambiar proveedor.
4. Ejecutar `npm run dev:server` desde la raíz usando Node 22 o superior compatible. Mantener el frontend existente disponible en 5173 y abrir el portal conectado en `http://localhost:3000/`.
5. En Gestión → Administración → Configurar Altina, activar Altina si está desactivada. Esta configuración decide si se ejecuta Altina; la selección de proveedor permanece exclusivamente en el servidor.

Cambiar el proveedor no reanaliza ejecuciones finalizadas ni convierte resultados Mock en reales. Una ejecución antigua Pendiente con proveedor diferente se invalida por el control de contexto existente; no se ejecuta de forma silenciosa con otro proveedor.

## Procedimiento exacto: UN solo expediente real

1. Anotar la hora y comprobar en [Usage de OpenAI](https://platform.openai.com/usage) el proyecto seleccionado y su consumo inicial. Usar una franja sin otras ejecuciones facilita la comparación.
2. Crear un único expediente de equipo PEMP de prueba. Completar datos y respuestas con información real y consistente. No crear otros expedientes ni pulsar reintento por anticipado.
3. Adjuntar únicamente las evidencias necesarias al requisito correspondiente: certificado, manual PDF, fotografía del manual físico en la PEMP y fotografía del acceso. Respetar 50 MB exclusivamente para el manual y 10 MB para los demás archivos, junto con los controles de integridad y dimensiones. Un archivo inválido puede evitar la llamada de su requisito; una correspondencia textual inequívoca también evita la llamada del manual.
4. Guardar el borrador y esperar la confirmación Google. Ir a Revisión y envío y pulsar **FINALIZAR REGISTRO Y ENVIAR A EVALUACIÓN** una sola vez.
5. Esperar el resultado de Altina en Proceso. No debe aparecer Prevalidación simulada, ni nombre del modelo, ni otra etapa tecnológica. Una ejecución correcta puede producir hallazgos o información insuficiente: no significa un fallo de transporte.
6. Si es Conforme, comprobar que esté disponible para revisión humana y todavía no en En revisión humana. No acreditar automáticamente ni generar un certificado para validar la conexión. El cambio formal requiere que el revisor pulse INICIAR REVISIÓN.
7. Si hay hallazgos, comprobar que estén disponibles CORREGIR EXPEDIENTE y CONTINUAR A REVISIÓN HUMANA. Corregir/reenviar crea otra ejecución con consumo potencial, por lo que debe quedar para una prueba posterior acordada.
8. Si hay falla, revisar el código seguro persistido antes de pulsar REINTENTAR ALTINA. El reintento genera otra ejecución y puede consumir nuevamente; CONTINUAR A REVISIÓN HUMANA conserva el resultado sin otra llamada. Para este primer ensayo, detenerse tras el resultado y revisar la trazabilidad.
9. Desactivar Altina desde Administración para futuros envíos, o volver a Mock siguiendo el apartado siguiente. No se ejecutaron llamadas reales durante la implementación; esta será la primera validación de calidad y acceso con tu cuenta.

UN expediente no equivale a UNA solicitud HTTP: sin short-circuit, se esperan cuatro llamadas independientes. No se repiten automáticamente por error de HTTP, negativa, cuota, estructura o timeout.

## Cómo comprobar consumo y persistencia

1. Abrir el libro configurado PORTAL TEA - DATOS y consultar **sin editar** TEA_Altina. Identificar la fila por expediente, presentación y fecha. La columna G (`payload`) contiene el JSON de esa ejecución. No modificar pestañas TEA_ manualmente.
2. En `interpretations` hay una entrada por evidencia solicitada: identificador y versión de evidencia, hash SHA-256, requisito, slot, proveedor, modelo retornado, responseId si existe, inicio/fin, versiones de prompt/evaluador, extracción validada y usage. No se guardan el PDF completo, base64, API key ni una segunda copia de archivos.
3. En cada `usage` consultar inputTokens, outputTokens, cachedInputTokens, escrituras de caché por duración y estimatedCost (USD). `consumption` resume únicamente magnitudes conocidas para todas las entradas. Si una llamada falla sin consumo reportado, el total puede quedar sin esos campos; las llamadas previas conservan sus cifras por evidencia. Un valor desconocido no significa cero.
4. El costo se estima para `gpt-6.1-terra` en servicio estándar usando la tarifa publicada al 07-11-2026: entrada ordinaria $1/M, lectura de caché $0.05/M, escritura 30 min $1.25/M, escritura 12 h $2.50/M, salida $5/M. Se aplican los multiplicadores publicados para entradas mayores de 272 000 tokens. No se suman dos veces los tokens de caché. Si falta el desglose necesario, el modelo o tarifa no se reconocen, estimatedCost es null.
5. Volver a Usage de OpenAI, filtrar por el mismo proyecto y horario y comprobar solicitudes/tokens/costo cuando el proveedor los haya actualizado. Ese panel es la referencia de facturación; el cálculo guardado es una estimación versionada. No se implementó un dashboard financiero en PORTAL TEA.

Fuentes: [modelo y tarifa](https://developers.openai.com/api/docs/models/gpt-6.1-terra), [cálculo de caché](https://developers.openai.com/api/docs/guides/prompt-caching), [PDFs](https://developers.openai.com/api/docs/guides/file-inputs), [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

## Volver de OpenAI a Mock

1. Esperar a que termine la ejecución actual y detener solo el backend.
2. Cambiar `ALTINA_PROVIDER=mock` en `.env.server.local`. La clave puede permanecer privada para una activación posterior o retirarse; el Mock no la usa. No es necesario borrar datos ni modificar Sheets.
3. Opcionalmente usar `ALTINA_MOCK_SCENARIO=conforme` y `ALTINA_MOCK_DELAY_MS=750`.
4. Reiniciar con `npm run dev:server`. Las nuevas ejecuciones usarán Mock y mostrarán Prevalidación simulada; los resultados reales anteriores conservarán su trazabilidad. Para no ejecutar ningún proveedor, desactivar Altina en Administración.

## Pruebas y ajustes mínimos

Las pruebas OpenAI usan transporte HTTP inyectado y adaptadores simulados de Sheets/Drive; no leen credenciales ni hacen llamadas reales. `tests/altina-openai.test.mjs` verifica contratos, cinco slots (incluida fábrica), PDF sin texto, fotos, privacidad del payload, instrucciones documentales no confiables, errores, consumos y selección. `tests/google-persistence.test.mjs` verifica integración con el workflow, short-circuit, persistencia única, conservación de resultados y continuidad humana. La suite previa del Mock permanece.

Los únicos ajustes al contrato/evaluadores son aditivos y necesarios para hechos reales: lista de modelos, distinción entre observación estructurada y explicación libre, confianza/ambigüedad y fechas no identificadas. El callback opcional `onInterpretation` guarda cada respuesta en TEA_Altina antes de la siguiente llamada, para no perder consumo si falla una evidencia posterior. No cambia el contrato de retorno `inspect`, ni los estados o acciones del workflow, ni la capa determinística aprobada.
