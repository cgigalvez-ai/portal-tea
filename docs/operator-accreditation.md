# Acreditación de operadores PEMP

## Registro y revisión

Dos etapas: Datos y certificado; Revisión y envío. El certificado se adjunta en la primera, utilizando el requisito y slot existentes PEMP-OP-01/competence. No se crea una respuesta automática Cumple. El archivo es obligatorio incluso en modo de pruebas, tanto en UI como al presentar en backend. Los catálogos y evidencias históricas se conservan. Un borrador puede estar incompleto.

Sede filtra contratistas activos. Marcas usa el catálogo compartido. El registro admite varias combinaciones de grupo/tipo, clases de equipo y equipos concretos. La fecha de registro se crea automáticamente. Nombre/cargo se normalizan a mayúsculas sin tildes y modelo a mayúsculas.

El revisor inicia formalmente la revisión, consulta datos, alcance, evidencias y equipos seleccionados. Las observaciones y las subsanaciones reutilizan el ciclo existente. Se acredita directamente desde un modal con casilla obligatoria, sin fundamento escrito ni paso intermedio de conformidad documental. No se emite un PDF de operador ni se utiliza el correlativo de equipos.

## Decisión del servidor

acreditar-operador exige revisor configurado, política de autorrevisión, presentación inmutable, certificado guardado en Drive con binario y firma verificados, observaciones resueltas y al menos un equipo acreditado vigente. Comprueba coincidencia de grupo/tipo, clase de equipo y marca/modelo cuando se declaran. Las restricciones no resueltas bloquean la autorización. La revisión humana confirma el alcance del certificado.

El resultado Acreditado incluye aprobador, fecha, versión revisada y operatorAuthorizations para cada equipo concreto (id, código y versión). Es persistido por el escritor único de Google con revisión optimista e idempotencia de comandos existentes. Las nuevas autorizaciones son campos protegidos del servidor; no pueden editarse desde Guardar borrador. No se modifica el registro transaccional ni el PDF de equipos.

Si el certificado indica vencimiento, se respeta hasta el final de ese día en America/Lima. Si no indica vencimiento, la acreditación del operador es indefinida, por decisión explícita del propietario. Esto no hace indefinida la habilitación de ningún equipo.

Las consultas muestran los equipos autorizados y recalculan la habilitación según los estados/vigencias actuales. Un equipo no asociado, vencido o suspendido no habilita al operador. Si cambian código o versión aprobada del equipo, la asociación requiere validación técnica; no se concede autorización por semejanza de marca/modelo. La autorización para los otros equipos vigentes se mantiene. Los registros históricos sin operatorAuthorizations conservan su comportamiento previo y no reciben asociaciones inventadas.

## Administración

Administración contiene tarjetas ALTINA y Módulos de mantenimiento. Dentro de mantenimiento están Empresas contratistas y Marcas de equipos PEMP, con búsqueda y operaciones de alta/edición/eliminación/desactivación/reactivación. Los duplicados se advierten en UI y se rechazan en backend. Las eliminaciones de elementos usados se rechazan; la desactivación conserva sus referencias históricas.

TEA_Empresas mantiene las columnas originales id/empresa/sedes; la celda sedes admite el array histórico o metadatos JSON con sedes, actividad y nombres anteriores. No hay migración manual ni escrituras al desplegar. El catálogo ofrece un hash de versión para evitar sobrescribir cambios simultáneos. Los nombres ya guardados en expedientes no se actualizan automáticamente.

## Validación

Pruebas de dominio para obligatoriedad documental, ausencia de respuesta Cumple, autorización directa, vigencia indefinida/con vencimiento, alcance, múltiples equipos, permisos, idempotencia e inmutabilidad. Pruebas de repositorio con Sheets/Drive simulados para persistencia, protección de campos y catálogos. Pruebas de navegador aisladas; no usar expedientes reales ni invocar OpenAI para validar esta actualización.
