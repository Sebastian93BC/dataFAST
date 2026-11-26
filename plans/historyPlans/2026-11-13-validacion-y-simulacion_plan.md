# Plan: validación del repo y simulación de procesos en n8n

- **ID en registry:** `VALIDACION-SIMULACION`
- **Estado:** Completado el 2026-11-17 (ver walkthrough). Aprobado el 2026-11-13; Fase 0 terminada el 2026-11-13 (ver "Estado de ejecución").
- **Creado:** 2026-11-13
- **Fusiona:**
  - `REVIEW-EVAL-VALIDATION` (2026-10-13), archivado en [historyPlans](historyPlans/2026-10-13-validacion-manual-repo_plan.md);
  - `SIM-PROCESOS-DEV` (2026-11-13), que se redactó el mismo día y no llegó a ejecutarse.
- **Backlog relacionado:** [backlog.md](backlog.md)

## Contexto

`REVIEW-EVAL-VALIDATION` dejó hechas varias cosas:

- el reporte reclasificado (`plans/reports/2026-10-12-workflow-review_report.md`);
- `docs/knowledge/design-decisions.md`;
- los docs sincronizados;
- el agente `Workflow Reviewer` calibrado;
- las herramientas de `tests/validacion_repo/`.

Lo que **nunca se ejecutó** son sus pruebas: `tests/validacion_repo/RESULTADOS.md` sigue vacío. Además, esas pruebas estaban pensadas para que las corriera el usuario a mano, sobre los workflows productivos.

Desde entonces cambiaron las condiciones:

- **Base:** el usuario autorizó el cluster de desarrollo y la base `sidisDataFast`, que todavía no tiene colecciones.
- **n8n:** dio acceso a la API de la instancia `app.sidis.ai`.
- **Fuente de verdad:** decidió que **el repo** lo es. Los workflows `dataFAST*` de la instancia son **de desarrollo** (aclarado el 2026-11-13): no se crean copias `_dev`; se actualizan con la versión del repo, conservando su ID, nombre y paths.

El objetivo de este plan es ejecutar de forma automatizada la validación pendiente y una simulación de procesos de punta a punta. Lo que falle se clasifica y se corrige en el repo.

## Reglas fijas del usuario

1. **Confirmación:** se pide confirmación explícita antes de ver, crear, editar, activar o desactivar cualquier workflow en n8n. **Nunca se borra** un workflow.
2. **Alcance en n8n:** solo el ecosistema dataFAST. Quedan fuera `dataFAST_ModuleOrchestrator`, `sidisdms_updated_Collection&Process` y todos los demás.
3. **Workflows existentes:** solo se actualizan los de `tests/simulacion/n8n_targets.json`, siempre con un respaldo previo de su JSON actual. Los ejecutores simulados `zz_sim_*` se crean nuevos.
4. **Base de datos:** solo `sidisDataFast` y solo los datos de prueba propios (`zz_sim_*`, `sim_*`, `test_cm_*`, `zz_probe_*`).

## Decisiones tomadas

- **Fuente de verdad:** el repo. Las colecciones de `sidisDataFast` se crean desde `collections/schemas/`.
- **Credencial Mongo:** todos los nodos Mongo de los workflows actualizados y de los ejecutores simulados usan la credencial de desarrollo. La creó el usuario en la UI, apuntando a `sidisDataFast`, y su ID está en `.env` como `N8N_MONGO_CREDENTIALS`.
- **Nodo Gmail del ErrorHandler:** se desactiva en el ErrorHandler de la instancia.
- **Restricción del plan anterior ya superada:** "el agente no ejecuta nada contra la BD". Ahora el agente ejecuta contra `sidisDataFast` y contra n8n, siempre con las reglas de arriba.
- **Pasos obsoletos del plan anterior:**
  - Fase 1 (consultas a la base productiva): las colecciones de desarrollo se crean desde el repo.
  - Caso C01 (leer *Settings → Error workflow* de los productivos): el repo es la verdad, así que R-C1 se corrige en el repo.
  - Caso F01b (nodo `error` del `operations` demo): la simulación usa ejecutores generados. R-OP1 se cierra solo con el chequeo estático.
- **Fuera de alcance:** `targetType: MODULE`, porque requiere `dataFAST_ModuleOrchestrator`.
- **Simulación realista (2026-11-13):** los procesos simulados copian la topología de los reales. Las operaciones esperan por defecto y algunas ejecutan agregaciones sobre datos sintéticos. El paralelismo está reducido y es configurable.
- **Validadores (2026-11-13):** solo exigen `_id` y la clave única (D17 en `design-decisions.md`). Los campos ausentes ya no rompen escrituras; los tipos incorrectos, como un `null` en un `date`, sí. Eso afecta a los hallazgos esperables.

## Estado heredado de `REVIEW-EVAL-VALIDATION`

| Fase | Estado |
| :--- | :--- |
| 1. Consultas a la base productiva | Obsoleta (ver decisiones) |
| 2. Reescribir el reporte | Hecha |
| 3. Documentación, `design-decisions.md`, agente y skills | Hecha |
| 4. Herramientas de `tests/validacion_repo/` | Hechas |
| 4. Ejecución de las pruebas | Pasa a este plan (bloques A, B, D y E) |

## Fase 0: herramientas (en el repo, sin n8n ni base)

Nueva carpeta `tests/simulacion/`. Los procesos simulados se **inspiran en los procesos reales** de `proyectos/*/Datafastprocess.json`. Copian su topología (operaciones, dependencias, etapas, tipo de proceso y nombres de operación) y escalan el paralelismo. Si un blueprint real cambia, la simulación lo sigue al regenerar.

Lo realista de esos procesos es su forma. Sus ejecutores generados todavía tienen un `NoOp` por operación; solo `MKT_01` (batch) y `MKT_03` (gestión) tienen lógica real.

1. **Catálogo de procesos simulados** (prefijo `zz_sim_`, módulo de prueba, `isTestData: true`):

   | Simulado | Basado en | Forma | Uso |
   | :--- | :--- | :--- | :--- |
   | `zz_sim_ventas_diarias` | `_ejemplo` · `Sidis_Ingesta_Ventas_Diarias` | 2 raíces que convergen en una consolidación y luego KPIs (4 operaciones). Se añade 1 inactiva para cubrir `SKIPPED`. | S01, S04 |
   | `zz_sim_trx_daily_format` | Banco de Venezuela · `daily_format` | 28 operaciones: 14 raíces, uniones de 2 dependencias, 1 de etapa 2 y 5 con paralelismo 10. | S01b (alta concurrencia; clave única con sub-operaciones) |
   | `zz_sim_trx_enrichment` | Banco de Venezuela · `data_enrichment` | Cadena de 6 etapas con paralelismo 100. | S10 (fechas secuenciales); datos sintéticos |
   | `zz_sim_trx_grouping` | Banco de Venezuela · `final_collection_grouping` | 3 raíces y 2 dependientes, con paralelismo 100 y 10. | S01c; datos sintéticos |
   | `zz_sim_mkt_email_result` | seniat · `02_updateEmailResult` | 2 ramas, people y company, cada una con 2 etapas; `retryAttempts: 1`. | S02, S03 |
   | `zz_sim_mkt_profile360` | seniat · `01_enrichment_profile360` | 22 raíces y 2 consolidaciones de 11 dependencias cada una. | S05 |
   | `zz_sim_mkt_webhook_batch` | seniat · `01_processwebhook` (Batch) | Plantilla batch sobre `zz_sim_data_webhook`, con el `batchSize` escalado. | S11 |
   | `zz_sim_mkt_gestion` | seniat · `03_gestion` (CollectionManagement) | 3 purgas sobre colecciones `test_cm_*`. | S12 |
   | `zz_sim_sin_ejecutor` | sintético | 1 operación sin workflow ejecutor. | S06 |

2. **`tests/simulacion/sim_config.json`** (versionado, sin secretos). Define, por proceso simulado:
   - **Origen:** el proyecto y el `processName` real.
   - **Escala del paralelismo:** por defecto 100→5, 10→3 y 4→2. Es configurable, y el escenario de carga S13 usa la escala real.
   - **Comportamiento por operación**, con estos valores:
     - `wait`: el valor por defecto; espera entre 2 y 8 s, según el tipo de operación.
     - `sinruta`: se quita la rama del Switch y la operación termina en `FAILED` lógico.
     - `crash`: un nodo Code lanza un error cuyo mensaje lleva comillas y un salto de línea.
     - `agg`: una agregación real con `$merge` sobre datos sintéticos.
   - **Inyección de fallos en los escenarios:**
     - en `zz_sim_mkt_email_result`, `01_updated_graylist_people` es `sinruta`;
     - en `zz_sim_mkt_profile360`, `07_banking_people` es `crash`.
3. **Operaciones `agg` (datos sintéticos).** Se aplican en `zz_sim_trx_enrichment` y `zz_sim_trx_grouping`.
   - **Origen:** `zz_sim_data_trx`, una colección con N documentos sintéticos y `shardId` en el rango del paralelismo. No lleva validador.
   - **Qué hace cada operación:**
     - filtra por `shardId = parallelizationValue`;
     - escribe con `$merge` en `zz_sim_data_trx_<operación>`;
     - aplica el estándar de [`guides/trazabilidad_metadatos.md`](../guides/trazabilidad_metadatos.md): `createdAt`/`createdAtDate` solo al crear, `updatedAt`/`updatedAtDate`, `updatedBy`, `lastUserId`/`lastUserName` y `blame_<operationName>`.
   - **Para qué sirve:** genera carga real en Mongo y prueba la Tarea a sobre documentos de negocio.
4. **`tests/simulacion/build_sim_processes.js` (node, sin red).**
   - Lee los `Datafastprocess.json` reales según `sim_config.json`.
   - Clona, renombra y escala cada proceso, y escribe `tests/simulacion/sim/Datafastprocess.sim.json` en EJSON.
   - Genera cada ejecutor con `buildExecutorWorkflow` (`collections/scripts/build_executor.js`), el mismo generador de producción, con la credencial de `N8N_MONGO_CREDENTIALS`.
   - Reemplaza cada `NoOp_<operación>` por su comportamiento (Wait, rama quitada, Code que lanza el error o nodo Mongo de agregación).
   - El path del webhook de cada ejecutor es su `processName` `zz_sim_*`, así que nunca coincide con producción.
   - Valida cada blueprint con las mismas reglas de `generate_process_json.js` (dependencias, ciclos, tipos y la regla batch).
5. **`build_n8n_workflows.js`:** desde los JSON del repo escribe `tests/simulacion/n8n/*.json`.
   - **Workflows a actualizar** (`n8n_targets.json`): `dataFAST` (`FljVOsGWSXoI2y0x`), `dataFAST_splitter` (`x9tG1iDuSnmx5kM6`), `dataFAST_ErrorHandler` (`AbgAI4dfkto9XyCU`), `dataFAST_sequential_dates_controller` (`8aeoyWb0PG6IqfPc`), `dataFAST_template_datafast_batch` (`XQkAOdEYLvuGayTI`) y `dataFAST_collection_management` (`GD0etAE8zmtnXflw`).
   - **Workflows a crear:** los ejecutores `dataFAST_operations_zz_sim_*` del paso 4.
   - **Se conservan:** el nombre que tiene el workflow en n8n, sus paths de webhook, las URLs entre workflows y el `errorWorkflow`.
   - **Credenciales:** todas las `credentials.mongoDb` pasan a `N8N_MONGO_CREDENTIALS`. Hoy hay `MongoDB_example` (`1`) y `SENIAT ERP` (`ePj53IWsR5g1oT8h`).
   - **Gmail:** el nodo queda con `disabled: true`.
   - **Autochequeo:** aborta si queda una credencial ajena, un Gmail activo, un nombre fuera del alcance o una URL de webhook fuera de `N8N_WEBHOOK_URL`.
6. **`n8n_api.js`:** cliente mínimo de la API con `curl -K -` (la clave va por stdin).
   - Operaciones: `backup` (lee el workflow y guarda su JSON en `backup/`), `update` (exige un respaldo previo), `create` (solo ejecutores `zz_sim_*`), `activate` y `deactivate`.
   - **Solo toca** los IDs de `n8n_targets.json` y los ejecutores `zz_sim_*` que el propio script creó (`dev.config.json`, no versionado).
   - **No hay `delete`.**
   - Sin `--confirm` solo muestra la acción. El agente pide confirmación antes de cada invocación con `--confirm`.
7. **`escenarios.js`:**
   - lanza cada escenario por webhook con `triggeredBy: "sim_<ID>"`;
   - consulta Mongo (`mongosh` + `MONGODB_URI`/`MONGODB_DATABASE`) hasta que llega a un estado terminal o vence el tiempo;
   - verifica lo esperado y escribe `tests/simulacion/RESULTADOS.md`;
   - el modo `cleanup` borra solo los datos de prueba.

   Reutiliza las consultas Q1–Q3 de `tests/validacion_repo/PLAN_DE_PRUEBAS.md` y los chequeos de `tests/metricas_duracion/`.
8. **Trazabilidad (Tarea a del backlog):** se aplica [`guides/trazabilidad_metadatos.md`](../guides/trazabilidad_metadatos.md) a las colecciones Sidis.
   - **Al crear** se fijan `createdAt`/`createdAtDate`, y luego no cambian.
   - **En cada escritura** se actualizan `updatedAt`/`updatedAtDate`.
   - `updatedBy` (y `createdBy` si existe) es el nombre del workflow.
   - Las fechas son de tipo `date`.

   Cada escenario lo comprueba sobre los logs y métricas que escribió y, en las operaciones `agg`, sobre los documentos de negocio (incluido `blame_<operationName>`). La comprobación estática es una regla nueva en `check_workflows_static.js`, que lista los nodos Mongo de escritura sin esos campos.

## Fase 1: base `sidisDataFast`

1. `collections/scripts/db.sh apply-validators`: crea las colecciones con validator (`moderate`/`error`) y sus índices.
2. Alta de los blueprints de `sim/Datafastprocess.sim.json` (`zz_sim_*`, `isTestData: true`).
3. `tests/collection_management/seed_test_data.js` en modo seed.
4. Datos sintéticos, sin validador: `zz_sim_data_webhook` (origen de batch) y `zz_sim_data_trx` (origen de las operaciones `agg`), con el volumen definido en `sim_config.json`.

## Fase 2: workflows en n8n (cada paso con confirmación)

0. Regenerar `sim/` y `n8n/` en local (`build_sim_processes.js` y `build_n8n_workflows.js`), con el autochequeo en verde.
1. **Respaldo** de los 6 workflows de `n8n_targets.json` (`n8n_api.js backup`), que lee cada uno y guarda su JSON actual en `backup/`.
2. **Actualizar** esos 6 workflows con la versión del repo (`n8n_api.js update`). Las URLs, los paths y el `errorWorkflow` no cambian; solo la credencial Mongo y el Gmail del ErrorHandler.
3. **Crear** los 7 ejecutores simulados `dataFAST_operations_zz_sim_*` (`n8n_api.js create`).
4. **Activar** los ejecutores que usa la Fase 3 y comprobar que los workflows actualizados siguen activos. Quedan sin activar `dataFAST_collection_management` (pendiente de S12) y el ejecutor de carga (pendiente de S13).

## Fase 3: casos

**A. Estático (sin red).** Lo ejecuta el agente.

- **A01:** `node tests/validacion_repo/check_workflows_static.js --solo-hallazgos` sobre `workflows/` y sobre `tests/simulacion/dev/`. Estado actual: 2 defectos, R-C1 y R-OP1.
- **A02:** `S04` del mismo script (Wait v1.1).
- **A03:** `node tests/validacion_repo/check_docs_sync.js`.
- **A04:** regla de trazabilidad nueva (Fase 0, punto 5).

**B. Validators.** Tras la Fase 1, el agente ejecuta `tests/validacion_repo/validator_probe.js` contra `sidisDataFast`. Así confirma qué rechazan los validators del repo: R-C2c, R-C3 y `durationSeconds` entero.

**D. Escenarios.** Los ejecuta `escenarios.js`. La columna "Antes" indica el caso equivalente del plan anterior.

| ID | Antes | Escenario | Resultado esperado |
| :--- | :--- | :--- | :--- |
| S01 | F01, F02 | `zz_sim_ventas_diarias` | Termina `SUCCESS`; la inactiva queda `SKIPPED`. Métricas de duración y trazabilidad correctas. |
| S01b | F02 | `zz_sim_trx_daily_format` | `SUCCESS` con 28 operaciones y sus sub-operaciones conviviendo sin `E11000`. Ninguna se despacha antes que sus dependencias. |
| S01c | — | `zz_sim_trx_grouping` (con `agg`) | `SUCCESS`. Los documentos de `zz_sim_data_trx_*` existen por shard y cumplen el estándar de trazabilidad, incluido `blame_<operationName>`. |
| S02 | F03 | `zz_sim_mkt_email_result` | `01_updated_graylist_people` queda `FAILED` y `03_updated_email_blacklist_people` queda `PENDING`; la rama company termina `COMPLETED`. La métrica queda `FAILED` con `Orchestrator_LogicalFailure`. |
| S03 | F04, F05 | `RETRY_FULL` sobre S02, dos veces | El 1er reintento se acepta, sin `DocumentValidationFailure`. El 2º devuelve "Reintentos agotados". |
| S04 | F06 | `RETRY_GROUP` de `op4_calculo_kpis` de S01 | Vuelve a `PENDING`, `retryCount: 1` y el proceso vuelve a `SUCCESS`. |
| S05 | F07 | `zz_sim_mkt_profile360` con crash en `07_banking_people` (ErrorHandler nivel 1) | La operación se sella como `FAILED` y `12_consolidate_profile360_people` no se despacha. Con el mensaje con comillas se espera confirmar R-EH4. |
| S06 | F08 | `zz_sim_sin_ejecutor` (nivel 2: falla el splitter) | Las operaciones `QUEUED` pasan a `FAILED`; ninguna queda colgada. |
| S07 | F09 | Falla el orquestador (nivel 3) | Se edita temporalmente `dataFAST`: la URL de `HTTP_SendToSplitter` lleva `-xx`. Luego se restaura. Ambos pasos con confirmación. Los logs `PENDING` pasan a `FAILED`. |
| S08 | F10 | Splitter con lote vacío y con `{}` | Lote vacío: alguna respuesta en menos de 20 s. `{}`: error controlado. |
| S09 | F11 | Ejecutor `zz_sim_ventas_diarias` con payload `{}` | ACK con `n8nExecutionId`, luego la ejecución falla y el ErrorHandler resuelve en nivel 4. No queda ningún log colgado. |
| S10 | — | `dataFAST_sequential_dates_controller`, PROCESS, 3 fechas | Con `zz_sim_trx_enrichment` procesa una fecha a la vez y en orden. Con `zz_sim_mkt_email_result` hace fail-fast en la 1a fecha. |
| S11 | — | `dataFAST_template_datafast_batch` con `zz_sim_mkt_webhook_batch` | Todos los lotes de `zz_sim_data_webhook` se completan, con la clave única de los logs válida y las métricas cerradas. |
| S12 | — | `dataFAST_collection_management` con `zz_sim_mkt_gestion` | Pasan los casos T01–T08 de `tests/collection_management/PLAN_DE_PRUEBAS.md`, solo sobre `test_cm_*`. |
| S13 | — | Carga, opcional, al final: `zz_sim_trx_enrichment` a escala real (paralelismo 100, unos 600 despachos) | Termina sin operaciones colgadas. Se miden duración total, throttle del splitter y carga en Mongo. Se lanza solo con confirmación. |

**E. Regresión del agente.** Al final se invoca `Workflow Reviewer` sobre los workflows de la cadena, igual que el caso E01 del plan anterior. Los falsos positivos conocidos no deben reaparecer; los defectos abiertos sí.

**Hallazgos esperables:**

- **R-C2c:** `endTimestamp: null` en la 1a corrida de `InitMetrics` y en `RetryMetrics`. Aunque el validador ya no exige el campo, un `null` en un `date` se rechaza por tipo, así que puede bloquear S01 desde la primera corrida. Si pasa, se corrige en el repo, se regenera y se repite.
- **Pueden confirmarse:** R-EH3/R-EH4, R-C2d y R-C3.
- **R-C1:** las copias quedan cubiertas porque el builder fija `errorWorkflow`. Hay que corregirlo también en el repo.

## Fase 4: triage y cierre

- **Clasificar cada FALLA** como defecto conocido (`design-decisions.md`), defecto nuevo, o schema desactualizado frente a lo que escriben los workflows. Se corrige en el repo y se repite el escenario.
- **Resultados:** `tests/simulacion/RESULTADOS.md` sustituye a `tests/validacion_repo/RESULTADOS.md`; este último lleva una nota que remite al nuevo.
- **Reporte y decisiones:** se actualizan las clasificaciones del reporte y de `design-decisions.md`.
- **Al terminar:**
  - desactivar los ejecutores `zz_sim_*` con confirmación, sin borrarlos;
  - `escenarios.js cleanup`;
  - archivar el plan con su walkthrough;
  - actualizar `backlog.md`.

## Del backlog a este plan

- **Entra:**
  - entorno de pruebas en n8n;
  - Tarea a (trazabilidad) sobre las colecciones Sidis;
  - despliegue por API de los workflows dataFAST de la instancia de desarrollo.
- **Opcional, decide el usuario:** activación de `little` por webhook (`todo_list`). Si se aprueba, se añade un trigger webhook a `template_datafast_little` y un escenario S13. Si no, `little` queda fuera de las pruebas automáticas.
- **No entra:** el resto del backlog (generador de borrado, secuencias mensuales y semanales, balanceo, dashboards, Fase 2.1).

## Pendiente externo

- **Notificaciones del ErrorHandler:** el nodo Gmail se reemplazará por una llamada HTTP a la API de notificaciones cuando Tyson pase las credenciales y la configuración.
- **URLs entre workflows:** que sean configurables por proyecto en producción es un plan aparte. En esta instancia de desarrollo se conservan las del repo.

## Archivos

- **Nuevos:**
  - `tests/simulacion/` (`sim_config.json`, `build_sim_processes.js`, `build_n8n_workflows.js`, `n8n_targets.json`, `n8n_api.js`, `escenarios.js`, `README.md`, `RESULTADOS.md`);
  - no se versionan: `sim/`, `n8n/`, `backup/` y `dev.config.json`, que son regenerables o locales.
- **Editados:**
  - `tests/validacion_repo/check_workflows_static.js` (regla de trazabilidad) y `tests/validacion_repo/RESULTADOS.md` (nota);
  - `.gitignore`, `CHANGELOG.md`, `plans/reports/2026-10-12-workflow-review_report.md`, `docs/knowledge/design-decisions.md`, `plans/backlog.md` y `plans/registry.md`.
- **Reutilizados:** `proyectos/*/Datafastprocess.json` (solo lectura), `generate_process_json.js` (reglas de validación), `build_executor.js` (`buildExecutorWorkflow`), `db.sh`, `validator_probe.js`, `seed_test_data.js` y las consultas de `tests/validacion_repo/`.

## Verificación

1. **Fase 0, sin red:**
   - `build_sim_processes.js` genera los 9 procesos y sus ejecutores. Los blueprints validan y los ejecutores ya no tienen `NoOp`;
   - `build_n8n_workflows.js` termina sin errores y con el autochequeo en verde;
   - en `n8n/` no quedan las credenciales `1` ni `ePj53IWsR5g1oT8h`, ni un Gmail activo;
   - el bloque A corre.
2. **Fase 1:** `db.sh inspect` sobre `sidisDataFast` muestra las colecciones con validator e índices, y el bloque B corre.
3. **Fases 2 y 3:** `escenarios.js` vuelca PASA o FALLA con evidencia para S01–S12 en `RESULTADOS.md`.
4. **Cierre:**
   - el bloque E sin falsos positivos conocidos;
   - `cleanup` deja `sidisDataFast` sin datos de prueba;
   - los ejecutores `zz_sim_*` quedan desactivados, con confirmación.

## Estado de ejecución

**Fase 0 (2026-11-13): terminada.**

- **`tests/simulacion/`:** `sim_config.json`, `lib.js`, `build_sim_processes.js`, `build_dev_workflows.js`, `n8n_api.js`, `escenarios.js` y `README.md`.
- **Procesos simulados:** 10 (7 con ejecutor), sin ningún `NoOp`. Las 7 advertencias de validación vienen del blueprint real de `daily_format`: tiene dependencias dentro de la misma etapa.
- **Copias `_dev`:** 13, con el autochequeo en verde (sin URLs, credenciales ni IDs productivos). `errorWorkflow` queda como marcador hasta crear `dataFAST_ErrorHandler_dev`.
- **`generate_process_json.js`:** exporta sus reglas de validación (`validateProcess`) y sigue funcionando como script.
- **`check_workflows_static.js`:** regla nueva S10 de trazabilidad (A04).
- **Bloque A:**
  - en `workflows/` quedan 2 defectos, R-C1 y R-OP1;
  - en `dev/` no hay defectos;
  - A03 sin nodos sin documentar en los 4 docs del núcleo.
- **Primer resultado de la Tarea a (S10 estático):** las métricas cumplen. Las escrituras en `Datafastoperationlogs` no llevan `updatedAtDate` ni `updatedBy`, y varios inserts tampoco `createdAtDate`. Queda para el triage.
- **Notas para fases siguientes:**
  - S12: en el repo, `MongoDB_ExecutePhysicalDelete` de `template_datafast_collection_management` está deshabilitado desde el commit `37e9e41`, así que la plantilla no borra. Hay que decidir antes de S12.
  - S11: la plantilla batch marca los documentos de origen; `escenarios.js` los restablece antes de cada corrida.

**Fase 1 (2026-11-13): terminada.** Base `sidisDataFast` del cluster de desarrollo `mongoprod.3ruwf`.

1. **Comprobación previa:** solo existía la colección `test`, vacía.
2. **`db.sh apply-validators`:** crea `Datafastoperationlogs`, `Datafastprocess` y `Datafastprocessmetrics` con validador `error`/`moderate` (solo `_id` y la clave única obligatorios) y los 9 índices.
3. **`escenarios.js seed`:** 10 blueprints `zz_sim_*`, que pasan el validador incluida la regla batch, más `zz_sim_data_trx` (2000 documentos) y `zz_sim_data_webhook` (500).
4. **Bloque B (`validator_probe.js`, con los esperados ajustados a D17 y los casos nuevos M08 y L15):** 25/25 casos con el resultado esperado.
   - **Se confirman R-C2c (M03–M05) y R-C3 (L01–L08, L14):** el validador los rechaza por tipo. Pasan a DEFECTO en `design-decisions.md`.
5. **Prueba en seco de las agregaciones `agg`** (2 operaciones de `zz_sim_trx_grouping`, 8 pipelines por shard, sobre una colección temporal que después se borró):
   - los shards cubren los 2000 documentos;
   - se conserva `createdAt` y avanza `updatedAt`;
   - están los dos `blame_<operación>` y los tipos son correctos.
6. **Verificación de solo lectura:** colecciones, validadores, índices, blueprints y datos como se esperaba; sin logs ni métricas; sin colecciones temporales. No se ejecutó `db.sh inspect`.

**Bloqueante R-C2c, resuelto el 2026-11-13 (D18):** el schema de `Datafastprocessmetrics` admite `null` en `endTimestamp` y `lastSuccessfulExecution`. Se aplicó el validador en `sidisDataFast`, y `validator_probe.js` da 25/25 con M03 y M04 aceptados. R-C3 (`MongoDB_ApplyReset`, en logs) sigue abierto: afectará a S03 y S04.

**Cambio de enfoque (2026-11-13), antes de la Fase 2:** el usuario aclaró que los workflows `dataFAST*` de la instancia son de desarrollo. Ya no se crean copias `_dev`: se actualizan los 6 workflows de `n8n_targets.json`, con respaldo previo, y se crean los ejecutores `zz_sim_*`.
- `build_dev_workflows.js` se sustituye por `build_n8n_workflows.js`.
- `n8n_api.js` incorpora `backup` y limita `update` a esos 6 IDs.
- `escenarios.js` usa los paths reales.
- **R-C1 corregido en el repo:** `dataFAST.json` vuelve a declarar `errorWorkflow`. Sin esto, subir la versión del repo habría dejado al orquestador sin ErrorHandler.

**Fase 2, pasos 1 y 2 (2026-11-13): hechos.**

1. **Respaldo** de los 6 workflows en `tests/simulacion/backup/`. En los 6, el ID coincide con el nombre esperado.
2. **Comparación sin red entre n8n y el repo antes de sobrescribir.** No se pierde ningún nodo, y las diferencias son en su mayoría cambios recientes del repo que n8n no tenía. Tres cambios de comportamiento, aceptados porque el repo manda:
   - el `Wait` del splitter pasa de `amount: 1` a sin parámetros (5 s en v1.1, D01);
   - `MongoDB_ExecutePhysicalDelete` de `collection_management` pasa de habilitado a deshabilitado, así que la plantilla de la instancia deja de borrar (pendiente de S12);
   - `collection_management` tenía `errorWorkflow` en n8n y no en el repo. Se añadió `settings` al repo para no perderlo.

   Además, `dataFAST` sí tenía `errorWorkflow` en n8n: R-C1 solo estaba en el JSON del repo.
3. **Actualización** de los 6 workflows con la versión del repo, con credencial Mongo de desarrollo y Gmail desactivado. Conservan su estado: 5 activos; el ErrorHandler sigue inactivo, porque se invoca como error workflow.
   - La API pública rechaza `callerPolicy` en `settings` (HTTP 400, sin cambios en n8n). Se dejó de enviar, y n8n aplica su valor por defecto, `workflowsFromSameOwner`.

**Fase 2, paso 3 (2026-11-13): hecho.** Se crearon 7 ejecutores, inactivos, con sus IDs registrados en `dev.config.json`:

| Ejecutor | ID |
| :--- | :--- |
| `dataFAST_operations_zz_sim_ventas_diarias` | `WGVBSXwbgSXcSUtt` |
| `dataFAST_operations_zz_sim_trx_daily_format` | `bhcuYopAjpImhyet` |
| `dataFAST_operations_zz_sim_trx_enrichment` | `lxn3PyBpG8UTng3U` |
| `dataFAST_operations_zz_sim_trx_enrichment_carga` | `wcLHhFvPiYHpgWJ8` |
| `dataFAST_operations_zz_sim_trx_grouping` | `XRpiWbXj2bzdQurq` |
| `dataFAST_operations_zz_sim_mkt_email_result` | `CNuuDP66C647kEWZ` |
| `dataFAST_operations_zz_sim_mkt_profile360` | `DlUgMWFQs2ZirXnn` |

**Pendiente de la Fase 2:** paso 4 (activar los ejecutores, salvo el de carga).

## Ampliación (2026-11-13): ejecuciones de mayor nivel

**Motivo:** el plan probaba sobre todo la capa de proceso (`dataFAST`). El usuario pidió cubrir también los lanzamientos de mayor nivel: `dataFAST_sequential_dates_controller` con `targetType: MODULE`, `dataFAST_ModuleOrchestrator` y las plantillas de `workflows/templates/`.

**Decisiones del usuario (2026-11-13):**

- **`dataFAST_ModuleOrchestrator`** (`XcjnET2Ta8tt4rRg`) **entra en el alcance**: respaldo y actualización desde el repo, igual que los otros 6. En el repo no declara `errorWorkflow`, así que se corrige como R-C1.
- **`little`:** se le añade un trigger webhook con ACK inmediato y se prueba. `dataFAST_little` (`0U0cyI0NnwE5btcK`) entra en el alcance, con respaldo y actualización. Hoy `Code_PrepareLittleStartContext` ya lee `body`; falta el Webhook y el `Respond`. También se propagan `moduleName`/`moduleStage`/`moduleExecutionId` a su log y su métrica, para que un módulo pueda orquestarla.
- **Borrado de `collection_management`:** sigue **deshabilitado**. S12 y la etapa 3 del módulo MKT validan la orquestación, los logs y las métricas, no el borrado (`deletedTotal` = 0).

**Cómo orquesta un módulo** (`dataFAST_ModuleOrchestrator`): lee los procesos de `Datafastprocess` por `moduleName` y los agrupa por `moduleStage`. Lanza cada proceso por el `webhookUrl` de su blueprint, que es obligatorio, y espera sus métricas (`moduleExecutionId`) antes de pasar a la siguiente etapa. Por eso cada proceso simulado lleva un `webhookUrl` según su tipo:

| `processType` | `webhookUrl` |
| :--- | :--- |
| `DailyExecution` | `N8N_WEBHOOK_URL` + `datafast-entry` |
| `Batch` | `N8N_WEBHOOK_URL` + `batch-controller` |
| `CollectionManagement` | `N8N_WEBHOOK_URL` + `datafast-collection-management` |
| `Little` | `N8N_WEBHOOK_URL` + path del webhook nuevo de `little` |

**Módulos simulados.** Copian los módulos reales, conservando etapas y tipos:

| Módulo | Etapa 1 | Etapa 2 | Etapa 3 | Origen |
| :--- | :--- | :--- | :--- | :--- |
| `zz_sim_TRX` | `daily_format` | `data_enrichment` | `final_collection_grouping` | Banco de Venezuela · `TRX` |
| `zz_sim_MKT` | `01_processwebhook` (Batch) | `02_updateEmailResult` (variante sin fallo) | `03_gestion` (CollectionManagement) | seniat · `MKT` |
| `zz_sim_TRX_falla` | `daily_format` | `data_enrichment` con una operación `sinruta` | `final_collection_grouping` | variante con fallo |

Los procesos de las pruebas sueltas (S01–S13) conservan su módulo `zz_sim`. Los módulos usan variantes propias, porque un blueprint pertenece a un solo módulo.

**Escenarios nuevos:**

| ID | Escenario | Resultado esperado |
| :--- | :--- | :--- |
| S14 | Módulo `zz_sim_TRX` por `dataFAST_ModuleOrchestrator` | ACK `Respond_ModuleAccepted`. Las 3 etapas corren en orden: ningún proceso de la etapa k empieza antes de que la etapa k-1 termine en SUCCESS. `moduleExecutionId` está en los logs y métricas de los 3 procesos. |
| S15 | Módulo `zz_sim_MKT` mixto | El orquestador lanza la plantilla batch, un proceso normal y la plantilla collection_management, y espera sus métricas. Las 3 etapas terminan bien (CM sin borrar). |
| S16 | Módulo `zz_sim_TRX_falla` | La etapa 2 termina FAILED y la etapa 3 no se lanza (fail-fast del módulo). |
| S17 | `sequential_dates_controller`, `targetType: MODULE`, 3 fechas | Con `zz_sim_TRX`: una fecha a la vez y en orden, un `moduleExecutionId` por fecha. Con `zz_sim_TRX_falla`: fail-fast en la 1a fecha. |
| S18 | `little` por webhook | ACK inmediato con `processCustomId`. Log COMPLETED y métrica SUCCESS con campos de módulo y trazabilidad. |

**Limitación del diseño actual:** con `targetType: PROCESS`, el controlador de fechas solo despacha a la entrada de `dataFAST`. Las plantillas se encadenan por fechas solo dentro de un módulo (S17). Se anota en el backlog.

**Pasos:**

1. **Repo (sin red):**
   - `errorWorkflow` en `dataFAST_ModuleOrchestrator.json`;
   - webhook y ACK en `template_datafast_little.json`, con su doc;
   - `n8n_targets.json` con los 2 workflows nuevos;
   - `sim_config.json` con módulos, variantes y `webhookUrl`;
   - `escenarios.js` con S14–S18.
2. **Base:** volver a ejecutar `escenarios.js seed` (blueprints nuevos) y cargar `tests/collection_management/seed_test_data.js`, para que la etapa 3 del módulo MKT tenga colecciones `test_cm_*`.
3. **n8n, con confirmación:** respaldar y actualizar `dataFAST_ModuleOrchestrator` y `dataFAST_little`, crear los ejecutores de las variantes y activar.

**Ampliación, paso 1 (repo, 2026-11-13): hecho.**

- **`dataFAST_ModuleOrchestrator.json`:** `settings` con `errorWorkflow`; doc en beta 0.0.7.
- **`template_datafast_little.json`:**
  - `Webhook_LittleTrigger` (`datafast-little`) y `Respond_LittleAck` (ACK inmediato);
  - acepta `processCustomId` y los campos de módulo y secuencia;
  - la métrica cierra en `SUCCESS`/`FAILED` (antes `IDLE`) y guarda los campos de módulo. Sin eso, `dataFAST_ModuleOrchestrator` no veía terminar a `little` ni podía detectar su fallo.
- **`n8n_targets.json`:** añade `dataFAST_ModuleOrchestrator` (`XcjnET2Ta8tt4rRg`) y `dataFAST_little` (`0U0cyI0NnwE5btcK`).
- **`sim_config.json` y `build_sim_processes.js`:** soportan `module` y calculan `webhookUrl` según el tipo de proceso. Ahora hay 20 procesos simulados, 14 de ellos con ejecutor; los 7 nuevos son los de los módulos.
- **`escenarios.js`:** S14–S18 y `seed-cm`. `cleanup` también limpia los datos de `collection_management`.
- **Hallazgos llevados al backlog:**
  - `sequential_dates_controller` con `PROCESS` solo despacha a `dataFAST`;
  - la plantilla batch cierra en `IDLE` y no tiene ruta de fallo.

**Ampliación, paso 2 (base, 2026-11-16): hecho.**

- **`escenarios.js seed`:** 20 blueprints `zz_sim_*`, todos con `webhookUrl` e `isTestData`, en los módulos `zz_sim` (11), `zz_sim_TRX` (3), `zz_sim_TRX_falla` (3) y `zz_sim_MKT` (3). Datos sintéticos: `zz_sim_data_trx` (2000), `zz_sim_data_webhook` (500) y `zz_sim_data_webhook_m` (300).
- **`escenarios.js seed-cm`:** 11 colecciones `test_cm_*` y 11 documentos de prueba en `Databasecollection`. También el blueprint `test_cm_collection_management` y 4 logs de una corrida previa ficticia.
  - El primer intento falló por el validador: `seed_test_data.js` escribía `durationSeconds: 5`, que mongosh guarda como `int` (caso L10). Se corrigió a `Double(5)` y se repitió; el seed es idempotente.
- **Estado:** sin métricas y sin logs `zz_sim_*`.

**Ampliación, paso 3 (n8n, 2026-11-16): hecho, salvo una corrección pendiente.**

- **Respaldo** de `dataFAST_ModuleOrchestrator` (activo, 25 nodos) y `dataFAST_little` (inactivo, 23 nodos).
- **Comparación:**
  - `dataFAST_ModuleOrchestrator`: la versión del repo (beta 0.0.6) es más nueva que la de n8n. En n8n `HTTP_CallProcessExecutor` usaba la URL fija `datafast-entry`; el repo usa el `webhookUrl` de cada proceso, que los módulos con plantillas necesitan. No se pierde ningún nodo.
  - `little`: el repo añade `Webhook_LittleTrigger` y `Respond_LittleAck`. No se pierde ningún nodo. En n8n tampoco tiene `errorWorkflow`. Se anotó como posible defecto, pero la ejecución 59451 demostró que su `Trigger_ErrorCatch` propio funciona sin asignación (D21): no es un defecto.
- **`settings` sin `executionOrder`:** `template_datafast_batch` y `template_datafast_little` no traían `settings` en el repo, y en n8n tenían `executionOrder: "v1"`. Se añadió al repo `settings: { executionOrder: "v1" }` en ambas plantillas.
  - **Hecho el 2026-11-16:** la plantilla batch, que se había subido el 2026-11-13 con `settings: {}`, se volvió a actualizar (con confirmación) con `executionOrder: v1`. Sigue activa.
- **Actualizados** `dataFAST_ModuleOrchestrator` (sigue activo) y `dataFAST_little`.
- **Creados** 7 ejecutores de módulo:

  | Ejecutor | ID |
  | :--- | :--- |
  | `zz_sim_trx_m_daily_format` | `SkbCDBKn8WhdBDvY` |
  | `zz_sim_trx_m_enrichment` | `gSCqfuR7inTR0Yjh` |
  | `zz_sim_trx_m_grouping` | `QpMQ8nc7FzME7a6o` |
  | `zz_sim_trxf_daily_format` | `DGhO8LEp6BRCftOy` |
  | `zz_sim_trxf_enrichment` | `uTwJSLAo8FGUvfzd` |
  | `zz_sim_trxf_grouping` | `HUhUkJta4glOZR98` |
  | `zz_sim_mkt_m_email_result` | `M5CP2V5C5qZoM7iF` |

- **Activados** los 13 ejecutores simulados (todos menos `zz_sim_trx_enrichment_carga`) y `dataFAST_little`.

**R-C3 resuelto (2026-11-16), opción A elegida por el usuario.** Criterio: MongoDB es de esquema flexible, así que el validador no debe romper escrituras por tipos numéricos ni por `null` con significado de «sin dato». La decisión es D19:

- en logs y métricas, los numéricos usan `number`;
- en logs, los campos que limpia el reset admiten `null` y `failedAt` acepta texto;
- `Datafastprocess` no cambia.

Se aplicó el validador en `sidisDataFast`. `validator_probe.js` da 25/25: solo se rechazan la falta de clave única (M08, L15), `processCustomId: null` (L12) y una fecha como texto en `startTimestamp` (L14). S03 y S04 ya no deberían chocar con el validador.

## Fase 3: resultados (2026-11-16)

**Incidencia de configuración, resuelta:** la credencial Mongo de `.env` (`N8N_MONGO_CREDENTIALS`) era de otra base. Los primeros lanzamientos de la tanda 2 respondieron 200 vacío y las ejecuciones mostraban `MongoDB_ReadDatafastprocess` con 0 elementos.
- El usuario corrigió el ID (ahora `nIy2CMQthv9TcTzr`) y se actualizaron los 22 workflows (8 del alcance y 14 ejecutores): 113 nodos Mongo.
- Se comprobó en las ejecuciones que, mientras se usó la credencial errónea, no se escribió nada en otra base: todas las corridas se detuvieron al no encontrar el blueprint.
- `n8n_api.js` incorpora `executions` (solo lectura; el usuario autorizó leer ejecuciones del alcance sin preguntar).

**Tanda 1 (S09, S08): PASA.**

**Tanda 2 (S01, S04, S02, S03, S06): 4/5.**

| ID | Resultado | Notas |
| :--- | :--- | :--- |
| S01 | PASA | SUCCESS en 179 s. 4 COMPLETED y 1 SKIPPED, dependencias en orden, métricas de duración correctas (`averageDurationSeconds` = suma / éxitos). |
| S04 | PASA | `RETRY_GROUP` de `op4`: se reejecuta con `retryCount: 1` y el proceso vuelve a SUCCESS. **Confirma que R-C3 (D19) quedó resuelto.** |
| S02 | PASA | La operación sin ruta queda FAILED, su dependiente PENDING y la rama company COMPLETED. `Orchestrator_LogicalFailure` registrado y el fallo no suma duración. |
| S03 | FALLA | El 1er `RETRY_FULL` funciona. El 2º se rechaza bien en lógica (ejecución 59308: «Reintentos agotados… El proceso no se relanza»), pero **quien llama recibe HTTP 200 con cuerpo vacío**. |
| S06 | PASA | El splitter recibe 404 y el ErrorHandler sella FAILED (nivel 2) en 54 s. El proceso termina FAILED. |

**TRZ (Tarea a):** en S01 y S02 los logs no llevan `createdAtDate`, `updatedAtDate` ni `updatedBy`. La métrica cumple. Coincide con la regla estática S10.

**Hallazgos nuevos para el triage:**
- **R-API1:** cuando `dataFAST` rechaza una entrada (`processName` sin blueprint, reintentos agotados u otro `throw` antes de `Respond_*`), el webhook responde **200 con cuerpo vacío**. El llamador no puede distinguir aceptado de rechazado. Debería responder con un error explícito (4xx y mensaje).
- **R-SPL1:** el splitter responde 200 a un payload `{}` (S08) y después falla en `Code_FormatForQueued` (`Cannot read properties of undefined (reading 'map')`). Debería validar la entrada.

**Tanda 3 (S01b, S01c, S05): PASA.** Se repitió tras un corte de red local que interrumpió el runner. Antes de relanzar se esperó a que terminara la corrida de S01b que había quedado en curso, para no solaparlas.

| ID | Resultado | Notas |
| :--- | :--- | :--- |
| S01b | PASA | `zz_sim_trx_daily_format`: SUCCESS en 629 s, 38 logs COMPLETED, sin duplicados de clave única y dependencias respetadas. |
| S01c | PASA | `zz_sim_trx_grouping` con agregaciones reales: SUCCESS en 282 s. Hay 2000 de 2000 documentos de negocio con trazabilidad completa y `blame_<operación>` de todas las operaciones, y ningún `createdAt` pisado. |
| S05 | PASA | `zz_sim_mkt_profile360`: `07_banking_people` queda sellada FAILED por el ErrorHandler, la consolidación people sigue PENDING y no queda nada QUEUED ni RUNNING. |

**R-EH4 confirmado:** en la ejecución 59439 del ErrorHandler, `MongoDB_UpdateMetricsFailed` falla con «Expected ',' or '}' after property value in JSON». El `errorMessage` con comillas rompe el pipeline: el log se sella, pero la métrica no registra el fallo en `errorsHistory`.

**TRZ:** igual que en la tanda 2, los logs no llevan `createdAtDate`, `updatedAtDate` ni `updatedBy`. Los documentos de negocio de S01c sí cumplen el estándar completo.

**Opciones de guardado de ejecuciones (pedido del usuario, 2026-11-16):** todos los workflows declaran `saveDataErrorExecution: "all"`, `saveDataSuccessExecution: "all"`, `saveManualExecutions: true` y `saveExecutionProgress: true`.
- **Repo:** los 9 de `workflows/` y `build_executor.js`.
- **n8n:** se subieron los 22 workflows al terminar la tanda 3, conservando su estado.
- `saveExecutionProgress: true` se asumió así, porque el mensaje del usuario se cortaba en ese punto.

**Tanda 4 (S18, S11, S12, S10).**

| ID | Resultado | Notas |
| :--- | :--- | :--- |
| S12 | PASA | `collection_management` en modo ALL: 23 operaciones `delete_*` COMPLETED, `deletedTotal` 0, ninguna colección `test_cm_*` cambia de tamaño y métrica SUCCESS. |
| S10 | PASA | El runner se cortó por la red local y se verificó la misma secuencia con `--seq`. 3 fechas con 30 operaciones COMPLETED cada una, una a la vez y en orden. |
| S18 | FALLA → corregido | `little`: `MongoDB_UpsertProcessMetricsRunning` → «Document failed validation». La causa es que `lastSuccessfulExecution` iba como objeto anidado con fechas en texto, y `dateFields` no convierte campos anidados. |
| S11 | FALLA → corregido | batch: `MongoDB_InsertControllerLog` → «Document failed validation» por `n8nParentExecutionId: null`. El runner además exigía 200 y la plantilla responde 202. |

**Decisión del usuario (2026-11-16):** MongoDB es de esquema flexible. Se adopta el validador mínimo (**D20**), que en la base solo exige `_id` y la clave única, y los valores incorrectos se corrigen **en origen**.

- **Plantillas `batch` y `little`, corregidas en origen:**
  - `lastSuccessfulExecution` se envía como claves con punto, que el nodo Mongo convierte a Date;
  - al arrancar o fallar no se inventa una `lastSuccessfulExecution`;
  - los logs de batch no escriben `null` innecesarios;
  - batch cierra en `SUCCESS`.

  Las dos plantillas se subieron a n8n.
- **Runner:**
  - reintenta las consultas ante errores de red (`ServerSelection`, `querySrv`/`queryTxt`, `ETIMEOUT`…);
  - S10 admite `--seq` y el fail-fast pasa a S10b;
  - S11 acepta cualquier respuesta 2xx.
- **Pendiente de la tanda 4:** repetir S18 y S11 y ejecutar S10b.

**Tanda 4: resultado final (2026-11-16): 5 de 5 escenarios pasan (S18, S11, S12, S10, S10b).**

| ID | Resultado | Notas |
| :--- | :--- | :--- |
| S18 | PASA | `little` por webhook: ACK inmediato, log `COMPLETED`, métrica `SUCCESS` con duraciones correctas. Antes del arreglo el log terminaba en `SUCCESS` y las fechas de `lastSuccessfulExecution` se guardaban como texto; ya corregido en origen. |
| S11 | PASA | batch: 10 lotes COMPLETED, 500 de 500 documentos PROCESSED, controlador COMPLETED y métrica SUCCESS. |
| S12 | PASA | `collection_management`: 23 operaciones `delete_*`, `deletedTotal` 0 y ninguna colección cambia de tamaño. |
| S10 | PASA | Controlador de fechas por proceso: 3 fechas, una a la vez y en orden. |
| S10b | PASA | Fail-fast: con `zz_sim_mkt_email_result` solo se lanza la 1a fecha. |

**Un intento intermedio de S11 falló por un corte transitorio:** el controlador batch murió en `HTTP_DispatchBatchWorkerAsync` con «The connection was aborted, perhaps the server is offline» tras 3 lotes, y se repitió con éxito. Hubo cortes de red esa tarde. Aun así deja un hallazgo real:

- **R-BATCH1:** la plantilla batch no tiene `errorWorkflow` (ni en el repo ni en la instancia). Si el controlador cae a mitad de corrida, nadie sella el log del controlador ni la métrica: quedan en `RUNNING` indefinidamente. Se trata en el triage.

**Corregido en origen durante la tanda:** `lastSuccessfulExecution` de batch y `little` como claves con punto, logs de batch sin `null` innecesarios, batch cierra en `SUCCESS` y el log de `little` termina en `COMPLETED`.

