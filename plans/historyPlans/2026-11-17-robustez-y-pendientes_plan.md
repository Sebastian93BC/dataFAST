# Plan: robustez del ecosistema y pendientes del backlog

`ID: ROBUSTEZ-PENDIENTES` | `Estado: Completado (2026-11-23; aprobado el 2026-11-20). A, B1, C1, D1, D2, E, F (F0 y F1), G y R-BATCH2 hechas; B2, F2 y G4 descartadas; C2 y D3 pasan al backlog` | `Creado: 2026-11-17`

Origen: [backlog.md](../backlog.md) (secciones 2, 3, 4 y 6) y las notas del usuario del 2026-11-17. Sigue al plan [`VALIDACION-SIMULACION`](2026-11-13-validacion-y-simulacion_plan.md); sus hallazgos abiertos están en el [walkthrough](../walkthroughs/2026-11-13-validacion-y-simulacion_walkthrough.md) y en [design-decisions.md](../knowledge/design-decisions.md).

## Reglas que se mantienen

- El repo es la fuente de verdad. Cada cambio de workflow se hace primero en el JSON del repo, con su doc `workflows/docs/*_doc.md` y su entrada en `CHANGELOG.md`.
- En n8n: respaldo antes de cada actualización y **confirmación explícita del usuario en cada acción** (ver, crear, editar, activar o desactivar), una acción por llamada. No se borra ningún workflow, salvo ejecutores de prueba `zz_sim_*` creados por el script y con autorización.
- Alcance en n8n: workflows `dataFAST*` y plantillas del repo. El resto de la instancia no se toca.
- Pruebas sobre la base `sidisDataFast`, con procesos `zz_sim_*` y el runner de `tests/simulacion/`.
- No se toca `TO_DO.md`. `notas.txt` no se commitea.

## Entradas que necesito del usuario o de terceros

| Entrada | De quién | Bloquea |
| :--- | :--- | :--- |
| ~~Ejemplo de la mejora del ErrorHandler con la API de n8n~~ | Usuario | ✅ No hizo falta: el usuario indicó el 2026-11-21 que bastaba la API. Credencial `n8nApi` ya existente en n8n (`n8n_api_claude_dev`) |
| Muestra del proceso de marketing («tienes que pedirme la muestra») | Usuario | Fase E |
| API de notificaciones: endpoint, autenticación, body, remitente, límites (borrador ya redactado) | Tyson | Fase C2 |
| API de estado del cluster Mongo (CPU, conexiones) | Tyson | Fase D3 (fuera de este plan) |
| Salud de la instancia n8n en los cortes del 2026-11-16 (20:44:46, 22:03:12 y 22:52:44 UTC) | Usuario | Fase B2 (descartada el 2026-11-23) |

Las fases A, B1, C1 y D1–D2 no dependen de nadie. Estado al 2026-11-23: A, B1, C1, D1, D2, E, F (F0 y F1) y G hechas; B2, F2 y G4 descartadas; D3 fuera de este plan; queda C2 (Tyson).

---

## Fase A. Defectos abiertos sin dependencias externas

Orden por riesgo. Cada punto: cambio en el repo, prueba local cuando aplique (`check_workflows_static.js`, pruebas unitarias con el `jsCode` real), subida a n8n con confirmación y escenario de simulación.

| # | ID | Cambio | Workflow | Prueba | Estado |
| :--- | :--- | :--- | :--- | :--- | :--- |
| A1 | **N2** | Escapar con `JSON.stringify` el `processCustomId` (y cualquier valor del webhook) que se interpola en consultas Mongo. Validar su formato en `Code_RouteEntryMode` y responder 400 si no cumple. | `dataFAST` (revisar también splitter y orquestador de módulos) | Prueba negativa con comillas y operadores (`$ne`, `"}`); S02/S03 de regresión. | ✅ 2026-11-20. Subido; S19 (400 con valores hostiles, módulo hostil → 404). `test_a1_a4_robustez.js`. |
| A2 | **R-API1** (resto) | Salida de error en `MongoDB_FetchForRetry` y `MongoDB_ApplyReset` hacia `Respond_Rejected` (5xx con motivo). | `dataFAST` | Credencial errónea en un ejecutor de prueba o reintento sobre un proceso inexistente. | ✅ 2026-11-20. Subido; `Respond_Error` (500) en `FetchForRetry`, `ApplyReset` y `FetchMetricForRetry`. |
| A3 | **R-SPL1** | Validar `processCustomId` y `operationsToExecute` antes del `Respond` y devolver 400. El orquestador de módulos deja de recibir 200 vacío. | `dataFAST_splitter` | S08 y S09 de regresión. | ✅ 2026-11-20. Subido; S08 (lote vacío, `{}` y operación sin `_id` → 400). |
| A4 | **R-C2d / N5** | `MongoDB_UpdateMetricsSuccess` (y el cierre de NEW/FAIL) con `$set` en lugar de `$project`, como R-EH3: conserva `totalRetriesCount` y `retryHistory`. | `dataFAST` | Prueba unitaria del pipeline + S04. | ✅ 2026-11-20. Subido; verificado en Mongo con S01, S03 y S04 (NEW, SUCCESS y FAILED conservan los contadores). |
| A5 | **Módulo en `success`** | Cambiar `NoOp_ModuleFailedEnd` por `Stop and Error` para que la ejecución termine en error y salte el ErrorHandler. Antes, comprobar que el ErrorHandler no sella dos veces lo que el orquestador ya selló. | `dataFAST_ModuleOrchestrator` | S16 de regresión: ejecución en `error` y un solo aviso. | ✅ 2026-11-20. Subido; S16 (ejecución del módulo en `error`, ErrorHandler avisa sin sellar). |
| A6 | **R-BATCH1** | Declarar `errorWorkflow` en la plantilla batch; que el ErrorHandler cierre el log del controlador y la métrica. Revisar el orden de `batchesLaunched` y `batchesCompleted`. Cerrar la métrica en `SUCCESS`/`FAILED` en lugar de `IDLE` (backlog §2). | `template_datafast_batch`, `dataFAST_ErrorHandler` | S11 con caída provocada del controlador. | ✅ 2026-11-20. Subido; S20 (caída provocada del controlador batch: log y métrica FAILED). |
| A7 | **R-TRZ1** | `createdAtDate`, `updatedAtDate` y `updatedBy` en todas las escrituras de `Datafastoperationlogs`. Ajustar schema y diccionario si hace falta. | Todos los que escriben logs | Regla S10 de `check_workflows_static.js` en verde; S01 de regresión. | ✅ 2026-11-20. Subido; S01, S02, S11, S12 y S18 sin avisos de trazabilidad. |
| A8 | **N10** | Evitar que un log `RUNNING` vuelva a `PENDING` con su ejecutor vivo. Primero confirmar el caso contra `design-decisions.md` (el paso a `PENDING` en reintento es intencional). | `dataFAST` | Escenario de reintento con ejecutor lento. | ✅ 2026-11-21. Decisión del usuario: `RETRY_FULL` → 409 si la métrica sigue `RUNNING`. Subido; S21, S02 y S03. |
| A9 | **N9** | Índice para `n8nProcessExecutionId` en `indexes.manifest.json` y `db.sh apply-validators`. Lo usa el ErrorHandler. | `collections/` | `db.sh inspect` sin drift. | ✅ 2026-11-21. Índice `ix_n8nProcessExecutionId_status` aplicado a `sidisDataFast`. |
| A10 | **N6** | Confirmar el valor por defecto de `maxItems` en los `Limit` y fijarlo explícito. | Los que lo usen | Estática. | ✅ 2026-11-21. Subido; S01 y S08. |
| A11 | **R-OP1, N13** | Quitar el nodo `error` deshabilitado y corregir el comentario engañoso. | `dataFAST_operations` | `check_workflows_static.js` sin defectos. | ✅ 2026-11-20. Solo repo (`dataFAST_operations` es el demo, fuera del despliegue). |
| A12 | **N8, N11, N14** | Actualizar las docs de splitter y operations; quitar la URL interna de la nota de `collection_management`; documentar la transición `RUNNING→FAILED`. | Docs | Revisión. | ✅ 2026-11-20/21. Docs al día; nota de `collection_management` subida (S12). |
| A13 | Runner | Proceso de humo previo que confirme que n8n lee `sidisDataFast`; texto de S15 («batch cierra en SUCCESS»); comprobación de R-EH4 en S05 bien enfocada; limitaciones de la API pública en `tests/simulacion/README.md`. | `tests/simulacion/` | Runner. | ✅ 2026-11-21. Proceso de humo (`escenarios.js smoke`), texto de S15, R-EH4 en S05 y límites de la API en el README; S05 pasa. |

Cierre de la fase: revisión con el agente `Workflow Reviewer` sobre los workflows tocados.

## Estado del plan (2026-11-21)

**Completas:** Fase A (A1 a A13), B1 (R-NET1, cuatro pasos), C1 (ErrorHandler rediseñado) y D1 y D2 (fechas → módulo → proceso y fechas sobre plantillas). Todo subido a n8n o aplicado a la base de desarrollo y probado con los escenarios de `tests/simulacion/` (ver `RESULTADOS.md`).

**Pendientes:**
- **B2:** ❌ descartada por el usuario (2026-11-23).
- **C2:** aviso por la API de notificaciones. Depende de Tyson. Pasada al [backlog](../backlog.md) al cerrar el plan.
- **R-BATCH2:** ✅ (2026-11-23, opción A de la [propuesta](../reports/2026-11-23-r-batch2-cierre-batch_propuesta.md)): el controlador espera a sus workers. Plantilla cambiada; `test_r_batch2_cierre.js`; escenario S29. Subida a n8n el 2026-11-23; S11, S29, S20 y S15 en verde (para S15 se creó el ejecutor simulado `zz_sim_mkt_m_email_result`, que faltaba).
- **E:** ✅ proceso de marketing → plan propio [`TEMPLATES-MARKETING`](2026-11-23-templates-marketing_plan.md), completado el 2026-11-23 y probado en seniat: plantillas en `workflows/templates_marketing/`.
- **F2:** ❌ descartada por el usuario (2026-11-23); la plantilla de control queda probada solo en local (`test_f1_control_template.js`).
- **Sondeo `zz_sim_g5_resumeurl`:** desactivarlo en n8n (sin borrarlo) cuando el usuario confirme.
- **Cierre de la Fase A:** revisión con el agente `Workflow Reviewer` sobre los workflows tocados.
- **Cierre del plan:** ✅ 2026-11-23, decisión del usuario. C2 pasa al backlog (§4, a la espera de Tyson); ver el [walkthrough](../walkthroughs/2026-11-17-robustez-y-pendientes_walkthrough.md).

**Cambios de alcance respecto al borrador:** C1 pasó de «ampliar el ErrorHandler» a rediseñarlo (de 23 a 12 nodos); en B1 se añadió `Code_CheckDispatchFailures` (corte tras 3 fallos seguidos de `HTTP_SendToSplitter`), que no estaba en la tabla.

## Fase B. Red y rendimiento de la instancia

| # | Punto | Cambio | Estado |
| :--- | :--- | :--- | :--- |
| B1 | **R-NET1** | Decidir nodo por nodo. `retryOnFail` (3 intentos, 5 s) solo donde el destino es idempotente o tiene clave única que evita el doble despacho (splitter: marca `QUEUED` por clave única). Donde no lo sea, detectar el fallo y sellar `FAILED` con motivo en lugar de colgarse. Valorar la URL interna de n8n en lugar de la pública. Tabla de decisión en `design-decisions.md`. | ✅ 2026-11-21. Los cuatro pasos de la [tabla](../reports/2026-11-21-r-net1-reintentos_report.md) hechos, subidos y probados (S22, S23, S24, S11, S12; regresión S08, S01, S20, S05, S16, S14). Queda solo la causa de fondo (B2). |
| B2 | Lentitud de las llamadas | Con los datos de salud de la instancia que aporte el usuario: decidir si basta con B1 o si hay que adelantar `Respond_*` en `dataFAST` y en el splitter. | ❌ Descartada por el usuario (2026-11-23). |

## Fase C. ErrorHandler y notificaciones

| # | Punto | Cambio | Estado |
| :--- | :--- | :--- | :--- |
| C1 | **ErrorHandler con la API de n8n** (nota del usuario) | Lee la ejecución caída con `GET /executions/{id}?includeData=true`, la clasifica por su nodo de entrada y decide qué sellar con una sola función (`Code_AnalyzeExecution`); un único sellado con guarda de estado reemplaza la deducción en 4 niveles. Sin la API, modo degradado con un filtro por el id de la ejecución. La clave vive en una credencial `n8nApi`, no en el JSON. Detalle en `workflows/docs/dataFAST_ErrorHandler_doc.md` (beta 0.1.0). | ✅ 2026-11-21. **Rediseñado** (no solo ampliado): ErrorHandler beta 0.1.0, 12 nodos, la API de n8n como fuente de verdad, sin la deducción por niveles. Subido; S25, S05, S20, S22 y S16. |
| C2 | **Notificaciones por API** (Tyson) | Sustituir el nodo Gmail por una llamada HTTP; destinatario, asunto y cuerpo en un nodo previo (resuelve también N12). Aplica al ErrorHandler y al controlador de fechas, que reutiliza ese aviso. Bloqueado hasta la respuesta de Tyson. | ⏳ Bloqueado hasta la respuesta de Tyson. |

## Fase D. Controlador de fechas y cadena completa

| # | Punto | Cambio | Estado |
| :--- | :--- | :--- | :--- |
| D1 | **Fechas → módulo → proceso** (nota del usuario) | Escenario de extremo a extremo que encadene `sequential_dates_controller` → `dataFAST_ModuleOrchestrator` → `dataFAST` → splitter → operations, con varias fechas y un fallo en la segunda. S17 ya cubrió fechas con `targetType: MODULE`; este escenario añade la comprobación de trazabilidad (`sequenceExecutionId` en todos los logs) y el fail-fast con A5 aplicado. | ✅ 2026-11-21. Escenario S27: fail-fast (solo la 1a fecha), trazabilidad de secuencia y de módulo en los 68 logs, y los dos avisos del ErrorHandler. Encontró y corrigió el aviso fail-fast vacío del controlador (mapeo de `ExecuteWorkflow_TriggerAlert`). |
| D2 | `targetType: PROCESS` con plantillas | Despachar al `webhookUrl` del blueprint, como hace el orquestador de módulos, para que `little`, `batch` y `collection_management` también puedan encadenarse por fechas. | ✅ 2026-11-21. Controlador beta 0.0.7: despacha al `webhookUrl` del blueprint; ACK de `little` con su `processCustomId`. Subido; S26 (`little` y `collection_management`, 2 fechas), S18 y S10. `batch` queda fuera por R-BATCH2 (hallazgo abierto). |
| D3 | Secuencias por mes y por semana | Fuera de este plan salvo que el usuario lo priorice (backlog §3). | ⏳ Fuera de este plan salvo que el usuario lo priorice. |

## Fase E. Proceso de marketing

Definir el proceso de marketing de forma explícita: tabla `Process_template.xlsx`, blueprint de `Datafastprocess` con `generate_process_json.js` y ejecutor en `proyectos/<proyecto>/workflows/`. **Necesita la muestra del usuario.** Si el proceso es grande, pasa a un plan propio.

## Fase F. Pantalla de control (solo diseño)

Nota del usuario: una pantalla donde se define qué se procesa (módulo o proceso), los cron o webhooks de entrada y los parámetros que se envían.

**Estado (2026-11-21): diseño redactado y pendiente de revisión** en [`reports/2026-11-21-pantalla-de-control_diseno.md`](../reports/2026-11-21-pantalla-de-control_diseno.md). Aclaración del usuario: el panel es un **workflow de control en n8n** (carriles formados por un disparador cron o webhook y su definición, que desembocan en una cadena de despacho compartida), no una interfaz de Lovable ni definiciones en Mongo. Ejemplo del usuario en `archivos_temporales/`. Lo de marketing queda aparcado por decisión del usuario.

**Decisión del usuario (2026-11-21):** el panel es específico de cada proyecto; se entrega **la plantilla con un esquema base y su documentación de uso** (dentro del workflow y en `workflows/docs/`), **no** un workflow de control por proyecto. Se descarta la etapa F3.

| Etapa | Estado |
| :--- | :--- |
| F0 contrato de fecha (`operationSpecificDate`) en `dataFAST` y el orquestador de módulos | ✅ subido a n8n (2026-11-22, con la Fase G) |
| F1 plantilla `template_datafast_control.json` + doc de uso + pruebas locales (65/65) | ✅ |
| F2 probar la plantilla en n8n (importarla en una instancia, escenarios de despacho, solapamiento, destino caído) | ❌ Descartada por el usuario (2026-11-23) |
| F3 instanciar el ejemplo del usuario | ❌ descartada |

## Fase G. Simplificar y robustecer los workflows con la API interna de n8n (propuesta del usuario, 2026-11-21)

Ahora que el ErrorHandler lee las ejecuciones por la API de n8n, revisar el resto de workflows de `workflows/` para ver dónde esa lectura permite quitar lógica, sustituir deducciones frágiles y controlar mejor las ejecuciones. **Estado (2026-11-21): propuesta redactada, a la espera de que el usuario elija** en [`reports/2026-11-21-fase-g-workflows_propuesta.md`](../reports/2026-11-21-fase-g-workflows_propuesta.md). Criterio del usuario: reducir nodos y simplificar donde la API facilite identificar las ejecuciones. G1 los sondeos (controlador de fechas y módulo) dejan de adivinar si algo murió y consultan la API; G2 detector de ejecuciones muertas con cron dentro del ErrorHandler; G3 limpieza (~25 nodos: `NoOp` y ramas de prueba); G4 `executionTimeout`; G5 URL de la instancia. Balance estimado: unos 25 nodos y 10 k caracteres menos.

**Orden aprobado por el usuario (2026-11-21):** (1) ACK con `n8nExecutionId` ✅ (`dataFAST` `Respond_New`/`Respond_Retry` subido a n8n; `batch` `Respond_ControllerAck` solo en la plantilla del repo; prueba `test_g_ack_executionid.js` 11/11); (2) G2 reconciliador en el ErrorHandler ✅ subido a n8n y probado (7 nodos, `test_g2_reconciler.js` 27/27, escenario S28 pasa; el ErrorHandler queda ACTIVO); (3) G1 sondeo del controlador de fechas ✅ subido a n8n y probado (beta 0.0.8, −3 nodos netos, `test_g1_fechas_api.js` 32/32; regresión S10, S10b, S11, S16, S18, S26 y S27 en verde); el orquestador de módulos no se toca (añadiría 2 nodos) ⏳; (4) G3 limpieza ✅ subida a n8n (−20 nodos en 7 workflows, `test_g3_limpieza.js` 31/31; `Set_Mode_*` se conservan porque construyen contexto); regresión 11/11 en verde (S01, S02, S10, S11, S16, S18, S20, S21, S23, S26, S27) ✅; (5) G4 ❌ descartado por el usuario (2026-11-22): la carga del clúster, de n8n y el volumen de datos y operaciones varían tanto que no se puede fijar un `executionTimeout` apropiado, y cortaría corridas legítimas; (6) G5 ✅ en el repo: URL base derivada de `$execution.resumeUrl` (sondeo verificado en n8n; 8 nodos/códigos y 2 plantillas; `test_g5_url_base.js` 30/30); subido a n8n el 2026-11-22 (`dataFAST`, splitter, ErrorHandler, controlador de fechas); regresión S01, S25, S28 y S10 en verde ✅. Queda desactivar el sondeo `zz_sim_g5_resumeurl` ⏳.

## Fuera de alcance (siguen en el backlog)

Balanceo de carga por CPU y conexiones y acelerador dinámico (dependen de la API del cluster, Tyson); batch avanzado; despliegue automático de productivos; generador de ejecutor de borrado para `CollectionManagement`; schema de `Databasecollection`; reintento de módulo `RETRY_FAILED`/`RETRY_ALL`; pasos secuenciales en `sidis_batch`; Fase 2.1.

## Entregables y cierre

- Workflows y docs actualizados en el repo, subidos a n8n con confirmación.
- Escenarios nuevos o ajustados en `tests/simulacion/escenarios.js` y resultados en `RESULTADOS.md`.
- `design-decisions.md`, `backlog.md` y `CHANGELOG.md` al día.
- Walkthrough en `plans/walkthroughs/`, plan archivado y registro en `Completado`.

## Orden propuesto

1. ~~Fase A~~ ✅
2. ~~Fase B1~~ ✅ y Fase D1–D2 (pendiente).
3. ~~Fase C1~~ ✅ y E en cuanto llegue el material del usuario (pendiente).
4. Fase F (documento de diseño, pendiente).
5. Fase C2 cuando responda Tyson (pendiente).
