# Walkthrough: template_datafast_collection_management v2

**ID Tarea:** `COLL-MGMT-PARALLEL`  
**Estado:** `Completado`  
**Fecha Actualización:** 2026-10-12  

---

## Resumen de cambios

Se reescribió el template de gestión de colecciones para que pueda borrar de forma paralela (entre colecciones y dentro de una colección), con la política de retención leída de `Databasecollection`, y para que el controller siga la corrida hasta su resultado real.

- **Controller** (`/datafast-collection-management`): valida el payload, responde ACK inmediato, inicializa `Datafastprocessmetrics`, resuelve las operaciones (política de `Databasecollection` y/o `manualOperations`), inserta un log `PENDING` por operación o sub-operación y las lanza escalonadas con `Loop_LaunchOperations` y `Wait_LaunchDelay`. Después sondea cada 15 s los logs `delete_*` y cierra `COMPLETED` o `FAILED` (sin timeout), registrando el resultado en `Datafastoperationlogs` y `Datafastprocessmetrics`.
- **Worker** (`/datafast-collection-management-worker`): ACK con `$execution.id`, marca `RUNNING`, ejecuta un solo nodo MongoDB con operación `Delete` y filtro dinámico, marca `COMPLETED` con `deletedCount` y agrega una entrada atómica a `deletionHistory` en `Databasecollection`.
- **Pruebas manuales:** `Trigger_ManualTest` → `Code_TestPayload` (se elige el test cambiando `const TEST`).
- Se eliminó `dataFAST_retention_orchestrator` (mismo propósito, con el mismo error de operación).

## Defectos encontrados y corregidos durante la validación

| Defecto | Corrección |
| :--- | :--- |
| `operation: "deleteMany"` no existe en el nodo MongoDB de n8n; el nodo quedaba con el query por defecto `{}` y borraba toda la colección (T02). | `operation: "delete"`. |
| `{"$date": ...}` no se interpreta (el nodo hace `JSON.parse` del filtro). | Filtro `$expr` + `$dateFromString`. |
| Claves con `$` en los logs y `$project` con números en la entrada del historial. | Solo se guarda `queryFilterJson` como texto; historial con `$set` + `$literal`. |
| `$toDate: 0` (entero) en `MongoDB_InitMetrics`. | `$dateFromString` con `1970-01-01`. |
| Tipos contra el validador: `durationSeconds` double, sin nulos en el log del controller, `n8nParentExecutionId` sin `null`, `moduleStage` int. | Ajustes puntuales en los pipelines. |
| `If_RunStillActive` sin `operation` (por defecto "menor que"): el bucle terminaba tras la primera espera (T06). | `operation: equal`. |
| Timeout de 10 s del HTTP contado como despacho fallido (T06). | Timeout de 60 s; un timeout ya no cuenta como fallo. |

## Resultado de las pruebas

T01–T08 cerradas en OK el 2026-10-12 (ver `tests/collection_management/PLAN_DE_PRUEBAS.md`).

## Limitaciones conocidas

- Si un worker falla, el controller depende de que `dataFAST_ErrorHandler` selle el log `FAILED`. Si el handler no se dispara (por ejemplo, el *Error Workflow* se pierde al reimportar el template), el bucle de seguimiento espera indefinidamente. No hay timeout.
- Con el timeout original de 10 s, todos los workers de T06 tardaron más en responder el ACK aunque arrancaron; sin explicar.
- `Databasecollection` no tiene schema en `collections/schemas/`; los campos de gestión y `deletionHistory` se documentan en la doc del workflow.
