# Diccionario de Datos — dataFAST

> [!NOTE]
> **Archivo generado.** No editar a mano: los cambios se pierden en la siguiente
> regeneracion. Para cambiar una descripcion, editar `collections/field-descriptions.json`
> y correr `./collections/scripts/db.sh dict`.

Generado el 2026-12-07 desde `collections/schemas/`.

Sin snapshot disponible: no hay columna de ejemplos. Correr `db.sh inspect` para poblarla.

**Leyenda:** `(u)` indice unico · `*` el campo no es prefijo del indice compuesto, asi que ese indice no sirve para buscar por el campo aislado.

---

## Colecciones

| Coleccion | Campos | Proposito |
| :--- | ---: | :--- |
| [Datafastoperationlogs](#datafastoperationlogs) | 37 | Maquina de estados en tiempo de ejecucion, una fila por operacion y lote. |
| [Datafastprocess](#datafastprocess) | 17 | Blueprints: la definicion logica de cada proceso y sus operaciones. |
| [Datafastprocessmetrics](#datafastprocessmetrics) | 27 | Estadisticas acumuladas y estado actual, un unico documento por proceso. |

---

## Datafastoperationlogs

Maquina de estados en tiempo de ejecucion, una fila por operacion y lote.

| Campo | Tipo BSON | Req | Indice | Ejemplo | Descripcion |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `_id` | objectId | **si** | — |  | Identificador interno de MongoDB. |
| `moduleName` | string |  | `ix_moduleName_status` |  | Modulo de negocio al que pertenece. 'STANDALONE' si la ejecucion no vino de un modulo. |
| `moduleStage` | number |  | — |  | Etapa del modulo. Los procesos se ejecutan por etapa ascendente; dentro de una etapa van en paralelo. |
| `moduleExecutionId` | string |  | `ix_moduleExecutionId` |  | UUID v4 que agrupa todos los procesos de una misma corrida de modulo. 'STANDALONE' si se ejecuto suelto. Lo genera dataFAST_ModuleOrchestrator. |
| `n8nModuleExecutionId` | string \| null |  | — |  | Id de ejecucion de n8n del orquestador de modulo. Para saltar al log de la ejecucion en la UI. |
| `sequenceExecutionId` | string \| null |  | `ix_sequenceExecutionId` |  | UUID v4 que agrupa TODAS las fechas de una corrida del controller secuencial. null si la ejecucion no vino de el. Permite recuperar un rango completo con una sola query. |
| `n8nSequenceExecutionId` | string \| null |  | — |  | Id de ejecucion de n8n del controller secuencial de fechas. |
| `createdAt` | date | **si** | — |  | Fecha de creacion del documento. |
| `dependencies` | array | **si** | — |  | Operaciones que deben estar COMPLETED o SKIPPED antes de que esta pueda ejecutarse. |
| `durationSeconds` | number \| null |  | — |  | Duracion de la operacion. Alimenta la auto-calibracion del watchdog del controller de fechas. |
| `endTimestamp` | date \| null |  | — |  | Instante en que la operacion alcanzo un estado terminal. |
| `errorMessage` | string \| null |  | — |  | Mensaje del ultimo fallo. |
| `errorStacktrace` | string \| null |  | — |  | Traza del ultimo fallo. |
| `errorDetails` | string \| null |  | — |  | Detalle del error que da MongoDB (code, codeName y errInfo: failingDocumentId y la regla del validador que no se cumplio), como texto JSON (las reglas pueden llevar claves con $). Lo escribe dataFAST_ErrorHandler cuando la ejecucion caida lo trae; el errorMessage resume el _id y la regla en una linea. Un reintento lo limpia y lo guarda en errorHistory. Sin los valores rechazados: consideredValue y consideredValues salen como <omitido>, porque pueden ser datos personales del cliente; la fila se ve con deploy.py --find-rejected (FILAS-Y-HUERFANOS, P2). null si el error no trae detalle (AJUSTES-PILOTO, P11). |
| `isSubOperation` | bool | **si** | — |  | true cuando la operacion se dividio en lotes paralelos (parallelBatchCount > 1). |
| `n8nExecutionId` | string \| null |  | `ix_n8nExecutionId` |  | Id de ejecucion de n8n de la operacion. |
| `n8nNodeNameOnError` | string \| null |  | — |  | Nodo de n8n donde se produjo el fallo. |
| `n8nParentExecutionId` | string |  | `ix_n8nParentExecutionId` |  | Id de ejecucion de n8n del padre que la invoco. |
| `n8nProcessExecutionId` | string | **si** | `ix_n8nProcessExecutionId_status` |  | Id de ejecucion de n8n del proceso (dataFAST) que la expandio. |
| `operationConfig` | object |  | — |  | Copia de la configuracion con la que se lanzo la operacion, para auditoria. |
| `operationName` | string | **si** | `ux_processCustomId_operationName_parallelizationValue` (u)* |  | Nombre de la operacion dentro del proceso, tal como figura en el blueprint. |
| `operationSpecificDate` | string | **si** | — |  | Fecha de negocio que procesa esta operacion (la del rango del controller), no la fecha de ejecucion. |
| `parallelizationValue` | null \| number | **si** | `ux_processCustomId_operationName_parallelizationValue` (u)* |  | Indice del lote cuando isSubOperation es true; null si la operacion no se particiona. |
| `processCustomId` | string | **si** | `ux_processCustomId_operationName_parallelizationValue` (u) |  | UUID v4 de UNA corrida concreta del proceso. Distingue una ejecucion de otra del mismo processName. |
| `processName` | string | **si** | — |  | Nombre del proceso. Clave funcional: unica en Datafastprocess y en Datafastprocessmetrics. |
| `projectCode` | string | **si** | — |  | Codigo del proyecto dueño del documento (PROJECT_CODE: SB7). La base de control es de un solo proyecto: el despliegue se detiene si encuentra documentos de otro o sin este campo (N8N-MULTIPROYECTO). Lo pone build_project.js en Datafastprocess y lo copian de ahi los workflows que crean logs y metricas. |
| `database` | string \| null |  | — |  | Base operativa (nombre logico, sin el prefijo de local) en la que trabaja la operacion. Hoy solo la escribe dataFAST_collection_management_<base>, en el log del controller y en los delete_*: distingue las copias de cada base (AJUSTES-PILOTO, P10). null en el JSON versionado sin desplegar; ausente en los logs de dataFAST, batch y little. |
| `startTimestamp` | date \| null |  | — |  | Instante en que la operacion paso a RUNNING. |
| `status` | string | **si** | `ix_n8nProcessExecutionId_status`*<br>`ix_moduleName_status`* |  | Estado de la maquina de estados: PENDING, QUEUED, RUNNING, COMPLETED, FAILED, SKIPPED. Terminales: COMPLETED, SKIPPED, FAILED. |
| `skipReason` | string \| null |  | — |  | Por que la operacion quedo SKIPPED al expandirla: isActive false en el blueprint, o su cadencia no toca en la fecha de la corrida (p. ej. 'cadencia semanal (lunes): 2026-11-03 es martes'). null si no se salto. |
| `triggeredBy` | string | **si** | — |  | Quien disparo la ejecucion: usuario, 'manual_datafast', 'manual_test' o un identificador de cron. |
| `updatedAt` | date | **si** | — |  | Fecha de la ultima modificacion. |
| `retryAttempts` | number |  | — |  | Reintentos permitidos por el blueprint para esta operacion. |
| `retryCount` | number |  | — |  | Reintentos ya consumidos. |
| `isSelected` | bool |  | — |  | Marca si la operacion forma parte del lote seleccionado en un reintento parcial (RETRY_GROUP). Los logs antiguos sin este campo se tratan como seleccionados. |
| `errorHistory` | array |  | — |  | Historico de fallos con su numero de reintento, estado previo, nodo y momento. |
| `executionHistory` | array |  | — |  | Historico de intentos de ejecucion de la operacion. |

### `Datafastoperationlogs.operationConfig` — objeto

| Campo | Tipo BSON | Req | Descripcion |
| :--- | :--- | :---: | :--- |
| `_id` | string | **si** |  |
| `moduleName` | string |  |  |
| `moduleStage` | number |  |  |
| `moduleExecutionId` | string |  |  |
| `n8nModuleExecutionId` | string \| null |  |  |
| `createdAt` | string | **si** |  |
| `dependencies` | array | **si** |  |
| `isSubOperation` | bool | **si** |  |
| `n8nProcessExecutionId` | string | **si** |  |
| `operationName` | string | **si** |  |
| `operationSpecificDate` | string | **si** |  |
| `parallelizationValue` | number \| null | **si** |  |
| `processCustomId` | string | **si** |  |
| `processName` | string | **si** |  |
| `status` | string | **si** |  |
| `triggeredBy` | string | **si** |  |
| `updatedAt` | string |  |  |

### `Datafastoperationlogs.errorHistory` — elementos de

| Campo | Tipo BSON | Req | Descripcion |
| :--- | :--- | :---: | :--- |
| `retryCount` | number | **si** |  |
| `previousStatus` | string | **si** |  |
| `errorMessage` | string \| null |  |  |
| `errorStacktrace` | string \| null |  |  |
| `errorDetails` | string \| null |  |  |
| `n8nNodeNameOnError` | string \| null |  |  |
| `n8nExecutionId` | string \| null |  |  |
| `failedAt` | date \| string \| null |  |  |

### Indices de `Datafastoperationlogs`

| Nombre | Claves | Unico | Proposito |
| :--- | :--- | :---: | :--- |
| `ux_processCustomId_operationName_parallelizationValue` | `processCustomId`, `operationName`, `parallelizationValue` | si | Clave funcional primaria: evita duplicados en la misma corrida. Su prefijo processCustomId sirve tambien al polling por proceso. |
| `ix_n8nExecutionId` | `n8nExecutionId` |  | Safety net del gestor de errores. |
| `ix_n8nParentExecutionId` | `n8nParentExecutionId` |  | Safety net del gestor de errores. |
| `ix_n8nProcessExecutionId_status` | `n8nProcessExecutionId`, `status` |  | Safety net del gestor de errores (nivel 3): MongoDB_CheckOrchestrator busca los logs PENDING de la ejecucion de dataFAST que cayo. |
| `ix_moduleExecutionId` | `moduleExecutionId` |  | Latido del watchdog del controller de fechas: agrega los logs de un modulo. |
| `ix_moduleName_status` | `moduleName`, `status` |  | Tableros por modulo y estado. |
| `ix_sequenceExecutionId` | `sequenceExecutionId` |  | Trazabilidad de secuencia: recupera todas las operaciones de todas las fechas de una corrida. sparse porque queda null en ejecuciones que no vienen del controller de fechas. |

---

## Datafastprocess

Blueprints: la definicion logica de cada proceso y sus operaciones.

| Campo | Tipo BSON | Req | Indice | Ejemplo | Descripcion |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `_id` | objectId | **si** | — |  | Identificador interno de MongoDB. |
| `createAt` | date | **si** | — |  | Fecha de alta del blueprint. |
| `createBy` | string | **si** | — |  | Usuario que dio de alta el blueprint. |
| `collectionName` | string |  | — |  | Coleccion origen (RawData) sobre la que opera el proceso. Obligatoria cuando processType es batch. |
| `batchSize` | int |  | — |  | Maximo de documentos por lote. Obligatorio cuando processType es batch. |
| `moduleName` | string | **si** | — |  | Modulo de negocio al que pertenece. 'STANDALONE' si la ejecucion no vino de un modulo. |
| `moduleStage` | int | **si** | — |  | Etapa del modulo. Los procesos se ejecutan por etapa ascendente; dentro de una etapa van en paralelo. |
| `operations` | array | **si** | — |  | Definicion ordenada de las operaciones del proceso: nombre, tipo, etapa, dependencias, paralelizacion, reintentos y cadencia (cadence: diaria, semanal (<dia>) o fin de mes, de la cabecera de la operacion; sin el campo, diaria). Es la plantilla que dataFAST expande en Datafastoperationlogs. |
| `processDescription` | string |  | — |  | Descripcion funcional del proceso. |
| `processName` | string | **si** | `ux_processName` (u) |  | Nombre del proceso. Clave funcional: unica en Datafastprocess y en Datafastprocessmetrics. |
| `projectCode` | string | **si** | — |  | Codigo del proyecto dueño del documento (PROJECT_CODE: SB7). La base de control es de un solo proyecto: el despliegue se detiene si encuentra documentos de otro o sin este campo (N8N-MULTIPROYECTO). Lo pone build_project.js en Datafastprocess y lo copian de ahi los workflows que crean logs y metricas. |
| `database` | string |  | — |  | Base operativa del proceso: la de la linea database de su module.yaml (o process.yaml), con el nombre logico, igual en todas las ramas (en local el despliegue le pone delante el prefijo del proyecto). Decide la credencial de los nodos de sus operaciones y, en CollectionManagement, a que copia de dataFAST_collection_management llama. |
| `processType` | string | **si** | — |  | Clasificacion del proceso: Batch, Analytics, etc. |
| `updateAt` | date | **si** | — |  | Fecha de la ultima modificacion del blueprint. |
| `updateBy` | string | **si** | — |  | Usuario que modifico el blueprint por ultima vez. |
| `version` | int | **si** | — |  | Version del blueprint. Se incrementa al cambiar la definicion de operaciones. |
| `webhookUrl` | string |  | — |  | URL del webhook lanzador del proceso. Requerido para ejecuciones orquestadas vía dataFAST_ModuleOrchestrator. |

### `Datafastprocess.operations` — elementos de

| Campo | Tipo BSON | Req | Descripcion |
| :--- | :--- | :---: | :--- |
| `dependencies` | array | **si** |  |
| `isActive` | bool | **si** |  |
| `operationName` | string | **si** |  |
| `operationType` | string | **si** |  |
| `parallelBatchCount` | int | **si** |  |
| `processStage` | int | **si** |  |
| `retryAttempts` | int | **si** |  |
| `cadence` | string |  |  |

### Indices de `Datafastprocess`

| Nombre | Claves | Unico | Proposito |
| :--- | :--- | :---: | :--- |
| `ux_processName` | `processName` | si | Clave funcional primaria del blueprint de proceso. |

---

## Datafastprocessmetrics

Estadisticas acumuladas y estado actual, un unico documento por proceso.

| Campo | Tipo BSON | Req | Indice | Ejemplo | Descripcion |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `_id` | objectId | **si** | — |  | Identificador interno de MongoDB. |
| `moduleName` | string |  | — |  | Modulo de negocio al que pertenece. 'STANDALONE' si la ejecucion no vino de un modulo. |
| `moduleStage` | number |  | — |  | Etapa del modulo. Los procesos se ejecutan por etapa ascendente; dentro de una etapa van en paralelo. |
| `moduleExecutionId` | string |  | `ix_metrics_moduleExecutionId` |  | UUID v4 que agrupa todos los procesos de una misma corrida de modulo. 'STANDALONE' si se ejecuto suelto. Lo genera dataFAST_ModuleOrchestrator. |
| `n8nModuleExecutionId` | string \| null |  | — |  | Id de ejecucion de n8n del orquestador de modulo. Para saltar al log de la ejecucion en la UI. |
| `createdAt` | date | **si** | — |  | Fecha de creacion del documento. |
| `createdAtDate` | date | **si** | — |  | Fecha de creacion truncada a dia, para agregaciones. |
| `currentProcessCustomId` | string | **si** | — |  | processCustomId de la corrida en curso o de la ultima. |
| `currentStartTimestamp` | date | **si** | — |  | Inicio de la corrida en curso o de la ultima. |
| `currentStatus` | string | **si** | — |  | Estado de la corrida en curso o de la ultima: RUNNING, SUCCESS o FAILED. Es la senal de completitud que consulta el polling. |
| `endTimestamp` | date \| null | **si** | — |  | Fin de la ultima corrida terminada. null mientras el proceso no ha terminado ninguna corrida (1a corrida) o durante un reintento. |
| `errorsHistory` | array | **si** | — |  | Historico de fallos del proceso con operacion, nodo, mensaje y momento. |
| `lastSuccessfulExecution` | object \| null | **si** | — |  | Fin y fecha de negocio de la ultima ejecucion exitosa. null si el proceso aun no tiene ninguna corrida exitosa. |
| `processName` | string | **si** | `ux_metrics_processName` (u) |  | Nombre del proceso. Clave funcional: unica en Datafastprocess y en Datafastprocessmetrics. |
| `projectCode` | string | **si** | — |  | Codigo del proyecto dueño del documento (PROJECT_CODE: SB7). La base de control es de un solo proyecto: el despliegue se detiene si encuentra documentos de otro o sin este campo (N8N-MULTIPROYECTO). Lo pone build_project.js en Datafastprocess y lo copian de ahi los workflows que crean logs y metricas. |
| `database` | string \| null |  | — |  | Base operativa (nombre logico) del proceso. Hoy solo la escribe dataFAST_collection_management_<base>, cuyo processName por defecto es collection_management_<base>: un documento de metricas por base (AJUSTES-PILOTO, P10). |
| `totalDurationSecondsSum` | number | **si** | — |  | Suma de las duraciones (segundos) de las corridas terminadas en SUCCESS. Las corridas FAILED no suman. Dividido por totalSuccessCount da averageDurationSeconds. |
| `lastExecutionDurationSeconds` | number \| null |  | — |  | Duracion en segundos de la ultima corrida terminada, tanto en exito como en fallo. null si el proceso aun no termino ninguna corrida con este campo. |
| `averageDurationSeconds` | number \| null |  | — |  | Duracion media historica en segundos de las corridas exitosas (totalDurationSecondsSum / totalSuccessCount). null si aun no hay exitos. Es la que usa el watchdog de sequential_dates_controller para calibrar su presupuesto de espera. |
| `totalExecutionsCount` | number | **si** | — |  | Ejecuciones acumuladas del proceso. |
| `totalFailedCount` | number | **si** | — |  | Ejecuciones acumuladas terminadas en FAILED. |
| `totalSuccessCount` | number | **si** | — |  | Ejecuciones acumuladas terminadas en SUCCESS. |
| `updatedAt` | date | **si** | — |  | Fecha de la ultima modificacion. |
| `updatedAtDate` | date \| string | **si** | — |  | Fecha de actualizacion truncada a dia, para agregaciones. |
| `updatedBy` | string | **si** | — |  | Workflow que escribio el documento por ultima vez. |
| `totalRetriesCount` | number |  | — |  | Reintentos acumulados del proceso. |
| `retryHistory` | array |  | — |  | Historico de reintentos con su modo y las operaciones seleccionadas. |

### `Datafastprocessmetrics.errorsHistory` — elementos de

| Campo | Tipo BSON | Req | Descripcion |
| :--- | :--- | :---: | :--- |
| `message` | string | **si** |  |
| `nodeName` | string | **si** |  |
| `operationName` | string | **si** |  |
| `processCustomId` | string | **si** |  |
| `timestamp` | date | **si** |  |

### `Datafastprocessmetrics.lastSuccessfulExecution` — objeto

| Campo | Tipo BSON | Req | Descripcion |
| :--- | :--- | :---: | :--- |
| `endTimestamp` | date | **si** |  |
| `operationDate` | date | **si** |  |

### `Datafastprocessmetrics.retryHistory` — elementos de

| Campo | Tipo BSON | Req | Descripcion |
| :--- | :--- | :---: | :--- |
| `retryNumber` | number | **si** |  |
| `n8nProcessExecutionId` | string | **si** |  |
| `mode` | string | **si** |  |
| `selectedOperations` | array | **si** |  |
| `startedAt` | date | **si** |  |

### Indices de `Datafastprocessmetrics`

| Nombre | Claves | Unico | Proposito |
| :--- | :--- | :---: | :--- |
| `ux_metrics_processName` | `processName` | si | La coleccion es un singleton por proceso: un documento por processName. |
| `ix_metrics_moduleExecutionId` | `moduleExecutionId` |  | Senal de completitud del polling por modulo. |
