# Entrega de Altina

Implementación integrada de prevalidación de equipos PEMP mediante Mock. No agrega dependencias ni infraestructura.

## Archivos modificados

- `docs/accreditations.md`
- `docs/architecture.md`
- `server/index.mjs`
- `server/persistence-api.mjs`
- `server/repository.mjs`
- `server/schema.mjs`
- `src/app/router.tsx`
- `src/features/accreditations/components/PilotReviewPanel.tsx`
- `src/features/accreditations/components/RecordDetail.tsx`
- `src/features/accreditations/components/SubmissionFeedback.tsx`
- `src/features/accreditations/components/WorkflowReview.tsx`
- `src/features/accreditations/components/usePilotActions.ts`
- `src/features/accreditations/domain/models.ts`
- `src/features/accreditations/domain/reviewWorkflow.ts`
- `src/features/accreditations/pages/RecordPage.tsx`
- `src/features/accreditations/services/contracts.ts`
- `src/features/accreditations/services/persistence.ts`
- `src/features/accreditations/services/session.ts`
- `src/features/accreditations/services/unavailable.ts`
- `tests/architecture.test.ts`
- `tests/google-persistence.test.mjs`
- `tests/persistence-client.test.ts`
- `tests/ui/pilot.tsx`
- `tests/ui/session.fixture.ts`

## Archivos nuevos

- `docs/altina-entrega.md`
- `docs/altina.md`
- `server/altina.mjs`
- `src/features/accreditations/components/AltinaPanel.tsx`
- `src/features/accreditations/components/AltinaSettings.tsx`
- `src/features/accreditations/components/useAltina.ts`
- `src/features/accreditations/domain/altina.ts`
- `src/features/accreditations/domain/altinaEvaluators.ts`
- `tests/altina.test.ts`

## Decisiones y ajustes

- Recuperación sencilla: las ejecuciones interrumpidas se marcan Fallida y permiten reintentar; se conservan los intentos anteriores.
- El modo inicial es desactivado. La activación se realiza con la cuenta administradora ya autorizada, usando los permisos existentes del piloto.
- El escenario Mock se configura en el entorno del backend, no en el formulario del registrante.
- El Mock conserva referencias, pero no afirma haber analizado archivos. La ausencia de evidencia piloto produce insuficiencia.
- Sin cambios en Home, PortalLayout, sidebar, estilos globales, PDF, códigos, vigencia, SQLite existente ni catálogo de empresas. Los operadores conservan su flujo.
- No se agregaron nuevas funcionalidades ajenas al alcance.

## Validación

- Lint: correcto.
- Formato: correcto.
- Tests: 76 aprobados en la suite final. Una ejecución previa tuvo un fallo intermitente en la extracción de texto del PDF existente; pasó aisladamente y al repetir la suite completa, sin modificar PDF ni esa prueba.
- Build: correcto.
- Interfaz: escritorio, tablet de 820 px y móvil de 390 px; sin desbordamiento horizontal. Inicio explícito de revisión, pase con hallazgos y reintento comprobados en fixtures aisladas.
- Backend local reiniciado y ruta de configuración comprobada en el portal. Las pruebas de escritura/recuperación de Sheets usaron adaptadores simulados; no se presentaron ni acreditaron equipos reales para probar Altina.

Para las instrucciones de todos los escenarios, ver [Guía de Altina](altina.md#prueba-manual-exacta).
