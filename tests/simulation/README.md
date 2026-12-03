# Simulación de procesos en n8n (`VALIDACION-SIMULACION`)

> **Pendiente (`N8N-MULTIPROYECTO`, 2026-12-02):** el banco todavía usa una sola base (`DATAFAST_MONGO_DB` o `MONGODB_DATABASE`) y una sola credencial (`N8N_MONGO_CRED_ID`) para todos los nodos, y siembra blueprints `zz_sim_*` sin `projectCode`. Con el modelo nuevo, sus documentos en una base de control detendrían el siguiente despliegue (documentos sin `projectCode`). **No lo lances contra una base de control** hasta adaptarlo: anotado en el backlog.

> **Pendiente (2026-11-26):** el banco pasa a correr contra el n8n local en Docker (`deploy/local/`) y una sola base MongoDB (ambiente `local` por defecto), en lugar de la instancia de desarrollo `app.sidis.ai`. Los IDs de `n8n_targets.json` son de la instancia vieja: al montar el n8n local hay que recrear los workflows (con `deploy/deploy.py`) y refrescar esos IDs.

Herramientas del plan `2026-11-13-validacion-y-simulacion_plan.md` (plan en `plans/`). Prueban de punta a punta la cadena dataFAST con procesos simulados que copian la forma de los procesos reales.

Todo ocurre en la instancia n8n de **desarrollo** (sus workflows `dataFAST*` son de desarrollo) y en la base de desarrollo `sidisDataFast`. El repo es la fuente de verdad: los workflows de la instancia se actualizan con la versión del repo.

## Reglas

- **Base de datos:** solo la de desarrollo (`DATAFAST_MONGO_URI` + `DATAFAST_MONGO_DB` de `.env`), y solo datos de prueba:
  - documentos con `processName` `zz_sim_*`;
  - las colecciones `zz_sim_data_*`.
- **n8n:**
  - solo se actualizan los 6 workflows de `n8n_targets.json`, y siempre después de respaldar su JSON actual en `backup/`;
  - solo se crean ejecutores simulados `dataFAST_operations_zz_sim_*`;
  - `n8n_api.js` no tiene `delete`, y sin `--confirm` no hace nada.
- **Confirmación:** antes de cada acción en n8n (ver, crear, editar, activar o desactivar) se pide confirmación explícita al usuario.

## Variables de `.env`

| Variable | Uso |
| :--- | :--- |
| `DATAFAST_MONGO_URI`, `DATAFAST_MONGO_DB` | Base de desarrollo (`escenarios.js`, `db.sh`) |
| `N8N_API_URL`, `N8N_API_KEY` | API de n8n (`n8n_api.js`). La clave viaja a `curl` por stdin. |
| `N8N_WEBHOOK_URL` | Base de los webhooks |
| `N8N_MONGO_CRED_ID` | ID de la credencial Mongo de desarrollo en n8n (y, opcional, `N8N_MONGO_CRED_NAME`) |
| `N8N_API_CRED_ID` | ID de la credencial `n8nApi` creada en n8n para que el ErrorHandler lea las ejecuciones caídas (C1) y, opcional, `N8N_API_CRED_NAME`. Sin ella el ErrorHandler no se genera |

## Archivos

| Archivo | Qué hace |
| :--- | :--- |
| `sim_config.json` | Catálogo de procesos simulados: proceso real de origen, escala del paralelismo y comportamiento por operación (`wait`, `sinruta`, `crash`, `agg`). |
| `build_sim_processes.js` | Clona la topología de los `proyectos/*/Datafastprocess.json` reales, valida con las reglas de `generate_process_json.js` y genera los ejecutores con `buildExecutorWorkflow`, reemplazando cada `NoOp` por su comportamiento. Escribe `sim/`. |
| `n8n_targets.json` | Workflows existentes que se actualizan (ID y nombre en n8n) y prefijo de los ejecutores simulados. |
| `build_n8n_workflows.js` | Prepara los JSON a subir en `n8n/`: versión del repo con el nombre de n8n, credencial Mongo de desarrollo y Gmail desactivado. Termina con un autochequeo. |
| `n8n_api.js` | `backup`, `update`, `create`, `activate`, `deactivate`, `rename`, `delete` (solo ejecutores `zz_sim_*` registrados), `executions` (solo lectura) y `status`, dentro del alcance. |
| `escenarios.js` | `seed` (blueprints y datos sintéticos), `smoke` (proceso de humo), `run S.. [--no-smoke]` (lanza y verifica; escribe `RESULTADOS.md`), `prepare-s07` y `cleanup`. |
| `lib.js` | Utilidades comunes: `.env`, EJSON, `mongosh`, `curl`. |

`sim/`, `n8n/`, `backup/` y `dev.config.json` no se versionan: son regenerables o locales.

## Proceso de humo

`run` empieza por un proceso de humo (`escenarios.js smoke`, se omite con `--no-smoke`): lanza `zz_sim_humo`, un blueprint con una única operación inactiva, así que todos sus logs nacen `SKIPPED` y el proceso cierra en `SUCCESS` sin despachar nada ni necesitar ejecutor. Si n8n responde 404 («No existe blueprint»), su credencial de Mongo apunta a otra base distinta de la de `.env` y la tanda se cancela antes de gastarse (el 2026-11-16 una tanda se perdió así).

## Límites de la API pública de la instancia (revisar si se actualiza n8n)

- `settings` no admite `callerPolicy` (el esquema `workflowSettings` de `/api/v1/openapi.yml` tiene `additionalProperties: false`): `n8n_api.js` solo envía las claves permitidas y n8n aplica su valor por defecto (`workflowsFromSameOwner`).
- No hay endpoint para detener una ejecución. Una ejecución colgada se detiene desde la interfaz.
- El listado de ejecuciones no devuelve `status` (`n8n_api.js executions` puede mostrar `?`): se interpreta por el último nodo y por el error que imprime.
- Los nodos de tipo webhook creados por la API necesitan `webhookId`; sin él el webhook responde 404 «not registered».
- Las llamadas usan `curl -K -` con la clave por stdin, para que no aparezca en la lista de procesos.

## Flujo

```bash
# Fase 0 (sin red)
node tests/simulation/build_sim_processes.js
node tests/simulation/build_n8n_workflows.js

# Fase 1 (base de desarrollo)
collections/scripts/db.sh apply-validators
node tests/simulation/escenarios.js seed

# Fase 2 (n8n, cada paso con confirmación)
node tests/simulation/n8n_api.js backup dataFAST --confirm
node tests/simulation/n8n_api.js update tests/simulation/n8n/dataFAST.json --confirm
node tests/simulation/n8n_api.js create tests/simulation/n8n/dataFAST_operations_zz_sim_ventas_diarias.json --confirm
node tests/simulation/n8n_api.js activate dataFAST_operations_zz_sim_ventas_diarias --confirm

# Fase 3
node tests/simulation/escenarios.js run S01 S01b S01c S02 S03 S04 S05 S06 S08 S09 S10 S11

# Cierre
node tests/simulation/escenarios.js cleanup
node tests/simulation/n8n_api.js deactivate dataFAST_operations_zz_sim_<...> --confirm
```

Para volver a un workflow como estaba antes, su respaldo está en `backup/<nombre>__<fecha>.json`.

## Procesos simulados

Las topologías de origen están en `fixtures/` (`_ejemplo`, `trx`, `mkt`): copias neutras de procesos reales, sin nombres de cliente ni URLs.

| Simulado | Basado en | Escenarios |
| :--- | :--- | :--- |
| `zz_sim_ventas_diarias` | `_ejemplo` · `Demo_Ingesta_Ventas_Diarias` (+ 1 operación inactiva) | S01, S04, S07, S09 |
| `zz_sim_trx_daily_format` | `trx` · `daily_format` | S01b |
| `zz_sim_trx_enrichment` | `trx` · `data_enrichment` (`agg`) | S10 |
| `zz_sim_trx_enrichment_carga` | `trx` · `data_enrichment`, escala real | S13 (opcional, `--carga`) |
| `zz_sim_trx_grouping` | `trx` · `final_collection_grouping` (`agg`) | S01c |
| `zz_sim_mkt_email_result` | `mkt` · `02_updateEmailResult` (`sinruta` en `01_updated_graylist_people`) | S02, S03, S10 |
| `zz_sim_mkt_profile360` | `mkt` · `01_enrichment_profile360` (`crash` en `07_banking_people`) | S05 |
| `zz_sim_mkt_webhook_batch` | `mkt` · `01_processwebhook`, con la plantilla batch | S11 |
| `zz_sim_rbatch2_fail` | copia de `zz_sim_mkt_webhook_batch` sobre `zz_sim_data_rbatch2` (9 documentos, lotes de 3; un validador hace fallar el lote del documento `failMe`). Lo crea el propio escenario | S29 |
| `zz_sim_mkt_gestion` | `mkt` · `03_gestion`, con la plantilla collection_management | S12 |
| `zz_sim_sin_ejecutor` | sintético, sin ejecutor (404 en el splitter) | S06 |
| `zz_sim_little` | sintético, plantilla `little` por su webhook `datafast-little` | S18 |

### Módulos simulados (por `dataFAST_ModuleOrchestrator`)

| Módulo | Etapa 1 | Etapa 2 | Etapa 3 | Escenarios |
| :--- | :--- | :--- | :--- | :--- |
| `zz_sim_TRX` (BdV · `TRX`) | `zz_sim_trx_m_daily_format` | `zz_sim_trx_m_enrichment` | `zz_sim_trx_m_grouping` | S14, S17 |
| `zz_sim_MKT` (`mkt` · `MKT`) | `zz_sim_mkt_m_webhook_batch` (batch) | `zz_sim_mkt_m_email_result` | `zz_sim_mkt_m_gestion` (collection_management) | S15 |
| `zz_sim_TRX_falla` | `zz_sim_trxf_daily_format` | `zz_sim_trxf_enrichment` (`sinruta` en `op20_s21`) | `zz_sim_trxf_grouping` (no debe lanzarse) | S16, S17 |

Cada proceso de módulo lleva un `webhookUrl` según su tipo (`defaults.webhookPaths` de `sim_config.json`). `escenarios.js seed-cm` carga los datos de `tests/collection_management/` que necesita la etapa 3 de `zz_sim_MKT`.
