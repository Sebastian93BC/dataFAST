# Walkthrough: validación del repo y simulación de procesos en n8n

Plan: [2026-11-13-validacion-y-simulacion_plan.md](../historyPlans/2026-11-13-validacion-y-simulacion_plan.md) (`VALIDACION-SIMULACION`)

## Alcance final

- Repo como fuente de verdad. Solo se tocaron los workflows del ecosistema `dataFAST*`, más el orquestador de módulos, que pasó a llamarse `dataFAST_ModuleOrchestrator`.
- Base de pruebas: `sidisDataFast` en el cluster de desarrollo. Los datos de prueba (`zz_sim_*`) se conservan a propósito.
- Sin copias `_dev` en n8n: se probaron los workflows originales, con respaldo antes de cada actualización y confirmación explícita en cada acción sobre n8n.
- El plan original (copias `_dev`, `SIM-PROCESOS-DEV`) se descartó por decisión del usuario.

## Fases

| Fase | Resultado |
| :--- | :--- |
| 0. Herramientas en `tests/simulacion/` | Completa: 20 procesos sintéticos, generador de workflows, cliente de la API de n8n, runner de escenarios. |
| 1. Base `sidisDataFast` | Completa: colecciones, validadores D17–D20 e índices. |
| 2. Workflows en n8n | Completa: 8 workflows del alcance actualizados y 14 ejecutores `zz_sim_*` creados. |
| 3. Escenarios | Completa (ver tabla). S13 se omitió por decisión del usuario. |
| Bloque E. Revisión con `Workflow Reviewer` | Completo. Sus hallazgos se registraron en el backlog (ver abajo). |
| 4. Triage y cierre | Completa. Este documento y el archivado son el último paso. |

## Escenarios (Fase 3)

| Escenario | Resultado | Nota |
| :--- | :--- | :--- |
| S01, S01b, S01c | PASA | Proceso feliz, paralelismo y trazabilidad de negocio. |
| S02 | PASA | Fallo lógico: la operación queda FAILED y el resto PENDING. |
| S03 | PASA | Falló en la primera pasada por R-API1. Tras la corrección, el segundo reintento responde 409 con motivo. |
| S04 | PASA | Reintento de grupo. |
| S05 | PASA | Crash: el ErrorHandler sella la operación. La comprobación de R-EH4 en `errorsHistory` salió «ausente»: queda por verificar. |
| S06 | PASA | Fechas en PROCESS con fail-fast. |
| S07 | PASA | Cae el orquestador: el ErrorHandler de nivel 3 sella los PENDING como FAILED. Se usó una edición temporal de `dataFAST`, que se restauró. |
| S08, S09 | PASA | Lote vacío y payload `{}`. |
| S10, S10b | PASA | Secuencias y fail-fast. S10 cayó una vez por red. |
| S11 | PASA | Controlador batch: 10 lotes, 500 de 500 documentos. |
| S12 | PASA | Retención de `collection_management`. |
| S13 | Omitido | Carga de ~600 despachos. Decisión del usuario: no aportaba cobertura funcional y la instancia había mostrado cortes. |
| S14, S15 | PASA | Módulos por el orquestador. |
| S16 | PASA | Módulo con fallo lógico en la etapa 2. Dos intentos cayeron por red; el tercero pasó sin cortes. |
| S17 | PASA | Fechas con `targetType: MODULE`: orden correcto y fail-fast. |
| S18 | PASA | Plantilla `little` por webhook. |

## Pruebas locales

- `validator_probe.js`: 25/25 con los validadores mínimos (D17–D20).
- `test_errorhandler_metricas.js`: 9/9 para R-EH3 y R-EH4.
- `test_r_mod1_evaluate.js`: 24/24 para la evaluación de etapas de R-MOD1.
- `check_workflows_static.js`: sin defectos nuevos. Solo queda R-OP1 en `dataFAST_operations`.

## Cambios en el repo durante el plan

- **Validadores (D17–D20):** solo se exige `_id` y la clave única. El resto de campos se corrige en origen.
- **Plantillas `batch` y `little`:** corregidas en origen (`lastSuccessfulExecution`, estados del log, `executionOrder: v1`).
- **Métricas de duración:** `null` mientras no hay histórico.
- **R-EH3 y R-EH4 (ErrorHandler):** conservan los campos de módulo y de reintento, y escapan el mensaje.
- **R-API1 (parcial):** la rama de reintento y el blueprint inexistente en NEW responden 4xx con motivo (404, 409 o 400). Quedan sin salida de error `MongoDB_FetchForRetry` y `MongoDB_ApplyReset`.
- **N1:** un reintento sin `processCustomId` responde 400 y no crea una ejecución NEW.
- **N3:** lecturas con `alwaysOutputData` y 404 cuando no hay datos.
- **R-MOD1:** la etapa sin métricas se da por fallida tras 5 minutos desde el despacho. Probado de extremo a extremo en n8n (ejecución 60297).
- **Renombrado:** `Sidis_ModuleOrchestrator` pasa a `dataFAST_ModuleOrchestrator`. Comando `rename` en `n8n_api.js`.
- **Comando `delete`:** solo borra ejecutores `zz_sim_*` registrados por el script, y primero los desactiva.

Commits principales: `a3b9f12` (unificación de planes), `9cbcb64` (validadores mínimos), `7b569e7` (D18, R-C1), `66d135a` y `46c5b06` (Fases 0 y 1), `9c4d120` (ampliación a módulos), `c4cfd9a` (little), `00a8114` (tanda 4), `07ac5cd` (S16 y S17), `e7afb2b` (R-API1), `9f7ca50` (N1, N3 y renombrado), `39f9741` (R-MOD1).

## Operaciones en n8n

- Respaldos antes de cada actualización, en `tests/simulacion/backup/`.
- Actualizaciones: los 8 workflows del alcance, `dataFAST` tres veces (R-API1, N1 y N3) y el orquestador dos veces.
- Ejecutores `zz_sim_*`: creados, activados para las pruebas y **desactivados y borrados en la Fase 4**, a petición del usuario. Eran 15, todos registrados en `dev.config.json`, que quedó vacío.
- Edición temporal de `dataFAST` para S07, restaurada con la versión del repo.

## Hallazgos y estado

| ID | Estado | Nota |
| :--- | :--- | :--- |
| R-API1 | Parcial | Faltan salidas de error en `FetchForRetry` y `ApplyReset`. |
| R-MOD1 | Corregido | Probado de extremo a extremo. La ejecución del módulo sigue en `success` porque termina en `NoOp_ModuleFailedEnd`. |
| R-EH3, R-EH4 | Corregidos | R-EH4 queda por verificar en S05. |
| R-C1, R-C2, R-C3 | Corregidos | |
| N1, N3 | Corregidos | |
| N2 | Abierto | Interpolación sin escapar en las consultas de Mongo a partir del `processCustomId` del webhook. Riesgo alto. |
| N5 / R-C2d | Abierto | Corridas NEW y FAIL borran `totalRetriesCount` y `retryHistory`. |
| N6 | Abierto | `Limit` sin `maxItems`. Confirmar el valor por defecto en n8n. |
| N7 | Descartado | La plantilla `little` sí crea la métrica en la primera corrida, como comprobó la ejecución. |
| N8 | Abierto | Docs de splitter y operations sin actualizar desde octubre. |
| N9 | Abierto | Falta un índice para `n8nProcessExecutionId`. |
| N10 | Abierto | Un log RUNNING puede pasar a PENDING con su ejecutor vivo. |
| N11, N12 | Abierto | URL interna en una nota de `collection_management`; destinatario fijo del Gmail. |
| N13, N14 | Abierto | Comentario engañoso en operations; transición RUNNING→FAILED sin documentar. |
| R-SPL1 | Abierto | El splitter acepta payloads incompletos y responde 200 vacío, lo que rompe el nodo HTTP del orquestador. |
| R-BATCH1 | Abierto | `template_datafast_batch` sin `errorWorkflow`. |
| R-NET1 | Abierto | Ninguna llamada HTTP entre workflows tiene reintentos. Hubo cortes en la instancia el 2026-11-16. |
| R-TRZ1 | Abierto | Los logs no llevan `createdAtDate`, `updatedAtDate` ni `updatedBy`. |
| R-OP1 | Abierto | Nodo `error` deshabilitado conectado en `dataFAST_operations`. |
| Ejecución del módulo en `success` | Abierto | Una etapa fallida termina en `NoOp_ModuleFailedEnd`, que no lanza error ni activa el ErrorHandler. |
| Gmail del ErrorHandler | Pendiente externo | Esperando a Tyson. Registrado en el backlog. |

## Limitaciones

- S13 no se ejecutó: no hay prueba de carga.
- Los datos de prueba (`zz_sim_*` en `sidisDataFast`) se conservan por decisión del usuario.
- La ejecución de R-EH4 dentro de S05 no es concluyente.
- La prueba de extremo a extremo de R-MOD1 necesitó un ejecutor de prueba, que se creó y se borró después.

## Referencias

- Backlog: `plans/backlog.md`, sección 6 y tabla de R-MOD1 y R-API1.
- Decisiones y defectos: `docs/knowledge/design-decisions.md`.
- Resultados de cada escenario: `tests/simulacion/RESULTADOS.md`.
