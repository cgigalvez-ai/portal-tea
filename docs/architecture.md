# Evolución de arquitectura de PORTAL TEA

> Ampliación vigente: [catálogos y evaluadores PEMP v2](altina-acreditaciones-ampliacion.md). Se conservan los catálogos y ejecuciones históricos; los detalles anteriores describen su alcance original.

## Diagnóstico y decisión

La aplicación utiliza React Router v7 en **Data Mode**: `createBrowserRouter` en `src/app/router.tsx` y `RouterProvider` en el arranque. Vite conserva su configuración estándar de React. No se migró a Remix ni a Framework Mode; las rutas, el layout compartido y la navegación existentes son suficientes para el alcance actual.

La estructura por responsabilidades y dominios ya era adecuada. Acreditaciones contaba con modelos, requisitos versionados, reglas puras, snapshots, historial, formularios guiados y PDF bajo demanda. Los problemas concretos eran la concentración de infraestructura, operaciones y hooks React en `session.ts`, la dependencia circular del servicio PDF respecto de esa sesión y la pérdida del paso del wizard al desmontarlo.

Se evolucionó únicamente `features/accreditations`, sus pruebas y documentación. No se movieron carpetas ni archivos. Home, PortalLayout, router principal, imágenes, estilos, tokens y dependencias permanecen intactos.

## Responsabilidades resultantes

| Capa                      | Responsabilidad                                                                                   |
| ------------------------- | ------------------------------------------------------------------------------------------------- |
| `pages` y `components`    | Composición, accesibilidad, eventos, presentación y descarga en navegador                         |
| `domain`                  | Requisitos, modelos, validación, identidad, compatibilidad y reglas independientes de React       |
| `services/application.ts` | Operaciones de expediente, evidencias, relaciones e historial sobre dependencias inyectadas       |
| `services/contracts.ts`   | Fronteras de estado local, repositorio remoto, archivos, autorización, revisión, PDF y Agente TEA |
| `services/memory.ts`      | Implementación temporal de registros, relaciones y archivos; liberación de URLs Blob              |
| `services/session.ts`     | Composición de implementaciones y fachada que consume la UI                                       |
| `services/documents.ts`   | Generación PDF con autorización inyectada; sin hooks ni descarga DOM                              |
| `services/unavailable.ts` | Servicios aún no integrados que fallan explícitamente, sin resultados simulados                   |

No existe contenedor de inyección, biblioteca de estado adicional ni capa global nueva. Las fábricas permiten probar servicios aislados y reemplazar implementaciones cuando haya proveedores reales.

## Estado del formulario

Las respuestas, datos, evidencias y eventos pertenecen al expediente en el store observable de sesión. `useAccreditations` suscribe React mediante `useSyncExternalStore`; los servicios no importan React.

La navegación del wizard se conserva por ID mediante `wizardSession` y `useWizardSession`: paso, pasos visitados, acordeón abierto y versión confirmada localmente. Volver al expediente durante la misma sesión restaura esa posición. Avisos y errores visibles siguen siendo estado transitorio del componente. Editar la versión invalida la confirmación anterior; ninguna confirmación local constituye envío o aprobación.

**No hay persistencia tras recargar, cerrar la pestaña ni reiniciar el servidor/HMR.** No se añadieron localStorage, IndexedDB ni guardado remoto de datos personales. El nuevo estado de navegación tiene el mismo alcance temporal.

La validación de archivos también se aplica en el servicio, además de la UI. Una carga que termina después de cambiar la respuesta se rechaza y libera su archivo. Las cargas concurrentes conservan versiones consecutivas y una sola evidencia activa por slot. El archivado sincroniza los metadatos con el almacenamiento temporal; eliminar exige que el archivo pertenezca al expediente.

## Dominio y compatibilidad

`identity.ts` separa la detección local de duplicados. `compatibility.ts` contiene `verifyQualification` y `PempCompatibilityPolicy`. La política considera restricciones de equipo y operador; restricciones sin regla institucional resuelta requieren validación técnica.

Se conservan los controles previos: tipo de expediente, acreditación válida, revisión humana, vigencia y comparación normalizada de grupo, tipo, marca y modelo. Una política de restricciones no puede omitir estos controles. `operatingRestrictions` es una extensión opcional del modelo, sin nuevos campos visuales ni criterios institucionales inventados.

`AltinaPrevalidationResult` identifica ejecución, expediente, presentación, versión, proveedor, estado y resultados por requisito. No contiene una decisión de aprobación. La autorización, la revisión humana y Altina siguen separados. Ver `docs/altina.md`.

## Integraciones futuras

- **Altina:** `AltinaAgentService` integra prevalidación de equipos en el backend local. `TEA_Altina` conserva ejecuciones y resultados; el proveedor Mock identifica su simulación. Los hallazgos no son observaciones humanas ni decisiones de acreditación. Ver `docs/altina.md`.
- **PDF:** `createDocumentGenerationService` recibe autorización. `generateDraftDocument` coordina generación y registro de metadatos, y rechaza documentos generados sobre una versión que cambió durante el proceso. La descarga DOM está en `components/download.ts`. El documento oficial exige vigencia y autenticación y continúa bloqueado hasta disponer de emisión segura; no se alteraron las plantillas.
- **Datos:** `AccreditationStore` representa estado observable síncrono del cliente. `AccreditationRepository` representa el futuro servicio remoto asíncrono, con versión esperada al guardar y reserva de código en servidor. No se confunden ambos contratos ni se presenta el store como una base de datos.
- **Google/SharePoint:** implementar repositorios para Sheets/backend o Lists y almacenamiento para Drive o Libraries detrás de un backend. `StorageService` mantiene lecturas de metadatos/URLs cacheadas y cargas asíncronas. El adaptador remoto necesitará resolver/refrescar URLs, hidratar estado y coordinar errores y guardado asíncrono. Estos flujos todavía no están implementados; no basta cambiar una URL.
- **Seguridad:** credenciales, autorización efectiva, deduplicación global, códigos atómicos y decisiones oficiales pertenecen al servidor. Nunca colocar secretos en `VITE_*`. Ninguna llamada de red ni credencial se incorporó a esta refactorización.

## Inventario de cambios

Archivos nuevos dentro de `src/features/accreditations`:

- `domain/identity.ts`, `domain/compatibility.ts`.
- `services/application.ts`, `services/memory.ts`, `services/unavailable.ts`, `services/wizardSession.ts`.
- `components/useAccreditations.ts`, `components/useWizardSession.ts`, `components/download.ts`.

Archivos modificados dentro del dominio:

- `domain/models.ts`, `domain/rules.ts`.
- `services/session.ts`, `services/contracts.ts`, `services/documents.ts`.
- `components/RecordWizard.tsx`, `components/RecordDetail.tsx`.
- `pages/RecordListPage.tsx`, `pages/RecordPage.tsx`, `pages/VerificationPage.tsx`.
- `routes.tsx`: reutiliza `recordPath` y verifica tipos; conserva URLs y elementos.

Pruebas: nuevo `tests/architecture.test.ts`; actualización de imports en las pruebas existentes. Documentación: este documento, README, reglas del proyecto y referencia desde la documentación de Acreditaciones. Archivos movidos: ninguno. Dependencias agregadas: ninguna.

## Validación de esta entrega

- Las 21 rutas estáticas principales, categorías y 404 se revisaron en navegador, además de las rutas dinámicas de equipo y operador creadas con datos de prueba en una pestaña aislada.
- Se comprobó avance del operador, retorno al wizard de equipo conservando paso/acordeón/respuesta/archivo, archivado tras cambiar respuesta y descarga real del borrador PDF. La emisión oficial continúa deshabilitada.
- Navegación desktop y drawer en tablet/móvil; cierre por Escape, retorno del foco y cierre al navegar. Operador a 390 px sin desbordamiento horizontal.
- Hashes de 13 archivos protegidos coinciden con el inicio: Home, estilos globales/del módulo, imágenes, layout, router principal y archivos de dependencias.
- 24 pruebas automatizadas: las 15 anteriores y 9 nuevas de aislamiento, archivos, concurrencia, navegación por expediente, restricciones, inyección PDF y servicios no integrados.
- Resultados finales: `npm run lint` correcto sin advertencias; `npm run format:check` correcto; `npm run test` 24/24; `npm run build` correcto (TypeScript y Vite).

## Deuda técnica priorizada

1. Backend seguro y autenticación, autorización por acción, control de versiones/concurrencia, códigos y deduplicación global; no habilitar aprobación antes de ello.
2. Hidratación/guardado asíncrono del store, reintentos, recuperación de borradores y política de retención; definir proveedor real antes de construir estos flujos.
3. Validación de DTO externos y resultados de IA en ejecución; examen de contenido de archivos, permisos de descarga y URLs temporales.
4. Validación institucional de requisitos propuestos, excepciones, vigencias y políticas de compatibilidad.
5. Emisión oficial auditable, autenticidad y PDF confiable en servidor. Serializar emisiones si se habilitan múltiples clientes simultáneos.
6. Evolucionar los datos dinámicos hacia tipos discriminados por expediente al estabilizar el contrato remoto; dividir `RecordDetail` si crecen sus secciones. No agregar una biblioteca de estado mientras la complejidad no lo justifique.

Los tests de navegador fueron manuales con herramientas de automatización en esta sesión; no se agregó una suite E2E persistente ni se realizó un despliegue.
