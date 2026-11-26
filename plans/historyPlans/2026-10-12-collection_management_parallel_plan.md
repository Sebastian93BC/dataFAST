# Plan: template_datafast_collection_management paralelizable (controlador propio)

`ID:` `COLL-MGMT-PARALLEL` | `Estado:` Completado | `Fecha:` 2026-10-12

## Contexto

`workflows/templates/template_datafast_collection_management.json` tenía una sola ruta lineal (webhook → ACK → log `RUNNING` → un `deleteMany` → log `COMPLETED`) con el filtro recibido en el payload: no paralelizaba dentro de una operación ni entre operaciones. Como entre operaciones de borrado no hay dependencias, no hacía falta pasar por `dataFAST` ni por el splitter.

## Decisiones

- **Controlador propio** (no pasa por `dataFAST` ni por el splitter): un solo workflow con dos webhooks, controller y worker.
- **Paralelización por campo del documento** (`parallelizationField` + `parallelCount`): una sub-operación por valor `0..N-1`.
- **Política en `Databasecollection`:** `retentionPolicy: { unit, value }` con `unit` = `hours | days | weeks | months` (inválida → `days`), `dateField` (por defecto `file_date`, siempre BSON `date`), `parallelizationField` y `parallelCount`.
- **Filtros manuales en el payload** (`manualOperations[]`), con precedencia sobre la política de esa colección.
- **Lanzamiento escalonado** con bucle: `launchBatchSize` operaciones por ciclo (default 1) y `launchDelaySeconds` entre ciclos (default 2).
- **Seguimiento de la corrida** como `dataFAST`: sondeo de 15 s, sin timeout; cierra `COMPLETED` o `FAILED` y registra en `Datafastprocessmetrics`.
- **Fallos del worker:** los sella el `dataFAST_ErrorHandler` global (no hay manejo propio).
- `dataFAST_retention_orchestrator` se eliminó: lo reemplaza este template.

## Entregables

- `workflows/templates/template_datafast_collection_management.json` (v2).
- `workflows/docs/template_datafast_collection_management_doc.md`.
- `tests/collection_management/` (seed, plan de pruebas T01–T08 y README).
- `CHANGELOG.md` (Unreleased).

## Verificación

Plan de pruebas T01–T08 ejecutado en desarrollo, todo en OK (ver walkthrough).
