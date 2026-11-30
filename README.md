# PORTAL TEA

## Estado actual y continuidad

Portal técnico con acreditaciones PEMP de equipos y operadores, revisión humana,
Altina, catálogos y backend local Google Sheets/Drive. La emisión de certificados
de equipo utiliza un registro SQLite transaccional separado de Altina.

- [Instrucciones para Claude](CLAUDE.md) y [reglas del proyecto](AGENTS.md).
- [Traspaso funcional y técnico](docs/project-handoff.md).
- [GitHub, preparación de otra máquina y límites de portabilidad](docs/github-and-portability.md).
- [Operadores y administración actuales](docs/operator-accreditation.md).
- [Backend portable y emisor único de certificados](docs/backend-portability.md).

Runtime de referencia: Node 22.23.5 (`.nvmrc` / `.node-version`). Instalar con
`npm ci --include=optional`. Validar con `npm test`, `npm run lint`,
`npm run format:check` y `npm run build`.

**El backend arranca en macOS (Llavero), Windows (DPAPI) y Linux (Secret
Service); ver [backend portable y emisor único](docs/backend-portability.md).
Clonar no copia expedientes, credenciales ni el registro de certificados, y
solo debe existir un emisor operativo.** No publicar el servidor local.

Vista previa opcional de la interfaz en GitHub Pages (`.github/workflows/pages.yml`,
solo manual): publica únicamente el frontend estático, sin backend ni datos;
Acreditaciones y Administración muestran que el backend no está disponible.

Las secciones siguientes documentan fases anteriores. Afirmaciones antiguas
como «sin backend», «no se emiten acreditaciones» o «Agente no integrado» no
describen todas las capacidades del código actual. Utilizar el handoff y el
código del área para determinar el estado vigente.

## Documentación de fases anteriores

Base de una plataforma técnica para Trabajos en Altura. React, Vite, TypeScript y React Router. Backend local de autorización Google disponible; persistencia de borradores en Sheets y evidencias en Drive implementada, pendiente de activación mediante consentimiento de escritura.

## Desarrollo

Requiere Node.js 22.12 o superior y npm.

```sh
npm install
npm run dev
npm run build
npm run lint
npm run format:check
```

## Arquitectura

- `src/app`: arranque y router. Incorporar aquí providers transversales cuando exista una necesidad concreta.
- `src/layouts`: estructura persistente del portal.
- `src/pages`: composición de las páginas asociadas a rutas.
- `src/features`: dominios funcionales, con lógica, componentes y tipos propios cuando se implementen.
- `src/shared`: UI y código compartido por varios dominios; evitar mover aquí lógica específica de negocio.
- `src/services`: futuros adaptadores de APIs e integraciones externas.
- `src/config`: catálogo de navegación y configuración transversal.
- `src/assets/brand`: recursos oficiales de marca futuros. La identidad tipográfica es propia de PORTAL TEA.
- `src/styles`: tokens y estilos globales responsive.

Las dependencias deben fluir de app/pages a features/shared. Un dominio no debe importar detalles internos de otro: exponer una API pública cuando sea necesario. Crear abstracciones al aparecer una necesidad real, no anticipar implementaciones.

## Alcance inicial

Inicio, nueve rutas de dominio y 404. Navegación responsive y accesible con enlaces semánticos, foco visible, enlace de salto y soporte de movimiento reducido. Los módulos son páginas de presentación de capacidades planificadas. No hay autenticación, persistencia, indicadores reales ni cálculos de seguridad utilizables en campo.

`src/config/portal.ts` concentra rutas, iconos y alcance. Lucide aporta iconos SVG consistentes sin incorporar un framework de UI. La Home utiliza dos imágenes industriales originales generadas con IA y gráficos SVG conceptuales. Son recursos editoriales, no registros de campo ni instrucciones de seguridad. Los JPEG optimizados se sirven desde `src/assets/images`.

## Crecimiento

Conocimiento: biblioteca, normativa, procedimientos, recursos, contenidos y videos. Herramientas y cálculos: FallClear y capacidades técnicas futuras. Evaluaciones: inspecciones, auditorías, verificaciones, hallazgos y planes de acción. Equipos: sistemas de protección contra caídas. Analítica: indicadores e informes. Administración: roles, usuarios y catálogos.

Operación contempla consumir información de Trabajos de Alto Riesgo como sistema externo. Implementar autenticación y autorización reales antes de habilitar funciones restringidas: ocultar enlaces en frontend no proporciona seguridad. Integraciones con APIs propias, Microsoft Graph y SharePoint se incorporarán mediante adaptadores; nunca almacenar secretos en variables `VITE_*`.

## Vercel

Importar este repositorio como proyecto Vite. Build: `npm run build`. Directorio de salida: `dist`. `vercel.json` proporciona fallback a `index.html` para enlaces directos de React Router. Verificar rutas profundas y 404 al desplegar. No se ha realizado ningún despliegue en esta fase.

## Identidad y experiencia

Blanco predominante, rojo de marca `#FF0000`, negro y grises neutrales. `src/styles/tokens.css` concentra marca, neutrales, estados semánticos reservados, tipografía, espacios, superficies, geometría y tamaños de componentes. No hay colores literales en componentes ni en estilos globales. Verde reservado para futuros estados positivos reales.

La Home prioriza el Portal Técnico de Trabajos en Altura, las áreas técnicas y el conocimiento. Home y módulos comparten un único PortalLayout con sidebar desktop y drawer tablet/móvil. El header no duplica la navegación principal. El sidebar conserva las rutas originales; Analítica tiene su grupo independiente con Dashboard enlazado a `/analitica` e Informes como placeholder no interactivo. Las páginas de dominio muestran disponibilidad, sin inventar datos.

El menú móvil usa un diálogo nativo con foco contenido, cierre con Escape y devolución del foco. La navegación actualiza el título de página, desplaza al inicio y enfoca el contenido principal. El CTA rojo utiliza texto negro para mantener contraste AA.

Reglas permanentes: [AGENTS.md](AGENTS.md). Auditoría de colores: [docs/visual-audit.md](docs/visual-audit.md).

## Dirección de arte industrial editorial

Hero asimétrico con fotografía monocromática, índice de áreas, mosaico técnico, bloque antracita de FallClear y centro de conocimiento editorial. FallClear se identifica como próximo y enlaza al área existente, sin cálculos implementados. La Home utiliza `src/styles/home.css`; las decisiones cromáticas y escalas principales permanecen en tokens.

La imagen del hero tiene prioridad alta de carga; la imagen de equipos tiene carga diferida. Ambas declaran dimensiones y texto alternativo. Se conservaron todas las rutas y dependencias. Origen y prompts: [docs/art-direction.md](docs/art-direction.md).

## Layout y navegación — regla definitiva

Todas las rutas, incluida `/` y la 404, utilizan `PortalLayout`. Se reutilizan una sola navegación y un diálogo accesible; no existe un HomeLayout independiente.

- **Desde 1025 px de viewport:** sidebar estructural fijo, fondo blanco, 224 px hasta 1199 px y 248 px en anchos superiores. El área de contenido descuenta este ancho. El botón de drawer no se muestra.
- **Hasta 1024 px:** sidebar oculto, sin espacio lateral reservado. El botón de menú abre un drawer izquierdo con overlay, cierre X/Escape, ciclo de foco y cierre al navegar. Al ampliar a desktop, se cierra el drawer.
- El breakpoint depende del ancho disponible, no del dispositivo ni de su agente de usuario. Una ventana desktop de 1100 o 1200 px mantiene el sidebar; una ventana de 1024 px o menos recibe navegación compacta por espacio disponible.
- Home mantiene hero, imágenes, tipografía, contenido, bloques y footer. Sus reglas responsive se evalúan mediante container queries sobre el ancho del contenido, sin confundirlo con el breakpoint de navegación.
- El header muestra contexto de ruta en desktop y marca/botón de menú en tamaños compactos. No contiene Áreas técnicas, Conocimiento, Analítica ni Explorar portal como navegación duplicada.

Esta regla sustituye la separación anterior Home sin sidebar / módulos con sidebar. La dirección visual general sigue congelada; solo se modificó la infraestructura de navegación y su adaptación de ancho.

## Acreditaciones PEMP

Nuevo módulo local en `/acreditaciones`, con expedientes independientes de equipo/operador, evidencias condicionales, historial, relaciones, verificación de habilitación y borradores PDF A4. **Sin conexión Google, la información permanece solo en memoria. Con conexión de escritura, Guardar borrador conserva datos y evidencias y permite recuperarlos al recargar.** No se emiten acreditaciones oficiales ni se envían datos a sistemas externos.

Arquitectura, rutas, reglas implementadas y pendientes: [docs/accreditations.md](docs/accreditations.md). Pruebas de dominio: `npm run test` (Node 22.18+ para TypeScript nativo). Única dependencia incorporada: `jspdf`, cargada bajo demanda.

## Evolución arquitectónica

React Router v7 conserva Data Mode, sin migración ni cambios visuales. Acreditaciones separa operaciones, infraestructura temporal, reglas de compatibilidad, estado del wizard y generación PDF. Diagnóstico, inventario completo, contratos futuros, validación y deuda técnica: [docs/architecture.md](docs/architecture.md). No se añadieron dependencias; los datos siguen siendo temporales en memoria.

## Conexión local con Google

`npm run dev:server` inicia la pantalla de conexión del propietario en `http://localhost:3000/`. Configuración, alcance de lectura, límites de seguridad y siguiente fase: [docs/google-local.md](docs/google-local.md). Este servidor permite guardar y recuperar borradores con Google autorizado; no habilita revisión oficial ni acceso multiusuario. El frontend conserva su funcionamiento actual.

## Revisión documental del piloto

Presentación, observaciones, respuestas, resolución y conformidad documental con identidad Google y permisos del servidor. Autorrevisión habilitada solo por decisión del propietario para este piloto. No emite acreditaciones oficiales. Flujo, configuración y límites: [docs/pilot-review.md](docs/pilot-review.md).
