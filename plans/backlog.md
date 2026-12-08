# Backlog de pendientes

`lastUpdated: 2026-12-07`

Fuente única de ideas y pendientes que todavía no tienen plan propio. Sustituye a `roadmap_pendientes.md`, `todo.md` y `todo_list.md`; su contenido se conserva aquí y la versión anterior queda en git.

Cuando un punto pasa a ejecutarse, se crea su plan en `plans/YYYY-MM-DD-<nombre>_plan.md`, se registra en [registry.md](registry.md) y aquí se enlaza.

**Estados:**

- `Abierto`: sin plan.
- `En plan`: lo cubre un plan activo.
- `Parcial`: una parte está hecha o cubierta.
- `Hecho`: cerrado; se deja como referencia.

---

## 1. Pruebas y calidad

| Punto | Origen | Estado | Notas |
| :--- | :--- | :--- | :--- |
| Entorno de pruebas en n8n que no altere los flujos productivos | roadmap ("Definición de pruebas") | `En plan` | Copias `_dev` y base `sidisDataFast`. Ver [plan de validación y simulación](2026-11-13-validacion-y-simulacion_plan.md). |
| **Tarea a.** Aplicar el estándar de trazabilidad de [`docs/guides/n8n-traceability.md`](../docs/guides/n8n-traceability.md) y el estándar de la plantilla a las operaciones que escriben en MongoDB y evaluar si las operaciones actuales lo cumplen | todo (Tarea a) | `Parcial` | El plan de validación y simulación lo verifica en las colecciones Sidis. Lo comprueba sobre los documentos escritos en cada escenario y con una auditoría estática de los nodos Mongo. Las operaciones de negocio de los proyectos (`blame_<operationName>`, `stageHist`/`statusHist`) quedan fuera. |

## 2. Plantillas y generador de workflows

| Punto | Origen | Estado | Notas |
| :--- | :--- | :--- | :--- |
| **La URI como argumento de `mongosh` en el banco de simulación y en los ejemplos de `tests/offline/`.** `tests/simulation/lib.js` (`mongosh` con la URI del archivo de variables) y los ejemplos `mongosh "$DATAFAST_MONGO_URI" --quiet --file …` de `tests/offline/README.md`, `tests/offline/seed_test_process.js`, `tests/offline/validator_probe.js`, `tests/collection_management/README.md` y `seed_test_data.js` la pasan como argumento: cualquier proceso del mismo usuario la ve con `ps -ww` | plan `SECRETOS-FD`, decisión 3 (2026-12-08) | `Abierto` | No los corre ningún proyecto ni el despliegue. Arreglo: como `db.sh` (D31), la URI por la entrada estándar a un `mongosh --nodb` que la lee y conecta, y el entorno de `mongosh` sin secretos; en los ejemplos, la forma de `db.sh` o `dfa mongo`. |
| **`--find-rejected` no valida el documento que escribe el ejecutor.** Dos diferencias que se arreglan en el mismo cambio, en `deploy/build/find_rejected.js`. (1) La marca interna del contrato queda sin resolver: `runId` del blame (y cualquier valor de `RUN_ID`) sale como `"n8n:$execution.id"` entre caracteres U+2063, porque `applyContract` la pone y `toMongosh` no la convierte (en el ejecutor la convierte `toJs`). (2) El blame no lleva el subobjeto `n8n: { workflow, workflowName, executionId }`: `addBlameN8n` solo se aplica en el generador (`adapt_operation.js`). Un validador que restrinja el contenido del blame daría por rechazadas filas que no lo están, o al revés | piloto 2026-12-07, tras `a71cf9f` (ya estaba en `ec3f854`) | `Abierto` | Lo comprobó el usuario: en el piloto los documentos de `merchants` sí llevan `blame_00_merchants.n8n`, y hoy no le afecta (sus dos validadores de comercios solo exigen que el blame sea un objeto). Arreglo acordado: aplicar `addBlameN8n` en el diagnóstico y cambiar cada marca, en las etapas de todas las piezas, por texto como el que escribe n8n: `"0"` para `$execution.id` (dígitos, como los ids de n8n, que numera desde 1) y el nombre del ejecutor (`<PROJECT_CODE>_<proceso>`) para `$workflow.id` y `$workflow.name`; imprimir una nota con los valores usados. Pruebas en `test_find_rejected.js` (incluido el caso de `merchants`) y verificación en el n8n desechable. Conviene antes de que un proyecto real tenga un validador que restrinja el blame. |
| **`customParameters` no llega al ejecutor.** El orquestador lo acepta en la llamada (`Code_InitParams`) pero no lo guarda en el log, así que el ejecutor no lo ve | revisión de D5 2026-11-26 | `Abierto` | Guardarlo en cada log en `Code_PreExpandLogs` (y en el esquema), o leerlo de la métrica. |
| **Cabecera declarativa de cada operación** (origen de los parámetros, borrado previo, condición de calendario) para que el generador sustituya `D` y cree solo el borrado previo y la condición de calendario | `docs/guides/n8n-adaptation.md` §1.5; plan `CABECERA-GENERADOR` | `Completado` | La plantilla la definió en su commit 650c871 (forma fija de `Parámetros`, `Cadencia` y `Borrado previo`; `const D`). Hecho el 2026-12-02: `D` desde `Set_RunDate`, borrado previo como nodo, cadencia evaluada por `dataFAST`. |
| **Plantilla JSON del ejecutor como única fuente** (I3). `build_executor.js` no lee `template_datafast_operations.json` y ya divergieron: los ejecutores generados no escriben `updatedAtDate`/`updatedBy` (DEFECTO de trazabilidad) y la plantilla no tiene el FIX 12 del generador | notas del usuario 2026-11-26 | `Abierto` | Pasado a backlog por el usuario el 2026-11-26. Análisis: [`reports/2026-11-26-plantilla-ejecutor_report.md`](reports/2026-11-26-plantilla-ejecutor_report.md). Bloquea los modos `simulation`/`test` en `DailyExecution` (plan `MODOS-SELECCION`, F3). |
| **Particionado por otros campos** (fechas, `shardId`, `chunkId`, valores distintos) y tope de particiones simultáneas | notas del usuario 2026-11-26 | `Abierto` | El usuario decidió el 2026-11-26 dejarlo como está: el blueprint solo indica la cantidad (`parallelBatchCount`) y la operación define a mano el campo de partición si lo amerita. Diseño propuesto: [plan `PARTICIONADO`](2026-11-26-particionado-operaciones_plan.md) (pausado). |
| **Simplificar el camino clásico** (prompt + planilla `.xlsx` → `generate_process_json.js`) si ningún proyecto lo usa: con `build_project.js` el blueprint es un `blueprint.csv` por proceso | revisión de `docs/guides/` 2026-11-26 | `Abierto` | Hoy lo usan `generate_process_json.js` y el banco de simulación. |
| **Tarea b.** Workflow de gestión de colecciones (borrado manual o por retención), paralelizable como `dataFAST`, con un único nodo operacional de borrado | todo (Tarea b) | `Hecho` | `template_datafast_collection_management` v2.0.0 (plan `COLL-MGMT-PARALLEL`, 2026-10-12) y v2.1.0 (2026-10-23). |
| Tarea b: días de retención leídos de `Databasecollection` | todo (Tarea b) | `Hecho` | Se leen de `retentionManagement.days` y `retentionManagement.field`, con defaults `731` y `file_date` (v2.1.0). |
| Colección de la que `collection_management` lee los parámetros de retención en un proyecto de la plantilla (antes de habilitar el borrado físico, D23) | PREGUNTAS 2026-11-26 | `Abierto` | Decisión del usuario (2026-11-26): se define al desarrollar las operaciones y el flujo de datos de cada proyecto, no en el módulo. |
| Tarea b: campos de match (p. ej. `file_date`, índice de paralelización) definidos en el documento del proceso, con la consulta construida dinámicamente | todo (Tarea b) | `Hecho` | `dateField`/`parallelizationField` y `parallelBatchCount` desde `Datafastprocess` (v2.1.0). |
| Tarea b: que el generador de ejecutores cree un ejecutor de borrado (una operación con código variable) para `processType: CollectionManagement` | todo (Tarea b) | `Abierto` | `build_executor.js` genera siempre la estructura genérica, con un `NoOp` por operación. `generate_process_json.js` conoce el tipo, pero no cambia la plantilla. |
| `Databasecollection` sin schema en `collections/schemas/` | todo (ejemplo de documento) | `Abierto` | El ejemplo de documento está en el [anexo](#anexo-ejemplo-de-documento-de-sidiscollection). Hoy los campos solo se documentan en `template_datafast_collection_management_doc.md`. |
| `sidis_batch`: uno o varios pasos que siempre se ejecuten en secuencia | todo_list | `Abierto` | |
| `dataFAST little`: activación vía webhook | todo_list | `En plan` | `VALIDACION-SIMULACION` (2026-11-13): webhook `datafast-little` con ACK inmediato, campos de módulo y estados finales `SUCCESS`/`FAILED`. Se prueba en S18. |
| `sequential_dates_controller` con `targetType: PROCESS` solo despacha a la entrada de `dataFAST` | `VALIDACION-SIMULACION` | `Hecho` (2026-11-21, plan `ROBUSTEZ-PENDIENTES` D2; subido y probado con S26) | Las plantillas (batch, collection_management, little) solo se encadenan por fechas dentro de un módulo. Habría que usar el `webhookUrl` del blueprint, como hace `dataFAST_ModuleOrchestrator`. |
| Plantilla batch: cerraba la métrica en `IDLE` y no tenía ruta de fallo (hoy cierra en `SUCCESS`; la ruta de fallo es el `errorWorkflow`, A6) | `VALIDACION-SIMULACION` | `Hecho` en el repo (2026-11-20, A6; subido y probado con S20) | Un orquestador no puede detectar un fallo de batch. `little` ya cierra en `SUCCESS`/`FAILED`. |

## 3. Orquestación y rendimiento

| Punto | Origen | Estado | Notas |
| :--- | :--- | :--- | :--- |
| Procesamiento secuencial de fechas | roadmap (Mejora 2) | `Hecho` | `dataFAST_sequential_dates_controller` (v0.2.0). |
| `sequential_dates_controller`: generar la secuencia por mes (primer día, último día o día 15) y por semana (p. ej. todos los lunes o un día X) | roadmap | `Abierto` | Hoy genera un día a la vez entre `startDate` y `endDate`. |
| Batch avanzado: límites dinámicos por volumen de documentos o por ventanas de tiempo | roadmap (Mejora 2) | `Abierto` | |
| Balanceo de carga por CPU y conexiones, integrando el orquestador con las APIs de monitoreo de Atlas y de n8n | roadmap (Mejora 2) | `Abierto` | |
| Acelerador dinámico: sustituir el `Wait` fijo del splitter por un retardo calculado según la saturación de CPU y conexiones | roadmap (Mejora 2) | `Abierto` | |

## 4. Automatización y observabilidad

| Punto | Origen | Estado | Notas |
| :--- | :--- | :--- | :--- |
| Despliegue automático por la API de n8n (`/api/v1/workflows`): crear o actualizar flujos sin intervención manual | roadmap (Mejora 3) | `Parcial` | El plan de validación y simulación crea y activa por API solo las copias `_dev`, con confirmación. El despliegue de los workflows productivos sigue siendo manual. **2026-11-25:** `deploy/deploy.py` (plan `INTEGRACION-DFA`) despliega por la API cualquier ambiente de un proyecto de la plantilla; falta probarlo en un n8n real. |
| Dashboards (Grafana, Metabase u otra herramienta de BI) sobre `Datafastprocessmetrics` y `Datafastoperationlogs`: estado en tiempo real, última ejecución exitosa, duración media e historial de errores | roadmap (Mejora 3) | `Abierto` | Los campos `averageDurationSeconds` y `lastExecutionDurationSeconds` (plan `METRICAS-DURACION`) ya están disponibles para esto. |
| Sustituir el nodo Gmail de `dataFAST_ErrorHandler` por una llamada HTTP a la API de notificaciones. Destinatario, asunto y cuerpo se definen en un nodo anterior (el nodo Gmail actual los trae fijos). Pendiente de Tyson: endpoint, autenticación, estructura del body, remitente, respuesta, configuración por proyecto, entorno de pruebas y límites. Borrador de consulta redactado el 2026-11-17 | Decisión del usuario (2026-11-16); fase C2 de `ROBUSTEZ-PENDIENTES`, pasada aquí al cerrar ese plan (2026-11-23) | `Abierto` | Bloqueado por la respuesta de Tyson. Aplica al ErrorHandler y al controlador de fechas, que reutiliza su aviso (resuelve también N12). Cambio aparte en el repo y en n8n, con confirmación. **Prioridad (usuario, 2026-11-26):** importante cuando se despliegue un proyecto y haya que configurar el aviso del ErrorHandler (hoy `NoOp_Notify_*`, tres puntos, uno por flujo). |

## 5. Pendientes previos a la Fase 2.1 (`F2.1-PAUSED`)

| Punto | Origen | Estado | Notas |
| :--- | :--- | :--- | :--- |
| Resolver la autenticación del repositorio Git y la conectividad HTTP antes de iniciar la Fase 2.1 (GitOps y plantillas de operaciones) | roadmap (Próximas acciones) | `Abierto` | La fase sigue `Pausado` en el registro. |

## 6. Incidencias de la simulación y mejoras propuestas

Se anotan durante `VALIDACION-SIMULACION` (2026-11-13). Los defectos llevan ID en [`design-decisions.md`](knowledge/design-decisions.md). Aquí va la mejora propuesta de cada incidencia. Cuando una se ejecuta, pasa a su plan y se marca en la tabla.

| Incidencia | Mejora propuesta | Origen | Estado |
| :--- | :--- | :--- | :--- |
| **R-API1:** `dataFAST` responde 200 vacío al rechazar una entrada | Que el flujo de rechazo termine en un `Respond_*` con 4xx y mensaje: blueprint inexistente (404), reintentos agotados (409) y payload inválido (400). | S03; lanzamientos con credencial errónea | `Hecho` en el repo (2026-11-20, plan `ROBUSTEZ-PENDIENTES` A2; subido a n8n el 2026-11-20) |
| **R-SPL1:** el splitter acepta `{}` y falla después | Validar `operationsToExecute` antes del `Respond` y devolver 400. | S08 | `Hecho` en el repo (2026-11-20, plan `ROBUSTEZ-PENDIENTES` A3; subido a n8n el 2026-11-20) |
| **R-EH4:** `errorMessage` con comillas rompe la métrica en el ErrorHandler | Escapar el texto con `JSON.stringify` y `$literal`. | S05 | `Hecho` (2026-11-16, subido a n8n) |
| **R-EH3:** el ErrorHandler borraba los campos de módulo y de reintento de la métrica | `$set` que conserva los campos. | S16 (ejecución 59759) | `Hecho` (2026-11-16, subido a n8n) |
| **R-C2d:** `MongoDB_UpdateMetricsSuccess` de `dataFAST` borra `totalRetriesCount` y `retryHistory` | Mismo arreglo que R-EH3: conservar los campos en el pipeline. | Revisión | `Hecho` en el repo (2026-11-20, plan `ROBUSTEZ-PENDIENTES` A4; subido y verificado con S01, S03 y S04) |
| **R-MOD1:** `dataFAST_ModuleOrchestrator` termina en «success» sin evaluar la etapa si no encuentra métricas del módulo | Poner `alwaysOutputData` en `MongoDB_VerifyStageStatus` y tratar la ausencia de métricas tras N sondeos como fallo del módulo. El sondeo no tiene límite de tiempo hoy. | S16 (ejecución 59758) | `Hecho` (2026-11-17, beta 0.0.9, subido y probado de extremo a extremo en n8n, ejecución 60297; la ejecución del módulo terminaba en `success` por `NoOp_ModuleFailedEnd`; corregido el 2026-11-20 con A5, subido y probado con S16) |
| **R-BATCH1:** la plantilla batch no tiene `errorWorkflow`; si el controlador cae, el log y la métrica quedan en `RUNNING` | Declarar `errorWorkflow` y hacer que el ErrorHandler cierre el log del controlador y la métrica. Revisar el orden de los contadores `batchesLaunched` y `batchesCompleted`. | S11 | `Hecho` en el repo (2026-11-20, plan `ROBUSTEZ-PENDIENTES` A6; subido y probado con S20) |
| **R-NET1:** sin reintentos en las llamadas HTTP entre workflows. **Recurrente: 4 cortes en una tarde** (S11 y S16, ver evidencia en la nota de abajo) | Valorar nodo por nodo: `retryOnFail` con `maxTries: 3` y espera de 5 s donde el destino sea idempotente, o una llamada por la URL interna de n8n. Encaja con el plan de URLs configurables. | S11, S16 | `Hecho` salvo la causa de fondo (2026-11-21: los cuatro pasos de la tabla hechos, subidos y probados; ver [reporte](reports/2026-11-21-r-net1-reintentos_report.md)) |
| **Lentitud de las llamadas entre workflows:** un ACK «inmediato» tarda de 3 a 13 s y las llamadas que fallan se cuelgan de 64 a 85 s antes de cortarse | Revisar la salud de la instancia (memoria, CPU, reinicios, timeout del proxy) en los momentos de los cortes: 20:44:46, 22:03:12 y 22:52:44 UTC del 2026-11-16. Valorar que `Respond_*` salga antes en `dataFAST` y el splitter. | S11, S16 | `Descartado` (2026-11-23, B2 de `ROBUSTEZ-PENDIENTES`, decisión del usuario) (B2: espera datos de la instancia.) |
| **R-TRZ1:** los logs no llevan `createdAtDate`, `updatedAtDate` ni `updatedBy` | Añadir esos campos en los nodos que escriben `Datafastoperationlogs` (regla S10 de `check_workflows_static.js` los lista). | S01, S02, S12, S18 | `Hecho` en el repo (2026-11-20, plan `ROBUSTEZ-PENDIENTES` A7; subido y verificado con S01, S02, S11, S12 y S18) |
| `little` sin `errorWorkflow` | Descartado como defecto (D21): su `Trigger_ErrorCatch` propio funciona sin asignación (ejecución 59451). Mejora opcional: usar el ErrorHandler general para unificar el aviso. | S18 | `Descartado` |
| El controlador de fechas con `PROCESS` solo despacha a `dataFAST` | Usar el `webhookUrl` del blueprint, como hace `dataFAST_ModuleOrchestrator`. | Diseño | `Hecho` (2026-11-21, D2; subido y probado con S26) |
| El `Wait` de 5 s del splitter alarga las corridas grandes (S01b tardó 629 s con 38 despachos) | Acelerador dinámico (ver §3). | S01b, S14 | `Abierto` |
| No hay reintento de un módulo desde la etapa fallida | Probar y completar `RETRY_FAILED`/`RETRY_ALL` en `dataFAST_ModuleOrchestrator`: el modo se lee en `Code_InitParams`, pero ningún escenario lo cubre. | Diseño | `Abierto` |
| **Credencial de n8n apuntando a otra base** (2026-11-16) | Añadir al runner una comprobación previa: un proceso de humo que confirme que n8n lee `sidisDataFast`, para no malgastar una tanda. | Tanda 2 | `Abierto` |
| **API pública de la instancia:** no admite `callerPolicy` en `settings`, no tiene endpoint para detener ejecuciones y no informa `status` | Documentarlo en `tests/simulacion/README.md`. Si se actualiza n8n, volver a revisarlo. | Fase 2 | `Abierto` |
| **Ejecuciones huérfanas en n8n** (workflow `Sidis Change`, ajeno a este repo): 372 sin fecha de fin, 319 de ellas sin fecha de inicio | Activar la poda (`EXECUTIONS_DATA_PRUNE` y `EXECUTIONS_DATA_MAX_AGE`) y detenerlas desde la interfaz. Lo gestiona el usuario. | 2026-11-16 | `Pendiente del usuario` |
| El runner de escenarios muestra `batch cierra en IDLE` en S15 | Actualizar el texto: batch ya cierra en `SUCCESS`. | S15 | `Hecho` (2026-11-23: el texto de S15 describe el cierre de R-BATCH2) |
| **REV-1:** el reconciliador del ErrorHandler vuelve a cerrar la métrica de un proceso que ya terminó en fallo lógico (`$match` con `currentStatus` `RUNNING` o `FAILED`): `totalFailedCount` +2, segunda entrada en `errorsHistory`, duración inflada y aviso engañoso | En `Code_BuildReconcile`, cerrar la métrica solo si está `RUNNING`. Mismo patrón que N15. | Revisión de cierre de `ROBUSTEZ-PENDIENTES` (2026-11-23) | `Abierto` |
| **REV-2:** un `RETRY_FULL` vivo puede acabar en fallo: los `PENDING` seleccionados conservan el `n8nProcessExecutionId` de la corrida anterior y el reconciliador los sella si la operación reseteada tarda más de 15 min | En `Code_ValidateAndPrepareReset` de `dataFAST`, poner el nuevo id de ejecución también a los `PENDING` seleccionados. | Revisión de cierre de `ROBUSTEZ-PENDIENTES` (2026-11-23) | `Abierto` |
| **REV-3:** si `dataFAST` cae sin dejar logs `PENDING` (últimas operaciones `QUEUED`/`RUNNING`, o todo `COMPLETED`), la métrica queda `RUNNING` para siempre: el módulo sondea sin fin, `RETRY_FULL` da 409 y la plantilla de control hace `SKIP` 12 h | En el ErrorHandler (`Code_BuildSeal`), para el rol `PROCESS_ORCHESTRATOR` cerrar la métrica aunque no haya logs que sellar. | Revisión de cierre de `ROBUSTEZ-PENDIENTES` (2026-11-23) | `Abierto` |
| **REV-4:** la validación de fechas de A1 (`Date.parse` en `Code_RouteEntryMode`) acepta comillas; `MongoDB_UpdateMetricsSuccess` interpola `operationDate` sin escapar y el pipeline final queda roto (cae en REV-3) | Exigir `^\d{4}-\d{2}-\d{2}(T…)?$` o usar `JSON.stringify` en el pipeline. | Revisión de cierre de `ROBUSTEZ-PENDIENTES` (2026-11-23) | `Abierto` |
| **REV-5:** el splitter acepta una operación con `_id` pero sin `processCustomId`/`operationName`; `JSON.stringify` quita las claves `undefined` y `MongoDB_UpdateToQueued` pasa a `QUEUED` todos los `PENDING` de la colección (y `MongoDB_MarkDispatchFailed` sella todos los `QUEUED`). Expuesto por D06 | Validar también `processCustomId` y `operationName` antes del `Respond`. | Revisión de cierre de `ROBUSTEZ-PENDIENTES` (2026-11-23) | `Abierto` |
| **REV-6:** en batch, un despacho repetido de `HTTP_DispatchBatchWorkerAsync` (reintento tras timeout de 30 s) lanza un worker duplicado que choca con la clave única; el ErrorHandler puede sellar `FAILED` el log del worker original vivo y, al agotar reintentos, cae el controlador. `template_datafast_batch_doc.md` §3 dice que es solo ruido. Lo hereda `MKT_01` | Probar forzando un timeout del ACK; posible arreglo: el worker responde 200 ante E11000. Corregir la limitación en la doc de R-BATCH2. | Revisión de cierre de `ROBUSTEZ-PENDIENTES` (2026-11-23) | `Abierto` |
| **REV-7:** `template_datafast_collection_management.json` lleva la credencial de un cliente en sus 13 nodos Mongo (anterior al plan) y su borrado físico (`MongoDB_ExecutePhysicalDelete`) está deshabilitado sin documentarlo | Credencial genérica (D15) y fila D22 en `design-decisions.md` con aviso en el doc de la plantilla y en el README de marketing. | Revisión de cierre de `ROBUSTEZ-PENDIENTES` (2026-11-23) | `Abierto` |
| **REV-8:** docs desfasados de `dataFAST_ModuleOrchestrator` y `sequential_dates_controller` (`check_docs_sync.js`): nodos quitados en G3, `executionTimeout` anunciado, nodos nuevos sin describir, sin `lastUpdated`; algunas entradas G3 dicen «pendiente de subir» | Actualizar ambos docs. | Revisión de cierre de `ROBUSTEZ-PENDIENTES` (2026-11-23) | `Abierto` |
| **REV-9 (menores):** `build_executor.js` (y `MKT_02`) sin `updatedAtDate`/`updatedBy` en sus updates de logs; `check_workflows_static.js` no revisa `templates_marketing/`; `MongoDB_FindStaleLogs` sin índice por `status`; log de `little` sin `n8nExecutionId`; `lastSuccessfulExecution.operationDate` con la hora de fin en batch y little; doc del ErrorHandler sin decir que debe estar activo para el reconciliador; enlace roto en `Code_NormalizeExternalFailFast`; batch y little sin el escape N2 | Revisar uno a uno; índice sugerido `{ status: 1, updatedAt: 1 }`. | Revisión de cierre de `ROBUSTEZ-PENDIENTES` (2026-11-23) | `Abierto` |

## 7. Notas del usuario e integración con la plantilla SIDIS (2026-11-23)

Puntos de `notas.txt`. Los cubre el plan [`INTEGRACION-DFA`](historyPlans/2026-11-25-integracion-template-dfa_plan.md) (pendiente de aprobación), que sustituyó el 2026-11-25 a [`INTEGRACION-SIDIS`](historyPlans/2026-11-23-integracion-plantilla-sidis_plan.md) al deprecarse `0_plantilla_sidis_cookiecutter`. Los marcados con `EXT-DF-*` son prerrequisitos que el [plan maestro del ecosistema SIDIS](../../0_plantilla_sidis_cookiecutter/plans/2026-11-21-plan-maestro-ecosistema-sidis_plan.md) (`0_plantilla_sidis_cookiecutter`, §3.2) pide a `dataFAST`.

| Punto | Origen | Estado | Notas |
| :--- | :--- | :--- | :--- |
| Trabajar `dataFAST` como módulo de `0_plantilla_sidis_cookiecutter` | notas | `Abierto` | El proyecto SIDIS lo usaría como submódulo de solo lectura (`.modules/dataFAST`); los puntos siguientes lo preparan. |
| Llevar `workflows/dataFAST_operations.json` a `workflows/templates/` como plantilla | notas | `Abierto` | Hoy es un ejecutor de demostración; los ejecutores reales salen de `collections/scripts/build_executor.js` (`MKT_02` coincide con su salida). Decidir si la plantilla es el JSON, el generador o ambos. Relacionado con `EXT-DF-3`. |
| Rutas de webhook propias por proceso sin cambiar el nombre de los nodos (el ErrorHandler clasifica por nombre del nodo de entrada) | notas (hallazgo 1), `EXT-DF-3` | `Parcial` | Hecho para marketing (`MKT_01_processwebhook`, `-worker`). Falta al instanciar `batch` y `little` por proceso: `<processName>-batch-controller` / `-batch-worker` y la URL interna controlador → worker. |
| Constantes fijas en los JSON de origen → marcadores canónicos (`{{N8N_BASE_URL}}`, `{{N8N_API_BASE_URL}}`, `{{N8N_MONGO_CREDENTIAL_ID}}`, `{{N8N_API_CREDENTIAL_ID}}`, `{{N8N_ERROR_WORKFLOW_ID}}`…) | notas (hallazgo 2) | `Parcial` | La URL base ya se deriva de `$execution.resumeUrl` (G5). `templates_marketing` usa marcadores propios (`CONFIGURAR_*`) y `settings.json`: unificarlos con los nombres canónicos. Siguen fijos `errorWorkflow`, credenciales `mongoDb`, `n8nApi` y `gmailOAuth2`. **Sustituido** por el despliegue por la API (`INTEGRACION-DFA`, D0 a D2): los valores se inyectan en copias al desplegar, no con marcadores. Ojo: `resumeUrl` no sirve si la URL pública no es alcanzable desde el pod (R-URL1 en `design-decisions.md`): en SUICHE7B se volvió a una URL interna fija, parcheada desde `N8N_BASE_URL`. **2026-11-25:** resuelto con el despliegue por la API y la URL interna literal (R-URL1, `INTEGRACION-DFA` D0 a D2). |
| Catálogo declarativo de tipos de proceso y plantillas (`workflows/catalog.json`: core, control, `processTypes`, rutas por defecto, nodos slot) y parámetros externos en `generate_process_json.js` (`--input`, `--out`, `--workflows-dir`, `--placeholders`) | notas (hallazgo 3), `EXT-DF-2` | `Parcial` | Para que la plantilla SIDIS descubra tipos nuevos (marketing) sin código fijo. `workflows/templates_marketing/marketing.spec.json` es un precedente. Parámetros externos hechos el 2026-11-25 (`--input`, `--workflows-dir`; I5); el catálogo es la fase 2 de `INTEGRACION-DFA`. |
| `build_executor.js` instancia todos los `processType` (DailyExecution, Batch, Little, CollectionManagement…) con slots de negocio explícitos | `EXT-DF-3` | `Abierto` | Hoy solo genera DailyExecution. `build_marketing_templates.js` ya rehace una plantilla padre con sus piezas. |
| Contrato de inyección de operaciones `.mongodb` / `.js` en los slots y validador estático invocable desde otros proyectos | `EXT-DF-4` | `Abierto` | — |
| Modos de ejecución: dry run, prueba con límite de documentos y normal | notas | `Abierto` | — |
| Limpieza: borrar `archivos_temporales/` y el scratch | notas | `Abierto` | `archivos_temporales/` guarda las muestras de marketing y control, ya incorporadas a `templates_marketing`. Borrado con confirmación del usuario. |
| Llevar el contenido de `proyectos/` a cada proyecto y después borrar `proyectos/` | notas | `Abierto` | En el diseño SIDIS los blueprints pasan a `n8n/blueprints/` de cada proyecto. Depende del punto anterior de integración. Borrado con confirmación. |
| Despliegue de workflows por la API REST de n8n en vez de importarlos a mano | SUICHE7B (2026-11-24) | `Parcial` | Ya resuelto en la copia de SUICHE7B: `SUICHE7B/sidis_dataFAST/deploy/deploy_n8n.sh` (upsert por nombre: `PUT` si existe, `POST` si no; nunca borra) y `patch_credentials.py` (credenciales, `errorWorkflow` y URL interna desde un solo `.env` con valores por rama `DEVELOPMENT__`/`QUALITY__`/`PRODUCTION__`). Aprendizajes de la API v1: quitar `id, versionId, meta, pinData, active, updatedAt, createdAt, triggerCount, hash, tags` y `settings.callerPolicy` antes de `POST`/`PUT`; activar con `POST /api/v1/workflows/{id}/activate` (el `PATCH {active:true}` no activa); un `PUT` deja el workflow inactivo, hay que reactivarlo; si n8n corre con prefijo de ruta, la API está en `<host>/<prefijo>/api/v1`. Detalle: `SUICHE7B/sidis_dataFAST/docs/deploy_n8n.md`. **2026-11-25:** traído a este repo como `deploy/deploy.py` (plan `INTEGRACION-DFA`, fase 1); falta el despliegue real en un n8n local. |

---

## Anexo: ejemplo de documento de `Databasecollection`

Tomado de `todo.md` (Tarea b). Sirve de referencia para un futuro schema.

```js
{
  _id: ObjectId('6a84588ec47610de440b0266'),
  name: 'raw_pisystemdata',
  active: true,
  avgObjSize: NumberInt('218'),
  count: NumberInt('44489291'),
  createdAt: ISODate('2026-08-18T13:05:17.677Z'),
  createdAtDate: ISODate('2026-08-18T00:00:00.000Z'),
  createdBy: 'Pequivensa',
  history: [
    {
      timestamp: ISODate('2026-08-18T13:05:17.677Z'),
      updatedAtDate: ISODate('2026-08-18T00:00:00.000Z'),
      metrics: {
        active: true,
        count: NumberInt('44489291'),
        numberOfIndexes: NumberInt('3'),
        totalSize: NumberLong('5649453056'),
        avgObjSize: NumberInt('218'),
        storageSize: NumberLong('2577489920'),
        totalIndexSize: NumberLong('3071963136'),
        updatedAt: ISODate('2026-08-18T13:05:17.677Z'),
        updatedAtDate: ISODate('2026-08-18T00:00:00.000Z'),
        updatedBy: 'Pequivensa'
      },
      updatedBy: 'Pequivensa'
    }
  ],
  numberOfIndexes: NumberInt('3'),
  storageSize: NumberLong('2577489920'),
  totalIndexSize: NumberLong('3071963136'),
  totalSize: NumberLong('5649453056'),
  updatedAt: ISODate('2026-08-18T13:05:17.677Z'),
  updatedAtDate: ISODate('2026-08-18T00:00:00.000Z'),
  updatedBy: 'Pequivensa',
  retentionManagement: {
    days: NumberInt('7'),
    updatedAt: ISODate('2026-08-18T13:13:25.206Z'),
    managementStatus: true
  }
}
```

## Fase 2 de `INTEGRACION-DFA` (pasada al backlog el 2026-11-26)

El plan cerró con la fase 1 hecha ([plan](historyPlans/2026-11-25-integracion-template-dfa_plan.md)). Estos puntos esperan a lo que enseñe el piloto; el detalle de cada uno sigue en el plan.

| Punto | Origen | Estado | Notas |
| :--- | :--- | :--- | :--- |
| **I1.** **Catálogo declarativo** `workflows/catalog.json` (`EXT-DF-2`): workflows generales (los seis core más `collection_management`, compartido por instancia), control, cada `processType` con su plantilla o generador, rutas por defecto, nodo de entrada (invariante del ErrorHandler; `little` marcado como autónomo), slots de negocio y si es compartido por instancia. | `INTEGRACION-DFA` fase 2 | `Abierto` | La plantilla descubre tipos nuevos sin código fijo. Prueba que comprueba el catálogo contra los archivos reales |
| **I3.** **(Backlog, 2026-11-26)** **Plantilla del ejecutor**: llevar `Sidis_dataFAS_operations.json` a `workflows/templates/` como `template_sidis_operations.json`, alineada con lo que produce `build_executor.js`. | `INTEGRACION-DFA` fase 2 | `En plan` | Una plantilla por cada `processType` en `templates/` (ver pregunta 4) Fase F3 de `MODOS-SELECCION`. |
| **I4.** **Generador para todos los `processType`** (`EXT-DF-3`): instanciar Batch y Little por proceso con rutas propias (`<processName>-batch-controller` / `-batch-worker`, `<processName>-little`) y la URL interna controlador → worker, sin tocar nombres de nodos; CollectionManagement como compartido; DailyExecution como hoy. Reutiliza la lógica de `build_marketing_templates.js` (rehacer sobre el padre conservando los slots). | `INTEGRACION-DFA` fase 2 | `Abierto` | Esqueletos por proceso y actualización limpia desde la plantilla padre |
| **I6.** **Contrato de slots** (`EXT-DF-4`): cómo se inyectan las operaciones de `operations/mongo/` (y `.js`) en los slots de cada `processType`, y `check_workflows_static.js` invocable desde otro proyecto (ruta de entrada por argumento). Incluye las operaciones compuestas de D4 (hechas en `AJUSTES-PILOTO`, P3: lo que queda abierto es el contrato de los demás `processType` y `.js`). | `INTEGRACION-DFA` fase 2 | `Abierto` | Base de la generación completa y de la validación en el proyecto |
| **D4.** **Operaciones compuestas** (A7, provisional hasta el paso 2 del piloto). Cuando una línea del blueprint corresponde a una operación que es una carpeta con piezas (`a_…`, `b_…`), el generador expande cada pieza en su nodo, en orden, y añade el pegamento necesario (p. ej. el nodo que calcula las fechas o pasa las tasas). El blueprint sigue con una línea por operación. Caso real: `DMS_01` de SUICHE7B. **(Hecho el 2026-12-04 en `AJUSTES-PILOTO`, P3: `deploy/build/compose_operation.js`, guía `n8n-adaptation.md` §2.4; el pegamento es `X <- pieza …` con `{ $literal: X }`.)** | `INTEGRACION-DFA` fase 2 | `Hecho` | Una operación compuesta se despliega como sus piezas en orden |
| **D5.** **(Hecho el 2026-11-26: `docs/guides/n8n-adaptation.md`, con la evaluación de 33 operaciones reales)** **Directrices de adaptación** (T21): cómo pasa una operación de su forma de desarrollo (Compass) a la forma n8n: envoltorio `{{ JSON.stringify(...) }}`, fechas que el nodo Mongo no convierte (`$expr` + `$dateFromString`), parámetros desde nodos anteriores, `Always Output Data` con `$merge`. Con evaluaciones: qué casos se adaptan solos y cuáles necesitan revisión manual. Base: `SUICHE7B/workflow/README.md` y la comparación de `compass/` con `operaciones/` en SUICHE7B. | `INTEGRACION-DFA` fase 2 | `Hecho` | La herramienta asume la adaptación que la plantilla le delega |
| **D6.** **Nombre del catálogo de colecciones configurable.** La plantilla nueva lo llama `Databasecollection`; los proyectos existentes conservan `Sidiscollection`. Como los nodos no pueden leer `$env` (R-URL1), el nombre se fija al desplegar (D2) o llega en el payload del proceso (ver pregunta 5). Decidir también dónde vive su esquema, que hoy no está en `collections/schemas/`. | `INTEGRACION-DFA` fase 2 | `Abierto` | Los procesos `CollectionManagement` de un proyecto nuevo encuentran su retención |
| **I7.** **Modos de ejecución** (`notas`): dry run, prueba con límite de documentos y normal. | `INTEGRACION-DFA` fase 2 | `En plan` | Ver pregunta 3 Lo desarrolla el plan `MODOS-SELECCION`. |
| **D7.** **Ideas de n8n-as-code**: estudiar y, si encajan, replicar entornos declarados por repositorio y `promote` de un ambiente a otro con remapeo de credenciales y de referencias entre workflows. El registro de vínculos ya no es opcional: es D9. | `INTEGRACION-DFA` fase 2 | `Abierto` | Se toman ideas; el despliegue sigue con herramienta propia (T29) |
| **I8.** **Limpieza** (`notas`): borrar `archivos_temporales/` (versionado; sus muestras ya están en `templates_marketing`) y la carpeta vacía `scratch/`, con confirmación. Vaciar `proyectos/` cuando cada cliente tenga su repositorio. | `INTEGRACION-DFA` fase 2 | `Abierto` | Repo sin restos |
| **D13.** **Panel de control del proyecto** (4.2): generar `dataFAST/control.json` desde `template_sidis_control` y rehacerlo cuando la plantilla padre cambie, conservando lo editado (técnica de `build_marketing_templates.js`). | `INTEGRACION-DFA` fase 2 | `Abierto` | Cada proyecto tiene su panel y lo actualiza sin perder sus cron |
| **I9.** **Documentación y pruebas**: docs de cada plantilla y de `deploy/`, `CHANGELOG.md`, `CLAUDE.md` (plantillas, catálogo y despliegue por la API en lugar de la importación a mano). | `INTEGRACION-DFA` fase 2 | `Abierto` | - |
| **Despliegue del piloto.** **(Hecho el 2026-12-02, en la segunda prueba de la plantilla.)** Desplegar con `dataFAST` un proceso real del piloto de `template-data-flow-automation` en su n8n local (cierre pendiente de la fase 1 que depende del piloto) | `INTEGRACION-DFA` fase 1 | `Hecho` | `00_bcv_rates` quedó `COMPLETED` en 4,35 s: lanzado desde `/webhook/datafast-entry` y escrito por el ejecutor `SB7_DMS_01_transactions` |
| **Un n8n para varios proyectos con bases distintas** (nota del usuario, 2026-12-02: "En una misma intancia de n8n se pueden tener proyecto que apunten a diferentes bbdd") | A20 de la plantilla | `Hecho` | **(Hecho el 2026-12-02.)** Un n8n por proyecto y ambiente, base de control `dataFAST` aparte y bases operativas desde `module.yaml`. Plan [`N8N-MULTIPROYECTO`](historyPlans/2026-12-02-n8n-varios-proyectos_plan.md) |
| **`tests/simulation` al modelo `N8N-MULTIPROYECTO`**: hoy usa una sola base (`DATAFAST_MONGO_DB`/`MONGODB_DATABASE`) y una sola credencial (`N8N_MONGO_CRED_ID`), y siembra blueprints `zz_sim_*` sin `projectCode`, que detendrían el siguiente despliegue si van a una base de control. Pasarlo a la base de control con `projectCode` y a las credenciales por base | `N8N-MULTIPROYECTO` | `Abierto` | El banco de simulación corre contra el modelo nuevo sin ensuciar la base de control |
