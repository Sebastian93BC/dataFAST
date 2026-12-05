# [dataFAST_collection_management] Gestión de Colecciones Paralelizable

`Version 2.3.0` | `Development` | `MongoDB` | `n8n`

---

## 1. CONTROL DE CAMBIOS

| Versión | Fecha | Autor | Descripción | Tasks |
| :--- | :--- | :--- | :--- | :--- |
| `2.3.0` | 2026-12-04 | Claude Code | **La base de cada copia en sus logs y métricas** (plan `AJUSTES-PILOTO`, P10). `Code_ValidateAndInit` lleva `const DATABASE = null;`. El despliegue general la cambia en cada copia por su base lógica (`patch.collection_management_for`), y se detiene si la línea falta. `database` va en el log del controller (`Code_PrepareControllerLog`), en los `delete_*` (`Code_BuildOperations`) y en `Datafastprocessmetrics` (`MongoDB_InitMetrics`). **El `processName` por defecto pasa a ser `collection_management_<base>`**: antes las copias compartían `collection_management`, y como las métricas van una por `processName`, el estado y los contadores de una pisaban los de la otra. Un `processName` en el payload (un blueprint `CollectionManagement`) sigue mandando. El documento de métricas `collection_management` de antes queda sin uso y no se borra. Verificado en un n8n 1.89.0 desechable: la copia `demo` dejó `database: demo` y `processName: collection_management_demo` en sus dos logs y su métrica. | `AJUSTES-PILOTO` |
| `2.2.1` | 2026-12-04 | Claude Code | Solo documentación: **contrato de `Databasecollection`** (§2, plan `AJUSTES-PILOTO`, P9): qué documentos y campos lee, cuáles exige, sus valores por defecto y su riesgo (sin `days`, 731 días; sin `field`, `file_date`; `retentionPolicy.unit` se ignora), qué escribe (`retentionManagement.lastRunAt`, `deletionHistory`) y un ejemplo mínimo. El JSON no cambia. | `AJUSTES-PILOTO` |
| `2.2.0` | 2026-12-02 | Claude Code | **Una copia por base operativa** (plan `N8N-MULTIPROYECTO`). El despliegue general la instancia por cada `database` de los módulos: `dataFAST_collection_management_<base>`, rutas `datafast-collection-management-<base>` y `…-<base>-worker` (el controller llama a su worker por esa ruta). `MongoDB_FetchDatabasecollection`, `MongoDB_ExecutePhysicalDelete` y `MongoDB_AppendDeletionHistory` van con la credencial de esa base; los de `Datafast*`, con la de control. El JSON versionado no cambia de nombre ni de rutas. Nuevo `MongoDB_ReadProjectCode` (de `Datafastprocess`, el de este proceso si lo tiene; `alwaysOutputData`) antes del log del controller: `Code_PrepareControllerLog`, `Code_BuildOperations` (logs `delete_*`) y `MongoDB_InitMetrics` escriben `projectCode`. Verificado en un n8n 1.89.0 desechable con dos bases. | `N8N-MULTIPROYECTO` |
| `2.1.12` | 2026-12-02 | Claude Code | Nodos `Respond_*` en `respondToWebhook` **1.1** (antes 1.2): n8n 1.89.0 no trae la 1.2 y su editor los pintaba con "?" e "Install this node to use it", aunque en ejecución respondían. Mismo comportamiento (D25 en `docs/knowledge/design-decisions.md`). | `RESPOND-1.1` |
| `2.1.11` | 2026-11-26 | Claude Code | Lienzo reordenado con `deploy/build/layout_workflows.js` (columnas por distancia al disparador, ramas debajo, sin solapes; solo cambian posiciones). Se separan `MongoDB_InitMetrics`, `MongoDB_FetchDatafastprocess` y `MongoDB_FetchDatabasecollection`, que estaban montados. | `ENTORNOS-PRUEBAS` |
| `2.1.10` | 2026-11-26 | Claude Code | Pasa de `workflows/templates/template_datafast_collection_management.json` a **`workflows/core/dataFAST_collection_management.json`**: se despliega tal cual, una vez por instancia (lo configura `Databasecollection`), no se adapta por proceso. El JSON lleva ya su nombre de n8n. | `INTEGRACION-DFA` |
| `2.1.9` | 2026-11-26 | Claude Code | Credencial MongoDB de ejemplo (`MongoDB_example`, como el resto) en lugar de la de un cliente; el despliegue pone la del ambiente (`N8N_MONGO_CRED_NAME`). | `INTEGRACION-DFA` |
| `2.1.8` | 2026-11-25 | Claude Code | R-URL1 (plan `INTEGRACION-DFA`, D0): `HTTP_DispatchWorkerAsync` lleva la URL **interna** de ejemplo escrita literal (`http://localhost:5678`) en lugar de derivarla de `$execution.resumeUrl`, que da la URL pública y no siempre es alcanzable desde el propio n8n (caso SUICHE7B, k8s). El despliegue (`deploy/deploy.py`) la reemplaza en la copia con el `N8N_BASE_URL` del ambiente; el JSON versionado no cambia por ambiente. Mismo arreglo que la copia de SUICHE7B, que queda reconciliada. No cambia el número de nodos. Pendiente de subir a n8n. | `INTEGRACION-DFA` |
| `2.1.7` | 2026-11-22 | Claude Code | G5 (URL base de la instancia): `HTTP_DispatchWorkerAsync` llama a `<base>/webhook/datafast-collection-management-worker`. Los workflows que se deriven de esta plantilla ya no necesitan editar el host. La URL base se obtiene de la propia instancia con `$execution.resumeUrl.split("/webhook-waiting/")[0]` (n8n la construye con su `WEBHOOK_URL`; verificado en `app.sidis.ai`: `https://app.sidis.ai/sidis/workflow/webhook-waiting/<id>`), así que ya no va escrita a mano. Es portabilidad, no cambia el número de nodos. |
| `2.1.6` | 2026-11-21 | Claude Code | G3 (limpieza): se eliminan `Trigger_ManualTest` y `Code_TestPayload` (41 a 39 nodos) y la nota de pruebas manuales; los tests se lanzan con `curl` (§2.1). | `ROBUSTEZ-PENDIENTES` |
| `2.1.5` | 2026-11-21 | Claude Code | R-NET1 (B1): `HTTP_DispatchWorkerAsync` con `retryOnFail` (3 intentos, espera de 5 s). Es seguro: el borrado por filtro es idempotente (un segundo worker borra 0 documentos) y `MongoDB_MarkRunning`/`MarkCompleted` actualizan por clave. Se mantiene `onError: continueRegularOutput` y el sellado de despachos fallidos (`MongoDB_MarkDispatchFailed`). | `ROBUSTEZ-PENDIENTES` |
| `2.1.4` | 2026-11-20 | Claude Code | N11: la nota (`Sticky Note`) del lienzo ya no contiene una URL interna del clúster de un cliente; indica solo el path del webhook. | `ROBUSTEZ-PENDIENTES` |
| `2.1.3` | 2026-11-20 | Claude Code | R-TRZ1 (A7): los logs que escribe el workflow llevan `updatedAtDate` y `updatedBy` (y `createdAtDate` en los inserts), con las fechas como BSON date. Aplica a `MongoDB_InsertControllerLog`, `MongoDB_InsertPendingLogs`, `MongoDB_FinishControllerLog`, `MongoDB_MarkRunning`, `MongoDB_MarkCompleted` y `MongoDB_MarkDispatchFailed`. | `ROBUSTEZ-PENDIENTES` |
| `2.1.2` | 2026-11-13 | Claude Code | `settings` declara `errorWorkflow` (`AbgAI4dfkto9XyCU`), `saveExecutionProgress` y `executionOrder`, igual que el workflow de la instancia. Antes el JSON del repo no tenía `settings` y había que asignar el ErrorHandler a mano. | `VALIDACION-SIMULACION` |
| `2.1.1` | 2026-11-13 | Claude Code | Métricas de duración (plan `METRICAS-DURACION`): `MongoDB_UpdateMetricsClose` solo suma a `totalDurationSecondsSum` en `COMPLETED` (antes también en `FAILED`), registra `lastExecutionDurationSeconds` en ambos casos y recalcula `averageDurationSeconds` en `COMPLETED`. `MongoDB_InitMetrics` conserva los dos campos nuevos (`null` sin histórico). | `METRICAS-DURACION` |
| `2.1.0` | 2026-10-23 | Antigravity | Barrera de seguridad contra borrado masivo accidental (`{$exists: true, $ne: null}` en `dateField`), lectura de retención desde `Databasecollection.retentionManagement` (`field` y `days`, con defaults `file_date` y `731` días) y lectura de paralelismo desde `Datafastprocess.operations[].parallelBatchCount` (campo `parallelizationValue`). | `[COLL-MGMT-FIX]` |
| `2.0.0` | 2026-10-12 | Claude Code | Reescritura con seguimiento de la corrida y métricas: controller + worker en un solo workflow, paralelización entre colecciones y dentro de una colección (por campo del documento), política `retentionPolicy` en `Databasecollection` y filtros manuales. | `[COLL-MGMT-PARALLEL]` |
| `1.0.0` | 2026-08-21 | Antigravity | Versión lineal de un solo `deleteMany` con filtro recibido en el payload. | `[Tarea B]` |

---

## 2. DESCRIPCIÓN FUNCIONAL

Controlador propio (no pasa por `dataFAST`/splitter: no hay dependencias entre operaciones). Dos webhooks en el mismo workflow. Las rutas de abajo son las del JSON versionado; el despliegue general instancia **una copia por base operativa** (`N8N-MULTIPROYECTO`): `dataFAST_collection_management_<base>`, con `datafast-collection-management-<base>` y `datafast-collection-management-<base>-worker`. Cada copia purga solo las colecciones del `Databasecollection` de su base, y escribe esa base (`database`) en sus logs y su métrica. Sin `processName` en el payload, usa `collection_management_<base>`: un documento de métricas por base.

* **Controller** `POST /datafast-collection-management`: valida, responde ACK inmediato (`processCustomId`, `n8nExecutionId`), inicializa `Datafastprocessmetrics`, consulta el blueprint en `Datafastprocess` (`processName`) para paralelización (`parallelBatchCount`), consulta las colecciones activas en `Databasecollection` (`retentionManagement.days`, `retentionManagement.field`), resuelve las operaciones, inserta un log `PENDING` por operación/sub-operación y lanza los workers **escalonados** con un bucle (`Code_PrepareLaunch` → `Loop_LaunchOperations` → `HTTP_DispatchWorkerAsync` → `Wait_LaunchDelay`): `launchBatchSize` operaciones por ciclo (default 1, máx. 50) y `launchDelaySeconds` segundos de espera entre ciclos (default 2, máx. 60). Ambos son opcionales en el payload. Los workers ya lanzados siguen corriendo en paralelo; solo el *arranque* se espacia. **Después sigue la corrida** (patrón de `dataFAST`): sondea cada 15 s los logs `delete_*` (`Wait_PollingDelay` → `MongoDB_FetchOpLogs` → `Code_EvaluateRun`). Mientras haya operaciones `PENDING`/`QUEUED`/`RUNNING` espera; sin operaciones activas cierra `COMPLETED` si todas terminaron bien o `FAILED` si alguna falló (un fallo no detiene a las demás). Un despacho HTTP fallido (error de red o código 4xx/5xx) sella esa operación `FAILED`; un **timeout** del ACK no cuenta como fallo (el worker pudo arrancar) y su estado lo decide el seguimiento de logs. Sin timeout, igual que `dataFAST`.
* **Worker** `POST /datafast-collection-management-worker`: ACK con `$execution.id`, marca `RUNNING`, valida barrera de seguridad (aborta si falta validación `{$exists: true}` en el campo de corte), ejecuta **un único nodo MongoDB con operación `Delete` (`operation: "delete"`, equivale a `deleteMany`)** con colección y filtro dinámicos, marca `COMPLETED` (`deletedCount`) y agrega una entrada a `deletionHistory` en `Databasecollection`.

### Pruebas manuales

Los tests se lanzan con un POST al webhook del controlador (ver §2.1 «Cómo probar» y `tests/collection_management/PLAN_DE_PRUEBAS.md`).

### Payload del controller

```json
{
  "collectionNames": ["RawData_A"],
  "manualOperations": [
    { "targetCollection": "Tmp_X", "queryFilter": { "file_date": { "$exists": true, "$ne": null }, "$expr": { "$lte": ["$file_date", { "$dateFromString": { "dateString": "2026-01-01T00:00:00Z" } }] } },
      "parallelizationField": "parallelizationValue", "parallelCount": 4 }
  ],
  "launchBatchSize": 1,
  "launchDelaySeconds": 2,
  "operationSpecificDate": "2026-10-12",
  "triggeredBy": "manual"
}
```

* Sin `collectionNames` ni `manualOperations`: procesa todas las colecciones con `retentionManagement.managementStatus: true`.
* Solo `manualOperations`: no consulta `Databasecollection`.
* Si una colección aparece en ambos, el filtro manual tiene precedencia.
* Un `queryFilter` vacío se rechaza (400 en el controller; el worker aborta) para evitar borrar toda la colección.

### Contrato de `Databasecollection`

`Databasecollection` es de la plantilla: es su catálogo por base, y la plantilla decide quién lo puebla. dataFAST no tiene su esquema (`collections/schemas/` no lo trae) y solo usa lo de esta sección (plan `AJUSTES-PILOTO`, P9). Todo está verificado en el código de `Code_ValidateAndInit`, `Code_BuildOperations` y `MongoDB_AppendDeletionHistory`.

**Dónde.** Cada copia (`dataFAST_collection_management_<base>`) lee y escribe el `Databasecollection` **de su base operativa**, con la credencial de esa base. No usa el de la base de control.

**Qué documentos lee** (`MongoDB_FetchDatabasecollection`):
- **Sin `collectionNames` en el payload** (la corrida programada): solo los que tienen `retentionManagement.managementStatus: true`. Tiene que ser el booleano `true`; el texto `"true"` no vale.
- **Con `collectionNames`**: los de esos `name`, con cualquier `managementStatus`. Se salta uno solo si tiene `managementStatus: false` y además no tiene `retentionPolicy`.
- **Siempre se descartan:** un documento sin `name`, y uno cuya operación en `Datafastprocess` tiene `isActive: false`. La operación se busca por el `processName` del payload, y la coincidencia es por `collectionName`, por el sufijo `_<name>` o por inclusión.

**Campos que lee:**

| Campo | Obligatorio | Si falta | Riesgo |
| :--- | :--- | :--- | :--- |
| `name` | **sí** | el documento se ignora | Es el nombre exacto de la colección en esa base: de ella se borra |
| `retentionManagement.managementStatus` | **sí** para la corrida programada | el documento no entra | — |
| `retentionManagement.days` | **en la práctica sí** | `retentionPolicy.value` y, si tampoco está, **731 días** (también si vale `<= 0` o no es un número) | Sin `days`, la colección conserva solo dos años: se borra todo lo anterior |
| `retentionManagement.field` | **en la práctica sí** | `dateField` en la raíz y, si tampoco está, **`file_date`** | Si la colección no tiene ese campo no se borra nada, porque el filtro exige `{ $exists: true, $ne: null }` y la purga falla en silencio. El campo tiene que ser BSON `date` |
| `retentionPolicy.value` | no | — | Respaldo antiguo de `days`. Su `unit` **se ignora**: el valor se toma siempre como días |
| `retentionManagement.parallelCount` o `.parallelBatchCount` (o `parallelCount` en la raíz) | no | 1, una sola operación | Manda el `parallelBatchCount` de la operación en `Datafastprocess`, si lo hay |
| `retentionManagement.parallelizationField` (o `parallelizationField` en la raíz) | no | `parallelizationValue` | Con `parallelCount > 1`, cada parte borra solo los documentos con ese campo igual a `0..N-1`; los que no lo tienen no se borran |

**El corte.** Hoy menos `days`, en UTC y truncado al día. Se borran los documentos con `<field> <=` ese día a las 00:00 UTC.

**Campos que escribe**, solo en el documento con ese `name`, cuando un worker termina bien:
- `retentionManagement.lastRunAt`: `$$NOW`, BSON `date`.
- `deletionHistory`: añade una entrada y guarda las últimas 100. Cada entrada lleva `processCustomId`, `operationName`, `parallelizationValue`, `deletedCount`, `cutoffDate`, `queryFilterJson`, `workflowName`, `executionId`, `durationSeconds` y `timestamp`.

Usa `$merge` por `_id` con `whenNotMatched: discard`: un filtro manual sobre una colección sin documento en `Databasecollection` borra y no deja historial.

**Campos que no lee:** los metadatos que pone quien puebla el catálogo (`active`, `count`, `numberOfIndexes`, `totalSize`, `avgObjSize`, `storageSize`, `totalIndexSize`, `history[]`, `createdAt`…). En particular, **`active` no decide nada**: decide `managementStatus`.

**Ejemplo mínimo** (el del piloto, 2026-12-03: diez años sobre `file_date`):

```json
{
  "name": "transactions",
  "retentionManagement": { "managementStatus": true, "days": 3650, "field": "file_date" }
}
```

### Paralelización (`Datafastprocess`)

Cuando el Controller se invoca con `processName` (ej. `03_gestion_MKT`), consulta `Datafastprocess`:
- Mapea cada colección con la operación correspondiente en `operations[]` (por `collectionName`, sufijo de nombre `_message`, o coincidencia de texto).
- Si la operación tiene `parallelBatchCount > 1`, genera N sub-operaciones (`parallelizationValue: 0..N-1`).
- Campo de partición en la colección: `parallelizationField` de la operación, o `parallelizationValue` por defecto.

### Filtros seguros de borrado

Para prevenir el borrado accidental de colecciones completas cuando un campo de fecha o de partición no existe en los documentos (MongoDB evalúa `null <= cutoff` como `true`), **todas las consultas deben validar la existencia y no nulidad del campo de fecha y la existencia del campo de partición**:

* `DATE`: `{ <dateField>: { $exists: true, $ne: null }, $expr: { $lte: ["$<dateField>", { $toDate: "<YYYY-MM-DD>" }] } }`
* `DATE_PARALLEL`: `{ <dateField>: { $exists: true, $ne: null }, $expr: { $lte: ["$<dateField>", { $toDate: "<YYYY-MM-DD>" }] }, <parallelizationField>: { $exists: true, $eq: i } }`
* `MANUAL`: filtro libre enviado en el payload (se recomienda incluir siempre `$exists: true`).

El nodo Worker (`Code_PrepareWorkerRunning`) implementa barreras de seguridad que abortan la ejecución si el filtro no incluye `{$exists: true}` en el campo de fecha o en el campo de partición.

### Trazabilidad

Clave única de `Datafastoperationlogs`: `processCustomId + operationName (delete_<colección>) + parallelizationValue`. El controller tiene su propio log (`collection_management_controller`, `parallelizationValue: null`) que cierra con `operationsLaunched`/`dispatchFailed`. Al cerrar, el log del controller guarda `operationsExpected`, `completedCount`, `failedCount`, `dispatchFailed` y `deletedTotal`, y `Datafastprocessmetrics` (un documento por `processName`) pasa a `SUCCESS` o `FAILED` con sus contadores, métricas de duración y `errorsHistory`. `totalDurationSecondsSum` solo acumula corridas `COMPLETED`; `lastExecutionDurationSeconds` guarda la duración de la última corrida (éxito o fallo) y `averageDurationSeconds` = `totalDurationSecondsSum / totalSuccessCount`. El worker guarda `n8nExecutionId` para que `dataFAST_ErrorHandler` lo selle como `FAILED`; asignarlo como *Error Workflow*.

---

### 2.1 Cómo probar (G3)

El disparador manual y su selector de tests (`Trigger_ManualTest`, `Code_TestPayload`) se eliminaron del plantilla: cada test es un POST al webhook del controlador con el cuerpo `{ "processName": "test_cm_run", "triggeredBy": "test_<Txx>", ...payload }`. Los payloads de T01 a T08 están en `tests/collection_management/PLAN_DE_PRUEBAS.md` (columna «Entrada»). Ejemplo (T02):

```bash
curl -X POST https://app.sidis.ai/sidis/workflow/webhook/datafast-collection-management -H 'Content-Type: application/json' \
  -d '{"processName":"test_cm_run","triggeredBy":"test_T02","collectionNames":["test_cm_date"]}'
```

T03 usa `manualOperations` con un `queryFilter` por fecha (corte hace 20 días); T01 con `queryFilter: {}` debe responder 400.


## 3. PENDIENTES DE VERIFICACIÓN EN n8n REAL
* Que `$expr` + `$dateFromString` funcione en la operación `Delete` del nodo MongoDB (el nodo hace `JSON.parse` del filtro: no se usa `{"$date": ...}`). Las fechas del filtro de retención se resuelven en el servidor.
* Que la operación `Delete` y los `aggregate` con `$merge` se comporten como en `template_datafast_batch` (`alwaysOutputData`).
* Sin schema/validador de `Databasecollection` en `collections/schemas/`: es de la plantilla. Lo que usa este workflow está en «Contrato de `Databasecollection`» (§2).
