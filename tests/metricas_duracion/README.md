# Prueba de métricas de duración (`METRICAS-DURACION`)

Verifica el plan [`2026-10-23-consistencia-metricas-duracion_plan.md`](../../plans/historyPlans/2026-10-23-consistencia-metricas-duracion_plan.md):

- `totalDurationSecondsSum` solo suma corridas `SUCCESS`.
- `lastExecutionDurationSeconds` guarda la duración de la última corrida (éxito o fallo).
- `averageDurationSeconds` = `totalDurationSecondsSum / totalSuccessCount`.
- Ambos campos nuevos quedan en `null` sin histórico.
- R-C2 (`updatedAt` es `date`) y R-C2b (`createdAt` se conserva) están corregidos.

## Qué hace `test_metricas_duracion.js`

1. Lee los pipelines **reales** de `workflows/` y resuelve sus expresiones de n8n con valores de prueba.
2. Los ejecuta contra las colecciones temporales `zz_test_dur_process`, `zz_test_dur_logs` y `zz_test_dur_metrics`. No toca colecciones reales.
3. Recorre este escenario:
   - corridas de `dataFAST`: Init, SUCCESS, FAILED lógico, Retry, SUCCESS y fallo del ErrorHandler;
   - migración de un documento anterior al plan;
   - `COMPLETED`/`FAILED` de `template_datafast_collection_management`.
4. Tras cada paso valida el documento con `$jsonSchema`:
   - los campos de este plan cuentan como OK o FALLA;
   - el schema completo se informa como INFO, porque R-C2c (`endTimestamp: null` en la 1a corrida y en `RetryMetrics`) queda fuera de este plan.
5. Ejecuta el JS de `Code_SetExpectedCount` (sequential_dates_controller) y de los nodos de métricas de las plantillas `batch` y `little`.
6. Borra las colecciones temporales.

## Uso

Desde la raíz del repo, contra la base de **desarrollo**:

```bash
TEST_DB_NAME=<base> mongosh "<uri>" --quiet --file tests/metricas_duracion/test_metricas_duracion.js
```

Si la URI ya incluye la base, `TEST_DB_NAME` no hace falta. Requiere permiso para crear y borrar colecciones, y que la IP de la máquina esté en la *Network Access List* de Atlas.

Resultado esperado: `Resumen: N OK, 0 FALLA`.
