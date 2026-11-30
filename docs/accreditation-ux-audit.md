# Simplificación del flujo de acreditación

Alcance: experiencia del módulo de Acreditaciones. No se rediseña Home, sidebar ni navegación global. No se eliminan expedientes, respuestas, documentos, relaciones ni historial almacenados.

| Elemento anterior                                  | Evaluación                                              | Decisión                                                                                       |
| -------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Diez pestañas técnicas al mismo nivel              | Obligan a conocer la arquitectura para avanzar          | Una vista del proceso; documentos e historial como consultas secundarias                       |
| Finalizar revisión local                           | Duplica comprobaciones y no presenta el expediente      | Retirar del recorrido principal                                                                |
| Enviar al Agente TEA deshabilitado                 | Parece una acción disponible sin funcionamiento         | Retirar el botón; explicar el estado real del agente en el paso correspondiente                |
| Descargar documento oficial deshabilitado          | No aporta una acción utilizable                         | Retirar; conservar descarga funcional del borrador con su advertencia                          |
| Pestaña Acreditación con bloqueos técnicos         | No permite completar una acreditación                   | Sustituir por resultado explícito y límite del piloto                                          |
| Formularios de registrante y revisor simultáneos   | Confunden el rol que se está ejerciendo                 | Vistas diferenciadas, con permisos siempre comprobados por el servidor                         |
| Guardar respuesta y buscar reenvío en otra pestaña | Fragmenta una misma tarea                               | Guardar y reenviar reúne respuestas y presentación en una acción guiada                        |
| Observación sin acceso al requisito                | Obliga a buscar manualmente el campo                    | Enlace directo al requisito observado                                                          |
| UUID, proveedor y JSON de auditoría destacados     | Detalles de infraestructura ajenos a la tarea principal | Historial/consulta secundaria                                                                  |
| Mensajes de conexión repetidos                     | Compiten con el estado del expediente                   | Conservar avisos de persistencia y errores; retirar mensajes duplicados del recorrido anterior |
| Editar, guardar, enviar y descargar al mismo nivel | No queda clara la siguiente acción                      | Un CTA principal según estado y acciones secundarias discretas                                 |

El envío debe registrar una presentación real. El Agente TEA no produce resultados simulados; sin API, el sistema indica evaluación automática no disponible y utiliza la revisión documental humana del piloto. No se implementa aún el circuito de desacuerdo con resultados del agente porque no existen resultados automáticos reales. La conformidad documental del piloto conserva su alcance: no emite acreditación, vigencia ni documento oficial. La implementación de IA y de aprobación oficial requiere completar esos servicios y sus políticas, no cambiar textos para aparentar disponibilidad.

Validación: recorrido de demostración aislado de Google (envío, observación, acceso directo al requisito, respuesta y reenvío, resolución y conformidad documental). Comprobados anchos de 390 px y 768 px sin desbordamiento horizontal. Pruebas automatizadas existentes: 39 correctas. La cuenta real y sus expedientes no se modificaron durante estas pruebas.

No se cambiaron servicios de Google, permisos, estados de dominio, políticas de acreditación ni esquemas de almacenamiento. El reenvío encadena guardado, respuestas y presentación mediante los comandos existentes: si falla alguna operación se muestra el error y no se presenta un éxito ficticio. Las acciones ya confirmadas permanecen registradas y se puede reintentar.
