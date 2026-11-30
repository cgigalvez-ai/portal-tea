# Marcas, revisión por requisito y conexión local

- Administración → Marcas permite buscar, agregar, editar, activar/desactivar y eliminar marcas sin uso. `TEA_Marcas` se crea al guardar el primer cambio autorizado, no al abrir el selector. Lectura sin escritura conserva el catálogo inicial. CSRF, sesión Google, permisos de revisor configurados en servidor y control de versión protegen los cambios.
- Las marcas utilizadas en datos o presentaciones históricas no se eliminan. Los nombres anteriores se conservan para detectar uso; renombrar el catálogo nunca modifica expedientes ni certificados. Una marca inactiva no aparece para nuevos registros, pero se conserva como opción histórica en su expediente. «Otro» sigue disponible y no crea marcas automáticamente.
- El selector usa nombres activos y un identificador de catálogo. El backend valida los cambios que contienen ese identificador. Los registros antiguos sin identificador permanecen compatibles.
- Revisor → Revisión por requisito muestra la última presentación enviada: pregunta, respuesta, justificación, datos complementarios, archivos activos y resultado de Altina de esa misma presentación. No permite editar evidencias ni presenta resultados de otra versión como actuales. Anterior/Siguiente y el selector conservan la posición por expediente durante la sesión. Las observaciones añadidas se preparan en el mismo lote existente y requieren envío explícito.
- El envío muestra «Enviando observaciones…», deshabilita clics repetidos y conserva el lote ante fallos. Error y confirmación aparecen junto a la acción. Acreditación reutiliza el control existente de resultado incierto: se bloquea la confirmación mientras se comprueba o no se conoce la emisión. No reintenta automáticamente.
- `/api/health` solo informa que el backend está disponible; no consulta Google, identifica usuarios ni ejecuta Altina. La interfaz comprueba esa conexión con timeout y permite volver a comprobar. Que el backend responda no demuestra permisos o disponibilidad de Google: las acciones siguen validándolos.

## Inicio local

`npm run dev:portal` inicia frontend (5173) y backend (3000) juntos, escucha únicamente en 127.0.0.1 y usa Node 22. Si el Node global no es 22, busca la instalación privada estable en `~/.cache/portal-tea/node22/node_modules/node/bin/node`. No cambia la versión global.

Si falta esa instalación: `npm install --prefix "$HOME/.cache/portal-tea/node22" node@22`. Mantener la terminal abierta. Cerrar la terminal o reiniciar la computadora detiene el portal local; no es un servicio de producción ni autoarranca al iniciar sesión. Si uno de los procesos se detiene, el iniciador avisa y termina el otro; no deja una web que aparenta funcionar sola. No mata procesos ajenos ni abre otra instancia si los puertos ya están ocupados.

El iniciador no envía expedientes ni emite certificados. El backend conserva su recuperación de trabajos pendientes existente; por eso, antes de arrancarlo durante las verificaciones del agente se comprueba en lectura que no haya ejecuciones pendientes. No se ejecutan pruebas contra la cuenta real.

Verificaciones: tests aislados de CRUD, duplicados, referencias históricas, permisos, concurrencia y health sin autenticación. Se mantienen los tests de idempotencia de observaciones y de recuperación de acreditación tras pérdida de respuesta. QA visual de administración, navegación por requisitos, observación desde la pregunta y conservación del lote con error visible en desktop/móvil.
