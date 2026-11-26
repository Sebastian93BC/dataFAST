# Especificación Técnica y Plan: dataFAST_batch

**ID Tarea:** `F4-EXT-BATCH`  
**Estado:** `Completado`  
**Fecha Creación:** 2026-07-28  
**Fecha Actualización:** 2026-08-05  
**Rama Git:** `feature/sidis-datafast-batch`  

---

## 1. Objetivo y Alcance

Rediseñar y estandarizar la arquitectura de procesamiento por lotes (**dataFAST_batch**) para procesar grandes volúmenes de documentos en secuencia de nodos pero con **lanzamiento asíncrono y paralelo de lotes**. Este patrón reemplaza enfoques acoplados a MongoDB por una arquitectura modular, desacoplada, de alto rendimiento y con **consumo de memoria RAM Zero-RAM en n8n tanto en el Controlador como en el Worker**.

---

## 2. Definición Arquitectónica

### 2.1 Principios Clave
1. **Validación Blueprint (`Datafastprocess`):** El proceso debe existir y estar activo en la colección central `Datafastprocess`. El controlador valida `isActive: true`, requiere `collectionName` y carga metadatos (`moduleName`, `moduleStage`, `version`) antes de iniciar.
2. **Lotes Autónomos Asíncronos:** Cada lote (*batch*) procesa un grupo de $X$ registros marcados con un `processCustomId` independiente y cuenta como **1 ejecución individual** en `Datafastprocessmetrics` y `Datafastoperationlogs`.
3. **Tamaño de Lote Configurable (`batchSize`):** El número de documentos por lote ($X$) es configurable dinámicamente en el proceso (vía `Datafastprocess` o parámetros de entrada), con un valor por defecto (ej. 1,000).
4. **Marcado Atómico Server-Side Zero-RAM (`$merge`):** El marcado de lotes se ejecuta **100% dentro de MongoDB** mediante una agregación atómica con `$merge` que limita a `batchSize` documentos y les asigna `processCustomId`. n8n no transfiere arreglos de IDs ni documentos a RAM, recibiendo únicamente el conteo escalar (`claimedCount`).
5. **Ejecución del Worker Server-Side Zero-RAM (`$merge`):** El worker no desacarga los documentos a la memoria de n8n (`MongoDB_FetchBatchDocs` eliminado). Toda la lógica de transformación y actualización del negocio se ejecuta mediante pipelines de agregación atómica en MongoDB operando sobre `processCustomId`, retornando únicamente el conteo de procesados (`processedCount`).
6. **Aislamiento de Campos de Negocio (`batchStatus` vs `status`):** Para evitar colisionar o alterar campos del dominio de negocio (Customer Lifecycle Management, estados de flujo de usuario `status` o `stage`), el control de estado técnico del lote utiliza exclusivamente la propiedad aislada **`batchStatus`** (`"CLAIMED"`, `"PROCESSED"`) en las colecciones de datos.
7. **Desacoplamiento Operativo:** Toda la lógica de negocio posterior procesa exclusivamente los documentos con el `processCustomId` asignado, aislando el lote de cualquier otro proceso en paralelo.
8. **Paralelización de Lotes:** En lugar de esperar en serie a que un lote termine para iniciar el siguiente, el controlador gatilla la ejecución del lote de forma asíncrona (Webhook) y evalúa inmediatamente si existen más registros pendientes para iniciar un nuevo lote simultáneamente.

---

## 3. Diagrama de Ejecución Desacoplada

```mermaid
flowchart TD
    A[Trigger / Schedule Batch Controller] --> B[Validar Blueprint en Datafastprocess]
    B --> C{¿Proceso Válido y Activo?}
    C -- No --> D[Responder Error HTTP 400]
    C -- Sí --> E[Marcado Atómico Server-Side MongoDB $merge: Marcar hasta batchSize docs con batchStatus CLAIMED]
    E --> F[MongoDB $count: Obtener claimedCount]
    F --> G{¿claimedCount > 0?}
    G -- No --> H[Fin Controller - No hay pendientes]
    G -- Sí --> I[Disparar Ejecución Asíncrona del Batch K con n8nParentExecutionId]
    I --> J[Evaluación Rápida de Pendientes Restantes con batchStatus ne PROCESSED]
    J -- Quedan Pendientes --> E
    J -- No quedan --> H

    subgraph BatchWorker ["Batch Worker Zero-RAM (Procesamiento por Lote K)"]
        I -.-> W1[Snippet Start Log: Datafastoperationlogs RUNNING con processCustomId_K]
        W1 --> W2[Ejecutar Pipeline Server-Side MongoDB $merge filtrando por processCustomId_K]
        W2 --> W3[MongoDB $count: Obtener processedCount]
        W3 --> W4[Snippet End Log: Datafastoperationlogs SUCCESS & Datafastprocessmetrics]
    end
```

---

## 4. Archivos Creados

### [NEW] [template_datafast_batch.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/workflows/templates/template_datafast_batch.json)
- Plantilla estandarizada de n8n para controladores y trabajadores batch desacoplados con validación en `Datafastprocess`, `batchSize` configurable, `collectionName` mandatory, marcado y procesamiento Server-Side Zero-RAM ($merge) y aislamiento de estado en `batchStatus`.

> **Nota de Referencia:** `ModuloMarketing_procesamientoWebhook.json` se utiliza únicamente como referencia técnica de flujo previo y no se modifica.

---

## 5. Plan de Verificación

- [x] Verificar que el controlador valide la existencia y estado de `Datafastprocess` antes de reclamar documentos.
- [x] Verificar que el marcado atómico Server-Side `$merge` limite a `batchSize` documentos sin cargar arreglos en la memoria RAM de n8n.
- [x] Confirmar que la ejecución del negocio en el Worker se realice 100% Server-Side en MongoDB sin pasar arreglos por n8n.
- [x] Confirmar que el estado del lote utilice la propiedad aislada `batchStatus` para no interferir con campos del negocio (`status`, `stage`).
- [x] Comprobar que cada batch ejecutado registre su propia fila en `Datafastoperationlogs` con su `processCustomId` y `n8nParentExecutionId` correspondiente.
- [x] Validar que el lanzamiento asíncrono permita la ejecución concurrente de lotes sin generar conflictos de datos en MongoDB.
- [x] Confirmar que el controlador se detenga limpiamente cuando la consulta de registros pendientes retorne 0.
