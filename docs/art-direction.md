# Dirección de arte industrial editorial

## Referencias interpretadas

- [Proyecto de bloques en Behance](https://www.behance.net/gallery/164647279/internet-magazin-stroitelnyh-blokov): escala tipográfica, protagonismo del objeto técnico, blanco dominante y rojo controlado. Se consultó la página y la captura adjunta. No se reutilizó material gráfico, branding ni estructura de venta.
- Portal anterior: referencia de categorías documentales y evolución funcional; no se trasladó su composición.
- Electrical: presencia humana, fotografía industrial y composición asimétrica.
- Roofing: alternancia entre imágenes grandes y módulos secundarios, ritmo vertical.

## Implementación

Se conservaron React, Vite, TypeScript, React Router, dominios, rutas y dependencias. La Home utiliza un header abierto y un menú completo; los módulos conservan el sidebar. El menú comparte el componente de navegación y el diálogo accesible existente.

Hero con imagen monocromática, índice compacto, mosaico de áreas de tamaños distintos, presentación de FallClear en antracita y centro documental como lista editorial. FallClear no ofrece cálculos ni resultados. No hay estadísticas, usuarios o actividad ficticia.

Marca y estados permanecen separados. Nuevos tokens editoriales centralizan escala del hero, ancho, márgenes, superficies oscuras y colores de contraste. `home.css` contiene la composición específica de la Home.

## Imágenes originales

Generadas mediante la herramienta integrada **imagegen**, sin referencias de marca. Son imágenes conceptuales, no fotografías documentales ni evidencia de seguridad. El hero está identificado como visual conceptual IA; ambos textos alternativos indican origen generado.

Archivos de producción:

- `src/assets/images/industrial-height.jpg` — 1536 × 1024; aproximadamente 388 kB.
- `src/assets/images/fall-protection-equipment.jpg` — 1536 × 1024; aproximadamente 518 kB.

Conversión JPEG a calidad 82 para la web. Imagen principal con prioridad alta; imagen de equipo con carga diferida. Sin llamadas a terceros en la experiencia de usuario. Original PNG del hero conservado localmente; los originales generados permanecen también en el directorio de imágenes generadas del entorno.

### Prompt final — hero

Use case: photorealistic-natural. Asset type: original editorial photograph for a professional industrial work-at-height technical portal, not a website mockup. Create one landscape 3:2 photograph with restrained black-and-white documentary art direction. Scene: rear three-quarter medium view of one industrial technician wearing plain white safety helmet with secured chin strap, dark workwear, properly fitted full-body fall protection harness with clear webbing and a dorsal attachment, standing on a fully guarded elevated steel-grating platform inside a large steel-framed industrial facility. A self-retracting lifeline connected overhead to a substantial dedicated structural anchor is visible. Worker is simply observing, not performing an instructional maneuver; hands naturally resting at sides or on a clipboard. Waist-to-head subject on the right half, receding steel trusses and industrial depth on the left. Strong architectural diagonals, authentic weathered steel textures, natural diffuse side light, realistic anatomy and PPE proportions. Sophisticated high-contrast monochrome editorial photography with soft highlights, no glossy commercial styling. No text, numbers, logos, brands, watermark, borders, layout, graphic overlays or colored objects. This is a conceptual illustrative asset, not a technical diagram. Entire image grayscale.

### Prompt final — equipos

Use case: product-mockup. Original technical editorial still-life photograph, landscape 3:2. A neatly laid-out unbranded black full-body fall-arrest harness with realistic woven webbing, silver metal D rings and buckles, a compact silver self-retracting lifeline housing with a dark cable, and two locking carabiners on a light gray matte workshop tabletop. Gear clearly separated, not connected into an instructional setup. Slightly overhead three-quarter close view. Accurate industrial materials, natural window lighting with soft shadows, sophisticated museum-quality product photography, monochrome grayscale, lots of clean light space around the objects. No text, numbers, logos, lettering, labels, watermark, red graphics, UI or borders. Not an advertisement. No people.

## Archivos de esta iteración

- `src/pages/HomePage.tsx`
- `src/layouts/PortalLayout.tsx`
- `src/styles/home.css` (nuevo)
- `src/styles/tokens.css`
- `src/app/vite-env.d.ts` (tipos Vite para importar imágenes)
- `src/assets/images/` (recursos locales)
- `AGENTS.md`
- `README.md`
- `docs/art-direction.md`

## Validación de esta iteración

- Home revisada en 1920×1080, 1440×1000, 1366×768, 768×1024 y 390×844; sin desbordamiento horizontal. Imágenes cargadas con texto alternativo.
- Transición Home → Equipos comprobada: ruta y título correctos, menú cerrado y foco en contenido. Sidebar conservado al pasar a desktop.
- Menú completo accesible tanto desde Home como desde módulos; Tab cicla dentro del diálogo, Escape lo cierra y devuelve foco al botón.
- Foco blanco en sección antracita; controles rojos con texto negro. No hay colores literales fuera de tokens en los estilos o componentes nuevos.
- Hover/active definidos y revisados en CSS; no se automatizó el desplazamiento del puntero.
- No se añadieron dependencias. Tipos `vite/client` incorporados para importación estática de JPEG.
- Lint, comprobación de formato y compilación de producción correctos.

Las referencias son inspiración de dirección de arte. Ninguna imagen adjunta ni imagen del proyecto Behance se incorporó como recurso de la aplicación.
