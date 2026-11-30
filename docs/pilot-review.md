# Revisión documental del piloto

## Alcance

Se incorporan presentación, revisión humana documental, observaciones, subsanación y conformidad documental. El usuario autorizó revisar sus propios expedientes durante el piloto. **Conforme documentalmente no equivale a Aprobado, Acreditado ni Habilitado**. No se establecen vigencias, códigos definitivos, firma, QR ni documentos oficiales. El Agente TEA continúa pendiente de integración.

## Identidad y permisos

La conexión OAuth solicita `openid email profile`, además del permiso Drive previamente utilizado. El servidor consulta el endpoint UserInfo de Google y requiere un identificador `sub` y un correo verificado. Los nombres o DNI escritos en el formulario no asignan permisos. Referencia: [OpenID Connect de Google](https://developers.google.com/identity/openid-connect/openid-connect).

`GOOGLE_PILOT_REVIEWERS` contiene correos autorizados para la revisión documental del piloto, separados por comas. `GOOGLE_PILOT_SELF_REVIEW=true` permite autorrevisión únicamente en este entorno. El usuario eligió su cuenta personal ya conectada; su configuración se guardó en `.env.server.local`, fuera de React y del control de versiones. No se concede el rol oficial de Administrador ni Calificado TEA.

La identidad y las capacidades se derivan del servidor al autorizar. El cliente no puede enviar un rol, autor, fecha ni resultado oficial para obtener permisos. Las acciones exigen sesión, origen, CSRF, revisión remota esperada y transición válida. Repetir el mismo ID de operación es idempotente; cambiarlo o modificar su contenido no permite reescribir una acción previa.

El servidor sigue siendo local y de un solo propietario. No constituye gestión corporativa de usuarios ni separación real de funciones: para salir del piloto se deben incorporar solicitantes/revisores independientes, políticas institucionales, permisos de recursos y controles transaccionales adecuados. Los registros en Sheets pueden ser editados por su propietario fuera del portal; no son una auditoría legal inalterable ni firmada.

## Estados y operación

1. **Borrador:** completar y guardar datos y archivos. Presentar exige completitud documental y evidencias ya almacenadas en Drive; No cumple puede presentarse para recibir observaciones, pero impide la conformidad documental.
2. **Presentado:** se conserva un snapshot de datos, respuestas y evidencias de la versión enviada. Se bloquea la edición.
3. **En revisión humana:** el revisor autorizado inicia la revisión sobre la versión presentada.
4. **Observado:** una observación general o vinculada a un requisito abre la subsanación. El solicitante que presentó puede corregir y guardar datos, respuestas y archivos. Las evidencias históricas permanecen archivadas.
5. **Subsanación presentada:** después de responder todas las observaciones sobre la versión actual, el solicitante reenvía. Se crea otra presentación histórica y vuelve a bloquearse la edición.
6. **En revisión humana:** el revisor contrasta la corrección y resuelve cada observación con fundamento. El solicitante no puede resolverlas por sí mismo; en el piloto, la misma cuenta puede ejecutar ambos roles por la autorización expresa de autorrevisión.
7. **Conforme documentalmente:** requiere completitud, ausencia de No cumple y observaciones resueltas. El expediente permanece sin aprobación oficial, vigencia ni habilitación operativa.

Las respuestas y resoluciones registran persona, fecha y versión. Cambiar el contenido después de responder observaciones requiere confirmar de nuevo esas respuestas antes de presentar. Los eventos conservan respuestas previas aunque se actualice la respuesta visible. Cada revisión propia se identifica como autorrevisión del piloto.

El paso final del wizard permite presentar directamente. En el expediente, las pestañas existentes **Revisión humana** y **Observaciones** contienen las nuevas acciones, sin cambiar rutas ni diseño general. Las acciones documentales se guardan inmediatamente en Google; las correcciones del formulario siguen requiriendo Guardar borrador. Durante una acción se bloquea temporalmente el contenido para evitar ediciones concurrentes y se conserva la pestaña seleccionada.

## Persistencia y compatibilidad

Los borradores existentes se conservan. Se agregan dos pestañas de manera no destructiva al preparar o guardar: `TEA_Revision` para eventos y `TEA_Presentaciones` para snapshots por partes. La lectura admite la estructura anterior de siete pestañas; una escritura actualiza de forma aditiva. Las presentaciones se dividen en fragmentos para no superar el límite de texto de una celda. No se borra Hoja 1 ni se cambian los encabezados previos.

Los campos de estado, workflow, observaciones, revisiones y snapshots están protegidos frente al guardado genérico. Solo las acciones del servidor los modifican. Los cambios de contenido se permiten en Borrador y Observado; la edición observada conserva la presentación original y no genera un snapshot por cada tecla. Se mantiene el control de revisiones remotas dentro de un único backend escritor y los límites de concurrencia de Sheets documentados en `google-local.md`.

## Activación

Después del reinicio del backend, abrir `http://localhost:3000/`, volver a conectar Google y autorizar nombre/correo. Pulsar **Abrir portal conectado**. El servidor deriva el rol a partir del correo verificado y la configuración local. No es necesario recrear carpetas, hoja, credenciales ni expedientes.

Para probar sin alterar expedientes operativos: usar un expediente de demostración completo, guardar, presentar, iniciar revisión, registrar una observación, corregir/responder, reenviar, iniciar revisión nuevamente, resolver y registrar conformidad documental. Recargar y comprobar estados, historial y presentaciones. No presentar automáticamente expedientes del usuario desde herramientas de QA.

## Validación y pendientes

Pruebas automatizadas aisladas para el ciclo completo, snapshots, migración aditiva de pestañas, identidad verificada, roles del servidor, autorrevisión, versiones obsoletas, campos protegidos, idempotencia y bloqueo oficial. Ninguna prueba concede permisos OAuth ni revisa datos reales en Google.

Pendientes: prueba real con la nueva autorización, separación de funciones fuera del piloto, gestión administrativa de revisores, notificaciones, rechazo/reapertura de revisiones cerradas, autenticación corporativa y emisión oficial. Una conformidad documental no permite imprimir una acreditación oficial.

### Comprobación de interfaz

Se recorrió el ciclo completo en navegador con una fixture aislada en `tests/ui`, datos de demostración y proveedor en memoria: presentación, inicio de revisión, observación, respuesta, reenvío, resolución y conformidad documental. Se comprobó el bloqueo de documento oficial y anchos 768/390 sin desbordamiento horizontal. Esta prueba no usa la cuenta real ni escribe en Google. Para reproducirla: `node tests/ui/run-pilot.mjs` y abrir la URL local que indica; no forma parte del build productivo.

## Excepción temporal para pruebas sin adjuntos

`src/features/accreditations/domain/pilotPolicy.ts` centraliza `PILOT_OPTIONAL_ATTACHMENTS = true`. El wizard y los comandos del servidor de revisión documental usan la misma política del piloto. Permite avanzar, presentar, subsanar y registrar conformidad documental sin adjuntar archivos. El aviso visible identifica este modo de prueba. La excepción queda registrada en el detalle del historial de cada acción documental.

No se eliminan archivos existentes ni se modifican los requisitos del catálogo. Datos obligatorios, respuestas, justificaciones, reglas de No aplica, validación de cargas y autorización de revisión continúan vigentes. Las comprobaciones de aprobación oficial y vigencia siguen usando la validación estricta y no heredan esta excepción. No genera códigos ni certificados oficiales.

Para restablecer adjuntos obligatorios, establecer la constante en `false`, reconstruir y reiniciar el backend. Los expedientes de prueba sin adjuntos conservarán sus datos y no pasarán automáticamente a acreditación oficial.

La emisión operativa de equipos se documenta en [equipment-accreditation.md](equipment-accreditation.md). Es una acción separada de la conformidad documental del piloto, exige adjuntos completos y permiso específico del servidor.
