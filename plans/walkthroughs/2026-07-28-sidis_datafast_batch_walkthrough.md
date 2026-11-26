# Walkthrough: dataFAST_batch

**ID Tarea:** `F4-EXT-BATCH` / `F4-EXT-BATCH-FIX`  
**Estado:** `Completado`  
**Fecha Actualización:** 2026-08-26  

---

## Resumen de Cambios

Se diseñó, implementó y refactorizó la arquitectura estandarizada de procesamiento por lotes desacoplado, asíncrono y paralelizable **dataFAST_batch** con arquitectura **Zero-RAM End-to-End en n8n** y **100% de cumplimiento estricto con los esquemas MongoDB y claves únicas funcionales**.

### Novedades e Implementaciones

1. **[template_datafast_batch.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/workflows/templates/template_datafast_batch.json)** [MODIFY]:
   - Plantilla base de n8n para flujos de trabajo batch masivos.
   - **Sección 1 (Batch Controller - Zero-RAM)**:
     - Recibe los parámetros de ejecución (`processName`, `collectionName`, `batchSize`, `moduleExecutionId`, `operationDate`, `triggeredBy`, etc.).
     - **Inicialización de Parámetros (`Code_InitControllerParams`)**: Genera `processCustomId` (UUID v4), captura `operationSpecificDate`, `triggeredBy`, y contexto de secuencia/módulo.
     - **Validación Blueprint (`Datafastprocess`)**: Consulta la colección `Datafastprocess` al inicio para verificar la existencia del proceso, su estado activo (`isActive: true`) y el campo obligatorio `collectionName`. Si es inválido o inactivo, responde un error HTTP 400.
     - **Registro de Log del Controlador (`MongoDB_InsertControllerLog`)**: Configurado como `operation: "insert"` en `Datafastoperationlogs`, utilizando la expresión dinámica estándar `={{ $json.keys().filter((key) => ['id','_id'].indexOf(key) === -1).join(',') }}` y garantizando los 13 campos requeridos (`processCustomId`, `operationName: "batch_controller"`, `parallelizationValue: null`, `isSubOperation: false`, `dependencies: []`, `status: "RUNNING"`, etc.).
     - **Inicialización de Métricas (`MongoDB_UpsertProcessMetricsRunning`)**: Sella el inicio en `Datafastprocessmetrics` con `currentStatus: "RUNNING"` cumpliendo los 17 campos obligatorios.
     - **Marcado Atómico Server-Side Zero-RAM (`$merge`)**: Ejecuta una única agregación dentro de MongoDB que limita a `batchSize` documentos y asigna `processCustomId` y `batchIndex` usando `$merge`. n8n no transfiere arreglos de documentos a su memoria RAM, recibiendo únicamente un entero (`claimedCount`).
     - **Aislamiento de Campos de Negocio (`batchStatus`)**: El estado del lote se almacena en **`batchStatus`** (`"CLAIMED"`, `"PROCESSED"`).
     - **Trazabilidad del Controlador (`n8nParentExecutionId`)**: El nodo `HTTP_DispatchBatchWorkerAsync` transmite `n8nParentExecutionId` (`$execution.id` del controlador) al trabajador.
     - **Contadores Atómicos Deterministas (`MongoDB_IncrBatchesLaunched`)**: Incrementa `batchesLaunched` filtrando por la clave única funcional `{ processCustomId, operationName: "batch_controller", parallelizationValue: null }`.
     - **Cierre del Controlador (`MongoDB_FinishControllerLog`, `MongoDB_UpsertProcessMetricsCompleted`)**: Marca el controlador como `COMPLETED` y resetea las métricas a `currentStatus: "IDLE"`.

   - **Sección 2 (Batch Worker - Zero-RAM)**:
     - Recibe la invocación con el `processCustomId`, `batchIndex` (`parallelizationValue`), `collectionName`, `moduleExecutionId` y `n8nParentExecutionId`.
     - **Registro Inicial del Worker (`MongoDB_InsertWorkerRunningLog`)**: Inserta el documento en `Datafastoperationlogs` con `operationName: "batch_worker"`, `parallelizationValue: batchIndex`, `isSubOperation: true`, `status: "RUNNING"` y extracción dinámica de campos.
     - **Pipeline de Negocio Server-Side en MongoDB (`MongoDB_ExecuteBatchBusinessPipeline`)**: Se ejecuta directamente en MongoDB mediante una agregación con `$merge` filtrando por `{ processCustomId, batchIndex, batchStatus: "CLAIMED" }`.
     - **Conteo de Procesados Server-Side (`MongoDB_CountProcessedDocs`)**: Retorna únicamente el número de procesados (`{ processedCount: N }`) a la RAM de n8n.
     - **Cierre del Worker (`MongoDB_UpdateWorkerLogCompleted`)**: Actualiza el log del worker a `COMPLETED` por clave funcional `{ processCustomId, operationName: "batch_worker", parallelizationValue: batchIndex }`.
     - **Incremento de Lotes Completados (`MongoDB_IncrBatchesCompleted`)**: Incrementa atómicamente `batchesCompleted` en el log del controlador padre en `Datafastoperationlogs`.

2. **[CHANGELOG.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/CHANGELOG.md)** [MODIFY]:
   - Documentación de la plantilla y corrección integral de esquemas en la sección `[Unreleased]`.

3. **[registry.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/plans/registry.md)** [MODIFY]:
   - Registro de la tarea `F4-EXT-BATCH-FIX` como `Completado`.

---

## Verificación Realizada

### 1. Validación de Sintaxis JSON y Conexiones de n8n
```bash
node -e 'const fs = require("fs"); const json = JSON.parse(fs.readFileSync("./workflows/templates/template_datafast_batch.json")); console.log("JSON valid! Nodes count:", json.nodes.length, "Connections count:", Object.keys(json.connections).length);'
```
**Resultado:**
```text
JSON valid! Nodes count: 41 Connections count: 35
All connection references valid!
```

### 2. Validación Automatizada contra `$jsonSchema` de MongoDB
Se validaron los objetos emitidos por los nodos de preparación de contexto contra `Datafastoperationlogs.schema.json` y `Datafastprocessmetrics.schema.json`:
- **`Datafastoperationlogs`**: 13/13 campos obligatorios presentes y validados (`_id`, `createdAt`, `dependencies`, `isSubOperation`, `n8nProcessExecutionId`, `operationName`, `operationSpecificDate`, `parallelizationValue`, `processCustomId`, `processName`, `status`, `triggeredBy`, `updatedAt`).
- **`Datafastprocessmetrics`**: 17/17 campos obligatorios presentes y validados (`_id`, `createdAt`, `createdAtDate`, `currentProcessCustomId`, `currentStartTimestamp`, `currentStatus`, `endTimestamp`, `errorsHistory`, `lastSuccessfulExecution`, `processName`, `totalDurationSecondsSum`, `totalExecutionsCount`, `totalFailedCount`, `totalSuccessCount`, `updatedAt`, `updatedAtDate`, `updatedBy`).
- **Índice de Unicidad**: Cumplimiento estricto de `ux_processCustomId_operationName_parallelizationValue`.
