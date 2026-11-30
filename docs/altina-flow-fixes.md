# Altina y subsanaciones

## Actividad y guardado

Altina muestra actividad animada mientras la ejecución está pendiente o procesando. El porcentaje sigue contando requisitos realmente terminados; no estima tiempo ni simula progreso. Un error de consulta sustituye la animación por un aviso de conexión. Movimiento reducido conserva una barra estática.

El adjunto distingue preparación, archivo adjuntado solo en sesión y archivo guardado en Drive. Guardar espera las preparaciones locales en curso. La presentación enviada muestra versión y cantidad de archivos incluidos. No se recuperan ni inventan archivos ausentes en un registro histórico.

## Observaciones humanas

Agregar observación prepara una lista local por expediente y presentación. Editar/quitar afecta solo elementos aún no enviados. La lista se conserva al cambiar las secciones del expediente durante la sesión; no sobrevive a recargar la página. Enviar observaciones registra de 1 a 30 elementos en una sola operación idempotente, con validación de permisos, versión y requisitos, y devuelve el expediente una sola vez. Un elemento inválido rechaza todo el lote. Las observaciones emitidas siguen siendo históricas; se responden y resuelven individualmente.

Los bloqueos de acreditación se muestran como aviso. Solicitar adjunto prepara una observación del requisito faltante; el revisor debe agregarla y enviar el lote. Nunca permite editar silenciosamente una presentación bajo revisión ni acreditar sin evidencia.

## Subsanación incremental

Cada envío conserva una presentación completa e independiente. Las evidencias existentes en Drive no se cargan otra vez. Altina revalida las evidencias y aplica las reglas a los datos actuales, incluyendo identidad, fechas y dependencias entre requisitos.

OpenAI puede reutilizar una extracción estructurada anterior del mismo expediente y versión de requisitos/lógica: mismo identificador, versión, SHA-256, requisito, slot, modelo configurado, prompt y evaluador. Solo lecturas completadas con response ID y estructura válida son elegibles; las fallidas o de Mock no lo son. La extracción es independiente de los datos del expediente; estos nunca se enviaban al modelo. Cambiar marca/serie vuelve a comparar las lecturas con los datos nuevos sin repetir una lectura visual idéntica. Una evidencia reemplazada requiere nueva interpretación.

La ejecución nueva guarda solo referencias a ejecución/response ID originales en `reusedInterpretations` dentro de `TEA_Altina`; no copia extracciones ni uso anterior. `interpretations` y consumo contienen solo llamadas nuevas. El historial original se conserva incluso si otra evidencia hizo fallar esa ejecución. Una reutilización no acredita ni resuelve observaciones humanas.

## PDF y despliegue

Se mantienen Node 22 y unpdf 1.9.1. La instalación usa el binario opcional de canvas correspondiente al sistema del backend. No copiar `node_modules` entre Mac, Windows y Linux.

En cada servidor de destino:

1. Instalar con `npm ci --include=optional`.
2. Ejecutar `npm run check:pdf`, tests y build.
3. Verificar memoria y duración del alojamiento para manuales grandes. Una publicación del frontend no publica automáticamente este backend local ni resuelve OAuth/Keychain del piloto.

El backend comprueba canvas al iniciar y avisa si no está disponible; una preparación afectada conserva `PROCESSING_DEPENDENCY_UNAVAILABLE`, distinto de estructura PDF inválida, contraseña o fallo de biblioteca. El usuario ve un problema de procesamiento de Altina, sin detalles de infraestructura.

El manual completo permanece en Drive. Solo páginas 1–2 se preparan en memoria, mediante copia PDF o render local si está cifrado pero legible. No se añade OCR ni se guarda un recorte permanente. Verificado localmente con el manual original de 382 páginas: preparación exitosa por unpdf-render, condición ENCRYPTED_BUT_READABLE, sin OpenAI. El entorno Linux de publicación todavía requiere su propia comprobación; no se afirma que haya sido desplegado.
