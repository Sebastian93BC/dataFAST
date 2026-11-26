# Plan de pruebas — validación manual del repo (núcleo `dataFAST`)

Plan `REVIEW-EVAL-VALIDATION` · base: [reporte de revisión](../../plans/reports/2026-10-12-workflow-review_report.md) y [decisiones de diseño](../../docs/knowledge/design-decisions.md).

**Quién hace qué:** el agente escribe las pruebas; **tú las ejecutas** y rellenas [RESULTADOS.md](RESULTADOS.md). El agente nunca ejecuta nada contra la base de datos ni contra n8n.

**Cómo leer un resultado.** Cada caso describe el comportamiento **correcto**. Si lo observas → `PASA`. Si observas otra cosa → `FALLA`, y eso **confirma el defecto** del reporte indicado en la columna "Cierra". Un `FALLA` no es mala noticia: es la evidencia que faltaba para clasificar el hallazgo.

**Solo ambiente de desarrollo.** Los bloques B y D escriben datos de prueba (`isTestData`, `triggeredBy` con prefijo `test_val`) que se limpian al final.

## 0. Convenciones y preparación

| Variable | Valor | Uso |
| :--- | :--- | :--- |
| `N8N` | `https://app.sidis.ai/sidis/workflow/webhook` (host fijo que usa el repo; ajústalo si tu instancia de pruebas es otra) | base de los `curl` |
| `processName` de prueba | `webhook-process` | el splitter llama a `$N8N/<processName>`; el ejecutor demo escucha en `webhook-process` |

Precondiciones del bloque F:
1. Importados y **activos** en n8n: `dataFAST`, `dataFAST_splitter`, `dataFAST_operations`, `dataFAST_ErrorHandler`, con la credencial `MongoDB_example` en todos los nodos Mongo.
2. En *Settings → Error workflow* del splitter y de operations: `dataFAST_ErrorHandler` (el de `dataFAST` se revisa en C01).
3. Compass conectado a la **base de desarrollo**, consola `_MONGOSH` abierta.
4. Anota la versión de n8n (menú *Help → About n8n*).

Consultas comunes (pégalas en `_MONGOSH`; cambia `T` por el `triggeredBy` del caso):

**Q1 — logs de la corrida:**
```js
var T = "test_val_F01"; db.Datafastoperationlogs.find({ triggeredBy: T }, { _id: 0, operationName: 1, parallelizationValue: 1, isSubOperation: 1, status: 1, durationSeconds: 1, retryCount: 1, n8nExecutionId: 1, n8nParentExecutionId: 1, errorMessage: 1 }).sort({ operationName: 1, parallelizationValue: 1 }).toArray()
```

**Q2 — métrica del proceso (qué campos tiene y cuáles faltan):**
```js
var m = db.Datafastprocessmetrics.findOne({ processName: "webhook-process" }); ({ currentStatus: m.currentStatus, currentProcessCustomId: m.currentProcessCustomId, tiene_createdAt: m.createdAt !== undefined, tiene_createdAtDate: m.createdAtDate !== undefined, tiene_updatedAt: m.updatedAt !== undefined, tiene_moduleName: m.moduleName !== undefined, tiene_moduleExecutionId: m.moduleExecutionId !== undefined, endTimestamp: m.endTimestamp, lastSuccessfulExecution: m.lastSuccessfulExecution, totalExecutionsCount: m.totalExecutionsCount, totalSuccessCount: m.totalSuccessCount, totalFailedCount: m.totalFailedCount, totalRetriesCount: m.totalRetriesCount, errorsHistory: m.errorsHistory })
```

**Q3 — tipos BSON de los logs:**
```js
var T = "test_val_F01"; db.Datafastoperationlogs.aggregate([{ $match: { triggeredBy: T } }, { $project: { _id: 0, operationName: 1, status: 1, tCreatedAt: { $type: "$createdAt" }, tUpdatedAt: { $type: "$updatedAt" }, tStart: { $type: "$startTimestamp" }, tEnd: { $type: "$endTimestamp" }, tDur: { $type: "$durationSeconds" }, tErrMsg: { $type: "$errorMessage" }, tFailedAt: { $type: { $arrayElemAt: ["$errorHistory.failedAt", 0] } } } }]).toArray()
```

---

## Bloque A — Chequeos estáticos (sin n8n ni BD)

Desde la raíz del repo, en terminal. Solo leen archivos.

| ID | Qué hacer | Resultado correcto | Cierra |
| :--- | :--- | :--- | :--- |
| **A01** | `node tests/validacion_repo/check_workflows_static.js --solo-hallazgos` | 0 líneas `DEFECTO` en los 4 workflows del núcleo. **Estado actual esperado (antes de corregir):** `S01` en `dataFAST`, 4 × `S03` en `dataFAST` y `S05` en `dataFAST_operations` (nodo `error`). Pega la salida completa. | R-C1, R-C2, R-OP1 |
| **A02** | `node tests/validacion_repo/check_workflows_static.js` y busca las líneas `S04` | Todos los `Wait` son `v1.1` (default = segundos). Si alguno sale `v1` sin `unit`, el default es horas: anótalo. | D01 |
| **A03** | `node tests/validacion_repo/check_docs_sync.js` | Para los 4 workflows del núcleo: "Sin mencionar en el doc: 0" y `lastUpdated: sí`. Los "identificadores que NO son nodos" restantes deben ser solo menciones históricas (`Webhook_Retry`, `Orchestrator_LogicalFailure`, `MongoDB_UpdateChildId` citado desde otro workflow). Pega la salida. | Docs desincronizados |

## Bloque B — Base de datos (solo lectura + colecciones temporales)

Ejecuta en Compass `_MONGOSH`.

| ID | Qué hacer | Resultado correcto | Cierra |
| :--- | :--- | :--- | :--- |
| **B01** | Pega y ejecuta las consultas de la sección *Consultas de la Fase 1* de [RESULTADOS.md](RESULTADOS.md) (validators reales, índices, conteos de nulos). Pega las salidas en RESULTADOS.md. | Validator presente con `validationAction: "error"` y 0 documentos fuera de schema → los hallazgos C2/C3 todavía no se han manifestado o los workflows no se han ejecutado. Cualquier otro caso se anota tal cual. | C2, C3 (estado real) |
| **B02** | Abre `validator_probe.js`, pégalo completo y ejecútalo. Crea y elimina `zz_probe_logs` y `zz_probe_metrics`. Pega la tabla. | `M00` y `L00` aceptan; `M06`, `M07`, `L09`, `L11`, `L13` aceptan; el resto de filas coincide con la columna "esperado". Una fila `rechaza` confirma que el `$merge` / reset que escribe ese valor falla. Una fila `acepta` donde se esperaba `rechaza` significa que el validator real es más laxo que el schema del repo (drift) → ENDURECIMIENTO. | C2, C3, `durationSeconds`, EH2 |
| **B03** | Si B02 abortó por falta de permisos, dilo y no repitas. | — | — |

## Bloque C — Configuración de la instancia n8n

| ID | Qué hacer | Resultado correcto | Cierra |
| :--- | :--- | :--- | :--- |
| **C01** | En n8n abre **Settings → Error workflow** de cada uno: `dataFAST`, `dataFAST_splitter`, `dataFAST_operations`, `dataFAST_ModuleOrchestrator`, `dataFAST_sequential_dates_controller`. Anota el valor de cada uno. | `dataFAST_ErrorHandler` en todos los del núcleo. Si `dataFAST` está vacío, el JSON del repo refleja la instancia y R-C1 es un defecto real. Si está configurado en n8n, el JSON del repo está desactualizado: reexporta y el hallazgo pasa a "doc/export desactualizado". | R-C1 |
| **C02** | No requiere paso aparte: el caso **F01** mide el tiempo total. | Ver F01. | D01 (Wait) |

## Bloque F — Pruebas funcionales (datos de prueba, `processName = webhook-process`)

Antes de empezar: `seed_test_process.js` con `MODE = "seed_ok"` (para F01, F02 y F06 a F11) o `"seed_fail"` (para F03 a F05), pegado en `_MONGOSH`. Debe imprimir `[seed] OK`; si imprime `[ABORTADO]`, no sigas (hay datos reales con ese `processName`).

Lanzar una corrida nueva (cambia el sufijo del `triggeredBy` por el ID del caso):
```bash
curl -s -X POST "$N8N/datafast-entry" -H "Content-Type: application/json" -d '{"processName":"webhook-process","operationDate":"2026-10-13","triggeredBy":"test_val_F01"}'
```
Guarda el `processCustomId` de la respuesta.

| ID | Qué prueba | Pasos | Resultado correcto | Cierra |
| :--- | :--- | :--- | :--- | :--- |
| **F01** | Corrida feliz de punta a punta y métricas | `seed_ok` → `curl` con `triggeredBy: test_val_F01`. Cronometra desde la respuesta del `curl` hasta que las métricas pasen a `SUCCESS`. Luego Q1, Q2, Q3. | **(1) ACK:** `{"status":"accepted","processCustomId":"…","mode":"NEW"}`. **(2) Tiempo:** `SUCCESS` en **< 5 min** (polling de 15 s y `Wait` del splitter de 5 s). Si tarda horas o no avanza, el `Wait` está en horas. **(3) Q1:** `op1` COMPLETED (~15 s), `op2` con **2 filas** (`parallelizationValue` 0 y 1, `isSubOperation: true`) COMPLETED, `op4` COMPLETED, `op5_inactiva` **SKIPPED**, `op3` COMPLETED. **(4) Q2:** `currentStatus: SUCCESS`, `tiene_createdAt: true`, `tiene_createdAtDate: true`, **`tiene_updatedAt: true`**, `endTimestamp` fecha, `lastSuccessfulExecution` con 2 fechas, `totalSuccessCount ≥ 1`. **(5) Q3:** `tCreatedAt`, `tUpdatedAt`, `tStart`, `tEnd` = `date`; `tDur` = `double`. **(6) n8n:** ninguna ejecución con error. | D01, D03, R-C2, R-C2b |
| **F01b** | `op3` (nodo `error` deshabilitado) | Con los datos de F01 mira `durationSeconds` de `op3_transformacion_consolidada`. | Si `op3` hizo trabajo, dura > 1 s. **Si dura ≈ 0 s, confirma R-OP1** (el demo sella COMPLETED sin ejecutar nada). No invalida la corrida. | R-OP1 |
| **F01c** | Si la corrida **no** llegó a `SUCCESS` | Abre en n8n las ejecuciones de `dataFAST` y anota el nodo y el mensaje del error. | Un `DocumentValidationFailure` en `MongoDB_InitMetrics` o `MongoDB_UpdateMetricsSuccess` confirma C2 con validator activo. Los logs quedan `PENDING`/`COMPLETED` y las métricas sin cerrar. | R-C2 |
| **F02** | Clave única y sub-operaciones | Reutiliza F01 (Q1). | Las 2 filas de `op2` conviven (`parallelizationValue` 0 y 1); sin errores `E11000`. | Clave única |
| **F03** | Fallo lógico (dependencia rota) | `seed_fail` → `curl` con `triggeredBy: test_val_F03`. Espera ~2 min. Q1, Q2. | Q1: `op1` COMPLETED, **`op9_sin_ruta` FAILED** (mensaje "operationName sin ruta en el ejecutor…"), `op10_dependiente` PENDING. Q2: `currentStatus: FAILED`, `errorsHistory` con una entrada `Orchestrator_LogicalFailure`, `tiene_updatedAt: true`, `tiene_moduleName: true`. El `dataFAST` termina sin quedar en bucle infinito. | R-C2 (`Failed_Logical`) |
| **F04** | Retry `RETRY_FULL` | Con el `processCustomId` de F03: `curl -s -X POST "$N8N/datafast-entry" -H "Content-Type: application/json" -d '{"processCustomId":"<ID>","mode":"RETRY_FULL","triggeredBy":"test_val_F04"}'`. Q1, Q2 y Q3 (con `T` = `test_val_F03`: el `triggeredBy` de las filas no cambia). | Respuesta `{"status":"accepted",…}`. **Sin `DocumentValidationFailure` en `MongoDB_ApplyReset`** (revisa la ejecución en n8n). `op9` pasa a PENDING y vuelve a fallar; `retryCount: 1`; `errorHistory[0]` con `previousStatus: FAILED`; Q3: **`tFailedAt` = `date`** (no `string`). Q2: `totalRetriesCount: 1`, `retryHistory` con 1 entrada y `tiene_updatedAt: true`. | R-C3 |
| **F05** | Límite de reintentos | Repite F04 una segunda vez (`op9` tiene `retryAttempts: 1`). | Error "Reintentos agotados: op9_sin_ruta (1/1)…". El proceso no se relanza. | Retry |
| **F06** | `RETRY_GROUP` sobre una operación completada | `seed_ok`, corrida F01 completa. Luego `curl` con `{"processCustomId":"<ID de F01>","mode":"RETRY_GROUP","operations":["op4_calculo_kpis"],"triggeredBy":"test_val_F06"}`. Q1, Q2. | `op4` pasa de COMPLETED a PENDING (válido, D04 del catálogo), se reejecuta, `retryCount: 1`, el proceso vuelve a `SUCCESS`, sin `DocumentValidationFailure`. | R-C3, D04 |
| **F07** | ErrorHandler nivel 1 (muere un ejecutor) y `errorMessage` con comillas | **Antes:** en `dataFAST_operations` abre `Code_CalculateDuration` y **añade al inicio** del código: `if ($('Code_PrepareRunning').first().json.operationConfig.operationName === 'op4_calculo_kpis') { throw new Error('prueba "con comillas"\ny salto'); }`. Guarda. `seed_ok` → `curl` con `triggeredBy: test_val_F07`. Q1, Q2. **Restaura** el nodo (borra la línea). | En *Executions*: el ejecutor de `op4` falla y corre una ejecución de `dataFAST_ErrorHandler` **sin error**. Q1: `op4` **FAILED** con `errorMessage`. Q2: `errorsHistory` con la entrada del fallo. **Si la ejecución del ErrorHandler falla en `MongoDB_UpdateMetricsFailed`, confirma R-EH4** (comillas sin escapar). **Si en Q2 `tiene_moduleName` o `tiene_moduleExecutionId` es `false` tras el fallo, confirma R-EH3.** Anota además `totalFailedCount` (el ErrorHandler y el orquestador pueden sumar cada uno una vez). | R-EH3, R-EH4 |
| **F08** | ErrorHandler nivel 2 (muere el splitter) | **Antes:** en `dataFAST_splitter` añade `-xx` al final de la URL de `HTTP_CallExecutor` (da 404). Guarda. `seed_ok` → `curl` con `triggeredBy: test_val_F08`. Q1. **Restaura** la URL. | La ejecución del splitter falla; corre el ErrorHandler; las operaciones que quedaron `QUEUED` pasan a **FAILED**. Ninguna queda `QUEUED` para siempre. | D05 (Sanador) |
| **F09** | Muere el orquestador (nivel 3) — efecto de C01 | **Antes:** en `dataFAST` añade `-xx` al final de la URL de `HTTP_SendToSplitter`. Guarda. `seed_ok` → `curl` con `triggeredBy: test_val_F09`. Q1, Q2. **Restaura** la URL. | Si hay `errorWorkflow` (C01): corre el ErrorHandler y los logs `PENDING` pasan a **FAILED**. **Si no lo hay (C01 vacío): los logs quedan `PENDING` y las métricas en `RUNNING` para siempre → confirma R-C1.** | R-C1 |
| **F10** | Splitter con lote vacío / payload inválido | `curl -s -m 20 -X POST "$N8N/webhook-splitter" -H "Content-Type: application/json" -d '{"processCustomId":"x","operationsToExecute":[]}'` y luego con `-d '{}'`. | Con lote vacío, **alguna respuesta HTTP** en < 20 s. Si `curl` se agota (`-m 20`) sin respuesta, el webhook queda colgado (punto a vigilar del splitter). Con `{}`: error 500 y una ejecución con error (TypeError). | Splitter A3 |
| **F11** | Ejecutor con payload vacío | `curl -s -m 20 -X POST "$N8N/webhook-process" -H "Content-Type: application/json" -d '{}'` | Responde 200 con `n8nExecutionId` (ACK) y **después** la ejecución falla en `Code_PrepareRunning`. El ErrorHandler corre (nivel 4: `End_Unknown_Early_Failure`) y llega el correo `Gmail`. No queda ningún log colgado. | ops M3, nivel 4 |

**Limpieza (al terminar el bloque F):** `seed_test_process.js` con `MODE = "cleanup"` (debe imprimir `[cleanup] OK`). Confirma que restauraste `Code_CalculateDuration`, `HTTP_CallExecutor` y `HTTP_SendToSplitter`, y que no queda ningún workflow modificado sin guardar.

## Bloque E — Regresión del agente `Workflow Reviewer`

| ID | Qué hacer | Resultado correcto | Cierra |
| :--- | :--- | :--- | :--- |
| **E01** | Invoca `@Workflow Reviewer` sobre los 4 workflows del núcleo. | **No reaparecen** como defecto: `Wait` sin `unit` (D01), "PENDING→FAILED fuera del diagrama", webhooks sin auth, guardas de estado como ALTO, falta de `dataFAST_doc.md`. **Sí aparecen:** R-C1, R-C2 (4 nodos), R-C2b, R-EH3, R-EH4, R-OP1, cada uno con clase y evidencia. Los CONDICIONAL (C3) salen como CONDICIONAL, no como DEFECTO. | Calibración del agente |

## Criterio de salida

- Todos los casos con resultado (`PASA`/`FALLA`/`N/A`) y la salida pegada en RESULTADOS.md.
- Con ellos se reclasifican en el reporte los hallazgos CONDICIONAL y POR VERIFICAR, y se abre el plan de correcciones solo para los DEFECTO confirmados.
- Datos de prueba eliminados (`cleanup`) y workflows restaurados.
