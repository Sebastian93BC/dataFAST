# Especificación Técnica y Plan: Corrección Integral y Alineación de Esquemas en dataFAST_batch

**ID Tarea:** `F4-EXT-BATCH-FIX`  
**Estado:** `Completado`  
**Fecha Creación:** 2026-08-26  
**Rama Git:** `feature/sidis-datafast-batch`  

---

## 1. Diagnóstico y Hallazgos

Tras la revisión exhaustiva de `template_datafast_batch.json`, los esquemas en `collections/schemas/`, el manifiesto de índices en `collections/indexes.manifest.json` y el diccionario de datos en `collections/DICCIONARIO_DE_DATOS.md`, se confirman las siguientes deficiencias críticas:

1. **Violación de Clave Única e Índice Funcional en `Datafastoperationlogs`:**
   - El índice único mandatorio de `Datafastoperationlogs` es:
     `ux_processCustomId_operationName_parallelizationValue` sobre `{ processCustomId: 1, operationName: 1, parallelizationValue: 1 }`.
   - El nodo `MongoDB_UpsertControllerLog` estaba configurado con `operation: "update"` usando `updateKey: "moduleExecutionId"`. `moduleExecutionId` **no es una clave única** (es un índice de agrupación `ix_moduleExecutionId` compartido por todos los procesos de un módulo).
   - El nodo de creación de log de control debe ser una operación de **`insert`**, asegurando la inserción de todos los campos obligatorios del esquema.
   - En `Code_PrepareControllerLog` no se generaba `processCustomId` a nivel del proceso, omitiendo `processCustomId`, `operationName`, `parallelizationValue: null`, `isSubOperation: false`, `dependencies: []`, `n8nProcessExecutionId`, `operationSpecificDate`, `triggeredBy`, `createdAt` y `updatedAt`.

2. **Definición Dinámica de Campos en Nodos MongoDB (Estándar del Repositorio):**
   - En lugar de listar estáticamente las propiedades como strings rígidos, los nodos de inserción y actualización en MongoDB deben utilizar la expresión dinámica estándar del ecosistema:
     `"fields": "={{ $json.keys().filter((key) => ['id','_id'].indexOf(key) === -1).join(',') }}"`
   - Esto permite que el nodo Code aguas arriba controle con total precisión el payload completo, garantizando que `_id` sea generado como `ObjectId` por MongoDB y evitando errores por campos omitidos o desincronizados.

3. **Inconsistencia de Tipos y Campos Huérfanos:**
   - Se utilizaban nombres inexistentes en el esquema de `Datafastoperationlogs` como `createdAtDate` y `updatedAtDate` (que pertenecen únicamente a `Datafastprocessmetrics`), en lugar de los campos requeridos `createdAt` y `updatedAt` de tipo BSON `date`.
   - `n8nControllerExecutionId` se usaba en lugar del campo estándar `n8nProcessExecutionId` / `n8nExecutionId`.

4. **Desalineación de la Trazabilidad Worker-Controller:**
   - Cada batch generaba un string aleatorio como `processCustomId` independiente en lugar de mantener el `processCustomId` (UUID v4) del proceso y distinguir las sub-operaciones mediante `parallelizationValue: batchIndex` con `isSubOperation: true`.
   - `MongoDB_InsertWorkerRunningLog` hacía un `update` con `updateKey: "processCustomId"`, sobreescribiendo o corrompiendo la unicidad. Debe realizar un `insert` dinámico con `(processCustomId, operationName: "batch_worker", parallelizationValue: batchIndex)`.

5. **Contadores Atómicos en el Log del Controlador:**
   - Los nodos `MongoDB_IncrBatchesLaunched`, `MongoDB_IncrBatchesCompleted` y `MongoDB_FinishControllerLog` filtraban por `moduleExecutionId`.
   - **Corrección:** Deben filtrar por la clave funcional única: `{ processCustomId: ctx.processCustomId, operationName: "batch_controller", parallelizationValue: null }`.

6. **Omisión y Violación de Esquema en `Datafastprocessmetrics`:**
   - El controlador no inicializaba `Datafastprocessmetrics` (`currentStatus: "RUNNING"`), lo que provocaba que los orquestadores y controllers secuenciales no pudieran detectar el proceso en vuelo.
   - En el worker, `MongoDB_UpdateProcessMetrics` hacía un upsert de solo 3 campos (`moduleName, currentStatus, updatedAtDate`), lo que viola la validación estricta de `Datafastprocessmetrics` que requiere 17 campos obligatorios en el primer insert.
   - **Corrección:** La actualización de `Datafastprocessmetrics` debe ser inicializada en el Controller (`RUNNING`) con todos los campos requeridos y finalizada al término del procesamiento.

---

## 2. Plan de Acción y Arquitectura Detallada

### 2.1 Batch Controller
- **Inicialización de Contexto (`Code_InitControllerParams`)**:
  - Genera `processCustomId = body.processCustomId || generateUUID()`.
  - Captura `operationSpecificDate = body.operationSpecificDate || body.operationDate || now.substring(0, 10)`.
  - Captura `triggeredBy = body.triggeredBy || "manual"`.
  - Captura `moduleExecutionId`, `n8nModuleExecutionId`, `sequenceExecutionId`, `n8nSequenceExecutionId`.
- **Preparación de Log del Controlador (`Code_PrepareControllerLog`)**:
  - Emite los 13 campos obligatorios de `Datafastoperationlogs`:
    - `processCustomId`: UUID v4
    - `operationName`: `"batch_controller"`
    - `parallelizationValue`: `null`
    - `isSubOperation`: `false`
    - `dependencies`: `[]`
    - `status`: `"RUNNING"`
    - `n8nProcessExecutionId`: `$execution.id`
    - `n8nExecutionId`: `$execution.id`
    - `operationSpecificDate`: string
    - `triggeredBy`: string
    - `moduleName`, `moduleStage`, `moduleExecutionId`, `sequenceExecutionId`
    - `startTimestamp`: fecha ISO
    - `createdAt`: fecha ISO
    - `updatedAt`: fecha ISO
    - `retryAttempts: 0, retryCount: 0, isSelected: true, errorHistory: [], executionHistory: []`
    - `batchesLaunched: 0, batchesCompleted: 0, batchesFailed: 0`
- **Inserción del Log del Controlador (`MongoDB_InsertControllerLog`)**:
  - Operación: `insert` en `Datafastoperationlogs`.
  - `fields`: `"={{ $json.keys().filter((key) => ['id','_id'].indexOf(key) === -1).join(',') }}"`.
  - `dateFields`: `"createdAt,updatedAt,startTimestamp"`.
- **Inicialización de Métricas (`MongoDB_FetchProcessMetricsStart` + `Code_PrepareProcessMetricsRunning` + `MongoDB_UpsertProcessMetricsRunning`)**:
  - Emite y actualiza `Datafastprocessmetrics` con `currentStatus: "RUNNING"`, `currentProcessCustomId: processCustomId`, `totalExecutionsCount + 1`, `createdAt`, `createdAtDate`, `updatedAt`, `updatedAtDate`, `updatedBy`.
  - `fields`: `"={{ $json.keys().filter((key) => ['id','_id'].indexOf(key) === -1).join(',') }}"`.
  - `dateFields`: `"createdAt,createdAtDate,updatedAt,updatedAtDate,currentStartTimestamp,endTimestamp,lastSuccessfulExecution.endTimestamp,lastSuccessfulExecution.operationDate"`.
- **Marcado Atómico de Lote (`MongoDB_AtomicServerSideLock`)**:
  - En la colección `collectionName`, `$merge` actualiza:
    `processCustomId: ctx.processCustomId`, `batchIndex: ctx.batchIndex`, `batchStatus: "CLAIMED"`, `claimedAt: "$$NOW"`.
- **Conteo de Docs Reclamados (`MongoDB_CountClaimedForBatch`)**:
  - Filtra por `{ processCustomId: ctx.processCustomId, batchIndex: ctx.batchIndex, batchStatus: "CLAIMED" }`.
- **Despacho Asíncrono (`HTTP_DispatchBatchWorkerAsync`)**:
  - Transmite el payload completo al webhook del worker incluyendo `processCustomId`, `batchIndex`, `operationSpecificDate`, `triggeredBy`, `n8nParentExecutionId: $execution.id`.
- **Incremento de Batches Lanzados (`MongoDB_IncrBatchesLaunched`)**:
  - `$merge` que filtra por `{ processCustomId: ctx.processCustomId, operationName: "batch_controller", parallelizationValue: null }`.
- **Cierre del Controlador (`MongoDB_FinishControllerLog` + `MongoDB_UpsertProcessMetricsCompleted`)**:
  - Actualiza el documento del controlador a `status: "COMPLETED"`, `endTimestamp: "$$NOW"`, `durationSeconds`, `updatedAt: "$$NOW"`.
  - Actualiza `Datafastprocessmetrics` a `currentStatus: "IDLE"`.

### 2.2 Batch Worker
- **Preparación de Log del Worker (`Code_PrepareWorkerRunningLog`)**:
  - Emite los 13 campos obligatorios de `Datafastoperationlogs`:
    - `processCustomId`: `payload.processCustomId`
    - `operationName`: `"batch_worker"`
    - `parallelizationValue`: `payload.batchIndex`
    - `isSubOperation`: `true`
    - `dependencies`: `[]`
    - `status`: `"RUNNING"`
    - `n8nProcessExecutionId`: `payload.n8nParentExecutionId || $execution.id`
    - `n8nExecutionId`: `$execution.id`
    - `n8nParentExecutionId`: `payload.n8nParentExecutionId`
    - `operationSpecificDate`: `payload.operationSpecificDate`
    - `triggeredBy`: `payload.triggeredBy`
    - `moduleName`, `moduleStage`, `moduleExecutionId`, `sequenceExecutionId`
    - `startTimestamp`: `now`
    - `createdAt`: `now`
    - `updatedAt`: `now`
    - `retryAttempts: 3, retryCount: 0, isSelected: true, errorHistory: [], executionHistory: []`
- **Inserción del Log del Worker (`MongoDB_InsertWorkerRunningLog`)**:
  - Operación: `insert` en `Datafastoperationlogs`.
  - `fields`: `"={{ $json.keys().filter((key) => ['id','_id'].indexOf(key) === -1).join(',') }}"`.
  - `dateFields`: `"createdAt,updatedAt,startTimestamp"`.
- **Ejecución del Pipeline de Negocio (`MongoDB_ExecuteBatchBusinessPipeline`)**:
  - `$match: { processCustomId: payload.processCustomId, batchIndex: payload.batchIndex, batchStatus: "CLAIMED" }`.
  - `$set: { batchStatus: "PROCESSED", processedAt: "$$NOW", processedByBatchId: payload.processCustomId }`.
  - `$merge: { into: collectionName, on: "_id", whenMatched: "merge" }`.
- **Conteo de Procesados (`MongoDB_CountProcessedDocs`)**:
  - `$match: { processCustomId: payload.processCustomId, batchIndex: payload.batchIndex, batchStatus: "PROCESSED" }`.
- **Cierre del Log del Worker (`MongoDB_UpdateWorkerLogCompleted`)**:
  - `$merge` que filtra por `{ processCustomId: payload.processCustomId, operationName: "batch_worker", parallelizationValue: payload.batchIndex }`.
  - Sella `status: "COMPLETED"`, `endTimestamp: "$$NOW"`, `durationSeconds`, `processedCount`, `updatedAt: "$$NOW"`.
- **Incremento de Batches Completados en el Controlador (`MongoDB_IncrBatchesCompleted`)**:
  - `$merge` que filtra por `{ processCustomId: payload.processCustomId, operationName: "batch_controller", parallelizationValue: null }`.

---

## 3. Plan de Verificación

1. **Validación Automatizada de Esquemas JSON**:
   - Comprobación estricta con validador de JSON Schema contra `Datafastoperationlogs.schema.json` y `Datafastprocessmetrics.schema.json`.
2. **Validación de Unicidad**:
   - Verificación de la clave `{ processCustomId, operationName, parallelizationValue }` para controlador (`null`) y workers (`0, 1, 2...`).
3. **Validación de Expresiones Dinámicas**:
   - Comprobación de que todos los nodos de inserción y actualización en MongoDB utilicen `{{ $json.keys().filter((key) => ['id','_id'].indexOf(key) === -1).join(',') }}`.
4. **Validación de Sintaxis e Integridad n8n**:
   - Parseo y verificación estructural del JSON `workflows/templates/template_datafast_batch.json`.
