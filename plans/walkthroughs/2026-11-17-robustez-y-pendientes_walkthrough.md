# Walkthrough: robustez del ecosistema y pendientes del backlog

Plan: [2026-11-17-robustez-y-pendientes_plan.md](../historyPlans/2026-11-17-robustez-y-pendientes_plan.md) (`ROBUSTEZ-PENDIENTES`, aprobado el 2026-11-20, cerrado el 2026-11-23 por decisión del usuario)

## Qué se hizo

| Fase | Resultado |
| :--- | :--- |
| A. Defectos abiertos (A1–A13) | Entradas del webhook validadas y escapadas (N2, 400 ante valores hostiles); respuestas 4xx/5xx en lugar de 200 vacío (R-API1, R-SPL1); métricas que conservan `totalRetriesCount` y `retryHistory` (R-C2d); módulo fallido termina en `error` (A5); `errorWorkflow` y cierre FAILED en la plantilla batch (R-BATCH1); trazabilidad `createdAtDate`/`updatedAtDate`/`updatedBy` en todos los logs (R-TRZ1); `RETRY_FULL` → 409 con la métrica `RUNNING` (N10); índice `ix_n8nProcessExecutionId_status` (N9); `maxItems` explícito; docs al día; proceso de humo del runner |
| B1. Red (R-NET1) | Reintentos solo donde el destino es idempotente; donde no, se detecta el fallo y se sella `FAILED` con motivo; corte tras 3 fallos seguidos de `HTTP_SendToSplitter`. Tabla en [`reports/2026-11-21-r-net1-reintentos_report.md`](../reports/2026-11-21-r-net1-reintentos_report.md) |
| C1. ErrorHandler | Rediseñado (de 23 a 12 nodos): lee la ejecución caída por la API de n8n, la clasifica por el nodo de entrada y sella una sola vez con guarda de estado |
| D1–D2. Fechas | Cadena fechas → módulo → proceso probada de extremo a extremo (S27); `targetType: PROCESS` despacha al `webhookUrl` del blueprint, así que las plantillas se encadenan por fechas (S26) |
| E. Marketing | Plan propio [`TEMPLATES-MARKETING`](../historyPlans/2026-11-23-templates-marketing_plan.md): `workflows/templates_marketing/`, actualizables desde sus padres; probado en seniat |
| F0–F1. Control | Contrato `operationSpecificDate`; plantilla `template_datafast_control.json` con su doc de uso (pruebas locales 65/65) |
| G. API de n8n | ACK con `n8nExecutionId`; reconciliador de ejecuciones muertas en el ErrorHandler (G2); sondeo del controlador de fechas por la API (G1); limpieza de 20 nodos en 7 workflows (G3); URL base derivada de `$execution.resumeUrl` (G5) |
| R-BATCH2 | El controlador batch espera a todos sus workers antes de cerrar (sin temporizadores) y cierra SUCCESS o FAILED con `batchesFailed`. [Propuesta](../reports/2026-11-23-r-batch2-cierre-batch_propuesta.md), opción A |

**Descartadas por el usuario:** B2 (lentitud de las llamadas), F2 (probar la plantilla de control en n8n), G4 (`executionTimeout`: la carga varía demasiado para fijar un tope).

**Pasan al backlog:** C2 (avisos por la API de notificaciones, a la espera de Tyson; §4 de [`backlog.md`](../backlog.md)) y D3 (secuencias por mes y semana; §3).

**Cambios de alcance:** C1 pasó de ampliar el ErrorHandler a rediseñarlo; B1 añadió `Code_CheckDispatchFailures`; la Fase G y R-BATCH2 no estaban en el borrador; E se resolvió en un plan propio.

## Verificación

- Pruebas locales de `tests/validacion_repo/` (13 archivos) en verde, entre ellas `test_a1_a4_robustez.js`, `test_g2_reconciler.js`, `test_g3_limpieza.js`, `test_g5_url_base.js`, `test_r_batch2_cierre.js`, `test_f1_control_template.js` y `test_templates_marketing.js`.
- Escenarios en n8n con la base `sidisDataFast` (`tests/simulacion/escenarios.js`, resultados en `RESULTADOS.md`): S01–S29. Últimas regresiones: G3 11/11; G5 S01, S25, S28, S10; R-BATCH2 S11, S29, S20, S15.
- Cada subida a n8n con respaldo previo y confirmación del usuario.

## Pendiente fuera de este plan

- Desactivar (sin borrar) el sondeo `dataFAST_operations_zz_sim_g5_resumeurl` y, cuando ya no se necesiten, los ejecutores de prueba `zz_sim_*`. Con confirmación del usuario.
- Revisión final con el agente `Workflow Reviewer` (2026-11-23): sin bloqueantes; 8 hallazgos importantes y varios menores, anotados como `REV-1` a `REV-9` en la §6 del [backlog](../backlog.md).
- Siguiente plan: [`INTEGRACION-SIDIS`](../historyPlans/2026-11-23-integracion-plantilla-sidis_plan.md), sustituido el 2026-11-25 por [`INTEGRACION-DFA`](../2026-11-25-integracion-template-dfa_plan.md).
