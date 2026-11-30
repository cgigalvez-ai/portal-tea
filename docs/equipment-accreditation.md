# Acreditación de equipos PEMP

La emisión operativa se implementa para equipos, por solicitud del propietario. La revisión de operadores conserva su alcance documental. Agente TEA sigue sin API ni resultados automáticos.

## Recorrido

1. Registrante completa y presenta. Durante pruebas puede omitir adjuntos; esto no habilita acreditación.
2. Revisor inicia revisión. Tiene tres acciones visibles: Solicitar correcciones, Rechazar expediente, Acreditar equipo.
3. Correcciones devuelven el expediente a Observado. Registrante subsana, responde y reenvía. Revisor resuelve las observaciones.
4. Rechazar exige motivo, cierra el expediente y lo deja de solo lectura. No hay reapertura implícita.
5. Acreditar exige datos, respuestas, evidencias, ausencia de No cumple y observaciones resueltas. No aplica y requisitos propuestos quedan sujetos a la aprobación humana explícita. El responsable escribe fundamento y confirma su revisión.
6. Servidor comprueba permiso de emisión, versión/snapshot, existencia y pertenencia de archivos en Drive, tamaño, MIME, firma de formato y SHA-256 del contenido respecto de la carga.
7. Transacción registra Acreditado, código, responsable, PDF e historial. Descarga disponible en Proceso y Documentos. El expediente queda inmutable.

Conforme documentalmente es un resultado de prueba, no Acreditado. Puede volver a revisión mediante Revisar para acreditación, solicitar adjuntos pendientes y recorrer la subsanación. No se reinterpretan decisiones anteriores como aprobaciones.

## Permisos

Identidad Google verificada del servidor. `GOOGLE_PILOT_REVIEWERS` permite revisión documental; `GOOGLE_ACCREDITATION_REVIEWERS` permite emitir acreditaciones de equipos. Son permisos distintos. Se configuró al propietario revisor existente como emisor, según su solicitud explícita de emisión operativa. Las sesiones recordadas se recuperan del Llavero tras reiniciar; al verificar la identidad se recalculan permisos desde la configuración actual. El frontend no decide roles ni genera códigos.

La aprobación usa el rol de administrador del portal; no atribuye certificaciones profesionales al responsable. La autorrevisión del propietario queda identificada en el historial. No se automatiza ninguna decisión técnica.

## Registro y consistencia

SQLite nativo de Node, sin nuevas dependencias, en el directorio privado del sistema (`~/Library/Application Support/PORTAL TEA/certificates-<namespace>.sqlite` en macOS; ver docs/backend-portability.md para Windows/Linux), fuera de OneDrive y del código fuente. No se crea vacío al arrancar; la emisión requiere un emisor único habilitado y conciliado con Sheets. Namespace derivado de carpeta/hoja configuradas. Directorio privado y archivo 0600. Node 22.18+ con node:sqlite o una versión posterior compatible.

Registro canónico de decisiones y PDF, con transacciones, secuencia anual, código único `PEMP-AAAA-NNN` (mínimo tres cifras, continúa después de 999 y reinicia cada año calendario en Lima; se conservan los códigos históricos), unicidad por expediente/comando/identidad marca-modelo-serie e idempotencia. Un error al generar PDF revierte toda la transacción, incluida la secuencia. El PDF almacenado es inmutable y su SHA-256 acompaña la descarga privada.

Sheets conserva la proyección del expediente aprobado. No existe una transacción distribuida con Google: si falla esa copia, la aprobación permanece en SQLite. La carga del expediente recupera la decisión canónica. Reintentar el mismo comando sincroniza la proyección sin emitir otro código. No se borra ni se recrea el expediente para resolver ese fallo.

La base local debe incluirse en los respaldos del emisor: Google Sheets por sí solo no sustituye este registro ni conserva el PDF canónico. No borrar ni sustituir el archivo SQLite para reiniciar la numeración. Mantener una sola instancia escritora de Sheets. Este backend local no está desplegado ni configurado para Vercel: un despliegue requiere trasladar el registro a almacenamiento transaccional durable y conservar los códigos existentes. No se implementa aún renovación, revocación o suspensión de una acreditación emitida.

## Vigencia y PDF

Un año calendario desde el instante de aprobación. 29 de febrero vence el 28 de febrero del año siguiente. Fecha de emisión no depende del reloj del navegador. PDF con datos del equipo, código, aprobación y vencimiento. La plantilla A4 vigente no publica datos del aprobador ni fundamentos privados; permanecen en el registro interno. Ver [certificate-template.md](certificate-template.md). Los documentos vencidos se conservan en el archivo interno, pero no pueden descargarse como acreditación válida. La pantalla identifica el vencimiento.

Descarga autenticada por sesión del propietario. El QR identifica los códigos registrados; no hay verificación pública, enlace público ni firma digital criptográfica: contrastar código en el registro del emisor. El documento no sustituye inspección previa, evaluación de riesgos, permiso de trabajo, compatibilidad ni controles operativos. No afirma certificación por una entidad externa.

## Validación

Pruebas de rechazo, permiso específico, bloqueo sin adjuntos o con datos modificados después de la presentación, código único e idempotencia, reinicio de SQLite, rollback del renderizador, vigencia anual/bisiesto, recuperación de falla en Sheets, archivos alterados de Drive y descarga autenticada. Revisión visual del PDF A4 y UI aislada con datos de demostración; no se emitieron certificados de equipos reales durante estas pruebas.
