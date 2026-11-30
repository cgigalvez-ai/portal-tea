# Altina en PORTAL TEA

> Ampliación vigente: [catálogos y evaluadores PEMP v2](altina-acreditaciones-ampliacion.md). Se conservan los catálogos y ejecuciones históricos; los detalles anteriores describen su alcance original.

Altina prevalida expedientes de **equipos PEMP**. No aprueba, rechaza ni acredita. La revisión de operadores permanece independiente.

## Arquitectura y persistencia

- Un contrato de aplicación: `AltinaAgentService`. Un resultado canónico: `AltinaPrevalidationResult`. Se retiraron los contratos antiguos equivalentes de Agente TEA.
- `TEA_Altina` es la única fuente persistente de ejecuciones y resultados. Cada fila conserva referencias al expediente, versión, presentación y evidencias; no duplica respuestas ni archivos. El JSON completo reside en su columna `payload`, con un límite explícito de 45 000 caracteres por celda.
- Se agrega la pestaña de forma idempotente mediante el backend, conservando las pestañas y datos anteriores. No debe editarse manualmente.
- La configuración es un booleano en `TEA_Config`, desactivado por defecto. Gestión → Administración → **Configurar Altina**. Permiso: cuenta propietaria con `canReviewPilot`, reutilizando la autorización de Administración del piloto; no se crea un sistema de roles adicional.
- La presentación, snapshot, referencia de ejecución y nueva fila Altina se confirman en el mismo batch de Sheets. Repetir la misma petición no genera otra ejecución.
- Un ejecutor dentro del backend procesa una ejecución a la vez. El trabajo del proveedor ocurre fuera del escritor serial de Sheets. El navegador únicamente consulta el progreso; cerrar la pestaña no interrumpe el procesamiento.
- Tras reiniciar, los pendientes se retoman. Los registros que estaban procesándose se conservan como Fallida/INTERRUPTED, sin resultado técnico inventado: permiten reintentar o continuar con el humano. También se recupera un procesamiento abandonado si se perdió la conexión durante su escritura final.
- Un reintento crea otra ejecución enlazada a la anterior. Las ejecuciones finalizadas no se sobrescriben. Un resultado tardío no cambia una presentación o versión posterior.
- El backend conserva la conexión OAuth existente en el Llavero. Altina no utiliza SQLite, nuevos servicios, nuevas dependencias ni una segunda base de datos. El SQLite existente de certificados permanece intacto.

## Flujo

```mermaid
flowchart TD
  B[Borrador] --> E[Finalizar registro y enviar a evaluación]
  E --> C{Altina activada}
  C -->|No| D[Presentado / disponible para revisión humana]
  C -->|Sí| P[En prevalidación]
  P --> A[Altina]
  A -->|Conforme| D
  A -->|Hallazgos| H{Decisión del registrante}
  H -->|Corregir expediente| B
  H -->|Continuar a revisión humana| D
  A -->|Falla técnica| F{Reintentar o continuar}
  F -->|Reintentar| P
  F -->|Continuar| D
  D --> I[Revisor pulsa INICIAR REVISIÓN]
  I --> R[En revisión humana: decisiones existentes]
```

La disponibilidad para revisión humana **no significa** que el revisor la haya iniciado. Cambiar a la vista Revisor tampoco inicia una revisión de equipo. El expediente permanece de solo lectura hasta una corrección autorizada.

La corrección desde Altina devuelve el expediente a Borrador y conserva snapshots, resultados, evidencias e historial. Las modificaciones incrementan la versión con el mecanismo existente. Las observaciones humanas siguen exigiendo respuesta y resolución humana; Altina nunca las resuelve.

Estados de ejecución: Pendiente, Procesando, Completada, Fallida, No ejecutada por configuración. Solo Completada tiene uno de los cuatro resultados técnicos. La vigencia de un resultado se deriva de su versión y snapshot, sin agregar otro estado de ejecución.

## Proveedor y evaluadores

Proveedor inicial: `MockAltinaProvider`. `provider.simulated` controla la etiqueta **Prevalidación simulada**. No analiza realmente el contenido de documentos o fotografías ni utiliza una API de IA. Las referencias quedan con `analyzed: false`; no se inventan consumo o costos.

`OpenAIAltinaProvider` implementa el mismo `AltinaProvider.inspect`, devuelve hechos estructurados y utiliza `readEvidence` para leer únicamente evidencias de la presentación vigente, previa autorización de carpeta/expediente, comprobación de firma y SHA-256. La comparación de marca/modelo/serie y fechas permanece en reglas determinísticas, fuera del proveedor. La selección es exclusiva del servidor mediante `ALTINA_PROVIDER=mock|openai`; por defecto sigue Mock. Configuración y primera prueba controlada: [OpenAI + Altina](altina-openai.md).

El registro de evaluadores declara datos, slots, comparaciones, verificaciones visuales, versión de lógica y verificaciones humanas. El ejecutor recorre el registro sin una selección por IDs de requisito. Piloto:

- II.1: documento, legibilidad, identidad exacta, fechas disponibles y excepción de fábrica justificada para equipo menor de un año. Las series conservan ceros iniciales y distinguen O de 0.
- II.2: manual PDF y fotografía del manual físico en el equipo como evidencias independientes.
- II.6: fotografía reconocible de plataforma/canastillo, acceso y puerta. La operación del cierre automático siempre queda para comprobación humana/física.

La ausencia de evidencia obligatoria produce Subsanación requerida incluso usando el escenario Mock conforme. Los adjuntos opcionales del modo prueba no se convierten en archivos ficticios.

## Prueba manual exacta

1. Mantener una sola instancia del backend local. Iniciar el frontend con `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` y el backend con `npm run dev:server`. Abrir el portal conectado usando la pantalla local de Google en `http://localhost:3000/`.
2. Abrir Gestión → Administración → Configurar Altina. Pulsar **ACTIVAR ALTINA** y esperar la confirmación. El registrante no elige proveedor ni escenario.
3. Crear un equipo PEMP de prueba, completar datos y las 18 respuestas. Para ejercitar los seis escenarios del proveedor, adjuntar al menos: certificado II.1, manual PDF y foto II.2, foto de acceso II.6. En el piloto, otros adjuntos pueden ser opcionales; la emisión operativa conserva sus controles originales.
4. En Revisión y envío, pulsar **FINALIZAR REGISTRO Y ENVIAR A EVALUACIÓN**. Abrir Proceso. Debe mostrar Pendiente/Analizando expediente y los resultados por requisito. Puede cerrarse la pestaña y volver al mismo expediente.

Para escoger un escenario de pruebas, detener **solo el backend** con Ctrl+C y ejecutar uno de estos comandos desde la raíz del proyecto. No iniciar otro escritor en paralelo. El escenario se aplica a las siguientes ejecuciones, sin modificar las ya finalizadas.

| Prueba        | Comando del backend                                                      | Resultado esperado                                                    |
| ------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Conforme      | `ALTINA_MOCK_SCENARIO=conforme npm run dev:server`                       | Prevalidación conforme → disponible para revisión humana.             |
| Observaciones | `ALTINA_MOCK_SCENARIO=observaciones npm run dev:server`                  | Hallazgos simulados y acciones Corregir/Continuar.                    |
| Subsanación   | `ALTINA_MOCK_SCENARIO=subsanacion npm run dev:server`                    | Discordancia de serie / puerta no reconocida en los hechos simulados. |
| Insuficiente  | `ALTINA_MOCK_SCENARIO=insuficiente npm run dev:server`                   | Legibilidad no determinable, sin inventar datos críticos.             |
| Falla         | `ALTINA_MOCK_SCENARIO=falla npm run dev:server`                          | Fallida, sin resultado técnico, Reintentar/Continuar.                 |
| Timeout       | `ALTINA_MOCK_SCENARIO=timeout ALTINA_TIMEOUT_MS=5000 npm run dev:server` | Fallida por TIMEOUT, mismas alternativas.                             |

`ALTINA_MOCK_DELAY_MS=3000` permite observar el progreso con más tiempo. Los errores del proveedor se ejercitan cuando existe material suficiente para invocarlo: si faltan las cuatro evidencias piloto se informa insuficiencia antes de llamar al Mock.

### Acciones y recuperación

- **Altina desactivada:** desactivar desde Administración; presentar un equipo nuevo. Debe quedar Presentado, con ejecución No ejecutada por configuración y disponible para revisión humana. El cambio de configuración afecta futuros envíos, sin cancelar una ejecución ya iniciada.
- **Reintento:** provocar falla; reiniciar el backend en escenario conforme; volver al expediente y pulsar REINTENTAR ALTINA. Debe crearse otro intento, conservando el fallido. Mantener el escenario falla permite comprobar varios reintentos trazables.
- **Corrección/nueva versión:** provocar observaciones; pulsar CORREGIR EXPEDIENTE; editar un dato o reemplazar una evidencia; guardar y reenviar. El nuevo snapshot/version tendrá otra ejecución; se mantiene el resultado anterior.
- **Continuar directamente:** desde hallazgos o falla, pulsar CONTINUAR A REVISIÓN HUMANA. La decisión debe quedar en Historial con actor, fecha, versión y referencia al resultado. El equipo queda Presentado/Subsanación presentada. Seleccionar Revisor; comprobar que aún no está en revisión. Pulsar INICIAR REVISIÓN.
- **Cierre del navegador:** enviar y cerrar la pestaña durante el análisis. Abrir el portal conectado y el mismo expediente: el resultado debe recuperarse de Sheets.
- **Reinicio del backend:** usar demora Mock, enviar y detenerlo mientras está procesando. Al reiniciar, debe quedar Fallida por interrupción, con Reintentar/Continuar; los pendientes deben retomarse.
- **Regresión:** un operador debe mantener su flujo anterior; los PDF, códigos, vigencia, Home, navegación, layout y catálogo deben conservarse.

## Verificaciones automatizadas

`npm run lint`, `npm run format:check`, `npm run test`, `npm run build`.

Las pruebas usan Sheets/Drive simulados y fixtures identificadas; no crean acreditaciones ni archivos operativos en la cuenta del propietario. La validación visual usa una vista aislada en escritorio, tablet y móvil.

## Capa previa determinística

Antes del proveedor se comprueban las evidencias reales, su integridad, texto accesible y coincidencias inequívocas. Los defectos objetivos pueden resolver el requisito sin invocar al proveedor. Se conservan workflow, Mock e historial. Detalles, límites y dependencias: [capa determinística](altina-deterministic.md). El proveedor real solo recibe evidencias con interpretación pendiente; para el registrante todo sigue siendo una única prevalidación de Altina.
