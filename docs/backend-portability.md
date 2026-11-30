# Backend portable y emisor único de certificados

Estado: implementado y probado con datos ficticios. No sustituye la verificación
del propietario en cada equipo real ni traslada datos reales.

## Tres escenarios distintos

| Escenario                               | Qué cubre                                                                                                                                 | Emisión de certificados                                                                                      |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| A. Backend portable para desarrollo     | El backend arranca en macOS, Windows y Linux con almacén seguro del sistema. Desarrollo con Google simulado o con carpeta/hoja de prueba. | Solo contra su propio registro de desarrollo; nunca contra la hoja operativa desde otra máquina.             |
| B. Traslado controlado del único emisor | Respaldo verificado, restauración, conciliación, habilitación explícita y retiro del origen.                                              | Después del traslado solo emite el destino.                                                                  |
| C. Backend compartido futuro            | Un único backend accesible desde Mac y Windows.                                                                                           | Fuera de alcance: TLS, callback, identidad multiusuario y custodia de secretos. Sin infraestructura de pago. |

Copiar el SQLite entre Mac y Windows **no** permite trabajar simultáneamente:
dos copias válidas asignarían el mismo correlativo.

## Límite explícito

Las marcas locales (`installation.json`, `issuer-<ns>.json`, bloqueo y retiro)
evitan errores accidentales dentro de un directorio de datos. **No garantizan la
unicidad entre dos máquinas independientes**: quien copie el directorio completo
a otra máquina copia también sus marcas. La unicidad sigue siendo una regla de
operación: un solo emisor operativo. No se implementó coordinación en
`TEA_Config` por decisión del propietario.

## Almacén seguro por sistema

| Sistema | Almacén                                                                                                                                                                                                                                                                              | Sin almacén disponible                                       |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| macOS   | Llavero mediante el helper Swift existente, sin cambios (mismo servicio, cuenta y ruta).                                                                                                                                                                                             | Error; sin archivo en texto plano.                           |
| Windows | DPAPI con alcance CurrentUser y entropía ligada al namespace. `powershell.exe` por ruta absoluta, `-NoProfile -NonInteractive -EncodedCommand`; datos solo por stdin/stdout en base64. Archivo `session-<ns>.dpapi` cifrado, escrito en temporal exclusivo + fsync + rename atómico. | PowerShell restringido o DPAPI fallido: error; nada escrito. |
| Linux   | Secret Service (`secret-tool`, paquete `libsecret-tools`) con atributos ASCII y secreto en base64 por stdin.                                                                                                                                                                         | Sin D-Bus, sin herramienta o llavero bloqueado: error.       |

Al arrancar se hace una prueba de escritura/lectura/borrado con datos
ficticios (Windows/Linux). No se guardan access tokens, estados OAuth pendientes
ni roles. Linux sin escritorio y servidores no tienen almacén admitido.

## Directorio privado y permisos efectivos

| Sistema | Directorio                                                  | Verificación en cada arranque                                                                                                                                                                                                                                   |
| ------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS   | `~/Library/Application Support/PORTAL TEA` (ruta histórica) | Propietario = usuario, modo 0700/0600, sin enlaces simbólicos.                                                                                                                                                                                                  |
| Linux   | `$XDG_DATA_HOME/portal-tea` o `~/.local/share/portal-tea`   | Igual que macOS.                                                                                                                                                                                                                                                |
| Windows | `%LOCALAPPDATA%\PORTAL TEA`; se rechaza dentro de OneDrive  | Al crear: ACL protegida sin herencia, control total solo para el SID del usuario y SYSTEM, herencia a archivos. Siempre: `Get-Acl` por SID de la carpeta y de cada archivo sensible; propietario = usuario; cualquier otra identidad con permiso Allow bloquea. |

`PORTAL_TEA_DATA_DIR` (opcional) debe ser absoluto y estar fuera del proyecto.
Los permisos nunca se reparan en silencio: el backend informa y no arranca la
parte afectada. En Windows, ejecutar sin elevar permisos (el propietario de los
archivos debe ser el usuario).

## Estados del registro y operaciones disponibles

El backend **no crea un registro vacío al arrancar**. Cada emisión nueva se
concilia con la lectura de Sheets de esa misma operación.

| Estado         | Consultar expedientes                                                   | Descargar certificados | Emitir                                                        |
| -------------- | ----------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------- |
| `active`       | Sí                                                                      | Sí                     | Sí, si concilia con Sheets                                    |
| `unadopted`    | Sí (registro íntegro)                                                   | Sí                     | No, hasta verificar y habilitar en este equipo                |
| `restored`     | Sí                                                                      | Sí                     | No, hasta conciliar y habilitar                               |
| `suspended`    | Sí                                                                      | Sí                     | No; no reactivar si ya se restauró en otro equipo             |
| `foreign`      | Sí                                                                      | Sí                     | No, hasta confirmar en este equipo                            |
| `retired`      | Sí                                                                      | Sí                     | Nunca                                                         |
| `absent`       | Solo si Sheets no tiene certificados; si los tiene, la carga se bloquea | No                     | No; crear registro nuevo solo si Sheets no tiene certificados |
| `missing`      | Bloqueada si Sheets tiene certificados                                  | No                     | No; restaurar respaldo, nunca crear vacío                     |
| `unverifiable` | Bloqueada si Sheets tiene certificados                                  | No                     | No                                                            |

Cuando la carga se bloquea, tampoco se usan los datos de Sheets como sustituto
para borradores, operadores o revisión: el portal muestra el error del registro.
Siguen disponibles la pantalla local de conexión, Verificar carpeta y hoja,
Desconectar y las herramientas `npm run registry`.

### Primera actualización del emisor actual (macOS)

El registro existente queda en estado `unadopted`: consultas y descargas siguen
disponibles. Para volver a emitir: iniciar el backend, abrir
`http://localhost:3000/`, conectar Google, pulsar **Verificar registro con
Sheets**, marcar la confirmación de emisor único y pulsar **Habilitar emisión en
este equipo**. Solo cuentas de `GOOGLE_ACCREDITATION_REVIEWERS`, con CSRF.

## Traslado controlado (escenario B)

Solo con el backend detenido en ambos equipos (las herramientas toman el mismo
bloqueo). Nada de esto contacta Google ni OpenAI.

1. Origen: `npm run registry -- backup --handover`. Copia consistente
   (`node:sqlite backup`), verificación completa (integridad SQLite, tablas,
   huellas de cada PDF, códigos `TEA-EQ-AAAA-NNNNNN` y `PEMP-AAAA-NNN`,
   contadores) y manifiesto sin datos personales. El origen queda `suspended`.
2. Llevar archivo y manifiesto por un canal autorizado (contienen PDFs y datos
   personales de certificados).
3. Destino: `npm run registry -- restore --backup <ruta> --manifest <ruta>`.
   Rechaza si ya existe un registro (nunca sobrescribe ni elimina), si el
   namespace difiere o si el archivo no coincide con el manifiesto. Copia los
   bytes sin cambios y deja el estado `restored`.
4. Destino: iniciar el backend, conectar Google (autorización del propietario),
   **Verificar registro con Sheets** y **Habilitar emisión en este equipo**.
   Cada código de Sheets debe existir en el registro para el mismo expediente;
   certificados del registro aún no proyectados en Sheets se informan como
   recuperables.
5. Origen: `npm run registry -- retire --confirm`. Definitivo.

No se reconstruye el registro desde Sheets ni desde el máximo correlativo: eso
no recupera certificados, comandos ni bytes originales. Si el registro no puede
verificarse, la emisión permanece bloqueada.

## Comprobaciones

- `npm test`: contratos con procesos y Google simulados, integración del backend
  (OAuth, CSRF, reinicio, desconexión, estados del registro, traslado) y
  permisos POSIX reales en el sistema donde se ejecuta.
- `npm run check:secure-store`: prueba **real** del almacén del sistema y de
  permisos con datos ficticios, más arranque real del backend con ese almacén y
  Google simulado. Linux necesita sesión D-Bus y llavero desbloqueado.
- `.github/workflows/ci.yml`: solo `workflow_dispatch`, `contents: read`, sin
  secretos. macOS solo si se marca la opción. Comprobar los límites de gasto de
  Actions de la cuenta antes de ejecutarlo; no se activan disparadores
  automáticos.
