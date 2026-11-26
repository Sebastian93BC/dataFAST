# Plantillas del módulo de marketing (`MKT`)

`Version 1.0.0` | `Development` | `MongoDB` | `n8n` | Plan [`TEMPLATES-MARKETING`](../../plans/historyPlans/2026-11-23-templates-marketing_plan.md)

El módulo de marketing es igual en todos los proyectos: sus colecciones tienen esquemas normalizados y el proceso ya está definido. Sus procesos 1 y 2 tienen aquí su workflow listo para importar; el 3 usa el workflow de gestión de colecciones que ya tiene cada instancia; en cada proyecto solo se configuran la credencial, el ErrorHandler y, si hace falta, la URL base.

| Archivo | Proceso (`processName`) | Etapa | Plantilla padre | Piezas propias de marketing |
| :--- | :--- | :--- | :--- | :--- |
| `MKT_01_processwebhook.json` | `01_processwebhook` (Batch) | 1 | `workflows/templates/template_datafast_batch.json` | Lanzador (`MongoDB_AtomicServerSideLock`, operación `01_tag_webhook_process_id`), operaciones `MKT_01_02` a `MKT_01_07` en el worker, rutas propias |
| `MKT_02_updateEmailResult.json` | `02_updateEmailResult` (DailyExecution) | 2 | Generador de ejecutores (`collections/scripts/build_executor.js`) | 4 agregaciones `MongoDB_01` a `MongoDB_04` en lugar de los `NoOp` del generador |
| — (sin archivo propio) | `03_gestion` (CollectionManagement) | 3 | `workflows/templates/template_datafast_collection_management.json` | **Ninguna.** Cada instancia tiene un único workflow de gestión de colecciones (rutas estándar `datafast-collection-management`) que comparten todos los procesos de gestión; según el proceso que lo llama trabaja con unas colecciones u otras. Lo de marketing está en los datos: blueprint `03_gestion` y retención de cada colección (`Message` 90 d, `Webhook` 15 d, `Webhookmessage` 15 d) |

`marketing.spec.json` declara, por proceso, qué es propio de marketing. Todo lo demás viene del padre.

## Actualizar desde las plantillas padre

Cuando cambia una plantilla padre (o el generador de ejecutores), se rehacen las de marketing:

```bash
node collections/scripts/build_marketing_templates.js update          # rehace y escribe
node collections/scripts/build_marketing_templates.js update --check  # solo comprueba (exit 1 si alguna quedó atrás)
```

`update` toma el padre actual entero y le vuelve a poner las piezas de marketing: los nodos que no existen en el padre (las operaciones), los parámetros que el spec marca como propios (la consulta del lanzador), las rutas y los textos indicados. Conserva ids, posiciones y `webhookId` de la versión anterior. La prueba `tests/validacion_repo/test_templates_marketing.js` falla si alguna plantilla de marketing quedó detrás de su padre o se editó a mano su parte común.

**No edites a mano la parte común** de estos JSON: el siguiente `update` la reemplaza. Las operaciones de marketing sí se editan aquí (o en n8n, exportando después el workflow sobre este archivo).

## Configurar un proyecto

1. `proyectos/<proyecto>/credentials.json` con la credencial MongoDB de n8n (ver `proyectos/README.md`).
2. Opcional, `proyectos/<proyecto>/settings.json` (no versionado; ejemplo en `proyectos/_ejemplo/settings.example.json`):

   ```json
   { "n8nBaseUrl": "http://n8n-del-proyecto:5678", "errorWorkflowId": "ID_DEL_ERRORHANDLER_EN_ESA_INSTANCIA" }
   ```

   Sin `n8nBaseUrl`, cada despacho queda con la URL interna de ejemplo (`http://localhost:5678`, R-URL1). Sin `errorWorkflowId`, el ErrorHandler se asigna en n8n al importar.
3. Generar e importar:

   ```bash
   node collections/scripts/build_marketing_templates.js configure <proyecto>
   ```

   Escribe `proyectos/<proyecto>/workflows/marketing/*.json` e imprime el `webhookUrl` que debe tener cada blueprint en `Datafastprocess`.

## Nombres y rutas

Mismo patrón que el generador de ejecutores (`<moduleName>_<processName>`). Las rutas son propias para no chocar con las de las plantillas genéricas en la misma instancia.

| Workflow | Webhooks | `webhookUrl` del blueprint |
| :--- | :--- | :--- |
| `MKT_01_processwebhook` | controlador `MKT_01_processwebhook`, worker `MKT_01_processwebhook-worker` | `<base>/webhook/MKT_01_processwebhook` |
| `MKT_02_updateEmailResult` | `02_updateEmailResult` (lo llama el splitter) | `<base>/webhook/datafast-entry` |
| (workflow compartido de gestión de colecciones) | `datafast-collection-management`, `datafast-collection-management-worker` | `<base>/webhook/datafast-collection-management` |

Un proyecto que ya tenga instaladas las versiones anteriores (`MKT_01_processwebhook_Batch`, `MKT_operations_02_updateEmailResult_v1`) debe actualizar el `webhookUrl` del blueprint `01_processwebhook` al importar estas.

## Contrato de las operaciones de `MKT_01`

- El lanzador marca hasta `batchSize` grupos de documentos nuevos de `Webhook` con `processCustomId`, `batchIndex` y `batchStatus: "CLAIMED"`. `processCustomId` es el de la corrida del controlador y se repite en todos sus lotes; el lote lo distingue `batchIndex`.
- Cada worker procesa **solo su lote**: las seis operaciones filtran en su primer `$match` por `processCustomId` **y** `batchIndex`, leídos de `$('MongoDB_InsertWorkerRunningLog').item.json` (con la convención `// DEVELOPMENT` / `// PRODUCTION`).
- `MKT_01_02` lleva `batchIndex` a `Webhookmessage` (mezcla el documento original) y `MKT_01_05` lo copia a `Message` (`$group` y sus dos `$project`), para que `MKT_01_06` y `MKT_01_07` puedan filtrar por lote.
- El controlador cierra el proceso cuando terminan todos sus workers (R-BATCH2, ver `workflows/docs/template_datafast_batch_doc.md`).

## Índices que necesita cada colección

El usuario los crea en cada proyecto. Nombres con la convención del repo (`ix_` normal, `ux_` único).

| Colección | Nombre sugerido | Índice | Para qué |
| :--- | :--- | :--- | :--- |
| `Webhook` | `ix_processCustomId_batchIndex_batchStatus` | `{ processCustomId: 1, batchIndex: 1, batchStatus: 1 }` | Filtro por lote de `MKT_01_02`, `MongoDB_CountClaimedForBatch` y `MongoDB_ExecuteBatchBusinessPipeline` |
| `Webhook` | `ix_processCustomId_batchStatus` | `{ processCustomId: 1, batchStatus: 1 }` | Búsqueda de documentos nuevos del lanzador y de `MongoDB_CheckRemainingPending` |
| `Webhookmessage` | `ix_processCustomId_batchIndex` | `{ processCustomId: 1, batchIndex: 1 }` | Filtro por lote de `MKT_01_03`, `04` y `05` |
| `Webhookmessage` | `ux_messageId_email_event_timestamp` | único `{ messageId: 1, email: 1, event: 1, timestamp: 1 }` | Lo exige el `$merge` de `MKT_01_02` |
| `Message` | `ix_processCustomId_batchIndex` | `{ processCustomId: 1, batchIndex: 1 }` | Filtro por lote de `MKT_01_06` y `07` |
| `Message` | `ux_email_messageId` | único `{ email: 1, messageId: 1 }` | Lo exige el `$merge` de `MKT_01_05` |
| `Emailblacklist` | `ux_email` | único `{ email: 1 }` | Lo exige el `$merge` de `MKT_01_03` |
| `Emailblacklist` | `ix_updatedAtDate` | `{ updatedAtDate: 1 }` | Filtro por fecha de `MKT_02` (operaciones 03 y 04) |
| `Emailgraylist` | `ux_email` | único `{ email: 1 }` | Lo exige el `$merge` de `MKT_01_04` |
| `Emailgraylist` | `ix_timestamp` | `{ timestamp: 1 }` | Filtro por fecha de `MKT_02` (operaciones 01 y 02) |
| `People` | `ux_vat` | único `{ vat: 1 }` | Lo exigen los `$merge` de `MKT_01_06` y de `MKT_02` (01 y 03) |
| `Company` | `ux_vat` | único `{ vat: 1 }` | Lo exigen los `$merge` de `MKT_01_07` y de `MKT_02` (02 y 04) |

Los únicos que exige `$merge` probablemente ya existen (sin ellos las operaciones fallan); si están con otro nombre no hace falta duplicarlos.

## Primera prueba

Probado en **seniat** el 2026-11-23 (paso E9 del plan): funciona. De esa prueba salió que el proceso 3 no lleva workflow propio.
