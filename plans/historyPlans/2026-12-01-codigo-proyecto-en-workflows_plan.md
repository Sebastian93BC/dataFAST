# Plan: el código del proyecto delante de sus workflows (`CODIGO-PROYECTO`)

`ID: CODIGO-PROYECTO` | `Estado: Completado (2026-12-01)` | `Creado: 2026-12-01`

## 1. Objetivo

Pedido desde `template-data-flow-automation` (2026-12-01, su decisión T51). Los workflows que genera `build_project.js` para un proyecto llevan delante el código del proyecto, para reconocerlos en n8n:

| Workflow | Hoy | Con T51 |
| :--- | :--- | :--- |
| Ejecutor del proceso | `DMS_01_transactions` | `SB7_DMS_01_transactions` |
| Prueba de una operación | `DMS_01_transactions_test_00_bcv_rates` | `SB7_DMS_01_transactions_test_00_bcv_rates` |

El código sale de `PROJECT_CODE`, que la plantilla pone sin prefijo de rama en el `.env` del proyecto y no es secreto (su T39). Bloquea la segunda prueba del piloto: el despliegue no borra workflows, así que tiene que estar antes de que el usuario despliegue en su n8n local.

## 2. Qué cambia y qué no

- **Webhook**: no cambia. La ruta del ejecutor sigue siendo `/webhook/<processName>`, que es la que arma el splitter (`HTTP_CallExecutor`) desde `Datafastprocess`; no depende del nombre del workflow.
- **`Datafastprocess`**: no cambia. `processName`, `moduleName` y la `webhookUrl` (la del lanzador según `processType`) no llevan el código.
- **ErrorHandler**: no cambia su lógica. Reconoce el ejecutor por el nodo `Webhook_ReceiveSingleOp` y por los IDs de ejecución, no por el nombre del workflow. El nombre nuevo aparece en `failedWorkflowName` (el aviso) y, en una caída de infraestructura sin log, en el `operationName` del error en `Datafastprocessmetrics`.
- **Lo que ya está desplegado**: el despliegue es por nombre exacto. Un ejecutor desplegado antes de T51 (`DMS_01_transactions`) quedaría junto al nuevo con la misma ruta de webhook, y el nuevo no podría activarse. Lo trata como a los nombres `Sidis_*`: aborta y pide borrar el viejo en n8n (o `--allow-legacy` si ya está inactivo). Los workflows de prueba viejos, que no tienen webhook, solo dan un aviso.

## 3. Pasos

| Paso | Qué |
| :--- | :--- |
| C1 | `build_project.js`: lee `PROJECT_CODE` (variable de entorno, si no la línea sin prefijo del `.env` del proyecto). Si falta, o no cumple la regla de la plantilla (`^[A-Z][A-Z0-9]{1,9}$`), o solo está con prefijo de rama, lo dice y no genera (ni con `--check`). Al escribir, borra de `dataFAST/workflows/` y `dataFAST/test/` los `.json` que ya no genera ningún blueprint (los de nombre viejo) y lo dice |
| C2 | `build_executor.js`: `options.projectCode` delante del nombre del ejecutor; `buildOperationTestWorkflow` igual. Los ids de nodo no cambian |
| C3 | `deploy.py`: pasa a `build_project.js --check` el `PROJECT_CODE` que resuelve (sirve con `--env-file`); aborta si ese n8n tiene el ejecutor con el nombre anterior a T51; avisa de los workflows de prueba con nombre anterior |
| C4 | Proyecto de prueba `tests/proyecto_dfa` con su código, `DEMO`, regenerado. `tests/deploy_local.py` lo pasa como variable de entorno |
| C5 | Pruebas: `test_dfa_build_project.js` (falta el código: error y no escribe; código inválido; código desde el `.env`; nombres con el código; borra los de nombre viejo), `test_dfa_deploy.py` (nombres nuevos en `--dry-run`; aborta con el ejecutor viejo en n8n), `test_adapt_operation.js` |
| C6 | Guía: `deploy/README.md` (nombres, de dónde sale el código, qué cambia y qué no en webhook, `Datafastprocess` y ErrorHandler, qué hacer con los ya desplegados), `docs/guides/environment-configuration.md` (`PROJECT_CODE`), `n8n-adaptation.md`, `migration-from-sidis.md`, `CHANGELOG.md` |

## 4. Verificación

- En el piloto (solo lectura): `build_project.js` genera `SB7_DMS_01_transactions` y `SB7_DMS_01_transactions_test_00_bcv_rates` en memoria, y `deploy.py --dry-run` los lista con esos nombres. Se hace con una copia del piloto en un directorio temporal, para no escribir en él.
- Pruebas sin conexión en verde.

## 5. Resultado (2026-12-01)

C1–C6 hechos.

- `build_project.js`: `readProjectCode` (variable de entorno, si no la línea sin prefijo del archivo de variables del proyecto; regla `^[A-Z][A-Z0-9]{1,9}$`). Sin código, con código inválido o solo con prefijo de rama: error y no escribe nada. Al escribir borra los sobrantes de `dataFAST/workflows/` y `dataFAST/test/` y los nombra; `--check` los señala sin borrar.
- `build_executor.js`: `workflowName(projectCode, módulo, proceso)` para el ejecutor y la prueba. Ids de nodo sin cambios: el ejecutor regenerado de `tests/proyecto_dfa` solo difiere en `name`.
- `deploy.py`: pasa su `PROJECT_CODE` al `--check` (vale con `--env-file`); `pre_t51_names` detecta el ejecutor de nombre anterior en ese n8n (aborta; `--allow-legacy` sigue con aviso) y las pruebas de nombre anterior (aviso).
- `tests/proyecto_dfa` con el código `DEMO` (`DEMO_DMS_01_base_demo`, `DEMO_DMS_02_resumen_demo` y sus pruebas); `tests/deploy_local.py` lo pasa. `PROJECT_CODE` en `.env.example`.
- Docs: `deploy/README.md` (sección nueva sobre el nombre, qué cambia y qué no en webhook, `Datafastprocess` y ErrorHandler, y qué hacer con lo ya desplegado), `environment-configuration.md`, `n8n-adaptation.md`, `migration-from-sidis.md`, `tests/proyecto_dfa/README.md`, `tests/offline/README.md`, `design-decisions.md` (D24), `CHANGELOG.md`.

Verificación:
- Piloto, solo lectura: `build` en memoria lee `SB7` de su archivo de variables y da `SB7_DMS_01_transactions` y `SB7_DMS_01_transactions_test_00_bcv_rates`; su `workflows/DMS_01_transactions.json` sale como sobrante (se borrará al regenerar). En una copia del piloto sin su archivo de variables, `deploy.py --dry-run` lista `SB7_DMS_01_transactions` y, con `--only test`, `SB7_DMS_01_transactions_test_00_bcv_rates`. El piloto no cambió.
- `test_dfa_build_project.js` 36/36 (sección G nueva, 9), `test_dfa_deploy.py` 96/96 (sección R nueva, 8), `test_adapt_operation.js` 25/25 y el resto de la batería sin conexión en verde.
