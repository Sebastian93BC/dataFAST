# Plan de pruebas — template_datafast_collection_management v2

Las pruebas se lanzan desde el workflow `template_datafast_collection_management` en n8n y se verifican en la consola mongosh de Compass.

## 1. Cómo funciona

| Nodo | Función |
| :--- | :--- |
| `Trigger_ManualTest` → `Code_TestPayload` | Entrada de pruebas. `Code_TestPayload` arma el payload del test que elijas. |
| `Webhook_CollectionMgmtController` | Entrada de producción del controller (no se usa aquí). |
| `Webhook_CollectionMgmtWorker` | Worker. El controller lo llama por HTTP (`HTTP_DispatchWorkerAsync`), una vez por operación o sub-operación. Cada worker corre en una ejecución aparte. |

El controller **lanza los workers escalonados**: un bucle (`Loop_LaunchOperations`) despacha `launchBatchSize` operaciones por ciclo (default 1) y espera `launchDelaySeconds` (default 2 s) entre ciclos. Con los defaults, T06 (22 operaciones) tarda unos 44 s solo en lanzar.

Después de despachar, **sigue la corrida** (igual que `dataFAST`): cada 15 s lee los logs `delete_*` y
- hay operaciones `PENDING`/`QUEUED`/`RUNNING` → sigue esperando;
- todas `COMPLETED` → cierra el controller en `COMPLETED` y `Datafastprocessmetrics` en `SUCCESS`;
- ninguna activa y alguna `FAILED` → cierra en `FAILED`. Un fallo no detiene a las demás operaciones;
- un despacho HTTP fallido sella esa operación `FAILED`.

No hay timeout (como `dataFAST`): si un worker queda `RUNNING` sin que el ErrorHandler lo selle, el controller espera indefinidamente.

**La ejecución del editor termina cuando el controller termina**, así que no hay que consultar si acabó.

## 2. Preparación única

1. Importa el template, **guárdalo y actívalo** (los workers corren por la URL de producción).
2. Todos los nodos `MongoDB_*` con la credencial `MongoDB_example`.
3. `HTTP_DispatchWorkerAsync`: la URL debe terminar en `/webhook/datafast-collection-management-worker` de tu n8n.
4. Ajustes del workflow: *Error Workflow* = `dataFAST_ErrorHandler`.
5. Abre `MongoDB_ExecutePhysicalDelete` y comprueba: *Operation* = **Delete**, y *Delete Query (JSON Format)* con expresión (empieza con `{{ $('Code_PrepareWorkerRunning')...`). Si muestra `{}`, no ejecutes nada: borraría toda la colección.
6. Compass conectado a la base de desarrollo, consola `_MONGOSH` abierta.

## 3. Procedimientos

**A — Reset (Compass):** en `seed_test_data.js` deja `var MODE = "reset";`, copia todo el archivo, pégalo en `_MONGOSH` y pulsa Enter. Espera `[seed] OK`.

Estado tras el reset:

| Colección | total | old (se borra) | new | Política |
| :--- | :--- | :--- | :--- | :--- |
| `test_cm_date` | 200 | 100 | 100 | 30 days |
| `test_cm_parallel` | 200 | 100 (25 por partición 0..3) | 100 | 30 days, 4 particiones |
| `test_cm_hours` | 200 | 100 | 100 | 24 hours |
| `test_cm_weeks` | 200 | 100 | 100 | 2 weeks |
| `test_cm_months` | 200 | 100 | 100 | 1 months |
| `test_cm_badunit` | 200 | 100 | 100 | unit inválida (`fortnights`) |
| `test_cm_manual` | 200 | 100 (25 por partición 0..3) | 100 | 30 days, 4 particiones |
| `test_cm_big` | 20000 | 10000 (1250 por partición 0..7) | 10000 | 30 days, 8 particiones |
| `test_cm_empty` | 0 | 0 | 0 | 30 days |
| `test_cm_nopolicy` | 100 | 50 | 50 | sin política |
| `test_cm_disabled` | 100 | 50 | 50 | `managementStatus:false` |

**B — Lanzar un test (n8n):**
1. Envía un POST al webhook del controlador con `{ "processName": "test_cm_run", "triggeredBy": "test_<Txx>", ...<entrada del test> }` (la entrada de cada test está en la tabla de abajo; ejemplo en `workflows/docs/template_datafast_collection_management_doc.md` §2.1). Desde G3 la plantilla ya no trae el disparador manual `Trigger_ManualTest` ni `Code_TestPayload`.
2. Espera a que la ejecución termine (el ACK es inmediato).

## 4. Consultas (Compass)

En todas, `T` = `"test_"` + ID del test.

**Q1 — resumen del controller:**
```js
var T = "test_T02"; db.Datafastoperationlogs.find({ triggeredBy: T, operationName: "collection_management_controller" }, { _id: 0, status: 1, operationsExpected: 1, completedCount: 1, failedCount: 1, dispatchFailed: 1, deletedTotal: 1, durationSeconds: 1 }).toArray()
```

**Q2 — detalle por operación:**
```js
var T = "test_T02"; db.Datafastoperationlogs.find({ triggeredBy: T, operationName: /^delete_/ }, { _id: 0, operationName: 1, parallelizationValue: 1, status: 1, deletedCount: 1, source: 1, deleteMode: 1 }).sort({ operationName: 1, parallelizationValue: 1 }).toArray()
```

**Q3 — old/new que quedan** (cambia la colección):
```js
db.test_cm_date.aggregate([{ $group: { _id: "$bucket", n: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray()
```

**Q4 — historial de `test_cm_parallel`:**
```js
var d = db.Databasecollection.findOne({ name: "test_cm_parallel" }); ({ entradas: (d.deletionHistory || []).length, lastRunAt: d.retentionManagement.lastRunAt, detalle: (d.deletionHistory || []).map(h => ({ par: h.parallelizationValue, deleted: h.deletedCount })) })
```

**Q5 — métricas del proceso:**
```js
db.Datafastprocessmetrics.findOne({ processName: "test_cm_run" }, { _id: 0, currentStatus: 1, totalExecutionsCount: 1, totalSuccessCount: 1, totalFailedCount: 1, errorsHistory: 1 })
```

## 5. Casos de prueba (8)

Cada caso: **Reset** (A) → **Lanzar** (B con el `TEST` indicado) → **Verificar**. Todos con reset salvo que se indique.

| ID | Qué prueba | Qué envía `Code_TestPayload` | Verificar |
| :--- | :--- | :--- | :--- |
| **T01** | Filtro vacío se rechaza | manual sobre `test_cm_date` con `queryFilter: {}` | La ejecución termina en `Respond_ErrorInvalidPayload` (400) sin pasar por nodos MongoDB. Q1 y Q2 → `[]`. `test_cm_date` sigue con 200 docs. |
| **T02** | Política de Databasecollection | `["test_cm_date"]` | Q1: `COMPLETED`, `operationsExpected 1`, `completedCount 1`, `failedCount 0`, `deletedTotal 100`. Q2: `deletedCount 100`, `deleteMode DATE`, `source SIDISCOLLECTION`. Q3: solo `new: 100`. Q5: `currentStatus SUCCESS`. |
| **T03** | Filtro manual con fecha | manual sobre `test_cm_date`, corte hace 20 días | Q2: `source MANUAL`, `deleteMode MANUAL`, `deletedCount 100`. Q3: solo `new: 100`. |
| **T04** | Paralelización + historial | `["test_cm_parallel"]` | Q1: `operationsExpected 4`, `completedCount 4`, `deletedTotal 100`. Q2: 4 logs (partición 0..3), `DATE_PARALLEL`, 25 cada uno; en *Executions*, 4 ejecuciones del worker. Q3 en `test_cm_parallel`: solo `new: 100`. Q4: `entradas 4`, 25 cada una. |
| **T05** | Unidades hours / weeks / months y unidad inválida (→ days) | `["test_cm_hours","test_cm_weeks","test_cm_months","test_cm_badunit"]` | Q1: `operationsExpected 4`, `deletedTotal 400`. Q2: 4 logs con `deletedCount 100`. Q3 en cada colección: solo `new: 100`. |
| **T06** | Modo ALL (volumen y lanzamiento escalonado) | sin `collectionNames` ni `manualOperations` | ⚠️ Procesa también cualquier colección real con gestión activa (solo en desarrollo). Q1: `operationsExpected 22`, `completedCount 22`, `dispatchFailed 0`. En *Executions*, los workers arrancan de uno en uno, separados ~2 s. Q2: sin `test_cm_nopolicy` ni `test_cm_disabled` (ambas siguen con 100 docs); los 8 logs de `test_cm_big` con 1250 cada uno; `test_cm_empty` con 0. |
| **T07** | Falla el despacho del worker | `["test_cm_date"]` | Antes: en `HTTP_DispatchWorkerAsync` añade `-xx` al final de la URL (da error 404, no timeout), guarda y **comprueba que el nodo muestra la URL con `-xx`** (si reimportas el template, se pierde el cambio). Tras ejecutar, la salida de `HTTP_DispatchWorkerAsync` debe mostrar un `error` 404; si muestra `status: RUNNING`, la URL no se aplicó. Q2: `delete_test_cm_date` `FAILED`. Q1: `FAILED`, `dispatchFailed 1`. Q5: `currentStatus FAILED`, `errorsHistory` con 1 entrada. `test_cm_date` sigue con 200 docs. **Restaura la URL.** |
| **T08** | Falla dentro del worker | `["test_cm_date"]` | Antes: en `MongoDB_ExecutePhysicalDelete` pon *Delete Query* = `{` y guarda. En *Executions*: worker en error y una ejecución del `dataFAST_ErrorHandler`. Q2: `FAILED`; Q1: `FAILED`. Si queda `RUNNING`, el ErrorHandler no lo selló y el controller espera indefinidamente: detén la ejecución a mano y anótalo como defecto. **Restaura el *Delete Query*** (`={{ $('Code_PrepareWorkerRunning').first().json.queryFilterJson }}`). |

**Limpieza (al terminar):** en `seed_test_data.js` pon `var MODE = "cleanup";` y pega todo en `_MONGOSH` (debe imprimir `[cleanup] OK`). Luego `db.Datafastprocessmetrics.deleteOne({ processName: "test_cm_run" })`.

## 6. Registro de resultados

**Estado: pruebas cerradas en OK (T01–T08), 12-10-2026.** T01–T04 se ejecutaron primero con una versión anterior del workflow, sin seguimiento ni métricas.

| ID | Fecha | `processCustomId` | Resultado (OK/KO) | Observaciones / defecto |
| :--- | :--- | :--- | :--- | :--- |
| T01 | 12-10-2026 | 0ae8efb1-6bdd-4f6c-b914-0bf1f83f35cf | ok | |
| T02 | 12-10-2026 | 75b90dc5-0c7b-4835-8bbd-1cf1b101f7d4 | ok | |
| T03 | 12-10-2026 | cb058e90-0b60-4a59-a250-c2da2187a3c5 | ok | |
| T04 | 12-10-2026 | 994852de-eb3a-45b2-b565-12c71b2662be | ok | |
| T05 | 12-10-2026 | 269929a5-eaa4-4fbf-b49a-4ced37466142 | ok | |
| T06 | 12-10-2026 | | ok | Primer intento KO (IF numérico sin `operation` y timeouts del HTTP contados como fallo); corregido y repetido. |
| T07 | 12-10-2026 | | ok | Cerrado por el usuario. |
| T08 | 12-10-2026 | | ok | Cerrado por el usuario. Ver limitación conocida abajo. |

## 7. Criterio de salida y limitaciones conocidas

T01–T08 en OK. Limitaciones que se aceptan al cerrar:
- **ACK lento del worker:** en T06, con el timeout original de 10 s, todos los workers tardaron más en responder el ACK aunque arrancaron. Se subió el timeout del HTTP a 60 s y los timeouts ya no se cuentan como despacho fallido. Queda sin explicar por qué el ACK tarda.
- **Fallo del worker (T08):** el controller depende de que `dataFAST_ErrorHandler` selle el log `FAILED` del worker. Si el handler no se dispara (por ejemplo, el *Error Workflow* se pierde al reimportar el template), el bucle `Wait_PollingDelay` espera indefinidamente, igual que `dataFAST`. No hay timeout.
