# Reglas de PORTAL TEA

- PORTAL TEA tiene identidad propia. No utilizar nombres, logotipos, isotipos ni reinterpretaciones de marcas corporativas externas.
- Identidad tipográfica: PORTAL en negro/antracita y TEA en rojo. No inventar un logo oficial.
- Rojo de marca: `#FF0000`. No utilizar `#78180B` como color de marca ni `#FDD79A` como color estructural.
- Blanco predominante, negro/antracita y grises neutros. Usar rojo selectivamente.
- No usar verde, oliva, teal, cyan ni turquesa como identidad o decoración. El verde se reserva exclusivamente para estados semánticos positivos reales.
- Separar tokens de marca y estados funcionales. No usar tokens de estado como colores de marca.
- Centralizar colores, tipografía, espaciado y geometría en `src/styles/tokens.css`. No dispersar colores hardcoded por componentes o SVG.
- Respetar React, Vite, TypeScript, React Router y las carpetas actuales. No reorganizar la arquitectura sin una necesidad técnica concreta.
- No inventar datos, usuarios, notificaciones, estadísticas ni KPIs. Identificar capacidades no disponibles con estados vacíos claros.
- Mantener lenguaje técnico y directo; evitar slogans acumulados, versiones y roadmaps en la interfaz de usuario.
- Mantener navegación semántica, enlace de salto, contraste WCAG AA, foco visible, teclado, áreas táctiles de al menos 44 px y movimiento reducido. El texto negro sobre rojo puro ofrece más contraste que texto blanco de tamaño normal.
- Respetar la navegación Inicio / Técnica / Conocimiento / Analítica / Gestión. Las capacidades pendientes no deben aparentar ser operativas.
- Evitar dependencias innecesarias. No agregar backend, integraciones o lógica operacional sin solicitud explícita.
- Antes de entregar ejecutar `npm run lint`, `npm run format:check` y `npm run build`; comprobar responsive y navegación cuando haya cambios visuales.
- Dirección de arte: minimalismo industrial editorial; combinar fotografía contextual, tipografía contundente, espacios blancos, bloques asimétricos, retículas y acentos rojos. Evitar una sucesión de tarjetas idénticas.
- Navegación única con PortalLayout en todas las rutas, incluida Home: sidebar estructural en desktop; drawer en tablet/móvil. Header sin navegación principal duplicada.
- Imágenes generadas deben documentarse como ilustrativas; no presentarlas como operaciones reales, instrucciones técnicas ni equipos certificados. No copiar imágenes o branding de referencias.
- Mantener contraste en bloques antracita y foco visible claro sobre superficies oscuras. Imágenes locales con dimensiones, texto alternativo y carga diferida salvo el hero.
- Arquitectura visual general congelada: todas las rutas utilizan PortalLayout. Sidebar permanente desde 1025 px; hasta 1024 px, drawer lateral accesible. Home conserva contenido, hero, imágenes, secciones y dirección de arte; solo adapta composición al ancho disponible mediante container queries. No rediseñar salvo petición explícita.
- Acreditaciones vive en `src/features/accreditations`; mantener separación entre dominio, UI, repositorio, storage, revisión, PDF y Agente TEA.
- PEMP: equipo y operador son expedientes independientes; requisitos versionados y snapshots históricos. No usar porcentajes para acreditar ni inferir compatibilidad técnica.
- Sin conexión Google, datos y evidencias permanecen en memoria. Con escritura autorizada, solo Guardar borrador confirma persistencia en Sheets/Drive; cambios posteriores siguen pendientes. No presentar el almacenamiento del piloto como acreditación oficial. Códigos oficiales requieren backend transaccional y deduplicación global.
- Sin autenticación y backend no habilitar decisiones, envío definitivo, acreditación ni documentos oficiales. Agente TEA solo muestra pendiente de integración. Borradores PDF deben mantener advertencia visible en todas las páginas.

- Mantener React Router v7 en Data Mode. Servicios de Acreditaciones sin React: hooks en components, operaciones en application, infraestructura temporal en memory y composición en session. Store local observable no equivale a repositorio remoto asíncrono. Ver docs/architecture.md.
- Conservar estado de navegación del wizard por expediente durante la sesión. Revalidar evidencias en servicios y rechazar cargas obsoletas; no permitir que políticas de restricciones omitan vigencia, revisión o alcance. PDF recibe autorización inyectada; la descarga DOM pertenece a UI.

- Persistencia Google local: un solo backend escritor y sesión del propietario; no publicar servidor local. No modificar manualmente pestañas TEA_. Mantener CSRF, enlace de sesión de uso único, validación de revisión y control de acceso a archivos por expediente/carpeta. Nunca conceder permisos OAuth automáticamente. Ver docs/google-local.md.

- Revisión documental del piloto autorizada con la cuenta del propietario: identidad verificada desde Google, revisores en configuración exclusiva del servidor y autorrevisión explícita solo en piloto. Presentado y Conforme documentalmente son de solo lectura; Observado permite correcciones. Conformidad documental nunca activa Aprobado/Acreditado, vigencia ni PDF oficial. Mantener acciones idempotentes, snapshots y campos de revisión protegidos. Ver docs/pilot-review.md.
