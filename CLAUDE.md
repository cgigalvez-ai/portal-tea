# PORTAL TEA: continuidad de desarrollo

Lee primero `AGENTS.md`, `docs/project-handoff.md` y
`docs/github-and-portability.md`. Responde al propietario en español.

## Alcance y estado

Este es un proyecto existente; conserva lo avanzado. React, Vite, TypeScript
estricto y React Router v7 Data Mode. El backend es Node local con Google
Sheets/Drive, Altina y registro transaccional de certificados de equipos.
No reconstruyas el portal desde cero ni introduzcas un framework nuevo.

Los documentos más antiguos describen fases anteriores. El código actual y
las decisiones posteriores del propietario incluyen acreditación humana,
OpenAIAltinaProvider y operadores asociados a equipos concretos. No elimines
esas funciones por interpretar como actuales las limitaciones iniciales.

## Reglas que se deben conservar

- Todas las rutas usan PortalLayout. Home y navegación están congeladas salvo
  petición expresa. Tokens visuales en `src/styles/tokens.css`; marca roja
  `#FF0000`, blanco/antracita/grises y verde solo semántico positivo.
- Acreditaciones separa UI, dominio, servicios y persistencia. Los servicios
  de aplicación no importan React. Decisiones y permisos se validan en servidor.
- Equipo y operador son expedientes distintos. Conserva IDs de requisitos,
  presentaciones inmutables, historial, referencias de evidencias y versiones.
- No apruebes por porcentaje. Altina prevalida; nunca acredita ni reemplaza
  revisión humana. Los controles exactos y fechas pertenecen al backend.
- La experiencia visible es una sola Altina; no mostrar fases determinísticas
  o IA ni `requiresAI` como etapas del registrante.
- Manual II.2: hasta 50 MB, solo páginas 1-2 a IA; original completo en Drive.
  Sin OCR ni copia recortada permanente. Fallo de preparación es técnico.
- Resultados Altina únicamente en `TEA_Altina`, nunca SQLite. SQLite se usa
  separadamente para emisión/correlativos/PDF de certificados de equipos.
- Corregir sube únicamente binarios nuevos/reemplazados y crea una nueva
  presentación completa con referencias existentes; no duplicar archivos.
- Operador: certificado obligatorio desde primera etapa, sin Cumple/No cumple.
  Acreditación directa con casilla; equipos concretos acreditados vigentes.
  Sin vencimiento del certificado = vigencia indefinida del operador por
  decisión expresa del propietario; cada equipo conserva su propia vigencia.

## Seguridad y pruebas

- Nunca leer/imprimir/copiar claves, tokens o cookies al chat o repositorio.
  Nada de credenciales en `VITE_*`, archivos públicos, fixtures o documentación.
- No llamar OpenAI ni escribir Google real para pruebas automatizadas.
  Utiliza transporte/adaptadores inyectables. No borrar registros de diagnóstico.
- No conceder OAuth automáticamente, publicar el servidor local ni modificar
  manualmente pestañas `TEA_`. Conservar CSRF, identidad y control de archivos.
- Mantén Node 22. Runtime verificado: 22.23.5, `unpdf` fijado en 1.9.1.
- Ejecuta `npm test`, `npm run lint`, `npm run format:check`, `npm run build`.
  Para cambios visuales, comprueba responsive, navegación y accesibilidad.

## Pendientes que no debes dar por resueltos

1. `deterministicAltinaResult` todavía exige `response.answer` para PEMP-OP-01,
   aunque el formulario nuevo no lo genera. Ver reproducción en el handoff.
2. Código de equipo al primer envío: solicitado, pero actualmente se asigna
   al acreditar. No generar códigos de apariencia solo en frontend.
3. Backend Windows/Linux: almacén seguro por sistema (Llavero, DPAPI, Secret
   Service) y emisor único implementados; ver `docs/backend-portability.md`.
   Falta verificación real en cada equipo. Un solo emisor operativo: las
   marcas locales no garantizan unicidad entre máquinas. No migra datos reales.
4. Política corporativa sobre OpenAI en Altina: pendiente de aclaración.
   Migrar herramienta de desarrollo no cambia el proveedor operativo.

Última línea base comprobada el 30-11-2026 en Linux: 366 tests PASS,
lint/formato/build/check:pdf PASS y prueba real de Secret Service; aviso no
bloqueante de tamaño de bundle. Windows y macOS: pendientes de ejecución real
(workflow manual). No equivale a despliegue multiusuario.
