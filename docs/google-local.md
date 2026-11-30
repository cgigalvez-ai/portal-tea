# Google: conexión local del propietario

Este paso implementa únicamente la autorización OAuth y un diagnóstico de lectura de los dos recursos configurados. No conecta todavía el store de Acreditaciones ni escribe datos, crea pestañas, sube archivos o emite documentos oficiales. Los expedientes del portal siguen en memoria. No cambia la interfaz React.

## Ejecutar

Requiere Node 22.18+ y las dependencias existentes. Desde la raíz:

```sh
npm run dev:server
```

Abrir **http://localhost:3000/**, pulsar **Conectar con Google** y autorizar desde la cuenta personal registrada como usuario de prueba. La autorización regresa a `http://localhost:3000/api/google/callback` y redirige a la pantalla local. Después pulsar **Verificar carpeta y hoja** para comprobar acceso real sin modificar recursos. Abrir el callback directamente no inicia la autorización.

Frontend independiente: `npm run dev`. El backend escucha exclusivamente en la interfaz loopback; no acepta hosts alternativos. Usar `localhost`, tal como se registró en Google. No desplegar este servidor local en Vercel ni hacerlo accesible a otros equipos: no es autenticación multiusuario del portal.

## Configuración privada

`server/.env.example` documenta las variables. La configuración real vive en `.env.server.local` (raíz, ignorada y con modo 0600) y contiene únicamente la ruta al JSON OAuth y los IDs de los recursos; no se copió el secreto al repositorio. El JSON existente continúa en su ubicación original fuera del proyecto. No moverlo a `public`, `src`, el repositorio ni variables `VITE_*`.

La hoja y carpeta proporcionadas por el propietario están configuradas para el diagnóstico. Nunca hacerlas públicas. El backend solo consulta esos IDs; no expone exploración arbitraria de archivos al cliente. Los mensajes muestran nombres escapados, no contenido de filas ni credenciales.

## Permisos y seguridad

Primera fase: `drive.metadata.readonly` y `spreadsheets.readonly`. Google solicitará permiso para consultar metadatos de Drive y leer hojas de cálculo de la cuenta; esos permisos abarcan más que la carpeta configurada, aunque el backend limita su diagnóstico a los dos IDs. El propietario debe revisar y conceder ese acceso en Google. No se solicitaron permisos de escritura.

OAuth usa state aleatorio ligado a una sesión HttpOnly/SameSite=Lax, caducidad de 10 minutos, consumo único del callback y PKCE S256. Los formularios locales exigen origen y token CSRF. No se registran códigos, secretos ni tokens en logs. Respuestas sin caché y con CSP restrictiva. Referrer-Policy same-origin conserva el origen de formularios locales y evita enviar referencias a sitios externos. CSP permite formularios locales y sus redirecciones a accounts.google.com y al origen local configurado del portal (127.0.0.1:5173). No hay endpoints que entreguen tokens al navegador.

La autorización renovable y las sesiones locales recordadas se conservan en el almacén seguro del sistema (Llavero de macOS, DPAPI de Windows o Secret Service de Linux; ver docs/backend-portability.md), con namespace ligado al cliente OAuth, carpeta y hoja. No se guardan tokens en archivos, SQLite, OneDrive ni localStorage. Los access tokens permanecen solo en memoria; se renuevan cuando hace falta y al recuperar la sesión. La cookie HttpOnly/SameSite=Lax dura 30 días y se restaura tras reiniciar el servidor. Cada sesión restaurada vuelve a verificar la identidad en Google y recalcula roles desde la configuración vigente. Cambiar de navegador, borrar cookies o agotar los 30 días requiere conectar de nuevo. Desconectar elimina del almacén seguro todas las sesiones guardadas de este portal y limpia su memoria. Para revocar permisos, usar la configuración de conexiones de la cuenta de Google.

En modo externo **Prueba**, Google normalmente limita la duración del refresh token a 7 días para estos permisos. El almacenamiento seguro ya está implementado; no cambia la caducidad impuesta por Google ni el estado de publicación/verificación de la aplicación. La cookie sin Secure se limita al desarrollo HTTP en localhost; producción requiere HTTPS, autenticación del propietario, almacenamiento cifrado de tokens, gestión de sesiones, controles de acceso y configuración de despliegue separados.

## Validación y siguiente fase

Pruebas automatizadas con credenciales falsas: host/origen/CSRF, callback sin sesión, state incorrecto/reutilizado, PKCE, no exposición de tokens, escape de nombres, desconexión, renovación y errores externos sin filtrar secretos. No se usan ni se transmiten las credenciales reales durante los tests.

La prueba real de Google requiere la autorización humana en su pantalla; iniciar el servidor no confirma acceso a la cuenta. Tras verificarlo diseñaremos el esquema Sheets y el almacenamiento documental. Para escribir en archivos creados manualmente se debe definir el alcance adecuado: `drive.file` requiere selección explícita mediante Picker o archivos creados por la aplicación, no basta conocer sus IDs. No ampliar automáticamente permisos ni asumir que este diagnóstico habilita escritura.

Referencias: [OAuth de servidor](https://developers.google.com/identity/protocols/oauth2/web-server), [caducidad de tokens en prueba](https://developers.google.com/identity/protocols/oauth2), [permisos Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), [permisos Sheets](https://developers.google.com/workspace/sheets/api/scopes).

## Actualización: borradores en Sheets y evidencias en Drive

Esta sección sustituye el alcance de solo lectura descrito arriba. Se implementaron escritura y recuperación; para activarlas hay que volver a autorizar Google. La conexión anterior de lectura no puede guardar.

### Activación por el propietario

1. Ejecutar `npm run dev:server` y mantener `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` para el frontend.
2. Abrir `http://localhost:3000/` y pulsar **Conectar con Google**. Revisar y conceder el permiso solicitado si se está de acuerdo.
3. Pulsar **Preparar hoja para borradores**. Se agregan siete pestañas reservadas sin borrar la hoja original ni otras pestañas. Una estructura reservada existente incompatible bloquea la operación para evitar sobrescritura.
4. Pulsar **Abrir portal conectado**. Un enlace de un solo uso y 60 segundos transfiere la sesión al portal mediante cookie HttpOnly; los tokens de Google nunca llegan a React. Usar el portal canónico `http://127.0.0.1:5173/`.
5. Crear un expediente con **DATOS DE DEMOSTRACIÓN**, adjuntar un PDF o imagen de prueba y pulsar **Guardar borrador**. Esperar el mensaje de éxito.
6. Recargar y comprobar datos, respuestas, archivos descargables y etapa. Los cambios posteriores al último guardado no se conservan; el navegador avisa antes de recargar si hay cambios pendientes.

El backend recupera del almacén seguro las sesiones de Google recordadas al reiniciar. Tras instalar por primera vez esta capacidad, conectar una vez para guardar la autorización; las sesiones antiguas solo en memoria no se pueden recuperar después de detener ese proceso. Los registros de la hoja permanecen. No basta abrir la ruta callback manualmente.

### Permiso solicitado

Se solicita `https://www.googleapis.com/auth/drive`, que permite trabajar también con Sheets. Es un permiso amplio de lectura/escritura sobre Drive y Google lo identifica como restringido. Se eligió para acceder a la carpeta y hoja existentes creadas manualmente, sin incorporar Google Picker ni una clave de API adicional. Este alcance no está limitado por Google a nuestra carpeta: la restricción a los IDs configurados está en el backend. La pantalla local lo informa antes de autorizar. No se debe conceder si no se acepta ese alcance.

Antes de una publicación o uso corporativo se debe evaluar migrar a `drive.file` con selección explícita mediante Picker, o completar los requisitos de verificación de Google que correspondan. No es una autorización de producción ni multiusuario. No se amplían permisos sin que el propietario vuelva a consentir en Google.

### Estructura y modelo

| Pestaña reservada | Contenido                                                                                             |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| TEA_Config        | Versión de esquema                                                                                    |
| TEA_Expedientes   | UUID, tipo, Borrador, revisión remota, versión de contenido, fecha, datos/snapshot/documentos en JSON |
| TEA_Respuestas    | Expediente, requisito, respuesta JSON                                                                 |
| TEA_Evidencias    | Expediente, ID propio del archivo, metadatos y referencia Drive                                       |
| TEA_Historial     | Expediente, ID del evento, evento JSON                                                                |
| TEA_Relaciones    | IDs de relación, equipo y operador                                                                    |
| TEA_Navegacion    | Paso, etapas visitadas, acordeón y confirmación local                                                 |

Los datos se escriben como valores de texto explícitos `stringValue`; no se interpretan fórmulas introducidas en campos. Los UUID son independientes del proveedor y del número de fila. Los snapshots de requisitos siguen versionados; no se alteró el catálogo.

Los archivos se cargan en la única subcarpeta **Evidencias** dentro de la carpeta configurada. Se comprueban tamaño, MIME/extensión, firma PDF/JPEG/PNG y asociación al expediente/slot. Cada archivo recibe propiedades de aplicación con IDs propios y hash para detectar reintentos. La descarga exige que la evidencia figure en la hoja, tenga las propiedades del portal y permanezca dentro de la carpeta configurada. No se generan enlaces públicos. Cambiar respuesta o retirar evidencia la archiva lógicamente; no se eliminan archivos históricos de Drive.

Los PDF generados actualmente continúan siendo borradores descargados localmente; sus metadatos de emisión se conservan al guardar el expediente. No se implementó archivo automático del PDF en la subcarpeta Documentos PDF ni emisión oficial.

### Guardado y recuperación

El store de React sigue síncrono y local para editar; un controlador de persistencia separado hidrata los registros y coordina carga de archivos y guardado asíncrono. No se utiliza localStorage para datos personales ni tokens. Guardar exige una sesión vinculada y permisos de escritura. Si no hay sesión, la interfaz lo indica y el guardado queda únicamente en memoria.

Se serializan escrituras dentro del único proceso local y se verifica una revisión remota por expediente. Guardados de dos pestañas sobre versiones diferentes producen conflicto, sin sobrescribir silenciosamente. Sheets no ofrece aquí una transacción distribuida con compare-and-swap: **no ejecutar múltiples servidores escritores ni modificar manualmente las pestañas reservadas**. Los datos se actualizan en un solo batch de Sheets, conservando registros ajenos al expediente. Este esquema es para un piloto pequeño de un propietario; una base de datos transaccional o Lists con control de concurrencia será necesaria al ampliar operación.

Los archivos y la hoja no comparten transacción. Si una carga termina y falla Sheets, se conservan referencias en el cliente para reintentar sin duplicar archivos. Puede quedar un archivo huérfano si se cierra el navegador después de cargar y antes de guardar; no se borra automáticamente por seguridad. Se debe incorporar conciliación/retención antes de producción. El cliente distingue éxito, cambios posteriores pendientes y error; los errores no descartan el formulario. Un error de lectura bloquea la edición hasta reintentar para no confundir datos inaccesibles con una lista vacía.

Validación: pruebas de repositorio sobre un transporte Google simulado y aislado (esquema, restauración, conflictos, reintentos, fallos, archivos y bloqueo oficial), pruebas HTTP de OAuth/CSRF y enlace de sesión de un solo uso, y pruebas del controlador cliente. Las pruebas no escriben en la cuenta real. La prueba real de escritura y recarga queda pendiente del consentimiento de escritura del propietario.

## Componente nativo de almacenamiento seguro

En macOS, `server/session-store.mjs` usa `server/native/keychain.swift` con las APIs Security de macOS. El componente se compila una sola vez con las herramientas de desarrollo de Apple y se conserva en `~/Library/Application Support/PORTAL TEA/`, fuera del código fuente y de OneDrive. El ejecutable está limitado al usuario (0700). La autorización se almacena como contraseña genérica del Llavero, accesible con el llavero desbloqueado y ligada a este dispositivo. Los secretos pasan por tuberías stdin/stdout internas, nunca como argumentos de proceso ni mensajes de error. El almacén recuerda hasta 16 sesiones; no persiste estados OAuth pendientes, enlaces temporales, roles ni access tokens.

En Windows y Linux se usan `server/session-store-windows.mjs` (DPAPI CurrentUser, archivo cifrado con escritura atómica y ACL verificadas) y `server/session-store-linux.mjs` (`secret-tool`). No existe fallback a archivos de texto en ningún sistema. Si el almacén no permite leer o guardar, se comunica el error; no se debe afirmar que la conexión quedó guardada. Si cambia el componente nativo, macOS puede solicitar permiso para el nuevo ejecutable. No automatizar la aceptación de un aviso de seguridad del sistema.

Renovaciones simultáneas comparten una misma petición; `invalid_grant` elimina la conexión recordada. Una renovación terminada después de Desconectar no puede recuperar credenciales eliminadas. Un access token rechazado inesperadamente por Google se renueva una vez antes de pedir reconexión. No se amplían scopes OAuth.

Validación: pruebas HTTP de restauración tras reinicio, cookie desconocida denegada, permisos recalculados, desconexión durable; pruebas de expiración, renovación única, revocación y carrera con desconexión. `npm run check:secure-store` verifica escritura/lectura/eliminación reales del almacén del sistema y el arranque del backend con ese almacén usando exclusivamente datos ficticios y elimina su entrada al terminar. La conexión real debe guardarla el propietario completando su autorización Google.
