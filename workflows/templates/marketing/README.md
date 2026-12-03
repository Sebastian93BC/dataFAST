# Plantillas del módulo de marketing (`MKT`)

`Version 1.0.0` | `Development` | `MongoDB` | `n8n` | Plan `TEMPLATES-MARKETING` (plan en `plans/`)

El módulo de marketing es igual en todos los proyectos: sus colecciones tienen esquemas normalizados y el proceso ya está definido. Sus procesos 1 y 2 tienen aquí su workflow listo para importar; el 3 usa el workflow de gestión de colecciones que ya tiene cada instancia; en cada proyecto solo se configuran la credencial, el ErrorHandler y, si hace falta, la URL base.

| Archivo | Proceso (`processName`) | Etapa | Plantilla padre | Piezas propias de marketing |
| :--- | :--- | :--- | :--- | :--- |
| `MKT_01_processwebhook.json` | `01_processwebhook` (Batch) | 1 | `workflows/templates/template_datafast_batch.json` | Lanzador (`MongoDB_AtomicServerSideLock`, operación `01_tag_webhook_process_id`), operaciones `MKT_01_02` a `MKT_01_07` en el worker, rutas propias |
| `MKT_02_updateEmailResult.json` | `02_updateEmailResult` (DailyExecution) | 2 | Generador de ejecutores (`deploy/build/build_executor.js`) | 4 agregaciones `MongoDB_01` a `MongoDB_04` en lugar de los `NoOp` del generador |
| — (sin archivo propio) | `03_gestion` (CollectionManagement) | 3 | `workflows/core/dataFAST_collection_management.json` | **Ninguna.** Cada base operativa tiene su workflow de gestión de colecciones (`dataFAST_collection_management_<base>`, rutas `datafast-collection-management-<base>`), que comparten todos los procesos de gestión de esa base; según el proceso que lo llama trabaja con unas colecciones u otras. Lo de marketing está en los datos: blueprint `03_gestion` y retención de cada colección (`Message` 90 d, `Webhook` 15 d, `Webhookmessage` 15 d) |

`marketing.spec.json` declara, por proceso, qué es propio de marketing. Todo lo demás viene del padre.

## Actualizar desde las plantillas padre

Cuando cambia una plantilla padre (o el generador de ejecutores), se rehacen las de marketing:

```bash
node deploy/build/build_marketing_templates.js update          # rehace y escribe
node deploy/build/build_marketing_templates.js update --check  # solo comprueba (exit 1 si alguna quedó atrás)
```

`update` toma el padre actual entero y le vuelve a poner las piezas de marketing: los nodos que no existen en el padre (las operaciones), los parámetros que el spec marca como propios (la consulta del lanzador), las rutas y los textos indicados. Conserva ids, posiciones y `webhookId` de la versión anterior. La prueba `tests/offline/test_templates_marketing.js` falla si alguna plantilla de marketing quedó detrás de su padre o se editó a mano su parte común.

**No edites a mano la parte común** de estos JSON: el siguiente `update` la reemplaza. Las operaciones de marketing sí se editan aquí (o en n8n, exportando después el workflow sobre este archivo).

## Usar en un proyecto

1. Copia el JSON de la plantilla a `<proyecto>/dataFAST/workflows/` (los workflows del proyecto entero).
2. Declara su base operativa en `<proyecto>/dataFAST/workflows.yaml`, una línea `<archivo sin .json>: <base>` (por ejemplo `MKT_01_processwebhook: marketing`): tiene nodos de colecciones que no son de control, y sin esa línea el despliegue se detiene (plan `N8N-MULTIPROYECTO`).
3. Despliega con el despliegue general, `deploy/deploy.py --general` (ver [`deploy/README.md`](../../../deploy/README.md)): sustituye en la copia los marcadores `CONFIGURAR_*` por la credencial MongoDB de cada nodo (la de control en los de `Datafast*`, la de su base en los demás), el `errorWorkflow` por el ID real del `dataFAST_ErrorHandler` y la URL interna de ejemplo por `N8N_BASE_URL`. Las variables están en [`docs/guides/environment-configuration.md`](../../../docs/guides/environment-configuration.md).
4. El `webhookUrl` de cada blueprint en `Datafastprocess` es `<N8N_BASE_URL>/webhook/<ruta>` (tabla siguiente).

Ya no se usan `credentials.json` ni `settings.json` (2026-11-26): toda la configuración del ambiente sale de las variables normalizadas.

## Nombres y rutas

Mismo patrón que el generador de ejecutores (`<moduleName>_<processName>`). Las rutas son propias para no chocar con las de las plantillas genéricas en la misma instancia.

| Workflow | Webhooks | `webhookUrl` del blueprint |
| :--- | :--- | :--- |
| `MKT_01_processwebhook` | controlador `MKT_01_processwebhook`, worker `MKT_01_processwebhook-worker` | `<base>/webhook/MKT_01_processwebhook` |
| `MKT_02_updateEmailResult` | `02_updateEmailResult` (lo llama el splitter) | `<base>/webhook/datafast-entry` |
| (gestión de colecciones de la base `<db>`) | `datafast-collection-management-<db>`, `datafast-collection-management-<db>-worker` | `<base>/webhook/datafast-collection-management-<db>` |

Un proyecto que ya tenga instaladas las versiones anteriores (`MKT_01_processwebhook_Batch`, `MKT_operations_02_updateEmailResult_v1`) debe actualizar el `webhookUrl` del blueprint `01_processwebhook` al importar estas.

## Contrato de las operaciones de `MKT_01`

- El lanzador marca hasta `batchSize` grupos de documentos nuevos de `Webhook` con `processCustomId`, `batchIndex` y `batchStatus: "CLAIMED"`. `processCustomId` es el de la corrida del controlador y se repite en todos sus lotes; el lote lo distingue `batchIndex`.
- Cada worker procesa **solo su lote**: las seis operaciones filtran en su primer `$match` por `processCustomId` **y** `batchIndex`, leídos de `$('MongoDB_InsertWorkerRunningLog').item.json` (con la convención `// DEVELOPMENT` / `// PRODUCTION`).
- `MKT_01_02` lleva `batchIndex` a `Webhookmessage` (mezcla el documento original) y `MKT_01_05` lo copia a `Message` (`$group` y sus dos `$project`), para que `MKT_01_06` y `MKT_01_07` puedan filtrar por lote.
- El controlador cierra el proceso cuando terminan todos sus workers (R-BATCH2, ver `docs/workflows/template_datafast_batch_doc.md`).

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

Las operaciones que actualizan `People` y `Company` (`MKT_01_06`, `MKT_01_07` y `MKT_02` 01 a 04) escriben con la forma T47 del estándar de trazabilidad: `whenMatched` es un pipeline `$set` que nombra solo sus campos (`campaignStatus`, `emailResult`) y los de la modificación (`updatedAt`, `updatedAtDate`, `updatedBy`, `lastUserId`, `lastUserName`, su `blame_*`) con `"$$new.<campo>"`; los de creación no se tocan. Con `whenNotMatched: "discard"` no crean documentos. `emailResult` se reemplaza entero, como antes.

## Primera prueba

Probado en un proyecto de cliente el 2026-11-23 (paso E9 del plan): funciona. De esa prueba salió que el proceso 3 no lleva workflow propio.
