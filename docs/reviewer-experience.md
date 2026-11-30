# Revisión y subsanación por requisito

La revisión usa los estados, permisos, snapshots y reglas de acreditación existentes. No cambia Altina, el diseño del PDF, los códigos, la vigencia, Home ni navegación.

## Interacción

- Antes de iniciar la revisión, los requisitos y evidencias pueden consultarse; los controles de decisión son de solo lectura.
- Las observaciones se preparan dentro del requisito. El resumen final permite editar/quitar y enviar el lote. No existe otro selector para vincular una observación.
- Tras una subsanación se muestran primero los requisitos observados de la presentación enviada. Puede consultarse el expediente completo.
- Cada observación puede marcarse como corregida o solicitar otra corrección. Son selecciones pendientes, conservadas durante la navegación de la sesión. No resuelven observaciones hasta confirmar la operación final.
- El resultado final aparece después del contenido revisado. Las subsanaciones sin evaluar bloquean la decisión final. Si hay observaciones nuevas o devueltas, solo se ofrece Enviar para corrección. Cuando todas están aceptadas, se ofrece Acreditar equipo, sujeto a las comprobaciones operativas y permisos existentes. El rechazo definitivo de la revisión inicial exige un motivo y una confirmación explícita.
- Las acciones exclusivas de prueba permanecen en un bloque plegado.

## Corrección del registrante

La explicación se escribe junto al requisito observado. Es opcional si cambian datos/archivos y obligatoria en la interfaz para una aclaración sin cambios. No sustituye una evidencia obligatoria. Se guarda mediante el comando responder existente y se presenta junto al diff automático. Los archivos conservados no se cargan otra vez.

Las solicitudes adicionales de corrección conservan el mismo identificador de observación y añaden correctionRequests; no duplican observaciones ni alteran el hallazgo original. replyHistory conserva respuestas de ciclos anteriores. Los eventos de revisión y las presentaciones históricas se conservan. Estos datos siguen en las tablas y payloads de revisión existentes: no se crean tablas ni se migran registros históricos.

## Confirmación de acreditación

Modal nativo accesible con casilla obligatoria inicialmente desmarcada, Cancelar y confirmación. Escape cancela antes del envío y retorna el foco. Durante el envío no permite doble confirmación ni cierre accidental. Las decisiones aceptadas usan resolver y después acreditar-equipo; el servidor mantiene todas sus validaciones. Si una operación intermedia falla, se detiene la secuencia y se conserva el trabajo pendiente; el reintento omite resoluciones ya confirmadas y usa la idempotencia existente.

Solo después de una acreditación confirmada se solicita el PDF existente para iniciar una descarga. No hay efecto de descarga al montar, recargar ni volver a consultar el expediente. La descarga falla independientemente de la acreditación; el botón manual se mantiene y no vuelve a emitir códigos ni certificados.

## Validación

- reviewer-experience.test.ts: decisiones, retorno de la misma observación, permisos, idempotencia, historial, explicación y validaciones operativas.
- google-persistence.test.mjs: ciclo con retorno, nuevas explicaciones y recuperación en Sheets simuladas sin cargas adicionales.
- certificate-download.test.ts: recuperación única del PDF existente y rechazo de respuestas de error/HTML.
- Suite completa existente, lint, formato y build.
- QA de navegador aislado: tests/ui/pilot.html usando tests/ui/vite.config.ts. Este servidor usa memoria, bloquea rutas reales de persistencia y no conecta Google/OpenAI. La emisión y las evidencias son sintéticas; no acredita equipos reales.
