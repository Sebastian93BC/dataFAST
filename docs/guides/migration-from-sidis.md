# Migrar un cliente de `sidis_dataFAST` a dataFAST

El 2026-11-26 el módulo se renombró (decisión D22 en [`design-decisions.md`](../knowledge/design-decisions.md)). El despliegue (`deploy/deploy.py`) busca cada workflow **por nombre exacto**: en un n8n que todavía tiene los nombres viejos crearía duplicados que escuchan las mismas rutas de webhook, y n8n no activaría los nuevos. Por eso `deploy.py` se niega si encuentra un workflow `Sidis_*` o `template_sidis_*` (se puede forzar con `--allow-legacy`, solo si ya están inactivos). Esta guía es el procedimiento para hacerlo bien, un ambiente cada vez, empezando por el de menor riesgo.

## 1. Equivalencias

| Tipo | Antes | Ahora |
| :--- | :--- | :--- |
| Colección (blueprints) | `Sidisprocess` | `Datafastprocess` |
| Colección (logs) | `Sidisoperationlogs` | `Datafastoperationlogs` |
| Colección (métricas) | `Sidisprocessmetrics` | `Datafastprocessmetrics` |
| Colección (catálogo de retención) | `Sidiscollection` | `Databasecollection` |
| Workflow | `Sidis_dataFAST` | `dataFAST` |
| Workflow | `Sidis_dataFAST_ErrorHandler` | `dataFAST_ErrorHandler` |
| Workflow | `Sidis_ModuleOrchestrator` / `Sidis_dataFAST_ModuleOrchestrator` | `dataFAST_ModuleOrchestrator` |
| Workflow | `Sidis_dataFAS_splitter` | `dataFAST_splitter` |
| Workflow | `Sidis_dataFAS_sequential_dates_controller` | `dataFAST_sequential_dates_controller` |
| Workflow | `template_sidis_collection_management` | `dataFAST_collection_management` (en `workflows/core/`) |
| Workflow | `Sidis_dataFAS_operations` (demo) y `Sidis_dataFast_Sync_Blueprint` | se retiran: el ejecutor lo genera `build_project.js` y no hay workflow de sincronización |
| Ejecutor de un proceso | `Sidis_dataFAS_operations_<proceso>` o el nombre que tuviera | `<PROJECT_CODE>_<módulo>_<proceso>` (generado; T51 de la plantilla) |
| Plantillas | `template_sidis_batch`, `_little`, `_control`, `_operations` | `template_datafast_batch`, `_little`, `_control`, `_operations` |
| Ruta de webhook | `sidis-dataFAST-entry` | `datafast-entry` |
| Ruta de webhook | `sidis-little` | `datafast-little` |
| Ruta de webhook | `sidis-collection-management` | `datafast-collection-management` |
| Valor de `triggeredBy` por defecto | `manual_sidis` | `manual_datafast` |
| Valor | `Sidis_Sync_System` | `dataFAST_Sync_System` |
| Variables | `N8N_MONGO_CREDENTIALS`, `N8N_MONGODB_CRED_NAME`… | [`environment-configuration.md`](environment-configuration.md) (los viejos se aceptan con aviso; `MONGODB_URI` es el nombre normal; desde `N8N-MULTIPROYECTO` la base sale del proyecto y `MONGODB_DATABASE` ya no se usa) |

Las rutas `webhook-splitter`, `module-orchestrator`, `sequential-dates-controller`, `batch-controller` y la de cada ejecutor (`<processName>`) no cambian: por eso el viejo y el nuevo chocan.

## 2. Cambio de significado de `createdBy` / `updatedBy`

En los **datos de negocio** que escriben las operaciones:

| | Antes | Ahora |
| :--- | :--- | :--- |
| `createdBy` / `updatedBy` | el nombre del workflow (`$workflow.name`) | el identificador de trazabilidad de la operación (p. ej. `ABC-DMS-01-01`), según el estándar de la plantilla |
| `blame_<operación>` | `workflow`, `workflowName`, `executionId`… en la raíz del objeto | `operation`, `version`, `tool`, `runId`, `updatedAt` en la raíz y lo de n8n dentro de `blame_<operación>.n8n` ([`n8n-traceability.md`](n8n-traceability.md)) |

Los documentos existentes conservan sus valores: no se reescriben. Revisa antes los informes, tableros o consultas que filtren por `createdBy`/`updatedBy` = nombre de workflow, o que lean `blame_<op>.workflowName`: tras migrar tienen que aceptar las dos formas.

En las **colecciones de dataFAST** (`Datafast*`) `updatedBy` sigue siendo el nombre del workflow que escribe.

## 3. Procedimiento por ambiente

Quien opera el ambiente ejecuta cada paso; nada de esto lo hace un agente sin confirmación.

1. **Inventario.** En ese n8n, lista los workflows `Sidis_*`, `template_sidis_*` y los ejecutores de proceso, con su estado (activo o no) y si tienen cron. En la base, comprueba qué colecciones `Sidis*` existen y que **no** existen todavía las `Datafast*` (si existen, para: un despliegue previo ya las creó y hay que decidir cuál vale).
2. **Congelar.** Desactiva los cron y paneles de control que lanzan dataFAST y espera a que ningún proceso esté corriendo (`currentStatus: "RUNNING"` en `Sidisprocessmetrics`).
3. **Respaldar.** Exporta el JSON de cada workflow viejo (n8n → Download) y haz `mongodump` de las colecciones `Sidis*` y `Sidiscollection`.
4. **Renombrar las colecciones**, antes de desplegar, en `mongosh` contra la base del ambiente:

   ```javascript
   const renames = { Sidisprocess: "Datafastprocess", Sidisoperationlogs: "Datafastoperationlogs",
                     Sidisprocessmetrics: "Datafastprocessmetrics", Sidiscollection: "Databasecollection" };
   for (const [from, to] of Object.entries(renames)) {
     if (db.getCollectionNames().includes(from)) db.getCollection(from).renameCollection(to); // falla si `to` ya existe
   }
   ```

   `renameCollection` conserva documentos, índices y validador, y falla si el destino ya existe: nunca uses `dropTarget`.
5. **Retirar los workflows viejos** de ese n8n: desactívalos y, una vez respaldados, archívalos o bórralos. Anota el ID del `Sidis_dataFAST_ErrorHandler`: otros workflows del cliente pueden tenerlo como *error workflow*.
6. **Desplegar** desde el proyecto, en la rama del ambiente: `python3 .modules/dataFAST/deploy/deploy.py --project . --dry-run`, revisar, y sin `--dry-run`. Crea los `dataFAST*`, aplica validadores e índices (`apply_validators.js`, sin `drop()`) y vuelve a sembrar los blueprints del proyecto con la `webhookUrl` nueva.
7. **Actualizar referencias.**
   - Workflows del cliente que tenían como *error workflow* el ErrorHandler viejo → el `dataFAST_ErrorHandler` nuevo.
   - Quien llame desde fuera (cron externos, interfaz, `curl`) a `sidis-dataFAST-entry`, `sidis-little` o `sidis-collection-management` → las rutas nuevas.
   - Documentos de `Datafastprocess` que no vienen del proyecto (no los vuelve a sembrar el despliegue) y siguen con la `webhookUrl` vieja → corrígelos, o añade su proceso al proyecto.
8. **Verificar** con un proceso pequeño (`--process <nombre>` despliega solo ese) y revisa sus logs y su métrica. Después reactiva los cron, que el despliegue deja desactivados a propósito, incluido `Schedule_Reconcile` del ErrorHandler.

Si algo falla antes del paso 6, la vuelta atrás es renombrar las colecciones al revés y reactivar los workflows viejos. Después del paso 6, restaurar desde el respaldo del paso 3.
