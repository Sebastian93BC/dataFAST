# Resultados de la simulacion (plan VALIDACION-SIMULACION)

Generado por `tests/simulacion/escenarios.js`. FUN: funcional; TRZ: estandar de trazabilidad (Tarea a); INFO: informativo.

## Corrida 2026-11-16T17:28:19.914Z

### S09: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Ejecutor con {}: ACK 200 con n8nExecutionId | OK | HTTP 200 {"n8nExecutionId":"59274"} |
| INFO | Nivel 4 del ErrorHandler | — | La ejecucion debe fallar despues del ACK; se revisa en n8n (ver ejecucion, con confirmacion) si hace falta. |

### S08: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Lote vacio: alguna respuesta HTTP en < 20 s | OK | HTTP 200  |
| FUN | Payload {}: respuesta en < 20 s (error controlado) | OK | HTTP 200  |

## Corrida 2026-11-16T17:33:26.479Z

### S01: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador con processCustomId | FALLA | HTTP 200  |

### S04: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Requiere S01 previo | FALLA | ejecuta S01 primero |

### S02: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | FALLA | HTTP 200 |

### S03: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Requiere S02 previo | FALLA | ejecuta S02 primero |

### S06: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | FALLA | HTTP 200 |

## Corrida 2026-11-16T17:47:44.180Z

### S01: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador con processCustomId | FALLA | HTTP 200  |

### S04: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Requiere S01 previo | FALLA | ejecuta S01 primero |

### S02: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | FALLA | HTTP 200 |

### S03: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Requiere S02 previo | FALLA | ejecuta S02 primero |

### S06: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | FALLA | HTTP 200 |

## Corrida 2026-11-16T18:10:28.233Z

### S01: PASA · trazabilidad 1/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador con processCustomId | OK | HTTP 200 {"status":"accepted","processCustomId":"0582daeb-02a2-4584-bc33-da22a4f1d1da","mode":"NEW"} |
| FUN | Termina SUCCESS | OK | SUCCESS en 179 s |
| FUN | Logs: 4 COMPLETED + 1 SKIPPED | OK | {"COMPLETED":4,"SKIPPED":1} |
| FUN | durationSeconds double en los COMPLETED | OK |  |
| FUN | Ninguna operacion empieza antes de que terminen sus dependencias | OK | ok |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 166.4 vs 166.4 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | FALLA | faltan o con tipo incorrecto: createdAtDate, updatedAtDate, updatedBy |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S04: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | RETRY_GROUP aceptado | OK | HTTP 200 {"status":"accepted","processCustomId":"0582daeb-02a2-4584-bc33-da22a4f1d1da","mode":"RETRY_GROUP"} |
| FUN | op4 se reejecuta: COMPLETED con retryCount 1 | OK | COMPLETED retryCount=1 |
| FUN | El proceso vuelve a SUCCESS | OK | SUCCESS |

### S02: PASA · trazabilidad 1/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | Termina FAILED | OK | FAILED en 130 s |
| FUN | 01_updated_graylist_people FAILED (sin ruta) | OK | operationName sin ruta en el ejecutor: 01_updated_graylist_people |
| FUN | 03_updated_email_blacklist_people sigue PENDING | OK | PENDING |
| FUN | Rama company COMPLETED | OK |  |
| FUN | errorsHistory termina en Orchestrator_LogicalFailure | OK | Orchestrator_LogicalFailure |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | En fallo no suma a totalDurationSecondsSum | OK | null -> 0 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | FALLA | faltan o con tipo incorrecto: createdAtDate, updatedAtDate, updatedBy |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S03: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | 1er RETRY_FULL aceptado | OK | HTTP 200 {"status":"accepted","processCustomId":"c9515561-ad35-4ad6-bdef-ad80492e415a","mode":"RETRY_FULL"} |
| FUN | Tras el reintento vuelve a FAILED con retryCount 1 | OK | FAILED retryCount=1 |
| FUN | 2o RETRY_FULL rechazado (Reintentos agotados) | FALLA | HTTP 200  |

### S06: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | La operacion queda FAILED (ErrorHandler nivel 2) | OK | FAILED en 54 s |
| FUN | El proceso termina FAILED | OK | FAILED |

## Corrida 2026-11-16T18:19:15.170Z

### S01b: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | Excepcion del runner | FALLA | mongosh fallo (status 1): MongoServerSelectionError: Server selection timed out after 30000 ms. It looks like this is a MongoDB Atlas cluster. Please ensure that your Network Access List allows connections from your IP.  |

### S01c: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | FALLA | HTTP 0 |

### S05: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | FALLA | HTTP 0 |

## Corrida 2026-11-16T18:48:59.210Z

### S01b: PASA · trazabilidad 1/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | Termina SUCCESS | OK | SUCCESS en 629 s |
| FUN | 38 logs (operaciones x paralelismo), todos COMPLETED | OK | 38 logs {"COMPLETED":38} |
| FUN | Clave unica sin duplicados | OK |  |
| FUN | Ninguna operacion empieza antes de que terminen sus dependencias | OK | ok |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | FALLA | faltan o con tipo incorrecto: createdAtDate, updatedAtDate, updatedBy |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S01c: PASA · trazabilidad 4/5

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | Termina SUCCESS | OK | SUCCESS en 282 s |
| FUN | Ninguna operacion empieza antes de que terminen sus dependencias | OK | ok |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | FALLA | faltan o con tipo incorrecto: createdAtDate, updatedAtDate, updatedBy |
| TRZ | Trazabilidad en la metrica | OK | ok |
| FUN | Cada documento de origen tiene su documento de negocio | OK | 2000/2000 |
| TRZ | Trazabilidad de negocio: tipos y campos de autoria | OK | 0 documentos con problemas |
| TRZ | blame_<operacion> de todas las operaciones | OK | 0 documentos sin algun blame |
| TRZ | createdAt no se pisa en actualizaciones | OK | pisados 0, updatedAt<createdAt 0 |

### S05: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | Termina FAILED | OK | FAILED en 443 s |
| FUN | 07_banking_people sellada FAILED por el ErrorHandler | OK | FAILED: fallo de "07_banking_people" con comillas [line 2] |
| FUN | 12_consolidate_profile360_people no se despacha (PENDING) | OK | PENDING |
| FUN | Ninguna operacion queda QUEUED/RUNNING | OK | {"COMPLETED":22,"FAILED":1,"PENDING":1} |
| INFO | R-EH4: errorsHistory con el mensaje del crash (comillas) | — | ausente: posible confirmacion de R-EH4 |

## Corrida 2026-11-16T20:21:46.121Z

### S18: FALLA · trazabilidad 0/1

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK inmediato de little con n8nExecutionId | OK | HTTP 200 {"status":"accepted","n8nExecutionId":"59450","processName":"zz_sim_little","processCustomId":"9c6ba42d-dba6-423a-95c8-e3ed5c40a629"} |
| FUN | Log de little COMPLETED | FALLA | FAILED |
| FUN | Metrica en SUCCESS (estado que entienden los orquestadores) | FALLA | null |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | FALLA | faltan o con tipo incorrecto: createdAtDate, updatedAtDate, updatedBy |

### S11: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador batch | FALLA | HTTP 202 {"status":"ACCEPTED","message":"Batch Controller iniciado correctamente.","processCustomId":"6de3be1f-2aaf-4fed-ab1f-db5106a2a3c2","moduleExecutionId":"283598da |
| FUN | Controlador COMPLETED | FALLA | null |
| FUN | 10 lotes COMPLETED | FALLA | [] |
| FUN | Todos los documentos PROCESSED | FALLA | 0/500 |
| FUN | Metrica cerrada | FALLA | null |

### S12: PASA · trazabilidad 1/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador de collection_management | OK | HTTP 200 {"status":"ACCEPTED","processCustomId":"95855a5e-04bc-4d25-a68b-cb45368654d1","n8nExecutionId":"59453","mode":"ALL"} |
| FUN | Controlador COMPLETED | OK | COMPLETED |
| FUN | Operaciones delete_* despachadas y COMPLETED | OK | 23 operaciones {"COMPLETED":23} |
| FUN | Borrado deshabilitado: deletedCount total 0 | OK | 0 |
| FUN | Ninguna coleccion test_cm_* cambia de tamano | OK | sin cambios |
| FUN | Metrica SUCCESS para esta corrida | OK | SUCCESS |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 313.56 vs 313.556 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | FALLA | faltan o con tipo incorrecto: createdAtDate, updatedAtDate, updatedBy |
| TRZ | Trazabilidad en la metrica | OK | ok |
| INFO | Operaciones | — | delete_test_cm_badunit, delete_test_cm_big#0, delete_test_cm_big#1, delete_test_cm_big#2, delete_test_cm_big#3, delete_test_cm_big#4, delete_test_cm_big#5, delete_test_cm_big#6, delete_test_cm_big#7, delete_test_cm_date, delete_test_cm_empty, delete_test_cm_hours, delete_test_cm_manual#0, delete_test_cm_manual#1, delete_test_cm_manual#2, delete_test_cm_manual#3, delete_test_cm_months, delete_test_cm_nopolicy, delete_test_cm_parallel#0, delete_test_cm_parallel#1, delete_test_cm_parallel#2, delete_test_cm_parallel#3, delete_test_cm_weeks |

### S10: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (zz_sim_trx_enrichment) | OK | HTTP 200 {"status":"accepted","targetType":"PROCESS","moduleName":null,"processName":"zz_sim_trx_enrichment","startDate":"2026-01-01","endDate":"2026-01-03","totalDates" |
| FUN | Excepcion del runner | FALLA | mongosh fallo (status 1): Error: querySrv ECONNREFUSED _mongodb._tcp.mongoprod.3ruwf.mongodb.net  |

## Corrida 2026-11-16T20:28:10.439Z

### S10: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| INFO | Adjunto a la secuencia | — | 18c10361-c129-46c5-9e2f-2c997a61c960 |
| FUN | Excepcion del runner | FALLA | mongosh fallo (status 1): Error: queryTxt ETIMEOUT mongoprod.3ruwf.mongodb.net  |

## Corrida 2026-11-16T20:37:42.038Z

### S10: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| INFO | Adjunto a la secuencia | — | 18c10361-c129-46c5-9e2f-2c997a61c960 |
| FUN | 3 fechas, una corrida por fecha, todas COMPLETED | OK | 2026-01-01:30, 2026-01-02:30, 2026-01-03:30 |
| FUN | Una fecha a la vez, en orden | OK |  |

## Corrida 2026-11-16T21:03:56.510Z

### S18: FALLA · trazabilidad 1/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK inmediato de little con n8nExecutionId | OK | HTTP 200 {"status":"accepted","n8nExecutionId":"59589","processName":"zz_sim_little","processCustomId":"d7bcfb31-9050-4204-b6cc-e2cb6dbc549f"} |
| FUN | Log de little COMPLETED | FALLA | SUCCESS |
| FUN | Metrica en SUCCESS (estado que entienden los orquestadores) | OK | SUCCESS |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 9.59 vs 9.59 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | FALLA | faltan o con tipo incorrecto: createdAtDate, updatedAtDate, updatedBy |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S11: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador batch (2xx) | OK | HTTP 202 {"status":"ACCEPTED","message":"Batch Controller iniciado correctamente.","processCustomId":"64340c82-c008-4631-9432-2b956e77e42b","moduleExecutionId":"3ae3a71e |
| FUN | Controlador COMPLETED | FALLA | RUNNING |
| FUN | 10 lotes COMPLETED | FALLA | [{"_id":"COMPLETED","n":4}] |
| FUN | Todos los documentos PROCESSED | FALLA | 200/500 |
| FUN | Metrica cerrada | FALLA | RUNNING |

### S10b: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (PROCESS zz_sim_mkt_email_result) | OK | HTTP 200 {"status":"accepted","targetType":"PROCESS","moduleName":null,"processName":"zz_sim_mkt_email_result","startDate":"2026-01-01","endDate":"2026-01-03","totalDate |
| FUN | Fail-fast: solo se lanza la 1a fecha | OK | 1 corridas |

## Corrida 2026-11-16T21:09:09.256Z

### S18: PASA · trazabilidad 1/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK inmediato de little con n8nExecutionId | OK | HTTP 200 {"status":"accepted","n8nExecutionId":"59603","processName":"zz_sim_little","processCustomId":"dd08ccf6-c028-4c1c-9690-4476bb0e65fe"} |
| FUN | Log de little COMPLETED | OK | COMPLETED |
| FUN | Metrica en SUCCESS (estado que entienden los orquestadores) | OK | SUCCESS |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 9.81 vs 9.809999999999999 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | FALLA | faltan o con tipo incorrecto: createdAtDate, updatedAtDate, updatedBy |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S11: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador batch (2xx) | OK | HTTP 202 {"status":"ACCEPTED","message":"Batch Controller iniciado correctamente.","processCustomId":"bcc7831a-da7a-485e-8968-63a9f2ceea73","moduleExecutionId":"f4ada838 |
| FUN | Controlador COMPLETED | OK | COMPLETED |
| FUN | 10 lotes COMPLETED | OK | [{"_id":"COMPLETED","n":10}] |
| FUN | Todos los documentos PROCESSED | OK | 500/500 |
| FUN | Metrica cerrada | OK | SUCCESS |

## Corrida 2026-11-17T00:11:50.120Z

### S16: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador de modulos (zz_sim_TRX_falla) | OK | HTTP 200 {"status":"accepted","moduleName":"zz_sim_TRX_falla","moduleExecutionId":"ed9c61d9-40d1-4931-9241-71d15fded82a","n8nModuleExecutionId":"59840","operationDate":" |
| FUN | zz_sim_trxf_daily_format (etapa 1, DailyExecution) termina SUCCESS | OK | SUCCESS |
| FUN | zz_sim_trxf_enrichment (etapa 2, DailyExecution) termina FAILED | OK | FAILED |
| FUN | zz_sim_trxf_grouping (etapa 3) no se lanza | OK | sin metrica |
| INFO | Logs con moduleExecutionId por proceso | — | zz_sim_trxf_daily_format=38, zz_sim_trxf_enrichment=30 |
| INFO | Duracion del modulo | — | 1158 s |

## Corrida 2026-11-17T02:37:33.720Z

### S17: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (MODULE zz_sim_TRX) | OK | HTTP 200 {"status":"accepted","targetType":"MODULE","moduleName":"zz_sim_TRX","processName":null,"startDate":"2026-02-01","endDate":"2026-02-03","totalDates":3,"sequence |
| FUN | 3 fechas, un moduleExecutionId por fecha, con sus procesos completos | OK | 2026-02-01:3, 2026-02-02:3, 2026-02-03:3 |
| FUN | Una fecha a la vez, en orden | OK |  |
| FUN | ACK del controlador (MODULE zz_sim_TRX_falla) | OK | HTTP 200 {"status":"accepted","targetType":"MODULE","moduleName":"zz_sim_TRX_falla","processName":null,"startDate":"2026-02-01","endDate":"2026-02-03","totalDates":3,"se |
| FUN | Fail-fast: solo se lanza la 1a fecha | OK | 1 corridas de modulo |

## Corrida 2026-11-17T15:16:52.516Z

### S03: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | 1er RETRY_FULL aceptado | FALLA | HTTP 400 {"status":"rejected","reason":"01_updated_graylist_people (1/1). El proceso no se relanza. [line 37]"} |
| FUN | Tras el reintento vuelve a FAILED con retryCount 1 | FALLA | FAILED retryCount=1 |
| FUN | 2o RETRY_FULL rechazado (Reintentos agotados) | OK | HTTP 400 {"status":"rejected","reason":"01_updated_graylist_people (1/1). El proceso no se relanza. [line 37]"} |

## Corrida 2026-11-17T15:39:06.496Z

### S02: PASA · trazabilidad 1/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | Termina FAILED | OK | FAILED en 119 s |
| FUN | 01_updated_graylist_people FAILED (sin ruta) | OK | operationName sin ruta en el ejecutor: 01_updated_graylist_people |
| FUN | 03_updated_email_blacklist_people sigue PENDING | OK | PENDING |
| FUN | Rama company COMPLETED | OK |  |
| FUN | errorsHistory termina en Orchestrator_LogicalFailure | OK | Orchestrator_LogicalFailure |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | En fallo no suma a totalDurationSecondsSum | OK | 0 -> 0 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | FALLA | faltan o con tipo incorrecto: createdAtDate, updatedAtDate, updatedBy |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S03: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | 1er RETRY_FULL aceptado | OK | HTTP 200 {"status":"accepted","processCustomId":"ed7d053c-e702-4855-81f5-f4ee0524a26a","mode":"RETRY_FULL"} |
| FUN | Tras el reintento vuelve a FAILED con retryCount 1 | OK | FAILED retryCount=1 |
| FUN | 2o RETRY_FULL rechazado (Reintentos agotados) | OK | HTTP 409 {"status":"rejected","reason":"01_updated_graylist_people (1/1). El proceso no se relanza. [line 37]"} |

## Corrida 2026-11-17T15:48:06.887Z

### S07: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| INFO | Requiere preparacion | — | 1) node escenarios.js prepare-s07  2) n8n_api.js update n8n/dataFAST.s07.json --confirm (con confirmacion)  3) run S07  4) n8n_api.js update n8n/dataFAST.json --confirm para restaurar |
| FUN | ACK | OK | HTTP 200 |
| FUN | Los logs PENDING pasan a FAILED (ErrorHandler nivel 3) | OK | {"FAILED":4,"SKIPPED":1} |

## Corrida 2026-11-20T16:39:20.518Z

### S08: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Lote vacio: 400 con motivo (R-SPL1) | OK | HTTP 400 {"status":"rejected","reason":"operationsToExecute es obligatorio y debe ser un array con al menos una operacion [line 7]"} |
| FUN | Payload {}: 400 con motivo (R-SPL1) | OK | HTTP 400 {"status":"rejected","reason":"operationsToExecute es obligatorio y debe ser un array con al menos una operacion [line 7]"} |
| FUN | Operacion sin _id: 400 con motivo | OK | HTTP 400 {"status":"rejected","reason":"Cada operacion de operationsToExecute debe ser un objeto con _id [line 10]"} |

### S19: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | processName con comillas y operador -> 400 | FALLA | HTTP 400 {"status":"rejected","reason":"- (maximo 100) [line 12]"} |
| FUN | processName con espacios -> 400 | FALLA | HTTP 400 {"status":"rejected","reason":"- (maximo 100) [line 12]"} |
| FUN | processName objeto -> 400 | FALLA | HTTP 400 {"status":"rejected","reason":"- (maximo 100) [line 12]"} |
| FUN | RETRY con processCustomId hostil -> 400 | FALLA | HTTP 400 {"status":"rejected","reason":"- (maximo 100) [line 12]"} |
| FUN | moduleExecutionId hostil -> 400 | FALLA | HTTP 400 {"status":"rejected","reason":"- (maximo 100) [line 12]"} |
| FUN | moduleStage no numerico -> 400 | FALLA | HTTP 400 {"status":"rejected","reason":"debe ser numerico [line 19]"} |
| FUN | operationDate no fecha -> 400 | FALLA | HTTP 400 {"status":"rejected","reason":"debe ser una fecha ISO [line 23]"} |
| FUN | RETRY de un processCustomId inexistente -> 404 | OK | HTTP 404 {"status":"rejected","reason":"No existen operaciones para processCustomId zz_sim_no_existe [line 9]"} |
| FUN | blueprint inexistente -> 404 | OK | HTTP 404 {"status":"rejected","reason":"No existe blueprint en Datafastprocess para el processName solicitado [line 13]"} |
| FUN | Modulo con moduleName hostil: 404 (no encuentra, no inyecta) | OK | HTTP 404 {"status":"FAILED","error":"No se encontraron procesos registrados en Datafastprocess para el módulo 'zz_sim_x\" }, { \"$ne\": \"'","moduleName":"zz_sim_x\" }, { \ |

## Corrida 2026-11-20T16:40:42.256Z

### S19: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | processName con comillas y operador -> 400 | OK | HTTP 400 {"status":"rejected","reason":"Valor no valido en 'processName' (solo letras, numeros y los simbolos _ . - y dos puntos; maximo 100 caracteres) [line 13]"} |
| FUN | processName con espacios -> 400 | OK | HTTP 400 {"status":"rejected","reason":"Valor no valido en 'processName' (solo letras, numeros y los simbolos _ . - y dos puntos; maximo 100 caracteres) [line 13]"} |
| FUN | processName objeto -> 400 | OK | HTTP 400 {"status":"rejected","reason":"Valor no valido en 'processName' (solo letras, numeros y los simbolos _ . - y dos puntos; maximo 100 caracteres) [line 13]"} |
| FUN | RETRY con processCustomId hostil -> 400 | OK | HTTP 400 {"status":"rejected","reason":"Valor no valido en 'processCustomId' (solo letras, numeros y los simbolos _ . - y dos puntos; maximo 100 caracteres) [line 13]"} |
| FUN | moduleExecutionId hostil -> 400 | OK | HTTP 400 {"status":"rejected","reason":"Valor no valido en 'moduleExecutionId' (solo letras, numeros y los simbolos _ . - y dos puntos; maximo 100 caracteres) [line 13]" |
| FUN | moduleStage no numerico -> 400 | OK | HTTP 400 {"status":"rejected","reason":"Valor no valido en 'moduleStage' (debe ser numerico) [line 20]"} |
| FUN | operationDate no fecha -> 400 | OK | HTTP 400 {"status":"rejected","reason":"Valor no valido en 'operationDate' (debe ser una fecha ISO) [line 24]"} |
| FUN | RETRY de un processCustomId inexistente -> 404 | OK | HTTP 404 {"status":"rejected","reason":"No existen operaciones para processCustomId zz_sim_no_existe [line 9]"} |
| FUN | blueprint inexistente -> 404 | OK | HTTP 404 {"status":"rejected","reason":"No existe blueprint en Datafastprocess para el processName solicitado [line 13]"} |
| FUN | Modulo con moduleName hostil: 404 (no encuentra, no inyecta) | OK | HTTP 404 {"status":"FAILED","error":"No se encontraron procesos registrados en Datafastprocess para el módulo 'zz_sim_x\" }, { \"$ne\": \"'","moduleName":"zz_sim_x\" }, { \ |

## Corrida 2026-11-20T16:57:48.046Z

### S01: PASA · trazabilidad 1/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador con processCustomId | OK | HTTP 200 {"status":"accepted","processCustomId":"ced45bb1-95c4-48fd-a320-e6fd170c82ad","mode":"NEW"} |
| FUN | Termina SUCCESS | OK | SUCCESS en 181 s |
| FUN | Logs: 4 COMPLETED + 1 SKIPPED | OK | {"COMPLETED":4,"SKIPPED":1} |
| FUN | durationSeconds double en los COMPLETED | OK |  |
| FUN | Ninguna operacion empieza antes de que terminen sus dependencias | OK | ok |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 131.85 vs 131.85 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | FALLA | faltan o con tipo incorrecto: createdAtDate, updatedAtDate, updatedBy |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S04: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | RETRY_GROUP aceptado | OK | HTTP 200 {"status":"accepted","processCustomId":"ced45bb1-95c4-48fd-a320-e6fd170c82ad","mode":"RETRY_GROUP"} |
| FUN | op4 se reejecuta: COMPLETED con retryCount 1 | OK | COMPLETED retryCount=1 |
| FUN | El proceso vuelve a SUCCESS | OK | SUCCESS |
| FUN | A4: el SUCCESS conserva totalRetriesCount y retryHistory | FALLA | totalRetriesCount=1 retryHistory=0 |

### S02: PASA · trazabilidad 1/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | Termina FAILED | OK | FAILED en 116 s |
| FUN | 01_updated_graylist_people FAILED (sin ruta) | OK | operationName sin ruta en el ejecutor: 01_updated_graylist_people |
| FUN | 03_updated_email_blacklist_people sigue PENDING | OK | PENDING |
| FUN | Rama company COMPLETED | OK |  |
| FUN | errorsHistory termina en Orchestrator_LogicalFailure | OK | Orchestrator_LogicalFailure |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | En fallo no suma a totalDurationSecondsSum | OK | 0 -> 0 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | FALLA | faltan o con tipo incorrecto: createdAtDate, updatedAtDate, updatedBy |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S03: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | 1er RETRY_FULL aceptado | OK | HTTP 200 {"status":"accepted","processCustomId":"c2baf314-7eeb-45c1-914c-3bfba7016890","mode":"RETRY_FULL"} |
| FUN | Tras el reintento vuelve a FAILED con retryCount 1 | OK | FAILED retryCount=1 |
| FUN | A4: el FAILED conserva totalRetriesCount y retryHistory | FALLA | totalRetriesCount=1 retryHistory=0 |
| FUN | 2o RETRY_FULL rechazado (Reintentos agotados) | OK | HTTP 409 {"status":"rejected","reason":"01_updated_graylist_people (1/1). El proceso no se relanza. [line 37]"} |

## Corrida 2026-11-20T17:01:24.040Z

### S01: PASA · trazabilidad 1/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador con processCustomId | OK | HTTP 200 {"status":"accepted","processCustomId":"37c2470b-922a-4469-8935-2400cf7ab56e","mode":"NEW"} |
| FUN | Termina SUCCESS | OK | SUCCESS en 169 s |
| FUN | A4: una corrida NEW conserva totalRetriesCount y retryHistory | OK | totalRetriesCount 1 -> 1; retryHistory 1 -> 1 |
| FUN | Logs: 4 COMPLETED + 1 SKIPPED | OK | {"COMPLETED":4,"SKIPPED":1} |
| FUN | durationSeconds double en los COMPLETED | OK |  |
| FUN | Ninguna operacion empieza antes de que terminen sus dependencias | OK | ok |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 123.54 vs 123.54400000000001 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | FALLA | faltan o con tipo incorrecto: createdAtDate, updatedAtDate, updatedBy |
| TRZ | Trazabilidad en la metrica | OK | ok |

> Nota (2026-11-20, A4): en la corrida de S03 y S04 de este día, la comprobación «A4: conserva totalRetriesCount y retryHistory» falló por un defecto del arnés (`snapshot` excluía `retryHistory` de la lectura, así que contaba 0). Consultado directamente en Mongo, ambos procesos conservaban `totalRetriesCount: 1` y `retryHistory` con 1 entrada. El arnés ya lee `n_retryHistory` y S01 comprobó una corrida NEW posterior a un reintento (1 → 1). S03 y S04 no se repiten porque sus reintentos ya están gastados.

## Corrida 2026-11-20T17:29:45.296Z

### S16: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador de modulos (zz_sim_TRX_falla) | OK | HTTP 200 {"status":"accepted","moduleName":"zz_sim_TRX_falla","moduleExecutionId":"844b0c91-eacd-4399-a483-d9cfdd9f4e1f","n8nModuleExecutionId":"60363","operationDate":" |
| FUN | zz_sim_trxf_daily_format (etapa 1, DailyExecution) termina SUCCESS | OK | SUCCESS |
| FUN | zz_sim_trxf_enrichment (etapa 2, DailyExecution) termina FAILED | OK | FAILED |
| FUN | zz_sim_trxf_grouping (etapa 3) no se lanza | OK | sin metrica |
| INFO | Logs con moduleExecutionId por proceso | — | zz_sim_trxf_daily_format=38, zz_sim_trxf_enrichment=30 |
| INFO | Duracion del modulo | — | 1051 s |

> Nota (2026-11-20, A5): S16 con `Error_ModuleFailed`. La ejecución 60363 del orquestador de módulos termina en `error` (último nodo `Error_ModuleFailed`, mensaje con los procesos fallidos y completados) y dispara la ejecución 60421 del ErrorHandler, que envía el aviso (`Gmail`) y termina en `End_Unknown_Early_Failure` sin sellar nada en Mongo. El módulo tardó 1051 s.

## Corrida 2026-11-20T18:43:23.299Z

### S01: PASA · trazabilidad 2/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador con processCustomId | OK | HTTP 200 {"status":"accepted","processCustomId":"006ad2ab-b1a5-4df9-97b3-46f6ffc466d3","mode":"NEW"} |
| FUN | Termina SUCCESS | OK | SUCCESS en 172 s |
| FUN | A4: una corrida NEW conserva totalRetriesCount y retryHistory | OK | totalRetriesCount 1 -> 1; retryHistory 1 -> 1 |
| FUN | Logs: 4 COMPLETED + 1 SKIPPED | OK | {"COMPLETED":4,"SKIPPED":1} |
| FUN | durationSeconds double en los COMPLETED | OK |  |
| FUN | Ninguna operacion empieza antes de que terminen sus dependencias | OK | ok |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 130.11 vs 130.10833333333335 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | OK | ok |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S02: PASA · trazabilidad 2/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | Termina FAILED | OK | FAILED en 119 s |
| FUN | 01_updated_graylist_people FAILED (sin ruta) | OK | operationName sin ruta en el ejecutor: 01_updated_graylist_people |
| FUN | 03_updated_email_blacklist_people sigue PENDING | OK | PENDING |
| FUN | Rama company COMPLETED | OK |  |
| FUN | errorsHistory termina en Orchestrator_LogicalFailure | OK | Orchestrator_LogicalFailure |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | En fallo no suma a totalDurationSecondsSum | OK | 0 -> 0 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | OK | ok |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S18: PASA · trazabilidad 2/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK inmediato de little con n8nExecutionId | OK | HTTP 200 {"status":"accepted","n8nExecutionId":"60436","processName":"zz_sim_little","processCustomId":"a38e491d-b6c2-4966-addd-6e9653033087"} |
| FUN | Log de little COMPLETED | OK | COMPLETED |
| FUN | Metrica en SUCCESS (estado que entienden los orquestadores) | OK | SUCCESS |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 9.72 vs 9.723333333333333 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | OK | ok |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S12: PASA · trazabilidad 2/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador de collection_management | OK | HTTP 200 {"status":"ACCEPTED","processCustomId":"80876fbd-27ea-4836-88c1-aebcd4ffd808","n8nExecutionId":"60437","mode":"ALL"} |
| FUN | Controlador COMPLETED | OK | COMPLETED |
| FUN | Operaciones delete_* despachadas y COMPLETED | OK | 23 operaciones {"COMPLETED":23} |
| FUN | Borrado deshabilitado: deletedCount total 0 | OK | 0 |
| FUN | Ninguna coleccion test_cm_* cambia de tamano | OK | sin cambios |
| FUN | Metrica SUCCESS para esta corrida | OK | SUCCESS |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 273.75 vs 273.75 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | OK | ok |
| TRZ | Trazabilidad en la metrica | OK | ok |
| INFO | Operaciones | — | delete_test_cm_badunit, delete_test_cm_big#0, delete_test_cm_big#1, delete_test_cm_big#2, delete_test_cm_big#3, delete_test_cm_big#4, delete_test_cm_big#5, delete_test_cm_big#6, delete_test_cm_big#7, delete_test_cm_date, delete_test_cm_empty, delete_test_cm_hours, delete_test_cm_manual#0, delete_test_cm_manual#1, delete_test_cm_manual#2, delete_test_cm_manual#3, delete_test_cm_months, delete_test_cm_nopolicy, delete_test_cm_parallel#0, delete_test_cm_parallel#1, delete_test_cm_parallel#2, delete_test_cm_parallel#3, delete_test_cm_weeks |

### S11: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador batch (2xx) | OK | HTTP 202 {"status":"ACCEPTED","message":"Batch Controller iniciado correctamente.","processCustomId":"d43ba782-a346-45e6-bae4-b2e7e67f1fc6","moduleExecutionId":"282e0728 |
| FUN | Controlador COMPLETED | OK | COMPLETED |
| FUN | 10 lotes COMPLETED | OK | [{"_id":"COMPLETED","n":10}] |
| FUN | Todos los documentos PROCESSED | OK | 500/500 |
| FUN | Metrica cerrada | OK | SUCCESS |

## Corrida 2026-11-20T18:44:44.391Z

### S20: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador batch (2xx) | OK | HTTP 202 {"status":"ACCEPTED","message":"Batch Controller iniciado correctamente.","processCustomId":"9a7cc938-f63c-4637-8a4a-97837935cf45","moduleExecutionId":"ba4f87cf |
| FUN | El log del controlador queda FAILED (sellado por el ErrorHandler) | OK | {"status":"FAILED","updatedAtDate":"2026-11-20T00:00:00Z","updatedBy":"dataFAST_ErrorHandler","errorMessage":"invalid argument to $limit stage: Expected an integer: $limit: 0.5"} |
| FUN | El log lleva el motivo del error | OK | invalid argument to $limit stage: Expected an integer: $limit: 0.5 |
| FUN | La metrica queda FAILED | OK | {"currentProcessCustomId":"9a7cc938-f63c-4637-8a4a-97837935cf45","currentStatus":"FAILED","totalFailedCount":1} |
| FUN | Trazabilidad: updatedBy y updatedAtDate en el log sellado | OK | {"status":"FAILED","updatedAtDate":"2026-11-20T00:00:00Z","updatedBy":"dataFAST_ErrorHandler","errorMessage":"invalid argument to $limit stage: Expected an integer: $limit: 0.5"} |

> Nota (2026-11-20, A6 y A7): subidos a n8n `dataFAST`, el splitter, el ErrorHandler y las plantillas `batch`, `little` y `collection_management`. S01, S02, S11, S12 y S18 pasan, ya sin avisos de trazabilidad (R-TRZ1). Escenario nuevo S20: un blueprint con `batchSize` 0.5 hace caer el controlador batch tras crear su log en RUNNING; el ErrorHandler sella el log (FAILED, con el motivo de Mongo, `updatedBy` y `updatedAtDate`) y la métrica (FAILED) (R-BATCH1).

## Corrida 2026-11-21T01:06:51.104Z

### S01: PASA · trazabilidad 2/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador con processCustomId | OK | HTTP 200 {"status":"accepted","processCustomId":"5f9c2cff-2a73-41d2-bf63-8e46fe24d1c7","mode":"NEW"} |
| FUN | Termina SUCCESS | OK | SUCCESS en 170 s |
| FUN | A4: una corrida NEW conserva totalRetriesCount y retryHistory | OK | totalRetriesCount 1 -> 1; retryHistory 1 -> 1 |
| FUN | Logs: 4 COMPLETED + 1 SKIPPED | OK | {"COMPLETED":4,"SKIPPED":1} |
| FUN | durationSeconds double en los COMPLETED | OK |  |
| FUN | Ninguna operacion empieza antes de que terminen sus dependencias | OK | ok |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 134.87 vs 134.87285714285716 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | OK | ok |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S08: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Lote vacio: 400 con motivo (R-SPL1) | OK | HTTP 400 {"status":"rejected","reason":"operationsToExecute es obligatorio y debe ser un array con al menos una operacion [line 7]"} |
| FUN | Payload {}: 400 con motivo (R-SPL1) | OK | HTTP 400 {"status":"rejected","reason":"operationsToExecute es obligatorio y debe ser un array con al menos una operacion [line 7]"} |
| FUN | Operacion sin _id: 400 con motivo | OK | HTTP 400 {"status":"rejected","reason":"Cada operacion de operationsToExecute debe ser un objeto con _id [line 10]"} |

### S12: PASA · trazabilidad 2/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador de collection_management | OK | HTTP 200 {"status":"ACCEPTED","processCustomId":"c2a65d38-f365-4294-9572-09e4041fffd6","n8nExecutionId":"60488","mode":"ALL"} |
| FUN | Controlador COMPLETED | OK | COMPLETED |
| FUN | Operaciones delete_* despachadas y COMPLETED | OK | 23 operaciones {"COMPLETED":23} |
| FUN | Borrado deshabilitado: deletedCount total 0 | OK | 0 |
| FUN | Ninguna coleccion test_cm_* cambia de tamano | OK | sin cambios |
| FUN | Metrica SUCCESS para esta corrida | OK | SUCCESS |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 260.47 vs 260.474 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | OK | ok |
| TRZ | Trazabilidad en la metrica | OK | ok |
| INFO | Operaciones | — | delete_test_cm_badunit, delete_test_cm_big#0, delete_test_cm_big#1, delete_test_cm_big#2, delete_test_cm_big#3, delete_test_cm_big#4, delete_test_cm_big#5, delete_test_cm_big#6, delete_test_cm_big#7, delete_test_cm_date, delete_test_cm_empty, delete_test_cm_hours, delete_test_cm_manual#0, delete_test_cm_manual#1, delete_test_cm_manual#2, delete_test_cm_manual#3, delete_test_cm_months, delete_test_cm_nopolicy, delete_test_cm_parallel#0, delete_test_cm_parallel#1, delete_test_cm_parallel#2, delete_test_cm_parallel#3, delete_test_cm_weeks |

### S05: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | Termina FAILED | OK | FAILED en 262 s |
| FUN | 07_banking_people sellada FAILED por el ErrorHandler | OK | FAILED: fallo de "07_banking_people" con comillas [line 2] |
| FUN | 12_consolidate_profile360_people no se despacha (PENDING) | OK | PENDING |
| FUN | Ninguna operacion queda QUEUED/RUNNING | FALLA | {"COMPLETED":14,"FAILED":1,"QUEUED":7,"PENDING":2} |
| FUN | R-EH4: errorsHistory conserva la entrada del ErrorHandler con el mensaje del crash | OK | dataFAST_operations_zz_sim_mkt_profile360 / Code_Crash_07_banking_people |

## Corrida 2026-11-21T01:18:09.296Z

### S05: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | Termina FAILED (sin operaciones en curso y cerrada por el orquestador) | OK | FAILED en 437 s |
| FUN | 07_banking_people sellada FAILED por el ErrorHandler | OK | FAILED: fallo de "07_banking_people" con comillas [line 2] |
| FUN | 12_consolidate_profile360_people no se despacha (PENDING) | OK | PENDING |
| FUN | Ninguna operacion queda QUEUED/RUNNING | OK | {"COMPLETED":22,"FAILED":1,"PENDING":1} |
| FUN | R-EH4: errorsHistory conserva la entrada del ErrorHandler con el mensaje del crash | OK | dataFAST_operations_zz_sim_mkt_profile360 / Code_Crash_07_banking_people |

> Nota (2026-11-21, A9 a A13): índice `ix_n8nProcessExecutionId_status` aplicado; subidos `dataFAST`, el splitter y `collection_management`; S01, S08 y S12 pasan. S05: la primera corrida falló en «Ninguna operacion queda QUEUED/RUNNING» por un defecto de sincronía del arnés, no de los workflows: el ErrorHandler marca la métrica FAILED al caer la operación, el splitter seguía despachando el lote (splitter 60513, 21 operaciones a ~8 s cada una) y el orquestador cerró 3 minutos después con `Orchestrator_LogicalFailure`. `S05` ahora espera a que no queden logs en curso y a la entrada `Orchestrator_LogicalFailure` de la corrida; con eso pasa, incluida la comprobación de R-EH4 (el `errorsHistory` conserva la entrada del ErrorHandler y la del orquestador; la sospecha de una carrera entre ambos escritores queda descartada).

## Corrida 2026-11-21T01:39:03.936Z

### S21: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | La metrica esta en RUNNING | OK |  |
| FUN | RETRY_FULL con el proceso en RUNNING: 409 con motivo | OK | HTTP 409 {"status":"rejected","reason":"El proceso sigue en ejecucion (metrica RUNNING) y no se relanza un RETRY_FULL hasta que termine [line 20]"} |
| FUN | El rechazo no resetea ningun log (retryCount sigue en 0) | OK | op1_descarga_ventas_fisicas:QUEUED:0, op2_descarga_ventas_online:QUEUED:0, op3_transformacion_consolidada:PENDING:0, op4_calculo_kpis:PENDING:0, op5_publicacion_inactiva:SKIPPED:0 |
| FUN | El proceso termina SUCCESS sin interferencia | OK | SUCCESS |
| FUN | Ya terminado, RETRY_FULL responde 400 (nada que reejecutar), no 409 | OK | HTTP 400 {"status":"rejected","reason":"No hay operaciones para reejecutar (nada en FAILED/RUNNING/QUEUED). [line 29]"} |

### S02: PASA · trazabilidad 2/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | Termina FAILED | OK | FAILED en 118 s |
| FUN | 01_updated_graylist_people FAILED (sin ruta) | OK | operationName sin ruta en el ejecutor: 01_updated_graylist_people |
| FUN | 03_updated_email_blacklist_people sigue PENDING | OK | PENDING |
| FUN | Rama company COMPLETED | OK |  |
| FUN | errorsHistory termina en Orchestrator_LogicalFailure | OK | Orchestrator_LogicalFailure |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | En fallo no suma a totalDurationSecondsSum | OK | 0 -> 0 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | OK | ok |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S03: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | 1er RETRY_FULL aceptado | OK | HTTP 200 {"status":"accepted","processCustomId":"a54a9c28-985e-4316-bcc8-82cd90a08542","mode":"RETRY_FULL"} |
| FUN | Tras el reintento vuelve a FAILED con retryCount 1 | OK | FAILED retryCount=1 |
| FUN | A4: el FAILED conserva totalRetriesCount y retryHistory | OK | totalRetriesCount=2 retryHistory=2 |
| FUN | 2o RETRY_FULL rechazado (Reintentos agotados) | OK | HTTP 409 {"status":"rejected","reason":"01_updated_graylist_people (1/1). El proceso no se relanza. [line 48]"} |

> Nota (2026-11-21, A8): `dataFAST` con `MongoDB_FetchMetricForRetry` subido a n8n. S21 pasa: con la métrica en RUNNING, `RETRY_FULL` responde 409 («no se relanza»), ningún log cambia (todos `retryCount: 0`), el proceso termina SUCCESS y un `RETRY_FULL` ya terminado responde 400 (nada que reejecutar). S02 y S03 pasan de regresión (el reintento tras FAILED se acepta; el segundo da 409 por reintentos agotados).

## Corrida 2026-11-21T02:13:25.332Z

### S22: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador de modulos | OK | HTTP 200 {"status":"accepted","moduleName":"zz_sim_BADURL","moduleExecutionId":"05ea8a52-f90d-4f43-affc-78d8a3236270","n8nModuleExecutionId":"60589","operationDate":"202 |
| FUN | El proceso con URL valida arranca y termina SUCCESS | OK | SUCCESS |
| FUN | El proceso con URL inexistente no tiene metrica | OK |  |
| FUN | La ejecucion del modulo termina en error en Error_ModuleFailed (no antes, en HTTP_CallProcessExecutor) | OK |  60589 \| ? \| 2026-11-21T01:59:33.476Z -> 2026-11-21T02:05:26.721Z \| modo webhook    ultimo nodo: Error_ModuleFailed \| ERROR: El modulo zz_sim_BADURL (moduleExecutionId 05ea8a52-f90d-4f43-affc-78d8a3236270) termino en FAILED. Procesos fallidos ["zz_sim_badurl_bad"]. Procesos completados ["zz_sim_badu |
| FUN | El mensaje nombra el proceso fallido y el completado | OK |  |
| FUN | La etapa tarda al menos 5 minutos en fallar (R-MOD1), no al instante | OK | 356 s |

### S11: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador batch (2xx) | OK | HTTP 202 {"status":"ACCEPTED","message":"Batch Controller iniciado correctamente.","processCustomId":"c4800842-fb6c-40c6-9665-0d4de0dd65e1","moduleExecutionId":"0fe6468b |
| FUN | Controlador COMPLETED | OK | COMPLETED |
| FUN | 10 lotes COMPLETED | OK | [{"_id":"COMPLETED","n":10}] |
| FUN | Todos los documentos PROCESSED | OK | 500/500 |
| FUN | Metrica cerrada | OK | SUCCESS |

### S12: PASA · trazabilidad 2/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador de collection_management | OK | HTTP 200 {"status":"ACCEPTED","processCustomId":"7bed0ff0-d59f-421c-b503-2b91e8b7a123","n8nExecutionId":"60603","mode":"ALL"} |
| FUN | Controlador COMPLETED | OK | COMPLETED |
| FUN | Operaciones delete_* despachadas y COMPLETED | OK | 23 operaciones {"COMPLETED":23} |
| FUN | Borrado deshabilitado: deletedCount total 0 | OK | 0 |
| FUN | Ninguna coleccion test_cm_* cambia de tamano | OK | sin cambios |
| FUN | Metrica SUCCESS para esta corrida | OK | SUCCESS |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 253.85 vs 253.84825 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | OK | ok |
| TRZ | Trazabilidad en la metrica | OK | ok |
| INFO | Operaciones | — | delete_test_cm_badunit, delete_test_cm_big#0, delete_test_cm_big#1, delete_test_cm_big#2, delete_test_cm_big#3, delete_test_cm_big#4, delete_test_cm_big#5, delete_test_cm_big#6, delete_test_cm_big#7, delete_test_cm_date, delete_test_cm_empty, delete_test_cm_hours, delete_test_cm_manual#0, delete_test_cm_manual#1, delete_test_cm_manual#2, delete_test_cm_manual#3, delete_test_cm_months, delete_test_cm_nopolicy, delete_test_cm_parallel#0, delete_test_cm_parallel#1, delete_test_cm_parallel#2, delete_test_cm_parallel#3, delete_test_cm_weeks |

> Nota (2026-11-21, R-NET1 pasos 1 y 2): subidos el orquestador de módulos (beta 0.0.12), la plantilla `batch` y `collection_management`. S22 pasa: con un proceso de URL inexistente en la etapa 1, el orquestador ya no aborta al instante; el proceso con URL válida termina SUCCESS, el otro no genera métrica, y la ejecución 60589 termina en error en `Error_ModuleFailed` a los 356 s (R-MOD1) con un mensaje que nombra los dos procesos. S11 (10 lotes, 500/500 documentos) y S12 (23 operaciones) pasan de regresión. Los reintentos de las filas 5 y 6 no se pueden forzar sin editar la URL de los workflows: se verifican por configuración (144 comprobaciones locales).

## Corrida 2026-11-21T02:32:50.635Z

### S24: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Dos logs PENDING preparados (el del ejecutor inexistente primero) | OK |  |
| FUN | El splitter reclama los dos (200, claimed=2) | OK | HTTP 200 {"status":"success","message":"Batch received and QUEUED","received":2,"claimed":2} |
| FUN | La operacion sin ejecutor queda FAILED con el motivo del despacho | OK | FAILED Fallo al despachar el ejecutor (HTTP_CallExecutor) 404 - "{\"code\":404,\"message\":\"The requested webhook \\\"POST zz_sim_ghost_noexec\\\" is not registered.\ |
| FUN | Su errorHistory registra el fallo | OK | [{"retryCount":0,"previousStatus":"QUEUED","errorMessage":"Fallo al despachar el ejecutor (HTTP_CallExecutor) 404 - \"{\\\"code\\\":404,\\\"message\\\":\\\"The requested webhook \\\\\\\"POST zz_sim_gh |
| FUN | La otra operacion del lote SI se despacha y termina COMPLETED (el lote no se aborta) | OK | COMPLETED |
| FUN | Ningun log queda QUEUED/RUNNING | OK | {"COMPLETED":1,"FAILED":1} |
| FUN | Trazabilidad del sellado: updatedBy y updatedAtDate | OK | dataFAST_splitter 2026-11-21T00:00:00Z |

## Corrida 2026-11-21T02:36:49.165Z

### S23: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | La corrida normal (reclamo guardado + despacho) termina SUCCESS | OK | {"COMPLETED":4,"SKIPPED":1} |
| FUN | El splitter responde 200 con received=5 y claimed=0 | OK | HTTP 200 {"status":"success","message":"Batch received and QUEUED","received":5,"claimed":0} |
| FUN | Ningun log cambio (estado, updatedAt, ids de ejecucion) | OK |  |

> Nota (2026-11-21, R-NET1 pasos 3 y 4, splitter): subido `dataFAST_splitter` beta 0.0.6 (18 nodos). S24 pasa: de dos logs PENDING en un mismo lote, el de un ejecutor inexistente (404 «not registered») queda FAILED con `Fallo al despachar el ejecutor (HTTP_CallExecutor) ...`, `n8nNodeNameOnError`, una entrada en `errorHistory` y `updatedBy`/`updatedAtDate`; el otro se despacha y termina COMPLETED (el lote ya no se aborta). S23 pasa: una corrida normal de `zz_sim_ventas_diarias` (4 COMPLETED + 1 SKIPPED) valida el reclamo guardado y el despacho; el mismo lote reenviado al splitter responde `received: 5, claimed: 0` y ningún log cambia. `dataFAST` beta 0.0.12 (continueOnFail y corte tras 3 fallos) sigue sin subir; con el splitter nuevo la versión anterior de `dataFAST` es compatible (S23 corrió con ella).

## Corrida 2026-11-21T03:10:03.412Z

### S08: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Lote vacio: 400 con motivo (R-SPL1) | OK | HTTP 400 {"status":"rejected","reason":"operationsToExecute es obligatorio y debe ser un array con al menos una operacion [line 7]"} |
| FUN | Payload {}: 400 con motivo (R-SPL1) | OK | HTTP 400 {"status":"rejected","reason":"operationsToExecute es obligatorio y debe ser un array con al menos una operacion [line 7]"} |
| FUN | Operacion sin _id: 400 con motivo | OK | HTTP 400 {"status":"rejected","reason":"Cada operacion de operationsToExecute debe ser un objeto con _id [line 10]"} |

### S01: PASA · trazabilidad 2/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador con processCustomId | OK | HTTP 200 {"status":"accepted","processCustomId":"d0aefae9-5b3b-41ae-a1b6-24d3b5741813","mode":"NEW"} |
| FUN | Termina SUCCESS | OK | SUCCESS en 183 s |
| FUN | A4: una corrida NEW conserva totalRetriesCount y retryHistory | OK | totalRetriesCount 1 -> 1; retryHistory 1 -> 1 |
| FUN | Logs: 4 COMPLETED + 1 SKIPPED | OK | {"COMPLETED":4,"SKIPPED":1} |
| FUN | durationSeconds double en los COMPLETED | OK |  |
| FUN | Ninguna operacion empieza antes de que terminen sus dependencias | OK | ok |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 145.22 vs 145.219 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | OK | ok |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S20: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador batch (2xx) | OK | HTTP 202 {"status":"ACCEPTED","message":"Batch Controller iniciado correctamente.","processCustomId":"9f5b897f-7930-4f6e-923a-7ea13a864f96","moduleExecutionId":"f5be1363 |
| FUN | El log del controlador queda FAILED (sellado por el ErrorHandler) | OK | {"status":"FAILED","updatedAtDate":"2026-11-21T00:00:00Z","updatedBy":"dataFAST_ErrorHandler","errorMessage":"invalid argument to $limit stage: Expected an integer: $limit: 0.5"} |
| FUN | El log lleva el motivo del error | OK | invalid argument to $limit stage: Expected an integer: $limit: 0.5 |
| FUN | La metrica queda FAILED | FALLA | {"currentProcessCustomId":"9f5b897f-7930-4f6e-923a-7ea13a864f96","currentStatus":"RUNNING","totalFailedCount":1} |
| FUN | Trazabilidad: updatedBy y updatedAtDate en el log sellado | OK | {"status":"FAILED","updatedAtDate":"2026-11-21T00:00:00Z","updatedBy":"dataFAST_ErrorHandler","errorMessage":"invalid argument to $limit stage: Expected an integer: $limit: 0.5"} |

### S05: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | Termina FAILED (sin operaciones en curso y cerrada por el orquestador) | OK | FAILED en 478 s |
| FUN | 07_banking_people sellada FAILED por el ErrorHandler | OK | FAILED: fallo de "07_banking_people" con comillas [line 2] |
| FUN | 12_consolidate_profile360_people no se despacha (PENDING) | OK | PENDING |
| FUN | Ninguna operacion queda QUEUED/RUNNING | OK | {"COMPLETED":22,"FAILED":1,"PENDING":1} |
| FUN | R-EH4: errorsHistory conserva la entrada del ErrorHandler con el mensaje del crash | OK | dataFAST_operations_zz_sim_mkt_profile360 / Code_Crash_07_banking_people |

### S16: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador de modulos (zz_sim_TRX_falla) | OK | HTTP 200 {"status":"accepted","moduleName":"zz_sim_TRX_falla","moduleExecutionId":"bebef3f4-ac30-4f46-bd09-56997b12e17c","n8nModuleExecutionId":"60680","operationDate":" |
| FUN | zz_sim_trxf_daily_format (etapa 1, DailyExecution) termina SUCCESS | OK | SUCCESS |
| FUN | zz_sim_trxf_enrichment (etapa 2, DailyExecution) termina FAILED | OK | FAILED |
| FUN | zz_sim_trxf_grouping (etapa 3) no se lanza | OK | sin metrica |
| INFO | Logs con moduleExecutionId por proceso | — | zz_sim_trxf_daily_format=38, zz_sim_trxf_enrichment=30 |
| INFO | Duracion del modulo | — | 1138 s |

## Corrida 2026-11-21T03:11:30.589Z

### S20: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador batch (2xx) | OK | HTTP 202 {"status":"ACCEPTED","message":"Batch Controller iniciado correctamente.","processCustomId":"dc74e57e-ecc9-47f6-9bef-59db9c30b705","moduleExecutionId":"71a18efc |
| FUN | El log del controlador queda FAILED (sellado por el ErrorHandler) | OK | {"status":"FAILED","updatedAtDate":"2026-11-21T00:00:00Z","updatedBy":"dataFAST_ErrorHandler","errorMessage":"invalid argument to $limit stage: Expected an integer: $limit: 0.5"} |
| FUN | El log lleva el motivo del error | OK | invalid argument to $limit stage: Expected an integer: $limit: 0.5 |
| FUN | La metrica queda FAILED | OK | {"currentProcessCustomId":"dc74e57e-ecc9-47f6-9bef-59db9c30b705","currentStatus":"FAILED","totalFailedCount":3} |
| FUN | Trazabilidad: updatedBy y updatedAtDate en el log sellado | OK | {"status":"FAILED","updatedAtDate":"2026-11-21T00:00:00Z","updatedBy":"dataFAST_ErrorHandler","errorMessage":"invalid argument to $limit stage: Expected an integer: $limit: 0.5"} |

> Nota (2026-11-21, R-NET1 paso 4, `dataFAST`): subido `dataFAST` beta 0.0.12 (46 nodos, con `Code_CheckDispatchFailures`). Regresión con el splitter nuevo: S08, S01 (trazabilidad en verde), S05 (478 s) y S16 (1138 s) pasan. S20 falló la primera vez en «La métrica queda FAILED» por sincronía del arnés (el ErrorHandler sella el log y la métrica unos segundos después; la métrica terminó FAILED, `totalFailedCount` 2, a las 02:42:47); S20 ahora espera a las dos y pasa. S14 se corrió después (ver nota siguiente). `Code_CheckDispatchFailures` (corte tras 3 fallos seguidos) solo está verificado en local.

## Corrida 2026-11-21T03:26:46.363Z

### S14: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador de modulos (zz_sim_TRX) | OK | HTTP 200 {"status":"accepted","moduleName":"zz_sim_TRX","moduleExecutionId":"6bb61650-a40f-4e06-9c57-717b470f1103","n8nModuleExecutionId":"60743","operationDate":"2026-1 |
| FUN | zz_sim_trx_m_daily_format (etapa 1, DailyExecution) termina SUCCESS | FALLA | FAILED |
| FUN | zz_sim_trx_m_enrichment (etapa 2, DailyExecution) termina SUCCESS | FALLA | sin metrica para este moduleExecutionId |
| FUN | zz_sim_trx_m_grouping (etapa 3, DailyExecution) termina SUCCESS | FALLA | sin metrica para este moduleExecutionId |
| INFO | Logs con moduleExecutionId por proceso | — | zz_sim_trx_m_daily_format=38, zz_sim_trx_m_enrichment=0, zz_sim_trx_m_grouping=0 |
| INFO | Duracion del modulo | — | 657 s |
| FUN | Las etapas corren en orden (ninguna empieza antes de que termine la anterior) | OK | ok |

## Corrida 2026-11-21T03:57:29.230Z

### S14: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador de modulos (zz_sim_TRX) | OK | HTTP 200 {"status":"accepted","moduleName":"zz_sim_TRX","moduleExecutionId":"521db037-9185-4ae3-a573-ab06ad407c20","n8nModuleExecutionId":"60748","operationDate":"2026-1 |
| FUN | zz_sim_trx_m_daily_format (etapa 1, DailyExecution) termina SUCCESS | OK | SUCCESS |
| FUN | zz_sim_trx_m_enrichment (etapa 2, DailyExecution) termina SUCCESS | OK | SUCCESS |
| FUN | zz_sim_trx_m_grouping (etapa 3, DailyExecution) termina SUCCESS | OK | SUCCESS |
| INFO | Logs con moduleExecutionId por proceso | — | zz_sim_trx_m_daily_format=38, zz_sim_trx_m_enrichment=30, zz_sim_trx_m_grouping=19 |
| INFO | Duracion del modulo | — | 1754 s |
| FUN | Las etapas corren en orden (ninguna empieza antes de que termine la anterior) | OK | ok |

> Nota (2026-11-21, S14 tras R-NET1): S14 pasa con el splitter y `dataFAST` nuevos: las tres etapas del módulo `zz_sim_TRX` terminan SUCCESS y en orden (1754 s; 38, 30 y 19 logs). La primera corrida falló porque se crearon por error ejecutores sin `_m_` (`zz_sim_trx_*`) en lugar de los que usa el módulo (`zz_sim_trx_m_*`): la etapa 1 recibió 404 en el despacho y, con el cambio del paso 3, el splitter selló esas operaciones como FAILED y siguió sin abortar el lote (el módulo terminó a los 657 s). Los ejecutores `zz_sim_trx_*` sí los usa S10.

## Corrida 2026-11-21T16:00:36.548Z

### S25: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Dos logs preparados: 07_banking_people QUEUED y otro PENDING | OK |  |
| FUN | El ejecutor acepta la llamada directa y devuelve su id de ejecucion | OK | HTTP 200 {"n8nExecutionId":"60857"} |
| FUN | El log queda FAILED, sellado por el ErrorHandler en el nivel 4 (con el id que dio la API) | FALLA | FAILED fallo de "07_banking_people" con comillas [line 2] dataFAST_ErrorHandler |
| FUN | El otro log del mismo proceso NO se toca (PENDING) | OK | PENDING |
| FUN | Code_EnrichPayload leyo la ejecucion caida con la API (apiContext, processCustomId y operacion) | OK | {"apiContext":true,"processCustomId":"zz_sim_s25_1795276735115","operationName":"07_banking_people","operationId":"6b01bfc1c37264e7e2b5bcf8","apiNote":null} |
| FUN | Segunda llamada con un _id inexistente aceptada | OK | HTTP 200 |
| FUN | Guarda de estado: el log PENDING sigue PENDING (el id inexistente no sello nada) | OK | FAILED, PENDING |

## Corrida 2026-11-21T16:31:55.999Z

### S25: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Dos logs preparados: 07_banking_people QUEUED y otro PENDING | OK |  |
| FUN | El ejecutor acepta la llamada directa y devuelve su id de ejecucion | OK | HTTP 200 {"n8nExecutionId":"60862"} |
| FUN | El log queda FAILED, sellado por el ErrorHandler (con el motivo del crash y la trazabilidad) | OK | FAILED fallo de "07_banking_people" con comillas [line 2] dataFAST_ErrorHandler |
| FUN | El otro log del mismo proceso NO se toca (PENDING) | OK | PENDING |
| FUN | Code_EnrichPayload leyo la ejecucion caida con la API (apiContext, processCustomId y operacion) | OK | {"apiContext":true,"processCustomId":"zz_sim_s25_1795276902835","operationName":"07_banking_people","operationId":"6b01c069f8a86a8d076e128d","apiNote":null} |
| FUN | Segunda llamada con un _id inexistente aceptada | OK | HTTP 200 |
| FUN | Guarda de estado: el log PENDING sigue PENDING (el id inexistente no sello nada) | OK | FAILED, PENDING |

### S05: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | Termina FAILED (sin operaciones en curso y cerrada por el orquestador) | OK | FAILED en 491 s |
| FUN | 07_banking_people sellada FAILED por el ErrorHandler | OK | FAILED: fallo de "07_banking_people" con comillas [line 2] |
| FUN | 12_consolidate_profile360_people no se despacha (PENDING) | OK | PENDING |
| FUN | Ninguna operacion queda QUEUED/RUNNING | OK | {"COMPLETED":22,"FAILED":1,"PENDING":1} |
| FUN | R-EH4: errorsHistory conserva la entrada del ErrorHandler con el mensaje del crash | OK | dataFAST_operations_zz_sim_mkt_profile360 / Code_Crash_07_banking_people |

### S20: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador batch (2xx) | OK | HTTP 202 {"status":"ACCEPTED","message":"Batch Controller iniciado correctamente.","processCustomId":"2c726e52-9bc9-4c84-856b-afef6c9d5459","moduleExecutionId":"7b08ab5b |
| FUN | El log del controlador queda FAILED (sellado por el ErrorHandler) | OK | {"status":"FAILED","updatedAtDate":"2026-11-21T00:00:00Z","updatedBy":"dataFAST_ErrorHandler","errorMessage":"invalid argument to $limit stage: Expected an integer: $limit: 0.5"} |
| FUN | El log lleva el motivo del error | OK | invalid argument to $limit stage: Expected an integer: $limit: 0.5 |
| FUN | La metrica queda FAILED | OK | {"currentProcessCustomId":"2c726e52-9bc9-4c84-856b-afef6c9d5459","currentStatus":"FAILED","totalFailedCount":4} |
| FUN | Trazabilidad: updatedBy y updatedAtDate en el log sellado | OK | {"status":"FAILED","updatedAtDate":"2026-11-21T00:00:00Z","updatedBy":"dataFAST_ErrorHandler","errorMessage":"invalid argument to $limit stage: Expected an integer: $limit: 0.5"} |

### S16: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador de modulos (zz_sim_TRX_falla) | OK | HTTP 200 {"status":"accepted","moduleName":"zz_sim_TRX_falla","moduleExecutionId":"e3adf570-70eb-4d00-ae06-5897d2d91732","n8nModuleExecutionId":"60895","operationDate":" |
| FUN | zz_sim_trxf_daily_format (etapa 1, DailyExecution) termina SUCCESS | OK | SUCCESS |
| FUN | zz_sim_trxf_enrichment (etapa 2, DailyExecution) termina FAILED | OK | FAILED |
| FUN | zz_sim_trxf_grouping (etapa 3) no se lanza | OK | sin metrica |
| INFO | Logs con moduleExecutionId por proceso | — | zz_sim_trxf_daily_format=38, zz_sim_trxf_enrichment=30 |
| INFO | Duracion del modulo | — | 1146 s |

## Corrida 2026-11-21T16:39:23.776Z

### S22: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador de modulos | OK | HTTP 200 {"status":"accepted","moduleName":"zz_sim_BADURL","moduleExecutionId":"c4b501b5-7f08-4d71-84e7-2f1af29d941e","n8nModuleExecutionId":"60955","operationDate":"202 |
| FUN | El proceso con URL valida arranca y termina SUCCESS | OK | SUCCESS |
| FUN | El proceso con URL inexistente no tiene metrica | OK |  |
| FUN | La ejecucion del modulo termina en error en Error_ModuleFailed (no antes, en HTTP_CallProcessExecutor) | OK |  60955 \| ? \| 2026-11-21T16:33:15.330Z -> 2026-11-21T16:39:07.221Z \| modo webhook    ultimo nodo: Error_ModuleFailed \| ERROR: El modulo zz_sim_BADURL (moduleExecutionId c4b501b5-7f08-4d71-84e7-2f1af29d941e) termino en FAILED. Procesos fallidos ["zz_sim_badurl_bad"]. Procesos completados ["zz_sim_badu |
| FUN | El mensaje nombra el proceso fallido y el completado | OK |  |
| FUN | La etapa tarda al menos 5 minutos en fallar (R-MOD1), no al instante | OK | 362 s |

> Nota (2026-11-21, C1): `dataFAST_ErrorHandler` beta 0.0.5 subido a n8n (27 nodos) con la credencial `n8nApi` existente (`n8n_api_claude_dev`). S25 pasa: `Code_EnrichPayload` leyó la ejecución caída con la API en ~1,4 s (`apiContext: true`, `processCustomId`, operación y `_id` correctos); el log de la llamada directa al ejecutor lo selló el nivel 1 (los ejecutores generados escriben su `n8nExecutionId`); la segunda llamada, con un `_id` inexistente, llegó al nivel 4 y la guarda de estado no selló el log PENDING. La primera corrida de S25 falló por una expectativa mía equivocada (esperaba el nivel 4), no por el workflow. S05, S20 y S16 pasan de regresión. Defecto corregido y resubido: en las caídas del orquestador de módulos el contexto tomaba el `processCustomId` y el proceso del primer proceso despachado; ahora solo toma el módulo y su `moduleExecutionId` (verificado con S22, ejecución 60957 del ErrorHandler: `processCustomId` y `processName` nulos, `moduleName: zz_sim_BADURL`).

## Corrida 2026-11-21T17:10:20.693Z

### S25: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Dos logs preparados: 07_banking_people QUEUED y otro PENDING | OK |  |
| FUN | El ejecutor acepta la llamada directa y devuelve su id de ejecucion | OK | HTTP 200 {"n8nExecutionId":"60959"} |
| FUN | El log queda FAILED, sellado por el ErrorHandler (tipo de fallo, motivo y trazabilidad) | OK | FAILED Operacion caida en su ejecutor: fallo de "07_banking_people" con comillas [line 2] dataFAST_ErrorHandler |
| FUN | El otro log del mismo proceso NO se toca (PENDING) | OK | PENDING |
| FUN | Code_AnalyzeExecution leyo la ejecucion caida con la API: rol EXECUTOR, proceso, operacion y clave de sellado | OK | {"apiContext":true,"role":"EXECUTOR","processCustomId":"zz_sim_s25_1795280915351","operationName":"07_banking_people","sealMode":"OPERATION_KEY","apiNote":null} |
| FUN | Segunda llamada con el mismo log (ya FAILED) aceptada | OK | HTTP 200 |
| FUN | Guarda de estado: no se vuelve a sellar el log FAILED ni se toca el PENDING | FALLA | FAILED 2026-11-21T17:09:27.752Z, PENDING |
| FUN | El ErrorHandler leyo la segunda caida y no selló nada (Code_BuildSeal sin logs) | FALLA |  |

## Corrida 2026-11-21T17:12:51.758Z

### S25: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Dos logs preparados: 07_banking_people QUEUED y otro PENDING | OK |  |
| FUN | El ejecutor acepta la llamada directa y devuelve su id de ejecucion | OK | HTTP 200 {"n8nExecutionId":"60964"} |
| FUN | El log queda FAILED, sellado por el ErrorHandler (tipo de fallo, motivo y trazabilidad) | OK | FAILED Operacion caida en su ejecutor: fallo de "07_banking_people" con comillas [line 2] dataFAST_ErrorHandler |
| FUN | El otro log del mismo proceso NO se toca (PENDING) | OK | PENDING |
| FUN | Code_AnalyzeExecution leyo la ejecucion caida con la API: rol EXECUTOR, proceso, operacion y clave de sellado | OK | {"apiContext":true,"role":"EXECUTOR","processCustomId":"zz_sim_s25_1795281068029","operationName":"07_banking_people","sealMode":"OPERATION_KEY","apiNote":null} |
| FUN | Segunda llamada con la misma clave de operacion (log ya FAILED) aceptada | OK | HTTP 200 |
| FUN | Guarda de estado: no se vuelve a sellar el log FAILED ni se toca el PENDING | OK | FAILED 2026-11-21T17:11:28.191Z, PENDING |
| FUN | El ErrorHandler leyo la segunda caida y no selló nada (Code_BuildSeal sin logs) | OK |  |

## Corrida 2026-11-21T17:47:17.620Z

### S05: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | Termina FAILED (sin operaciones en curso y cerrada por el orquestador) | OK | FAILED en 454 s |
| FUN | 07_banking_people sellada FAILED por el ErrorHandler | OK | FAILED: Operacion caida en su ejecutor: fallo de "07_banking_people" con comillas [line 2] |
| FUN | 12_consolidate_profile360_people no se despacha (PENDING) | OK | PENDING |
| FUN | Ninguna operacion queda QUEUED/RUNNING | OK | {"COMPLETED":22,"FAILED":1,"PENDING":1} |
| FUN | R-EH4: errorsHistory conserva la entrada del ErrorHandler con el mensaje del crash | FALLA | sin entrada del ErrorHandler; errorsHistory = Orchestrator_LogicalFailure, dataFAST_operations_zz_sim_mkt_profile360, Orchestrator_LogicalFailure, dataFAST_operations_zz_sim_mkt_profile360, Orchestrator_LogicalFailure, dataFAST_operations_zz_sim_mkt_profile360, Orchestrator_LogicalFailure, dataFAST_operations_zz_sim_mkt_profile360, Orchestrator_LogicalFailure, dataFAST_operations_zz_sim_mkt_profile360, Orchestrator_LogicalFailure |

### S20: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador batch (2xx) | OK | HTTP 202 {"status":"ACCEPTED","message":"Batch Controller iniciado correctamente.","processCustomId":"1651cbe2-8044-4e2a-b022-31829da674bb","moduleExecutionId":"c8875c3f |
| FUN | El log del controlador queda FAILED (sellado por el ErrorHandler) | OK | {"status":"FAILED","updatedAtDate":"2026-11-21T00:00:00Z","updatedBy":"dataFAST_ErrorHandler","errorMessage":"Controlador batch caido: invalid argument to $limit stage: Expected an integer: $limit: 0.5"} |
| FUN | El log lleva el motivo del error | OK | Controlador batch caido: invalid argument to $limit stage: Expected an integer: $limit: 0.5 |
| FUN | La metrica queda FAILED | OK | {"currentProcessCustomId":"1651cbe2-8044-4e2a-b022-31829da674bb","currentStatus":"FAILED","totalFailedCount":5} |
| FUN | Trazabilidad: updatedBy y updatedAtDate en el log sellado | OK | {"status":"FAILED","updatedAtDate":"2026-11-21T00:00:00Z","updatedBy":"dataFAST_ErrorHandler","errorMessage":"Controlador batch caido: invalid argument to $limit stage: Expected an integer: $limit: 0.5"} |

### S22: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador de modulos | OK | HTTP 200 {"status":"accepted","moduleName":"zz_sim_BADURL","moduleExecutionId":"0c881755-da25-4b8c-96e9-da702108f93b","n8nModuleExecutionId":"60998","operationDate":"202 |
| FUN | El proceso con URL valida arranca y termina SUCCESS | OK | SUCCESS |
| FUN | El proceso con URL inexistente no tiene metrica | OK |  |
| FUN | La ejecucion del modulo termina en error en Error_ModuleFailed (no antes, en HTTP_CallProcessExecutor) | OK |  60998 \| ? \| 2026-11-21T17:22:07.622Z -> 2026-11-21T17:27:58.836Z \| modo webhook    ultimo nodo: Error_ModuleFailed \| ERROR: El modulo zz_sim_BADURL (moduleExecutionId 0c881755-da25-4b8c-96e9-da702108f93b) termino en FAILED. Procesos fallidos ["zz_sim_badurl_bad"]. Procesos completados ["zz_sim_badu |
| FUN | El mensaje nombra el proceso fallido y el completado | OK |  |
| FUN | La etapa tarda al menos 5 minutos en fallar (R-MOD1), no al instante | OK | 363 s |

### S16: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador de modulos (zz_sim_TRX_falla) | OK | HTTP 200 {"status":"accepted","moduleName":"zz_sim_TRX_falla","moduleExecutionId":"07a63ab8-9501-497d-91e2-5f4e68629df9","n8nModuleExecutionId":"61001","operationDate":" |
| FUN | zz_sim_trxf_daily_format (etapa 1, DailyExecution) termina SUCCESS | OK | SUCCESS |
| FUN | zz_sim_trxf_enrichment (etapa 2, DailyExecution) termina FAILED | OK | FAILED |
| FUN | zz_sim_trxf_grouping (etapa 3) no se lanza | OK | sin metrica |
| INFO | Logs con moduleExecutionId por proceso | — | zz_sim_trxf_daily_format=38, zz_sim_trxf_enrichment=30 |
| INFO | Duracion del modulo | — | 1133 s |

## Corrida 2026-11-21T17:55:56.384Z

### S05: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK | OK | HTTP 200 |
| FUN | Termina FAILED (sin operaciones en curso y cerrada por el orquestador) | OK | FAILED en 462 s |
| FUN | 07_banking_people sellada FAILED por el ErrorHandler | OK | FAILED: Operacion caida en su ejecutor: fallo de "07_banking_people" con comillas [line 2] |
| FUN | 12_consolidate_profile360_people no se despacha (PENDING) | OK | PENDING |
| FUN | Ninguna operacion queda QUEUED/RUNNING | OK | {"COMPLETED":22,"FAILED":1,"PENDING":1} |
| FUN | R-EH4: errorsHistory conserva la entrada del ErrorHandler con el mensaje del crash | OK | dataFAST_operations_zz_sim_mkt_profile360 / Code_Crash_07_banking_people |

> Nota (2026-11-21, ErrorHandler simplificado beta 0.1.0): subido a n8n (12 nodos, respaldo previo). S25 pasa (la API de n8n clasifica la caída como `EXECUTOR` con su clave de sellado; se sella solo ese log; una segunda caída sobre un log ya FAILED no sella nada). S20 pasa (controlador batch sellado como «Controlador batch caido: …» y métrica FAILED). S22 y S16 pasan (las caídas de módulo solo avisan). S05 pasa tras ajustar mi comprobación de R-EH4: el log lleva ahora el tipo de fallo como prefijo («Operacion caida en su ejecutor: …») y `errorsHistory` guarda el error sin prefijo. La primera corrida de S25 falló por una premisa mía equivocada: el ejecutor vuelve a pasar el log a RUNNING (`UpdateToRunning` actualiza por `_id`), así que la segunda llamada usa un `_id` inexistente con la misma clave.

## Corrida 2026-11-21T19:38:55.999Z

### S18: PASA · trazabilidad 2/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK inmediato de little con n8nExecutionId | OK | HTTP 200 {"status":"accepted","n8nExecutionId":"61089","processName":"zz_sim_little","processCustomId":"fcf31c5e-43ca-497e-a174-6683e65c8a0a"} |
| FUN | Log de little COMPLETED | OK | COMPLETED |
| FUN | Metrica en SUCCESS (estado que entienden los orquestadores) | OK | SUCCESS |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 9.89 vs 9.8875 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | OK | ok |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S26: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Proceso inexistente: 404 con motivo, antes del ACK | OK | HTTP 404 {"status":"ERROR","message":"No existe el proceso 'zz_sim_no_existe' en Datafastprocess.","timestamp":"2026-11-21T13:25:51.438-05:00"} |
| FUN | processName hostil: 400 con motivo | OK | HTTP 400 {"status":"ERROR","message":"processName no es válido (solo letras, números y los símbolos _ . - y dos puntos; máximo 100 caracteres).","timestamp":"2026-11-21T |
| FUN | ACK del controlador (PROCESS zz_sim_little) | OK | HTTP 200 {"status":"accepted","targetType":"PROCESS","moduleName":null,"processName":"zz_sim_little","startDate":"2026-03-01","endDate":"2026-03-02","totalDates":2,"sequ |
| FUN | zz_sim_little: 2 fechas, una corrida por fecha, todas COMPLETED | OK | 2026-03-01:1, 2026-03-02:1 |
| FUN | zz_sim_little: una fecha a la vez, en orden | OK |  |
| FUN | zz_sim_little: todos los logs llevan la secuencia y el id de ejecucion del controlador | OK | 0 logs con otro n8nSequenceExecutionId |
| FUN | zz_sim_little: la metrica queda SUCCESS | OK | SUCCESS |
| FUN | ACK del controlador (PROCESS zz_sim_mkt_gestion) | OK | HTTP 200 {"status":"accepted","targetType":"PROCESS","moduleName":null,"processName":"zz_sim_mkt_gestion","startDate":"2026-03-01","endDate":"2026-03-02","totalDates":2, |
| FUN | zz_sim_mkt_gestion: 2 fechas, una corrida por fecha, todas COMPLETED | OK | 2026-03-01:24, 2026-03-02:24 |
| FUN | zz_sim_mkt_gestion: una fecha a la vez, en orden | OK |  |
| FUN | zz_sim_mkt_gestion: todos los logs llevan la secuencia y el id de ejecucion del controlador | OK | 0 logs con otro n8nSequenceExecutionId |
| FUN | zz_sim_mkt_gestion: la metrica queda SUCCESS | OK | SUCCESS |

### S10: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (PROCESS zz_sim_trx_enrichment) | OK | HTTP 200 {"status":"accepted","targetType":"PROCESS","moduleName":null,"processName":"zz_sim_trx_enrichment","startDate":"2026-01-01","endDate":"2026-01-03","totalDates" |
| FUN | 3 fechas, una corrida por fecha, todas COMPLETED | OK | 2026-01-01:30, 2026-01-02:30, 2026-01-03:30 |
| FUN | Una fecha a la vez, en orden | OK |  |

### S27: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (MODULE zz_sim_TRX_falla) | OK | HTTP 200 {"status":"accepted","targetType":"MODULE","moduleName":"zz_sim_TRX_falla","processName":null,"startDate":"2026-04-01","endDate":"2026-04-03","totalDates":3,"se |
| FUN | Fail-fast: solo se lanza la 1a fecha | OK | 1 corridas de modulo |
| FUN | El modulo tiene un moduleExecutionId propio (no STANDALONE) y sus procesos | OK | 71bd3cd2-7b09-4fe3-adda-1f14ee966986 zz_sim_trxf_daily_format,zz_sim_trxf_enrichment |
| FUN | Trazabilidad: todos los logs de la secuencia llevan el id de ejecucion del controlador | OK | {"total":68,"sinN8nSeq":0,"sinN8nModule":0,"otroModulo":0,"sinNombreModulo":0} |
| FUN | Trazabilidad: todos llevan n8nModuleExecutionId, el mismo moduleExecutionId y el nombre del modulo | OK | {"total":68,"sinN8nSeq":0,"sinN8nModule":0,"otroModulo":0,"sinNombreModulo":0} |
| FUN | Aviso fail-fast del controlador de fechas: rol, modulo, fecha y motivo | FALLA | no se encontro la ejecucion del ErrorHandler |
| FUN | Aviso de la ejecucion caida del modulo (A5): rol MODULE_ORCHESTRATOR con su moduleExecutionId, sin sellar nada | FALLA | no se encontro la ejecucion del ErrorHandler |

## Corrida 2026-11-21T20:06:45.315Z

### S27: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (MODULE zz_sim_TRX_falla) | OK | HTTP 200 {"status":"accepted","targetType":"MODULE","moduleName":"zz_sim_TRX_falla","processName":null,"startDate":"2026-04-01","endDate":"2026-04-03","totalDates":3,"se |
| FUN | Fail-fast: solo se lanza la 1a fecha | OK | 1 corridas de modulo |
| FUN | El modulo tiene un moduleExecutionId propio (no STANDALONE) y sus procesos | OK | d4703a81-44cd-4dc5-843d-3424808ee13e zz_sim_trxf_enrichment,zz_sim_trxf_daily_format |
| FUN | Trazabilidad: todos los logs de la secuencia llevan el id de ejecucion del controlador | OK | {"total":68,"sinN8nSeq":0,"sinN8nModule":0,"otroModulo":0,"sinNombreModulo":0} |
| FUN | Trazabilidad: todos llevan n8nModuleExecutionId, el mismo moduleExecutionId y el nombre del modulo | OK | {"total":68,"sinN8nSeq":0,"sinN8nModule":0,"otroModulo":0,"sinNombreModulo":0} |
| FUN | Aviso fail-fast del controlador de fechas: rol, modulo, fecha y motivo | FALLA | no se encontro la ejecucion del ErrorHandler |
| FUN | Aviso de la ejecucion caida del modulo (A5): rol MODULE_ORCHESTRATOR con su moduleExecutionId, sin sellar nada | OK | {"role":"MODULE_ORCHESTRATOR","moduleName":"zz_sim_TRX_falla","sealQuery":null} |

## Corrida 2026-11-21T20:34:45.440Z

### S10b: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (PROCESS zz_sim_mkt_email_result) | OK | HTTP 200 {"status":"accepted","targetType":"PROCESS","moduleName":null,"processName":"zz_sim_mkt_email_result","startDate":"2026-01-01","endDate":"2026-01-03","totalDate |
| FUN | Fail-fast: solo se lanza la 1a fecha | OK | 1 corridas |
| FUN | Aviso fail-fast en el ErrorHandler: rol, proceso, fecha y motivo (no vacio) | OK | {"role":"DATES_CONTROLLER","processName":"zz_sim_mkt_email_result","operationDate":"2026-01-01","msg":"[Fail-Fast Secuencial] Fecha 2026-01-01 (1/3) falló. [FAILED] Dependencia rota: hay operaciones FAIL"} |

## Corrida 2026-11-21T20:57:32.656Z

### S27: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (MODULE zz_sim_TRX_falla) | OK | HTTP 200 {"status":"accepted","targetType":"MODULE","moduleName":"zz_sim_TRX_falla","processName":null,"startDate":"2026-04-01","endDate":"2026-04-03","totalDates":3,"se |
| FUN | Fail-fast: solo se lanza la 1a fecha | OK | 1 corridas de modulo |
| FUN | El modulo tiene un moduleExecutionId propio (no STANDALONE) y sus procesos | OK | e389830c-7ef5-4ca8-96a2-6b0e08bdddb2 zz_sim_trxf_daily_format,zz_sim_trxf_enrichment |
| FUN | Trazabilidad: todos los logs de la secuencia llevan el id de ejecucion del controlador | OK | {"total":68,"sinN8nSeq":0,"sinN8nModule":0,"otroModulo":0,"sinNombreModulo":0} |
| FUN | Trazabilidad: todos llevan n8nModuleExecutionId, el mismo moduleExecutionId y el nombre del modulo | OK | {"total":68,"sinN8nSeq":0,"sinN8nModule":0,"otroModulo":0,"sinNombreModulo":0} |
| FUN | Aviso fail-fast del controlador de fechas: rol, modulo, fecha y motivo | OK | {"role":"DATES_CONTROLLER","moduleName":"zz_sim_TRX_falla","operationDate":"2026-04-01","msg":"[Fail-Fast Secuencial] Fecha 2026-04-01 (1/3) falló. [FAILED] Dependencia rota: hay operaciones FAILED sin cómputo activ"} |
| FUN | Aviso de la ejecucion caida del modulo (A5): rol MODULE_ORCHESTRATOR con su moduleExecutionId, sin sellar nada | OK | {"role":"MODULE_ORCHESTRATOR","moduleName":"zz_sim_TRX_falla","sealQuery":null} |

> Nota (2026-11-21, Fase D): subidos el controlador de fechas (beta 0.0.7) y la plantilla `little`. S18, S26 (fechas sobre `little` y `collection_management`: 404 y 400 antes del ACK, una corrida por fecha, en orden, con la secuencia en todos los logs y la métrica SUCCESS), S10 y S10b pasan. S27 (fechas → módulo → proceso) pasa: fail-fast con solo la 1a fecha, los 68 logs con `sequenceExecutionId`, `n8nSequenceExecutionId`, `moduleExecutionId`, `n8nModuleExecutionId` y nombre del módulo, y los dos avisos del ErrorHandler (`DATES_CONTROLLER` del controlador de fechas y `MODULE_ORCHESTRATOR` de la ejecución caída del módulo, sin sellar nada). D1 encontró que el aviso fail-fast llegaba vacío al ErrorHandler («Fecha null (1/null)»): el nodo `ExecuteWorkflow_TriggerAlert` tenía todos los campos `removed`. Mi primer arreglo (`autoMapInputData` con `value: null`) hizo que n8n rechazara el nodo y el aviso no llegara (ejecución 61318, oculto por `continueRegularOutput`); con `value: {}` funciona (S10b y S27). La primera corrida de S27 falló además por mi arnés: `n8nGet` usaba el buffer de 1 MB de `spawnSync` y no leía las ejecuciones con datos.

## Corrida 2026-11-21T22:41:41.067Z

### S28: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Sembrados: 2 logs sin actividad hace 40 min (RUNNING y PENDING), 1 log reciente y 2 metricas RUNNING | OK |  |
| INFO | Espera hasta el sellado (s) | — | 1088 |
| FUN | Los dos logs sin actividad pasan a FAILED, con el motivo del reconciliador y su ejecucion caida | FALLA | ["PENDING ","RUNNING "] |
| FUN | La metrica del proceso se cierra FAILED (su orquestador no existe) con el error en errorsHistory | FALLA | RUNNING |
| FUN | Guarda de actividad reciente: el log reciente sigue RUNNING y su metrica RUNNING | OK | RUNNING RUNNING |
| FUN | La ejecucion del cron del ErrorHandler lo hizo: confirmo las candidatas con la API (404) y envio el aviso | FALLA | no se encontro la ejecucion por cron |

## Corrida 2026-11-21T22:51:57.258Z

### S28: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Sembrados: 2 logs sin actividad hace 40 min (RUNNING y PENDING), 1 log reciente y 2 metricas RUNNING | OK |  |
| INFO | Espera hasta el sellado (s) | — | 487 |
| FUN | Los dos logs sin actividad pasan a FAILED, con el motivo del reconciliador y su ejecucion caida | OK | ["FAILED Reconciliador. Ejecuciones responsables caidas sin sellar - 59299 (inexistente), 59423 (inexistente), 59590 (inexistente","FAILED Reconciliador. Ejecuciones responsables caidas sin sellar - 59299 (inexistente), 59423 (inexistente), 59590 (inexistente"] |
| FUN | La metrica del proceso se cierra FAILED (su orquestador no existe) con el error en errorsHistory | FALLA | RUNNING |
| FUN | Guarda de actividad reciente: el log reciente sigue RUNNING y su metrica RUNNING | OK | RUNNING RUNNING |
| FUN | La ejecucion del cron del ErrorHandler lo hizo: confirmo las candidatas con la API (404) y envio el aviso | FALLA | no se encontro la ejecucion por cron |

## Corrida 2026-11-21T23:01:19.111Z

### S28: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Sembrados: 2 logs sin actividad hace 40 min (RUNNING y PENDING), 1 log reciente y 2 metricas RUNNING | OK |  |
| INFO | Espera hasta el sellado (s) | — | 511 |
| FUN | Los dos logs sin actividad pasan a FAILED, con el motivo del reconciliador y su ejecucion caida | OK | ["FAILED Reconciliador. Ejecuciones responsables caidas sin sellar - 999999991 (inexistente), 999999992 (inexistente).","FAILED Reconciliador. Ejecuciones responsables caidas sin sellar - 999999991 (inexistente), 999999992 (inexistente)."] |
| FUN | La metrica del proceso se cierra FAILED (su orquestador no existe) con el error en errorsHistory | OK | FAILED |
| FUN | Guarda de actividad reciente: el log reciente sigue RUNNING y su metrica RUNNING | OK | RUNNING RUNNING |
| FUN | La ejecucion del cron del ErrorHandler lo hizo: confirmo las candidatas con la API (404) y envio el aviso | OK |  |

## Corrida 2026-11-21T23:12:28.770Z

### S01: PASA · trazabilidad 2/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador con processCustomId | OK | HTTP 200 {"status":"accepted","n8nExecutionId":"61457","processCustomId":"d893e43d-8f42-4d89-a718-7bcb3e30f103","mode":"NEW"} |
| FUN | Termina SUCCESS | OK | SUCCESS en 187 s |
| FUN | A4: una corrida NEW conserva totalRetriesCount y retryHistory | OK | totalRetriesCount 1 -> 1; retryHistory 1 -> 1 |
| FUN | Logs: 4 COMPLETED + 1 SKIPPED | OK | {"COMPLETED":4,"SKIPPED":1} |
| FUN | durationSeconds double en los COMPLETED | OK |  |
| FUN | Ninguna operacion empieza antes de que terminen sus dependencias | OK | ok |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 147.72 vs 147.72363636363636 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | OK | ok |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S25: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Dos logs preparados: 07_banking_people QUEUED y otro PENDING | OK |  |
| FUN | El ejecutor acepta la llamada directa y devuelve su id de ejecucion | OK | HTTP 200 {"n8nExecutionId":"61465"} |
| FUN | El log queda FAILED, sellado por el ErrorHandler (tipo de fallo, motivo y trazabilidad) | OK | FAILED Operacion caida en su ejecutor: fallo de "07_banking_people" con comillas [line 2] dataFAST_ErrorHandler |
| FUN | El otro log del mismo proceso NO se toca (PENDING) | OK | PENDING |
| FUN | Code_AnalyzeExecution leyo la ejecucion caida con la API: rol EXECUTOR, proceso, operacion y clave de sellado | OK | {"apiContext":true,"role":"EXECUTOR","processCustomId":"zz_sim_s25_1795302320008","operationName":"07_banking_people","sealMode":"OPERATION_KEY","apiNote":null} |
| FUN | Segunda llamada con la misma clave de operacion (log ya FAILED) aceptada | OK | HTTP 200 |
| FUN | Guarda de estado: no se vuelve a sellar el log FAILED ni se toca el PENDING | OK | FAILED 2026-11-21T23:05:40.644Z, PENDING |
| FUN | El ErrorHandler leyo la segunda caida y no selló nada (Code_BuildSeal sin logs) | OK |  |

### S10b: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (PROCESS zz_sim_mkt_email_result) | OK | HTTP 200 {"status":"accepted","targetType":"PROCESS","moduleName":null,"processName":"zz_sim_mkt_email_result","startDate":"2026-01-01","endDate":"2026-01-03","totalDate |
| FUN | Fail-fast: solo se lanza la 1a fecha | OK | 1 corridas |
| FUN | Aviso fail-fast en el ErrorHandler: rol, proceso, fecha y motivo (no vacio) | OK | {"role":"DATES_CONTROLLER","processName":"zz_sim_mkt_email_result","operationDate":"2026-01-01","msg":"[Fail-Fast Secuencial] Fecha 2026-01-01 (1/3) falló. [FAILED] Dependencia rota: hay operaciones FAIL"} |

## Corrida 2026-11-22T00:42:25.913Z

### S10: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (PROCESS zz_sim_trx_enrichment) | OK | HTTP 200 {"status":"accepted","targetType":"PROCESS","moduleName":null,"processName":"zz_sim_trx_enrichment","startDate":"2026-01-01","endDate":"2026-01-03","totalDates" |
| FUN | 3 fechas, una corrida por fecha, todas COMPLETED | OK | 2026-01-01:30, 2026-01-02:30, 2026-01-03:30 |
| FUN | Una fecha a la vez, en orden | OK |  |

### S10b: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (PROCESS zz_sim_mkt_email_result) | OK | HTTP 200 {"status":"accepted","targetType":"PROCESS","moduleName":null,"processName":"zz_sim_mkt_email_result","startDate":"2026-01-01","endDate":"2026-01-03","totalDate |
| FUN | Fail-fast: solo se lanza la 1a fecha | OK | 1 corridas |
| FUN | Aviso fail-fast en el ErrorHandler: rol, proceso, fecha y motivo (no vacio) | OK | {"role":"DATES_CONTROLLER","processName":"zz_sim_mkt_email_result","operationDate":"2026-01-01","msg":"[Fail-Fast Secuencial] Fecha 2026-01-01 (1/3) falló. [FAILED] Dependencia rota: hay operaciones FAIL"} |

### S11: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador batch (2xx) | OK | HTTP 202 {"status":"ACCEPTED","message":"Batch Controller iniciado correctamente.","processCustomId":"f2964c07-d799-43ef-b1c7-5a4097bac1a6","moduleExecutionId":"de7065e4 |
| FUN | Controlador COMPLETED | OK | COMPLETED |
| FUN | 10 lotes COMPLETED | FALLA | [{"_id":"RUNNING","n":1},{"_id":"COMPLETED","n":9}] |
| FUN | Todos los documentos PROCESSED | OK | 500/500 |
| FUN | Metrica cerrada | FALLA | RUNNING |

### S16: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador de modulos (zz_sim_TRX_falla) | OK | HTTP 200 {"status":"accepted","moduleName":"zz_sim_TRX_falla","moduleExecutionId":"b6042a68-9a3a-454d-9477-90357358ee7f","n8nModuleExecutionId":"61615","operationDate":" |
| FUN | zz_sim_trxf_daily_format (etapa 1, DailyExecution) termina SUCCESS | OK | SUCCESS |
| FUN | zz_sim_trxf_enrichment (etapa 2, DailyExecution) termina FAILED | OK | FAILED |
| FUN | zz_sim_trxf_grouping (etapa 3) no se lanza | OK | sin metrica |
| INFO | Logs con moduleExecutionId por proceso | — | zz_sim_trxf_daily_format=38, zz_sim_trxf_enrichment=30 |
| INFO | Duracion del modulo | — | 1137 s |

### S18: PASA · trazabilidad 2/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK inmediato de little con n8nExecutionId | OK | HTTP 200 {"status":"accepted","n8nExecutionId":"61676","processName":"zz_sim_little","processCustomId":"e9e9d650-d055-4be7-b901-f28adacd7aab"} |
| FUN | Log de little COMPLETED | OK | COMPLETED |
| FUN | Metrica en SUCCESS (estado que entienden los orquestadores) | OK | SUCCESS |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 10.36 vs 10.361428571428572 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | OK | ok |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S26: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Proceso inexistente: 404 con motivo, antes del ACK | OK | HTTP 404 {"status":"ERROR","message":"No existe el proceso 'zz_sim_no_existe' en Datafastprocess.","timestamp":"2026-11-21T19:24:48.479-05:00"} |
| FUN | processName hostil: 400 con motivo | OK | HTTP 400 {"status":"ERROR","message":"processName no es válido (solo letras, números y los símbolos _ . - y dos puntos; máximo 100 caracteres).","timestamp":"2026-11-21T |
| FUN | ACK del controlador (PROCESS zz_sim_little) | OK | HTTP 200 {"status":"accepted","targetType":"PROCESS","moduleName":null,"processName":"zz_sim_little","startDate":"2026-03-01","endDate":"2026-03-02","totalDates":2,"sequ |
| FUN | zz_sim_little: 2 fechas, una corrida por fecha, todas COMPLETED | OK | 2026-03-01:1, 2026-03-02:1 |
| FUN | zz_sim_little: una fecha a la vez, en orden | OK |  |
| FUN | zz_sim_little: todos los logs llevan la secuencia y el id de ejecucion del controlador | OK | 0 logs con otro n8nSequenceExecutionId |
| FUN | zz_sim_little: la metrica queda SUCCESS | OK | SUCCESS |
| FUN | ACK del controlador (PROCESS zz_sim_mkt_gestion) | OK | HTTP 200 {"status":"accepted","targetType":"PROCESS","moduleName":null,"processName":"zz_sim_mkt_gestion","startDate":"2026-03-01","endDate":"2026-03-02","totalDates":2, |
| FUN | zz_sim_mkt_gestion: 2 fechas, una corrida por fecha, todas COMPLETED | OK | 2026-03-01:24, 2026-03-02:24 |
| FUN | zz_sim_mkt_gestion: una fecha a la vez, en orden | OK |  |
| FUN | zz_sim_mkt_gestion: todos los logs llevan la secuencia y el id de ejecucion del controlador | OK | 0 logs con otro n8nSequenceExecutionId |
| FUN | zz_sim_mkt_gestion: la metrica queda SUCCESS | OK | SUCCESS |

### S27: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (MODULE zz_sim_TRX_falla) | FALLA | HTTP 0  |

## Corrida 2026-11-22T01:09:06.956Z

### S27: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (MODULE zz_sim_TRX_falla) | OK | HTTP 200 {"status":"accepted","targetType":"MODULE","moduleName":"zz_sim_TRX_falla","processName":null,"startDate":"2026-04-01","endDate":"2026-04-03","totalDates":3,"se |
| FUN | Fail-fast: solo se lanza la 1a fecha | OK | 1 corridas de modulo |
| FUN | El modulo tiene un moduleExecutionId propio (no STANDALONE) y sus procesos | OK | df014cb5-f8cf-4fa6-a732-3e2f995af7b6 zz_sim_trxf_enrichment,zz_sim_trxf_daily_format |
| FUN | Trazabilidad: todos los logs de la secuencia llevan el id de ejecucion del controlador | OK | {"total":68,"sinN8nSeq":0,"sinN8nModule":0,"otroModulo":0,"sinNombreModulo":0} |
| FUN | Trazabilidad: todos llevan n8nModuleExecutionId, el mismo moduleExecutionId y el nombre del modulo | OK | {"total":68,"sinN8nSeq":0,"sinN8nModule":0,"otroModulo":0,"sinNombreModulo":0} |
| FUN | Aviso fail-fast del controlador de fechas: rol, modulo, fecha y motivo | OK | {"role":"DATES_CONTROLLER","moduleName":"zz_sim_TRX_falla","operationDate":"2026-04-01","msg":"[Fail-Fast Secuencial] Fecha 2026-04-01 (1/3) falló. [FAILED] Dependencia rota: hay operaciones FAILED sin cómputo activ"} |
| FUN | Aviso de la ejecucion caida del modulo (A5): rol MODULE_ORCHESTRATOR con su moduleExecutionId, sin sellar nada | OK | {"role":"MODULE_ORCHESTRATOR","moduleName":"zz_sim_TRX_falla","sealQuery":null} |

## Corrida 2026-11-22T01:12:51.084Z

### S11: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador batch (2xx) | OK | HTTP 202 {"status":"ACCEPTED","message":"Batch Controller iniciado correctamente.","processCustomId":"b4ff6640-7df1-48e5-954d-ced574c953a9","moduleExecutionId":"767f9aa7 |
| FUN | Controlador COMPLETED | OK | COMPLETED |
| FUN | 10 lotes COMPLETED | OK | [{"_id":"COMPLETED","n":10}] |
| FUN | Todos los documentos PROCESSED | OK | 500/500 |
| FUN | Metrica cerrada | OK | SUCCESS |

## Corrida 2026-11-22T04:23:55.332Z

### S10: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (PROCESS zz_sim_trx_enrichment) | OK | HTTP 200 {"status":"accepted","targetType":"PROCESS","moduleName":null,"processName":"zz_sim_trx_enrichment","startDate":"2026-01-01","endDate":"2026-01-03","totalDates" |
| FUN | 3 fechas, una corrida por fecha, todas COMPLETED | OK | 2026-01-01:30, 2026-01-02:30, 2026-01-03:30 |
| FUN | Una fecha a la vez, en orden | OK |  |

### S26: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Proceso inexistente: 404 con motivo, antes del ACK | OK | HTTP 404 {"status":"ERROR","message":"No existe el proceso 'zz_sim_no_existe' en Datafastprocess.","timestamp":"2026-11-21T22:48:28.769-05:00"} |
| FUN | processName hostil: 400 con motivo | OK | HTTP 400 {"status":"ERROR","message":"processName no es válido (solo letras, números y los símbolos _ . - y dos puntos; máximo 100 caracteres).","timestamp":"2026-11-21T |
| FUN | ACK del controlador (PROCESS zz_sim_little) | OK | HTTP 200 {"status":"accepted","targetType":"PROCESS","moduleName":null,"processName":"zz_sim_little","startDate":"2026-03-01","endDate":"2026-03-02","totalDates":2,"sequ |
| FUN | zz_sim_little: 2 fechas, una corrida por fecha, todas COMPLETED | OK | 2026-03-01:1, 2026-03-02:1 |
| FUN | zz_sim_little: una fecha a la vez, en orden | OK |  |
| FUN | zz_sim_little: todos los logs llevan la secuencia y el id de ejecucion del controlador | OK | 0 logs con otro n8nSequenceExecutionId |
| FUN | zz_sim_little: la metrica queda SUCCESS | OK | SUCCESS |
| FUN | ACK del controlador (PROCESS zz_sim_mkt_gestion) | OK | HTTP 200 {"status":"accepted","targetType":"PROCESS","moduleName":null,"processName":"zz_sim_mkt_gestion","startDate":"2026-03-01","endDate":"2026-03-02","totalDates":2, |
| FUN | zz_sim_mkt_gestion: 2 fechas, una corrida por fecha, todas COMPLETED | OK | 2026-03-01:24, 2026-03-02:24 |
| FUN | zz_sim_mkt_gestion: una fecha a la vez, en orden | OK |  |
| FUN | zz_sim_mkt_gestion: todos los logs llevan la secuencia y el id de ejecucion del controlador | OK | 0 logs con otro n8nSequenceExecutionId |
| FUN | zz_sim_mkt_gestion: la metrica queda SUCCESS | OK | SUCCESS |

### S27: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (MODULE zz_sim_TRX_falla) | OK | HTTP 200 {"status":"accepted","targetType":"MODULE","moduleName":"zz_sim_TRX_falla","processName":null,"startDate":"2026-04-01","endDate":"2026-04-03","totalDates":3,"se |
| FUN | Fail-fast: solo se lanza la 1a fecha | OK | 1 corridas de modulo |
| FUN | El modulo tiene un moduleExecutionId propio (no STANDALONE) y sus procesos | OK | ea8cc17c-7086-441e-ac97-81313455d8b8 zz_sim_trxf_daily_format,zz_sim_trxf_enrichment |
| FUN | Trazabilidad: todos los logs de la secuencia llevan el id de ejecucion del controlador | OK | {"total":68,"sinN8nSeq":0,"sinN8nModule":0,"otroModulo":0,"sinNombreModulo":0} |
| FUN | Trazabilidad: todos llevan n8nModuleExecutionId, el mismo moduleExecutionId y el nombre del modulo | OK | {"total":68,"sinN8nSeq":0,"sinN8nModule":0,"otroModulo":0,"sinNombreModulo":0} |
| FUN | Aviso fail-fast del controlador de fechas: rol, modulo, fecha y motivo | OK | {"role":"DATES_CONTROLLER","moduleName":"zz_sim_TRX_falla","operationDate":"2026-04-01","msg":"[Fail-Fast Secuencial] Fecha 2026-04-01 (1/3) falló. [FAILED] Dependencia rota: hay operaciones FAILED sin cómputo activ"} |
| FUN | Aviso de la ejecucion caida del modulo (A5): rol MODULE_ORCHESTRATOR con su moduleExecutionId, sin sellar nada | OK | {"role":"MODULE_ORCHESTRATOR","moduleName":"zz_sim_TRX_falla","sealQuery":null} |

## Corrida 2026-11-22T05:55:18.596Z

### S01: PASA · trazabilidad 2/2

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador con processCustomId | OK | HTTP 200 {"status":"accepted","n8nExecutionId":"62383","processCustomId":"fee36e8e-5d62-4e20-87e6-8200b754015a","mode":"NEW"} |
| FUN | Termina SUCCESS | OK | SUCCESS en 202 s |
| FUN | A4: una corrida NEW conserva totalRetriesCount y retryHistory | OK | totalRetriesCount 1 -> 1; retryHistory 1 -> 1 |
| FUN | Logs: 4 COMPLETED + 1 SKIPPED | OK | {"COMPLETED":4,"SKIPPED":1} |
| FUN | durationSeconds double en los COMPLETED | OK |  |
| FUN | Ninguna operacion empieza antes de que terminen sus dependencias | OK | ok |
| FUN | lastExecutionDurationSeconds es double | OK | double |
| FUN | totalDurationSecondsSum es double | OK | double |
| FUN | averageDurationSeconds = suma / exitos | OK | 153.94 vs 153.9406666666667 |
| TRZ | Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy) | OK | ok |
| TRZ | Trazabilidad en la metrica | OK | ok |

### S25: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Dos logs preparados: 07_banking_people QUEUED y otro PENDING | OK |  |
| FUN | El ejecutor acepta la llamada directa y devuelve su id de ejecucion | OK | HTTP 200 {"n8nExecutionId":"62392"} |
| FUN | El log queda FAILED, sellado por el ErrorHandler (tipo de fallo, motivo y trazabilidad) | OK | FAILED Operacion caida en su ejecutor: fallo de "07_banking_people" con comillas [line 2] dataFAST_ErrorHandler |
| FUN | El otro log del mismo proceso NO se toca (PENDING) | OK | PENDING |
| FUN | Code_AnalyzeExecution leyo la ejecucion caida con la API: rol EXECUTOR, proceso, operacion y clave de sellado | OK | {"apiContext":true,"role":"EXECUTOR","processCustomId":"zz_sim_s25_1795324340321","operationName":"07_banking_people","sealMode":"OPERATION_KEY","apiNote":null} |
| FUN | Segunda llamada con la misma clave de operacion (log ya FAILED) aceptada | OK | HTTP 200 |
| FUN | Guarda de estado: no se vuelve a sellar el log FAILED ni se toca el PENDING | OK | FAILED 2026-11-22T05:12:41.398Z, PENDING |
| FUN | El ErrorHandler leyo la segunda caida y no selló nada (Code_BuildSeal sin logs) | OK |  |

### S28: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | Sembrados: 2 logs sin actividad hace 40 min (RUNNING y PENDING), 1 log reciente y 2 metricas RUNNING | OK |  |
| INFO | Espera hasta el sellado (s) | — | 369 |
| FUN | Los dos logs sin actividad pasan a FAILED, con el motivo del reconciliador y su ejecucion caida | OK | ["FAILED Reconciliador. Ejecuciones responsables caidas sin sellar - 999999991 (inexistente), 999999992 (inexistente).","FAILED Reconciliador. Ejecuciones responsables caidas sin sellar - 999999991 (inexistente), 999999992 (inexistente)."] |
| FUN | La metrica del proceso se cierra FAILED (su orquestador no existe) con el error en errorsHistory | OK | FAILED |
| FUN | Guarda de actividad reciente: el log reciente sigue RUNNING y su metrica RUNNING | OK | RUNNING RUNNING |
| FUN | La ejecucion del cron del ErrorHandler lo hizo: confirmo las candidatas con la API (404) y envio el aviso | OK |  |

### S10: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador (PROCESS zz_sim_trx_enrichment) | OK | HTTP 200 {"status":"accepted","targetType":"PROCESS","moduleName":null,"processName":"zz_sim_trx_enrichment","startDate":"2026-01-01","endDate":"2026-01-03","totalDates" |
| FUN | 3 fechas, una corrida por fecha, todas COMPLETED | OK | 2026-01-01:30, 2026-01-02:30, 2026-01-03:30 |
| FUN | Una fecha a la vez, en orden | OK |  |

## Corrida 2026-11-23T18:08:27.692Z

### S11: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador batch (2xx) | OK | HTTP 202 {"status":"ACCEPTED","n8nExecutionId":"62737","message":"Batch Controller iniciado correctamente.","processCustomId":"64e684a8-03e4-42b0-8f98-64a1493579db","mod |
| FUN | Controlador COMPLETED | OK | COMPLETED |
| FUN | 10 lotes COMPLETED | OK | [{"_id":"COMPLETED","n":10}] |
| FUN | Todos los documentos PROCESSED | OK | 500/500 |
| FUN | Metrica cerrada | OK | SUCCESS |
| FUN | R-BATCH2: el controlador cierra despues de su ultimo worker | OK | {"ctrlEnd":"2026-11-23T17:56:43.202Z","lastEnd":"2026-11-23T17:56:18.719Z"} |

### S29: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador batch (2xx) | OK | HTTP 202 {"status":"ACCEPTED","n8nExecutionId":"62748","message":"Batch Controller iniciado correctamente.","processCustomId":"9fb1477f-05d4-4ee7-8362-30ad706bccbd","mod |
| FUN | 3 lotes lanzados: 2 COMPLETED y 1 FAILED | OK | ["0:COMPLETED","1:FAILED","2:COMPLETED"] |
| FUN | El log del controlador queda FAILED con batchesFailed 1 y el motivo | OK | {"status":"FAILED","batchesLaunched":3,"batchesFailed":1,"endTimestamp":"2026-11-23T17:58:54.981Z","errorMessage":"1 de 3 lotes fallaron (batchIndex 1)"} |
| FUN | El controlador cierra despues de que terminaran todos sus workers | OK | {"ctrlEnd":"2026-11-23T17:58:54.981Z","lastEnd":"2026-11-23T17:58:30.463Z"} |
| FUN | La metrica queda FAILED para esta corrida | OK | {"currentProcessCustomId":"9fb1477f-05d4-4ee7-8362-30ad706bccbd","currentStatus":"FAILED","errorsHistory":[{"processCustomId":"9fb1477f-05d4-4ee7-8362-30ad706bccbd","operationName":"dataFAST_template_datafast_batch","nodeName":"MongoDB_ExecuteBatchBusinessPipeline","message":"PlanExecutor error during aggregation :: caused by :: Document failed validation","timestamp":"2026-11-23T17:58:25.031Z"}],"totalFailedCount":1} |
| FUN | totalFailedCount sube exactamente 1 (el cierre no duplica el fallo que ya anoto el ErrorHandler) | OK | antes 0, ahora 1 |

### S20: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del controlador batch (2xx) | OK | HTTP 202 {"status":"ACCEPTED","n8nExecutionId":"62753","message":"Batch Controller iniciado correctamente.","processCustomId":"0df2ee9e-b409-419a-b5d3-bb2886f005f2","mod |
| FUN | El log del controlador queda FAILED (sellado por el ErrorHandler) | OK | {"status":"FAILED","updatedAtDate":"2026-11-23T00:00:00Z","updatedBy":"dataFAST_ErrorHandler","errorMessage":"Controlador batch caido: invalid argument to $limit stage: Expected an integer: $limit: 0.5"} |
| FUN | El log lleva el motivo del error | OK | Controlador batch caido: invalid argument to $limit stage: Expected an integer: $limit: 0.5 |
| FUN | La metrica queda FAILED | OK | {"currentProcessCustomId":"0df2ee9e-b409-419a-b5d3-bb2886f005f2","currentStatus":"FAILED","totalFailedCount":7} |
| FUN | Trazabilidad: updatedBy y updatedAtDate en el log sellado | OK | {"status":"FAILED","updatedAtDate":"2026-11-23T00:00:00Z","updatedBy":"dataFAST_ErrorHandler","errorMessage":"Controlador batch caido: invalid argument to $limit stage: Expected an integer: $limit: 0.5"} |

### S15: FALLA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador de modulos (zz_sim_MKT) | OK | HTTP 200 {"status":"accepted","moduleName":"zz_sim_MKT","moduleExecutionId":"23136dbe-de69-45ea-9846-4c3e68556fdf","n8nModuleExecutionId":"62756","operationDate":"2026-1 |
| FUN | zz_sim_mkt_m_webhook_batch (etapa 1, Batch) termina SUCCESS | OK | SUCCESS |
| FUN | zz_sim_mkt_m_email_result (etapa 2, DailyExecution) termina SUCCESS | FALLA | FAILED |
| FUN | zz_sim_mkt_m_gestion (etapa 3, CollectionManagement) termina SUCCESS | FALLA | sin metrica para este moduleExecutionId |
| INFO | Logs con moduleExecutionId por proceso | — | zz_sim_mkt_m_webhook_batch=7, zz_sim_mkt_m_email_result=4, zz_sim_mkt_m_gestion=0 |
| INFO | Duracion del modulo | — | 496 s |
| FUN | Las etapas corren en orden (ninguna empieza antes de que termine la anterior) | OK | ok |
| INFO | Batch dentro del modulo | — | la plantilla batch cierra su metrica en SUCCESS; si su controlador cae, el errorWorkflow (ErrorHandler) la sella FAILED (A6, probado en S20) |

## Corrida 2026-11-23T18:31:30.470Z

### S15: PASA

| Tipo | Comprobacion | Resultado | Detalle |
| :--- | :--- | :--- | :--- |
| FUN | ACK del orquestador de modulos (zz_sim_MKT) | OK | HTTP 200 {"status":"accepted","moduleName":"zz_sim_MKT","moduleExecutionId":"fcbd7041-2cb1-4190-848a-53676528265e","n8nModuleExecutionId":"62769","operationDate":"2026-1 |
| FUN | zz_sim_mkt_m_webhook_batch (etapa 1, Batch) termina SUCCESS | OK | SUCCESS |
| FUN | zz_sim_mkt_m_email_result (etapa 2, DailyExecution) termina SUCCESS | OK | SUCCESS |
| FUN | zz_sim_mkt_m_gestion (etapa 3, CollectionManagement) termina SUCCESS | OK | SUCCESS |
| INFO | Logs con moduleExecutionId por proceso | — | zz_sim_mkt_m_webhook_batch=7, zz_sim_mkt_m_email_result=4, zz_sim_mkt_m_gestion=24 |
| INFO | Duracion del modulo | — | 693 s |
| FUN | Las etapas corren en orden (ninguna empieza antes de que termine la anterior) | OK | ok |
| INFO | Batch dentro del modulo | — | la plantilla batch cierra su metrica en SUCCESS; si su controlador cae, el errorWorkflow (ErrorHandler) la sella FAILED (A6, probado en S20) |
