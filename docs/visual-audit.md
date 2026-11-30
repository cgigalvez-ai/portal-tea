# Auditoría visual de PORTAL TEA

## Inspección previa

Se revisaron todos los archivos fuente, configuración, rutas, layout, páginas, componentes compartidos, estilos y documentación. No existía AGENTS.md. Se conservaron stack, rutas y estructura modular.

La paleta anterior incluía teal/petróleo (#244f49, #173a3b, #203a3a), verdes/olivas (#315c44, #59744d, #eff2eb), grises teñidos y acentos ocres/dorados en el SVG. No se encontraron #78180B ni #FDD79A en la implementación anterior. No había tokens semánticos separados ni colores RGB/HSL literales; sí numerosos hexadecimales fuera de tokens.

### Inventario anterior completo

- `src/styles/global.css`: `#000`, `#142c3370`, `#173a3b`, `#244f49`, `#304c3b`, `#315c44`, `#365d50`, `#384c44`, `#4b6853`, `#59744d`, `#5d7456`, `#657c50`, `#667471`, `#687a6c`, `#6e8b8d`, `#738364`, `#75816b`, `#788784`, `#78936b`, `#7b8675`, `#7d877e`, `#7d8880`, `#7d8977`, `#839c77`, `#84917c`, `#879086`, `#89927e`, `#89977c`, `#8a9488`, `#8b9585`, `#8b9590`, `#8b9890`, `#8c9487`, `#8c9887`, `#92aaa0`, `#939e98`, `#94a288`, `#95a18f`, `#969f94`, `#96aaa0`, `#97ac96`, `#9aa79a`, `#a2ab9b`, `#a5936d`, `#a67c39`, `#a6bcb0`, `#a7c2b10c`, `#a8b19a`, `#a9b7a635`, `#a9b7a670`, `#b4c7bb`, `#bbceca`, `#c4b478`, `#c5ccc4`, `#d8dfd0`, `#d8e1db`, `#e0e5df`, `#e0e8d5`, `#e1e7d9`, `#e3e8dc`, `#e6e9d7`, `#eaf0e9`, `#edf0ea`, `#eef2eb`, `#eef2f2`, `#eff2eb`, `#eff3eb`, `#eff4ef`, `#f1f3ef`, `#f2f5f1`, `#f3f5ef`, `#f6f1e7`, `#fff`, `#ffffffb3`.
- `src/styles/tokens.css`: `#163c3305`, `#203a3a`, `#243b3c`, `#244f49`, `#6b7878`, `#e2e7e3`, `#f6f7f5`, `#fff`.
- `src/pages/HomePage.tsx`: `#1d4547`, `#234b4b`, `#305957`, `#416b68`, `#799995`, `#91b4a7`, `#c4d7cc`, `#dfb56e`, `#e3b77b`, `#e6c18c`.
- `index.html`: `#152f32`.

### Literales anteriores retirados

`#000`, `#142c3370`, `#152f32`, `#163c3305`, `#173a3b`, `#1d4547`, `#203a3a`, `#234b4b`, `#243b3c`, `#244f49`, `#304c3b`, `#305957`, `#315c44`, `#365d50`, `#384c44`, `#416b68`, `#4b6853`, `#59744d`, `#5d7456`, `#657c50`, `#667471`, `#687a6c`, `#6b7878`, `#6e8b8d`, `#738364`, `#75816b`, `#788784`, `#78936b`, `#799995`, `#7b8675`, `#7d877e`, `#7d8880`, `#7d8977`, `#839c77`, `#84917c`, `#879086`, `#89927e`, `#89977c`, `#8a9488`, `#8b9585`, `#8b9590`, `#8b9890`, `#8c9487`, `#8c9887`, `#91b4a7`, `#92aaa0`, `#939e98`, `#94a288`, `#95a18f`, `#969f94`, `#96aaa0`, `#97ac96`, `#9aa79a`, `#a2ab9b`, `#a5936d`, `#a67c39`, `#a6bcb0`, `#a7c2b10c`, `#a8b19a`, `#a9b7a635`, `#a9b7a670`, `#b4c7bb`, `#bbceca`, `#c4b478`, `#c4d7cc`, `#c5ccc4`, `#d8dfd0`, `#d8e1db`, `#dfb56e`, `#e0e5df`, `#e0e8d5`, `#e1e7d9`, `#e2e7e3`, `#e3b77b`, `#e3e8dc`, `#e6c18c`, `#e6e9d7`, `#eaf0e9`, `#edf0ea`, `#eef2eb`, `#eef2f2`, `#eff2eb`, `#eff3eb`, `#eff4ef`, `#f1f3ef`, `#f2f5f1`, `#f3f5ef`, `#f6f1e7`, `#f6f7f5`, `#fff`, `#ffffffb3`.

## Sistema final

- Marca: --brand-red #FF0000; --brand-black #000000; --brand-white #FFFFFF.
- Neutrales: #FAFAFA, #F5F5F5, #E5E5E5, #D4D4D4, #737373, #525252, #262626 y #171717.
- Estados reservados: success #166534; warning #854D0E; danger #B91C1C; neutral como alias de neutral-600. Ninguno se usa como decoración o marca.
- Tokens de superficies, texto, bordes, foco, overlay, sombra y selección.
- Tipografía sans/mono, escala de 11 a 64 px, interlineado, tracking, escala de espacios, radios, alturas, ancho de sidebar, ancho máximo 1440 px y objetivos táctiles 44 px.
- Sin colores hex/RGB/HSL literales fuera de tokens en el código de interfaz. SVG utiliza clases y tokens. Se retiró el theme-color teal del HTML.

## Cambios de UX

Home técnica con título solicitado, descripción breve, dos accesos, cuatro áreas técnicas y conocimiento como sección abierta. Sin slogans, versiones, roadmap o mensajes de arquitectura. Geometría industrial propia, conceptual y sin escala.

Sidebar desktop conservado. Analítica separado de Gestión: Dashboard usa la ruta existente /analitica; Informes es un placeholder no interactivo. Administración permanece en Gestión. Header sin datos, usuarios ni notificaciones ficticias.

Móvil: header con identidad tipográfica, menú modal, acciones apiladas y áreas técnicas como lista numerada. Se conserva el salto al contenido, foco visible, Escape, retorno del foco, título por ruta y foco en el contenido tras navegar.

## Archivos modificados

- src/styles/tokens.css
- src/styles/global.css
- src/layouts/PortalLayout.tsx
- src/pages/HomePage.tsx
- src/pages/DomainPage.tsx
- src/pages/NotFoundPage.tsx
- src/config/portal.ts
- index.html
- README.md
- src/assets/brand/README.md
- AGENTS.md (nuevo)
- docs/visual-audit.md (nuevo)

## Validación

Revisión visual en 1920×1080, 1366×768, 768×1024 y 390×844. Sin desbordamiento horizontal en esos anchos. Comprobadas las nueve rutas de dominio y 404. Estados vacíos honestos en todos los dominios.

Contrastes calculados: negro sobre rojo puro 5.25:1; gris #525252 sobre blanco 7.81:1; gris #737373 sobre blanco 4.74:1; rojo de marca sobre blanco 4.00:1 (reservado a marca grande y elementos gráficos; no a texto normal). Foco negro con separación respecto del control.

No es una auditoría exhaustiva con lector de pantalla. No se han añadido dependencias ni capacidades operacionales.

### Resultado final de comprobaciones

- `npm run lint`: correcto.
- `npm run format:check`: correcto.
- `npm run build`: correcto; salida generada en `dist`.
- Consola del navegador: sin errores ni advertencias durante la revisión final.
- Menú móvil: Tab desde último a primer enlace y Shift+Tab inverso verificados; Escape cierra y devuelve foco al botón; navegación cierra el menú y enfoca el contenido.
- Foco visible: contorno negro de 2 px comprobado en navegador.
- Estados hover/active: definidos en CSS para enlaces, navegación, tarjetas y botones; no se automatizó el movimiento del puntero.
- Sin colores literales fuera de tokens ni usos estructurales de tokens semánticos.
- Pendiente únicamente una auditoría exhaustiva con lector de pantalla; no bloquea esta corrección visual.
