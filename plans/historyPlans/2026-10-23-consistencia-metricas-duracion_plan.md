# Plan de Consistencia Integral: Métricas de Duración en `Datafastprocessmetrics` y `workflows/`

- **Estado:** Completado (2026-11-13). Walkthrough: [2026-10-23-consistencia-metricas-duracion_walkthrough.md](../walkthroughs/2026-10-23-consistencia-metricas-duracion_walkthrough.md)
- **ID en registry:** `METRICAS-DURACION`

## Goal Description
Estandarizar y hacer consistente el cálculo y almacenamiento de la duración de procesos en todo el ecosistema de workflows (`workflows/`) y modelos de datos (`collections/`) de `dataFAST`:
1. **Regla clara para `totalDurationSecondsSum`**: Debe acumular **únicamente** la duración de ejecuciones exitosas (`SUCCESS`). Las ejecuciones fallidas (`FAILED`) no deben sumar duración.
2. **Nuevos campos explícitos en `Datafastprocessmetrics`**:
   - `lastExecutionDurationSeconds` (double): Duración exacta en segundos de la última corrida terminada (tanto en éxito como en fallo).
   - `averageDurationSeconds` (double): Duración media histórica de corridas exitosas calculada limpiamente:
     $$\text{averageDurationSeconds} = \frac{\text{totalDurationSecondsSum}}{\text{totalSuccessCount}}$$
3. **Consistencia en consumidores**: En `dataFAST_sequential_dates_controller.json`, el cálculo del presupuesto de espera (`expectedModuleSeconds`) usará directamente `averageDurationSeconds` (o el fallback `totalDurationSecondsSum / totalSuccessCount`) en lugar de dividir erróneamente por `totalExecutionsCount`.
4. **No modificar ningún workflow operativo en `proyectos/`** (se deja intacto según requerimiento).

---

## User Review Required

> [!IMPORTANT]
> - `totalDurationSecondsSum` en `template_datafast_collection_management.json` sumaba duración tanto en `COMPLETED` como en `FAILED`. Con este plan se alinea a la regla general: solo suma al acumulador en caso de éxito.
> - En todos los workflows, `lastExecutionDurationSeconds` sí se registrará tanto en `SUCCESS` como en `FAILED` para saber con precisión cuánto duró la corrida antes de terminar o fallar.
> - `averageDurationSeconds` siempre será el promedio de las corridas exitosas.

---

## Ajustes tras contrastar el plan con el código (2026-11-13)

Verificado leyendo los nodos reales. Los números de línea y los nombres de nodo del plan coinciden. Estos puntos corrigen o completan lo que el plan decía:

1. **`null` no pasa el validator.** El schema declara las propiedades numéricas como `bsonType: "double"` sin admitir `null`. Por eso `MongoDB_InitMetrics` **no** debe inicializar los campos nuevos en `null`. Opciones: (a) schema `["double","null"]`, o (b) default `{ "$toDouble": 0 }`. **Decidido (2026-11-13): (a)**. Los campos nuevos admiten `null`, que significa «sin histórico», y se evita un promedio 0 engañoso.
2. **Un literal `0` en un pipeline es `int32`, no `double`.** `MongoDB_InitMetrics` ya usa `$ifNull: [..., 0]` para `totalDurationSecondsSum`, que el schema exige `double`. Hay que forzar `$toDouble` en ese default y en cualquier default numérico nuevo. Se confirma en la prueba de MongoDB.
3. **Defecto R-C2 en los mismos nodos. INCLUIDO en este plan (decidido 2026-11-13).** Verificado con un barrido de todos los JSON: `"updatedAt": "$NOW"` (field path inexistente, el campo se omite) aparece solo en 4 nodos de `dataFAST.json`: `MongoDB_InitMetrics`, `MongoDB_UpdateMetricsSuccess`, `MongoDB_UpdateMetricsFailed_Logical` y `MongoDB_RetryMetrics`. Se corrige a `"$$NOW"` en los 4. El ErrorHandler y las plantillas ya usan `$$NOW`, así que no se tocan por este motivo. `RetryMetrics` no tiene cambios de duración y entra solo por R-C2.
4. **Defecto R-C2b en `UpdateMetricsSuccess`. INCLUIDO en este plan (decidido 2026-11-13).** El `$group` solo conserva `processName`, así que `createdAt` y `createdAtDate` se pierden al reescribir con `$merge replace`. Como se reescribe todo el `$project`, se conservan leyéndolos de `$metric` (`{ "$first": "$metric.createdAt" }`).
5. **Redondeo actual.** `UpdateMetricsSuccess` usa `$round` sin decimales (0 por defecto) sobre la duración. El plan lo cambia a 2 decimales. Se aplica el mismo criterio al sumar a `totalDurationSecondsSum`.
6. **Controlador secuencial.** `moduleBudgetPipeline` hoy trae `totalDurationSecondsSum` y `totalExecutionsCount`, y `Code_SetExpectedCount` divide por `runs = totalExecutionsCount`. Ese contador incluye fallos y la corrida en curso, y por eso subestima la media. Se cambia a `averageDurationSeconds`, con fallback `totalDurationSecondsSum / totalSuccessCount` y fallback final de 60 s por operación si no hay éxitos.
7. **Verificación.** El plan original usaba Python/conda y `MONGODB_URI`. El repo usa `node` + `mongosh` y `DATAFAST_MONGO_URI` (`.env`). La prueba va en `tests/` siguiendo el patrón de `tests/validacion_repo/`, con colecciones de prueba y limpieza, **nunca sobre datos reales**. Hay que confirmar que `DATAFAST_MONGO_URI` apunta a desarrollo.
8. **Entregables que faltaban en el plan:**
   - `collections/samples/Datafastprocessmetrics.sample.json`;
   - ejecutar `db.sh apply-validators`, `db.sh dict` y `db.sh register-models`, y no editar a mano `DICCIONARIO_DE_DATOS.md`;
   - los `workflows/docs/*_doc.md` de cada workflow tocado (`dataFAST`, ErrorHandler, sequential_dates_controller, las 3 plantillas);
   - `CHANGELOG.md` bajo `## [Unreleased]`;
   - `design-decisions.md`: marcar R-C2 y R-C2b como resueltos para los nodos tocados;
   - `field-descriptions.json`: actualizar la descripción de `totalDurationSecondsSum`, que hoy dice «dividido por `totalExecutionsCount`» y pasa a ser incorrecta.
9. **Despliegue.** Los JSON de `workflows/` se reimportan a mano en n8n. Los workflows de `proyectos/` quedan sin tocar, así que los ejecutores ya desplegados siguen con la regla vieja hasta regenerarlos. Los documentos existentes en `Datafastprocessmetrics` no tendrán los campos nuevos hasta su próxima corrida. El consumidor debe tolerar `null`/ausente, y por eso el fallback del punto 6.

---

## Proposed Changes

### 1. Modelos, Esquemas y Diccionario de Datos (`collections/`)

#### [MODIFY] `collections/schemas/Datafastprocessmetrics.schema.json`
- Añadir `lastExecutionDurationSeconds` (`bsonType: ["double","null"]`, opcional en properties; `null` = sin histórico).
- Añadir `averageDurationSeconds` (`bsonType: ["double","null"]`, opcional en properties; `null` = sin éxitos todavía).
- `totalDurationSecondsSum` sigue siendo `double` estricto. Su default en los pipelines pasa a `{ "$toDouble": 0 }`.
- Mantener los 17 campos obligatorios existentes en `required` para retrocompatibilidad total.

#### [MODIFY] `collections/DICCIONARIO_DE_DATOS.md` y `collections/field-descriptions.json`
- Actualizar descripción de `totalDurationSecondsSum`: aclarar que es la suma de duraciones exclusivamente de ejecuciones exitosas (`SUCCESS`).
- Documentar `lastExecutionDurationSeconds` y `averageDurationSeconds`.

---

### 2. Orquestador Central (`workflows/dataFAST.json`)

#### [MODIFY] `workflows/dataFAST.json`
- **`MongoDB_InitMetrics`** (línea 318):
  - Inicializar `lastExecutionDurationSeconds: { "$ifNull": [ { "$first": "$existing.lastExecutionDurationSeconds" }, null ] }`.
  - Inicializar `averageDurationSeconds: { "$ifNull": [ { "$first": "$existing.averageDurationSeconds" }, null ] }`.
- **`MongoDB_UpdateMetricsSuccess`** (línea 340):
  - Calcular `durationNow = ($$NOW - metric.currentStartTimestamp) / 1000`.
  - `lastExecutionDurationSeconds`: `$round [ durationNow, 2 ]`.
  - `totalDurationSecondsSum`: `$add [ metric.totalDurationSecondsSum || 0, durationNow ]`.
  - `averageDurationSeconds`: `$round [ (nuevo_totalDurationSecondsSum) / (metric.totalSuccessCount + 1), 2 ]`.
- **`MongoDB_UpdateMetricsFailed_Logical`** (línea 372):
  - `lastExecutionDurationSeconds`: `$round [ ($$NOW - currentStartTimestamp) / 1000, 2 ]`.
  - `totalDurationSecondsSum`: `$totalDurationSecondsSum` (sin cambios, no suma en fallo).
  - `averageDurationSeconds`: `$averageDurationSeconds` (mantiene el promedio previo).
- **R-C2 (`"$NOW"` → `"$$NOW"` en `updatedAt`)**: en los 4 nodos `MongoDB_InitMetrics`, `MongoDB_UpdateMetricsSuccess`, `MongoDB_UpdateMetricsFailed_Logical` y `MongoDB_RetryMetrics` (este último solo por esto, sin cambios de duración).
- **R-C2b (`createdAt`/`createdAtDate` en `UpdateMetricsSuccess`)**: `createdAt: { "$first": "$metric.createdAt" }` y `createdAtDate: { "$first": "$metric.createdAtDate" }`, en lugar de `$createdAt`/`$createdAtDate` (que el `$group` previo descarta).
- **Defaults de `MongoDB_InitMetrics`**: `totalDurationSecondsSum` con `$toDouble` sobre el default `0`. Los dos campos nuevos mantienen `null` (el schema lo admite).

---

### 3. Error Handler Central (`workflows/dataFAST_ErrorHandler.json`)

#### [MODIFY] `workflows/dataFAST_ErrorHandler.json`
- **`MongoDB_UpdateMetricsFailed`** (línea 687):
  - Al cerrar un proceso fallido por crash/error no controlado, calcular y guardar `lastExecutionDurationSeconds` (`$$NOW - currentStartTimestamp`), manteniendo `totalDurationSecondsSum` y `averageDurationSeconds` intactos. Este nodo ya usa `$$NOW`, no requiere el arreglo R-C2. Los defectos R-EH3 y R-EH4 de este mismo nodo quedan **fuera** de este plan.

---

### 4. Plantillas de Workflows (`workflows/templates/`)

#### [MODIFY] `workflows/templates/template_datafast_batch.json`
- **`Code_ValidateProcessBlueprint` / Init**: propagar defaults para `lastExecutionDurationSeconds` y `averageDurationSeconds`.
- **`Code_PrepareProcessMetricsCompleted`** (línea 532):
  - Calcular:
    ```javascript
    const duration = endCtx.durationSeconds;
    const newSum = (existing.totalDurationSecondsSum || 0) + duration;
    const newSuccessCount = (existing.totalSuccessCount || 0) + 1;
    ```
  - Guardar:
    ```javascript
    lastExecutionDurationSeconds: Number(duration.toFixed(2)),
    totalDurationSecondsSum: newSum,
    averageDurationSeconds: Number((newSum / newSuccessCount).toFixed(2)),
    ```

#### [MODIFY] `workflows/templates/template_datafast_little.json`
- **`Code_PrepareLittleStartContext`**: incluir defaults de los nuevos campos.
- **`Code_PrepareProcessMetricsSuccess`** (línea 186):
  - Calcular `lastExecutionDurationSeconds`, `totalDurationSecondsSum` y `averageDurationSeconds`.
- **`Code_PrepareErrorLog`** (línea 327):
  - Registrar `lastExecutionDurationSeconds` calculado contra `currentStartTimestamp`. Mantener `totalDurationSecondsSum` y `averageDurationSeconds` existentes.

#### [MODIFY] `workflows/templates/template_datafast_collection_management.json`
- **`MongoDB_InitMetrics`** (línea 518): incluir defaults para `lastExecutionDurationSeconds` y `averageDurationSeconds`.
- **`MongoDB_UpdateMetricsClose`** (línea 659):
  - En rama `COMPLETED`:
    - `lastExecutionDurationSeconds: $('Code_PrepareFinishController').first().json.durationSeconds`.
    - `totalDurationSecondsSum: $add [ '$totalDurationSecondsSum', duration ]`.
    - `averageDurationSeconds: (nueva_suma) / (totalSuccessCount + 1)`.
  - En rama `FAILED`:
    - `lastExecutionDurationSeconds: $('Code_PrepareFinishController').first().json.durationSeconds`.
    - `totalDurationSecondsSum: '$totalDurationSecondsSum'` (corrige la inconsistencia: no suma en FAILED).
    - `averageDurationSeconds: '$averageDurationSeconds'`.

---

### 5. Secuenciador / Watchdog (`workflows/dataFAST_sequential_dates_controller.json`)

#### [MODIFY] `workflows/dataFAST_sequential_dates_controller.json`
- **`moduleBudgetPipeline`**:
  - Traer `averageDurationSeconds: { "$ifNull": [ { "$first": "$metric.averageDurationSeconds" }, null ] }`.
  - Traer `totalSuccessCount: { "$ifNull": [ { "$first": "$metric.totalSuccessCount" }, 0 ] }`.
- **`Code_SetExpectedCount`** (línea 251):
  - Calcular la duración esperada por proceso usando `r.averageDurationSeconds` si viene calculado, o en su defecto `(r.totalDurationSecondsSum || 0) / (r.totalSuccessCount || 1)`.

---

## Verification Plan

### Automated Tests en MongoDB (Cluster de desarrollo `MONGODB_URI` en entorno conda `sidis`)
1. Crear un script temporal de prueba en python utilizando `conda run -n sidis python`:
   - Conectarse al cluster de desarrollo con `MONGODB_URI`.
   - Insertar documentos de prueba en `Datafastprocessmetrics` y `Datafastoperationlogs` emulando el inicio de un proceso.
   - Ejecutar la pipeline exacta de agregación de `MongoDB_UpdateMetricsSuccess` y `MongoDB_UpdateMetricsFailed_Logical`.
   - Verificar aserciones:
     - `lastExecutionDurationSeconds` es exactamente la duración de la corrida actual.
     - `totalDurationSecondsSum` se incrementa solo en `SUCCESS` y permanece inalterada en `FAILED`.
     - `averageDurationSeconds` es exactamente `totalDurationSecondsSum / totalSuccessCount`.
     - Todos los tipos BSON cumplen con el schema validador (`double`, `int`, `date`).
   - Limpiar las colecciones de prueba tras la validación.

### Manual Verification
- Validar la sintaxis JSON de todos los workflows modificados con `jq` o `python -m json.tool`.
- Confirmar que ningún archivo dentro de `proyectos/` fue tocado.

---

## Estado de ejecución (2026-11-13)

Aprobado por el usuario el 2026-11-13 (null en los campos nuevos; R-C2 y R-C2b incluidos).

**Hecho:**

- **Schema y descripciones:** `Datafastprocessmetrics.schema.json` (`lastExecutionDurationSeconds`, `averageDurationSeconds` como `double | null`), `field-descriptions.json`, sample, `apply_validators.js` regenerado y `DICCIONARIO_DE_DATOS.md` regenerado (`db.sh dict`; recoge además `webhookUrl` de `Datafastprocess`, que estaba en el schema y faltaba en el diccionario).
- **`dataFAST.json`:**
  - `InitMetrics`, `UpdateMetricsSuccess` (con `$addFields` previo) y `UpdateMetricsFailed_Logical`.
  - `RetryMetrics`: además de R-C2, conserva los campos nuevos, porque el `$merge replace` los borraba.
  - R-C2 en los 4 nodos y R-C2b.
- **ErrorHandler `MongoDB_UpdateMetricsFailed`:** registra `lastExecutionDurationSeconds` y conserva `averageDurationSeconds`, porque el `$merge replace` lo borraba.
- **`sequential_dates_controller`:** `moduleBudgetPipeline`, `Code_SetExpectedCount` y la nota de `MongoDB_CountModuleProcesses`.
- **Plantillas:**
  - `batch`: `Code_PrepareProcessMetricsRunning`/`Completed`. El plan citaba `Code_ValidateProcessBlueprint`, pero el init de métricas está en `Code_PrepareProcessMetricsRunning`.
  - `little`: Running/Success/Failed. El cálculo en fallo está en `Code_PrepareProcessMetricsFailed`, no en `Code_PrepareErrorLog`.
  - `collection_management`: `InitMetrics` y `UpdateMetricsClose`.
- **Docs:** `dataFAST_doc.md`, `dataFAST_ErrorHandler_doc.md`, `dataFAST_sequential_dates_controller_doc.md` y `template_datafast_collection_management_doc.md`. Las plantillas `batch` y `little` no tienen doc propio.
- **Resto de la documentación:** `architecture.md`, `design-decisions.md` (R-C2 y R-C2b resueltos) y `CHANGELOG.md`.
- `proyectos/` sin cambios.

**Verificado sin base:**

- `check_workflows_static.js`: los 4 hallazgos S03 (R-C2) desaparecen (de 6 a 2 defectos; quedan R-C1 y R-OP1, fuera de alcance).
- Los 8 pipelines editados se resuelven a JSON válido.
- 9/9 comprobaciones JS del controlador y de las plantillas `batch`/`little` OK.

**Pendiente:**

1. ~~Ejecutar `tests/metricas_duracion/test_metricas_duracion.js` contra la base de desarrollo.~~ **Hecho el 2026-11-13: 39 OK, 0 FALLA** (base `sidisDataFast`, cluster de desarrollo). Ver walkthrough.
2. **`db.sh apply-validators`.**
   - `db.sh` lee `DATAFAST_MONGO_URI`, pero el `.env` define `MONGODB_URI`/`MONGODB_DATABASE`.
   - Aplicarlo también activa en `Datafastprocess` la regla batch pendiente desde el 2026-10-13 (ver `CHANGELOG`). Confirmar antes de ejecutarlo.
3. **Reimportar en n8n** los 6 workflows cambiados.
4. **Al cerrar:** mover el plan a `historyPlans/`, escribir el walkthrough y marcar `Completado` en `registry.md`.

**Hallazgo fuera de alcance (no corregido):** `MongoDB_UpdateMetricsSuccess` usa `$project` + `$merge replace` y no incluye `totalRetriesCount` ni `retryHistory`, así que un SUCCESS los borra. Es el mismo patrón que R-EH3 en el ErrorHandler. Registrado como **R-C2d** en `design-decisions.md`; se corrige junto con R-EH3.
