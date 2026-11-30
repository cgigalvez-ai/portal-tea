# PORTAL TEA

Lee `AGENTS.md`, `docs/project-handoff.md`, `docs/github-and-portability.md`
y las reglas de continuidad de `CLAUDE.md`. Conserva el proyecto existente y
responde en español. Estas instrucciones no conceden acceso a servicios reales.

- React/Vite/TypeScript y React Router v7 Data Mode; PortalLayout único.
- Home y navegación congeladas salvo solicitud expresa; identidad propia,
  rojo #FF0000 y tokens centralizados.
- Dominio/servicios sin React; UI y descargas DOM en componentes.
- Backend valida identidad, permisos, presentación y acreditación.
- Altina interpreta/prevalida; jamás acredita. Resultados en TEA_Altina.
- Manual II.2: 50 MB máximo, páginas 1-2 a IA, sin OCR ni recorte permanente.
- Operador sin respuesta Cumple: certificado obligatorio y autorización para
  equipos concretos vigentes. Sin vencimiento de certificado = indefinida.
- No subir secretos, sesiones, SQLite, evidencias reales ni capturas a GitHub.
- No usar OpenAI/Google reales en tests; utilizar transporte inyectable.
- Ejecutar tests, lint, formato y build. Comprobar UI cuando se cambie.
- Backend: almacén seguro por sistema (Llavero, DPAPI, Secret Service) en docs/backend-portability.md. No afirmar verificación real en Windows/macOS sin ejecutarla; un solo emisor operativo de certificados.

El handoff identifica un defecto pendiente de Altina para operadores sin
`response.answer` y la solicitud pendiente de código desde el primer envío.
