# Walkthrough: consistencia de métricas de duración

Plan: [2026-10-23-consistencia-metricas-duracion_plan.md](../historyPlans/2026-10-23-consistencia-metricas-duracion_plan.md) (`METRICAS-DURACION`)

## Qué se hizo

**Regla común en `Datafastprocessmetrics`:**

- `totalDurationSecondsSum` solo acumula corridas exitosas.
- `lastExecutionDurationSeconds` registra la duración de la última corrida (éxito o fallo).
- `averageDurationSeconds` = `totalDurationSecondsSum / totalSuccessCount`.
- Los dos campos nuevos son `double | null` y valen `null` mientras no hay histórico.

**Cambios por archivo:**

- **Schema y derivados:** `Datafastprocessmetrics.schema.json`, `field-descriptions.json`, sample, `apply_validators.js` (regenerado) y `DICCIONARIO_DE_DATOS.md` (`db.sh dict`).
- **`dataFAST.json`:**
  - `InitMetrics`: los campos nuevos se conservan o arrancan en `null`, y la suma arranca en `double` 0.
  - `UpdateMetricsSuccess`: un `$addFields` calcula la duración, la suma y el promedio.
  - `UpdateMetricsFailed_Logical`: solo actualiza la última duración.
  - `RetryMetrics`: conserva los campos nuevos.
  - Correcciones incluidas: R-C2 (`"$NOW"` → `"$$NOW"` en 4 nodos) y R-C2b (`createdAt`/`createdAtDate` leídos de `$metric`).
- **`dataFAST_ErrorHandler.json`:** `MongoDB_UpdateMetricsFailed` registra la última duración y conserva el promedio.
- **`dataFAST_sequential_dates_controller.json`:** el presupuesto usa `averageDurationSeconds`. Si falta, usa suma / éxitos, y sin éxitos 60 s por operación. Antes dividía por `totalExecutionsCount`.
- **Plantillas:**
  - `batch` y `little`: nodos Code de métricas.
  - `collection_management`: `InitMetrics` y `UpdateMetricsClose`, que ya no suma la duración en `FAILED`.
- **Documentación:** 4 docs de workflow, `architecture.md`, `design-decisions.md` (R-C2 y R-C2b resueltos; nuevo R-C2d abierto) y `CHANGELOG.md`.

## Verificación

1. **`check_workflows_static.js`:** los 4 hallazgos S03 (R-C2) desaparecen y los defectos bajan de 6 a 2. Quedan R-C1 y R-OP1, que están fuera de alcance.
2. **`tests/metricas_duracion/test_metricas_duracion.js`:** 39 OK, 0 FALLA, el 2026-11-13. Corrió en el cluster de desarrollo, base `sidisDataFast`, sobre las colecciones temporales `zz_test_dur_*`, que se borraron al final. Cubre:
   - los pipelines reales de los JSON, con las expresiones de n8n resueltas;
   - las corridas Init → SUCCESS → FAILED lógico → Retry → SUCCESS → ErrorHandler;
   - la migración de un documento previo al plan;
   - `COMPLETED`/`FAILED` de `collection_management`;
   - el JS del controlador secuencial y de las plantillas `batch`/`little`;
   - la conformidad con `$jsonSchema` tras cada paso.
3. **INFO de la prueba:** tras `InitMetrics` en la 1a corrida y tras `RetryMetrics`, el documento completo no cumple el schema por `endTimestamp: null`. Eso es R-C2c, condicional y fuera de este plan. Los campos de este plan sí cumplen en todos los pasos.

## No hecho / pendiente

- **`db.sh apply-validators` contra la base:** no se ejecutó, por dos motivos.
  - `db.sh` lee `DATAFAST_MONGO_URI`, pero el `.env` actual usa `MONGODB_URI`/`MONGODB_DATABASE`.
  - Aplicarlo también activa en `Datafastprocess` la regla batch pendiente desde el 2026-10-13.
- **Reimportar en n8n** los 6 workflows cambiados. Los ejecutores de `proyectos/` no se tocaron y siguen con la regla anterior hasta regenerarlos.
- **Defectos abiertos relacionados:**
  - R-C2c: `endTimestamp: null` en la 1a corrida y en Retry.
  - R-C2d: `UpdateMetricsSuccess` borra `totalRetriesCount` y `retryHistory`.
  - R-EH3 y R-EH4 en el ErrorHandler.

## Archivos

- **Nuevos:** `tests/metricas_duracion/test_metricas_duracion.js`, `tests/metricas_duracion/README.md` y este walkthrough.
- **Editados:**
  - workflows: los 6 JSON citados y sus docs;
  - `collections/`: schema, `field-descriptions.json`, sample, `apply_validators.js` y `DICCIONARIO_DE_DATOS.md`;
  - `plans/`: `knowledge/architecture.md`, `knowledge/design-decisions.md` y `registry.md`;
  - `CHANGELOG.md`.
