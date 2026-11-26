# Reporte de Incidentes: Fallas en la Generación de `template_sidis_batch.json`

**Fecha:** 2026-08-26  
**Severidad Global:** 🔴 Crítica  
**Tarea Origen:** `F4-EXT-BATCH` (2026-07-28 → 2026-08-05)  
**Tarea Correctiva:** `F4-EXT-BATCH-FIX` (2026-08-26)  
**Detectado por:** Usuario (revisión manual)  
**Resuelto por:** Agente Antigravity (sesión 88a0f249)

---

## 1. Resumen Ejecutivo

La plantilla [template_sidis_batch.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/workflows/templates/template_sidis_batch.json), generada inicialmente durante la tarea `F4-EXT-BATCH`, contenía **6 deficiencias críticas** que habrían producido corrupción de datos, violación de restricciones de unicidad y fallas silenciosas en producción. Ninguna fue detectada por el flujo de agentes antes de la entrega.

> [!CAUTION]
> El workflow fue marcado como `Completado` y verificado por los agentes sin que ninguno detectase las inconsistencias de esquema, claves únicas o convenciones del repositorio. El usuario tuvo que identificar los problemas manualmente.

---

## 2. Inventario de Incidentes

### INC-001 — Operación Incorrecta en el Registro de Log del Controlador

| Campo | Detalle |
|---|---|
| **Severidad** | 🔴 Crítica |
| **Nodo Afectado** | `MongoDB_UpsertControllerLog` |
| **Problema** | Configurado como `operation: "update"` con `updateKey: "moduleExecutionId"`. Debería ser `operation: "insert"`. |
| **Impacto** | `moduleExecutionId` es un índice de agrupación (`ix_moduleExecutionId`), **no una clave única**. El update habría sobreescrito registros de procesos previos del mismo módulo, causando pérdida irreversible de datos históricos. |
| **Causa Raíz** | El agente no consultó [indexes.manifest.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/collections/indexes.manifest.json) para verificar qué campos son únicos (`ux_*`) y cuáles son de búsqueda (`ix_*`). |
| **Corrección** | Nodo renombrado a `MongoDB_InsertControllerLog` con `operation: "insert"`. |

---

### INC-002 — Campos de Unicidad Ausentes en el Payload del Controlador

| Campo | Detalle |
|---|---|
| **Severidad** | 🔴 Crítica |
| **Nodo Afectado** | `Code_PrepareControllerLog` |
| **Problema** | El payload emitido no incluía `processCustomId`, `operationName`, ni `parallelizationValue` — los tres campos que componen el índice único funcional `ux_processCustomId_operationName_parallelizationValue`. |
| **Impacto** | Imposibilidad de insertar en `Sidisoperationlogs` si la validación `$jsonSchema` está activa. Sin validación, los documentos se insertarían con valores `null` implícitos, colisionando en la clave única. |
| **Causa Raíz** | El agente no cruzó el payload del nodo Code contra los `required` del esquema [Sidisoperationlogs.schema.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/collections/schemas/Sidisoperationlogs.schema.json) (13 campos obligatorios). |
| **Corrección** | `Code_PrepareControllerLog` ahora emite los 13 campos obligatorios: `processCustomId` (UUID v4), `operationName: "batch_controller"`, `parallelizationValue: null`, `isSubOperation: false`, `dependencies: []`, `status: "RUNNING"`, `n8nProcessExecutionId`, `operationSpecificDate`, `triggeredBy`, `createdAt`, `updatedAt`. |

---

### INC-003 — Campos Estáticos en Nodos MongoDB en Lugar de Expresión Dinámica

| Campo | Detalle |
|---|---|
| **Severidad** | ⚠️ Alta |
| **Nodos Afectados** | Todos los nodos `MongoDB` de inserción y actualización |
| **Problema** | Los nodos definían campos explícitamente como strings rígidos (e.g., `"fields": "processCustomId,status,..."`) en lugar de usar la convención dinámica del repositorio: `={{ $json.keys().filter((key) => ['id','_id'].indexOf(key) === -1).join(',') }}` |
| **Impacto** | Cualquier campo nuevo o eliminado en el nodo Code upstream no se reflejaba automáticamente en la inserción MongoDB, provocando divergencias silenciosas entre el payload preparado y el documento persistido. |
| **Causa Raíz** | El agente no inspeccionó los workflows de referencia existentes ([Sidis_dataFAST.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/workflows/Sidis_dataFAST.json), [template_sidis_little.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/workflows/templates/template_sidis_little.json)) para identificar patrones estándar del ecosistema. |
| **Corrección** | Todos los nodos de inserción/actualización ahora usan la expresión dinámica estándar con `options.dateFields` explícitos. |

---

### INC-004 — Nombres de Campos Incorrectos (Campos Huérfanos)

| Campo | Detalle |
|---|---|
| **Severidad** | 🔴 Crítica |
| **Nodos Afectados** | `Code_PrepareControllerLog`, `Code_PrepareWorkerRunningLog` |
| **Problema** | Se usaban campos inexistentes en `Sidisoperationlogs`: `createdAtDate`, `updatedAtDate` (pertenecen exclusivamente a `Sidisprocessmetrics`) y `n8nControllerExecutionId` (no existe en ningún esquema; el campo correcto es `n8nProcessExecutionId`). |
| **Impacto** | Los campos requeridos `createdAt` y `updatedAt` quedaban ausentes, violando `$jsonSchema`. Los campos huérfanos se insertaban como basura sin propósito. |
| **Causa Raíz** | Confusión entre esquemas de colecciones distintas (`Sidisoperationlogs` vs `Sidisprocessmetrics`). No se validó campo por campo contra el esquema correspondiente. |
| **Corrección** | Reemplazados por `createdAt`, `updatedAt` (tipo BSON `date`) y `n8nProcessExecutionId`. |

---

### INC-005 — Filtros Atómicos por Campo No Único

| Campo | Detalle |
|---|---|
| **Severidad** | 🔴 Crítica |
| **Nodos Afectados** | `MongoDB_IncrBatchesLaunched`, `MongoDB_IncrBatchesCompleted`, `MongoDB_FinishControllerLog` |
| **Problema** | Los contadores atómicos (`$inc: { batchesLaunched }`) y el cierre del controlador filtraban por `moduleExecutionId`. Este campo agrupa **múltiples procesos** de un mismo módulo, por lo que el `$inc` y el `$set` impactarían documentos de procesos anteriores. |
| **Impacto** | Corrupción de contadores (`batchesLaunched`, `batchesCompleted`) de procesos históricos. Un batch del proceso actual podría incrementar contadores de un proceso diferente. |
| **Causa Raíz** | El agente usó el mismo campo que recibía del payload sin verificar su cardinalidad ni su rol en el índice. No consultó [indexes.manifest.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/collections/indexes.manifest.json). |
| **Corrección** | Todos los filtros atómicos ahora usan la clave funcional única: `{ processCustomId, operationName: "batch_controller", parallelizationValue: null }`. |

---

### INC-006 — Omisión Completa de Inicialización de `Sidisprocessmetrics`

| Campo | Detalle |
|---|---|
| **Severidad** | 🔴 Crítica |
| **Nodos Afectados** | Flujo del controlador (ausencia de nodos) |
| **Problema** | El controlador no inicializaba la colección `Sidisprocessmetrics` (`currentStatus: "RUNNING"`) al iniciar el proceso. Los workers hacían un upsert de solo 3 campos (`moduleName, currentStatus, updatedAtDate`), violando la validación estricta que requiere 17 campos obligatorios en el primer insert. |
| **Impacto** | Si no existía previamente un documento en `Sidisprocessmetrics` para ese `processName`, el upsert del worker insertaría un documento incompleto. Con `$jsonSchema` activo, el insert fallaría. Sin validación, se persistirían documentos truncados que romperían dashboards y consultas de observabilidad. |
| **Causa Raíz** | El agente no revisó [Sidisprocessmetrics.schema.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/collections/schemas/Sidisprocessmetrics.schema.json) ni el patrón de inicialización en los workflows de referencia ([template_sidis_little.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/workflows/templates/template_sidis_little.json)). |
| **Corrección** | Se agregaron 3 nodos: `MongoDB_FetchProcessMetricsStart`, `Code_PrepareProcessMetricsRunning` y `MongoDB_UpsertProcessMetricsRunning` que inicializan el documento con los 17 campos obligatorios. |

---

## 3. Análisis de Causa Raíz en el Sistema de Agentes

Las 6 fallas convergen en **3 deficiencias sistémicas** del flujo actual de agentes:

### CR-1: Ausencia de Validación Contra Esquemas MongoDB

**Problema:** Ningún agente (Planner, Feature Builder, Reviewer, Code Reviewer) tiene la instrucción de validar payloads contra los `$jsonSchema` definidos en `collections/schemas/`. Los esquemas existen en el repositorio desde julio 2026 pero son completamente ignorados durante la planificación y la revisión.

**Evidencia:**
- El plan original ([2026-07-28-sidis_datafast_batch_plan.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/plans/historyPlans/2026-07-28-sidis_datafast_batch_plan.md)) no menciona validación contra esquemas.
- El plan de verificación listaba 7 ítems genéricos ("verificar existencia", "confirmar que se ejecute Server-Side") pero ninguno validaba campos obligatorios contra los esquemas JSON.
- El [Reviewer.agent.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/.github/agents/Reviewer.agent.md) enfoca su análisis en "asset metadata, frontmatter, reusability" — conceptos de VS Code, no de integridad de datos MongoDB.

### CR-2: Ausencia de Validación Contra Índices y Claves Únicas

**Problema:** Ninguna instrucción del repositorio obliga a los agentes a consultar [indexes.manifest.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/collections/indexes.manifest.json) antes de definir `updateKey`, `query`, o filtros `$match` en nodos MongoDB. El manifiesto distingue explícitamente entre índices únicos (`ux_*`) e índices de búsqueda (`ix_*`), pero esta información no se usa.

**Evidencia:**
- INC-001 usó `moduleExecutionId` (índice `ix_`, no único) como `updateKey`.
- INC-005 usó `moduleExecutionId` como filtro de contadores atómicos.
- Ningún agente verificó que las operaciones de escritura apuntaran a campos con cardinalidad 1:1.

### CR-3: Ausencia de Inspección de Workflows de Referencia para Convenciones

**Problema:** Al generar un nuevo workflow, los agentes no consultan los workflows existentes del ecosistema para extraer patrones y convenciones establecidas. El código dinámico `{{ $json.keys().filter(…) }}` se usaba en [Sidis_dataFAST.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/workflows/Sidis_dataFAST.json) y [Sidis_dataFast_Sync_Blueprint.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/workflows/Sidis_dataFast_Sync_Blueprint.json) desde antes de la creación del batch, pero el agente ignoró este patrón.

**Evidencia:**
- INC-003 fue un error de convención que habría sido detectado con una simple búsqueda `grep` por `$json.keys().filter` en la carpeta `workflows/`.
- La [architecture.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/docs/knowledge/architecture.md) describe la arquitectura pero no documenta convenciones de código a nivel de nodo n8n.

---

## 4. Brechas Específicas en los Agentes

| Agente | Brecha Identificada | Incidentes Relacionados |
|---|---|---|
| [Planner.agent.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/.github/agents/Planner.agent.md) | El paso de "Self-Validation" (§3) valida contra "No Duplication", "Portability", y "YAML frontmatter" — ninguno aplica a workflows n8n ni a integridad de datos MongoDB. | INC-001, INC-002, INC-006 |
| [Reviewer.agent.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/.github/agents/Reviewer.agent.md) | Su "Analysis Focus" cubre "correctness of IDE-specific configurations", "reusability of prompt assets", y "tool access scope" — inaplicable a workflows n8n y MongoDB. | INC-001 a INC-006 |
| [Code Reviewer.agent.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/.github/agents/Code%20Reviewer.agent.md) | Enfocado en "OWASP", "SOLID", "accessibility" — categorías de software tradicional, no de integridad de pipelines de datos y esquemas MongoDB. | INC-003, INC-004 |
| [Feature Builder.agent.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/.github/agents/Feature%20Builder.agent.md) | El paso 7 (Reviewer) y paso 8 (Code Reviewer) delegan en agentes que no tienen contexto de dominio. No existe un paso de validación contra esquemas ni contra workflows de referencia. | Todos |
| [Testing.instructions.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/.github/instructions/Testing.instructions.md) | Orienta a "validate scripts, hooks, or generated assets" — no menciona validación de esquemas de datos ni generación de tests automatizados contra `$jsonSchema`. | INC-002, INC-006 |
| [antigravity-instructions.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/.github/antigravity-instructions.md) | El "Reviewer & Architect Role" (§1.C) dice "Verify changes against existing patterns, modules, and structure" — pero la instrucción es demasiado genérica y no enumera `collections/schemas/` ni `collections/indexes.manifest.json` como fuentes obligatorias. | INC-001, INC-002, INC-005 |

---

## 5. Acciones Correctivas Propuestas

### AC-1: Crear una instrucción dedicada para workflows n8n y MongoDB

**Archivo propuesto:** `.github/instructions/N8nWorkflow.instructions.md`  
**`applyTo`:** `workflows/**`

**Contenido obligatorio:**
1. Antes de generar o modificar cualquier nodo MongoDB, leer el esquema `$jsonSchema` correspondiente en `collections/schemas/` y cruzar los campos obligatorios (`required`) contra el payload del nodo Code upstream.
2. Antes de definir `updateKey`, `query`, o filtros `$match`, consultar `collections/indexes.manifest.json` y verificar que el filtro use un índice único (`ux_*`) cuando la operación requiere cardinalidad 1:1.
3. Usar la expresión dinámica estándar `={{ $json.keys().filter((key) => ['id','_id'].indexOf(key) === -1).join(',') }}` en todos los nodos de inserción y actualización, declarando fechas en `options.dateFields`.
4. Inspeccionar al menos un workflow existente en `workflows/` como referencia de convenciones antes de generar un workflow nuevo.

### AC-2: Ampliar el `Planner.agent.md` con validación de dominio

**Agregar al paso 3 (Design & Self-Validation):**
- **Data Integrity**: Validate every MongoDB write operation against `collections/schemas/*.schema.json` (required fields) and `collections/indexes.manifest.json` (unique keys). Ensure insert vs update semantics are correct for the target index.
- **Convention Compliance**: Search existing workflows in `workflows/` for established patterns (dynamic field expressions, date field declarations, naming conventions) and adopt them.

### AC-3: Especializar el `Reviewer.agent.md` para el dominio sidis_dataFAST

**Agregar al "Analysis Focus":**
- **Schema Compliance**: Cross-reference MongoDB payloads against `collections/schemas/` for field completeness, type correctness, and required field coverage.
- **Index Safety**: Verify that write operations, atomic updates, and query filters use appropriate unique indices from `collections/indexes.manifest.json`.
- **Ecosystem Conventions**: Check that dynamic field extraction, date field declarations, and naming follow patterns established in existing `workflows/`.

### AC-4: Actualizar la base de conocimiento con convenciones n8n

**Archivo propuesto:** `docs/knowledge/n8n-mongodb-conventions.md`

Documentar las siguientes reglas como conocimiento persistente para todos los agentes:
1. **Insert vs Update**: Logs iniciales de operación siempre usan `insert`. Solo actualizaciones parciales (contadores, cierre) usan `update`/`$merge`.
2. **Expresión Dinámica de Campos**: Regla y ejemplo de uso.
3. **dateFields**: Lista de campos temporales por colección que requieren declaración explícita.
4. **Clave Funcional Única**: Definición y semántica de `{ processCustomId, operationName, parallelizationValue }`.
5. **Inicialización de Métricas**: El controlador siempre inicializa `Sidisprocessmetrics` con `currentStatus: "RUNNING"` y los 17 campos obligatorios.

### AC-5: Agregar un checklist de validación al `Feature Builder.agent.md`

**Insertar entre el paso 6 (Documentation Steward) y el paso 7 (Reviewer):**

> **6.5 (Data Integrity Gate):** Before invoking the Reviewer, validate:
> - [ ] Every MongoDB insert/update payload contains all `required` fields from its corresponding `collections/schemas/*.schema.json`.
> - [ ] Every MongoDB `updateKey` or `$match` filter targets a unique index (`ux_*`) from `collections/indexes.manifest.json` when single-document semantics are needed.
> - [ ] Dynamic field extraction expression `{{ $json.keys().filter(…) }}` is used instead of static field lists.
> - [ ] At least one existing workflow in `workflows/` was inspected as a reference for conventions.

### AC-6: Agregar documentación de convenciones a `architecture.md`

Incorporar una sección **§7. Convenciones de Nodos n8n y MongoDB** en [architecture.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/sidis_dataFAST/docs/knowledge/architecture.md) que codifique las reglas de:
- Expresión dinámica de campos
- Declaración de `dateFields`
- Semántica de insert vs update
- Filtros por clave funcional única

---

## 6. Conclusión

La causa raíz de las 6 fallas no es un error aislado de un agente individual, sino una **brecha sistémica en el sistema de instrucciones**: los agentes están diseñados para un repositorio de assets de VS Code y no poseen instrucciones, checklists ni contexto para validar la integridad de datos en workflows n8n contra esquemas MongoDB.

La implementación de las acciones correctivas AC-1 a AC-6 cerraría esta brecha, convirtiendo la validación de esquemas, índices y convenciones en un paso obligatorio y verificable del flujo de Feature Builder.

---

*Reporte generado por Antigravity — Sesión 88a0f249 — 2026-08-26*
