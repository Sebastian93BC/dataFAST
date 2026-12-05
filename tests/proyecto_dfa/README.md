# Proyecto de prueba de dataFAST (INTEGRACION-DFA)

Proyecto mínimo con la estructura de `template-data-flow-automation`, para probar el generador y el despliegue sin tocar el piloto ni un proyecto de cliente:

```text
src/DMS/01_base_demo/      operations/mongo/01_normaliza.mongodb, 02_enriquece.mongodb + dataFAST/blueprint.csv
src/DMS/02_resumen_demo/   operations/mongo/01_resume.mongodb + dataFAST/blueprint.csv
src/DMS/03_compuesta_demo/ operations/mongo/01_convierte/{a_tasas,b_aplica}.mongodb + dataFAST/blueprint.csv
```

`03_compuesta_demo` es una operación compuesta (`AJUSTES-PILOTO`, P3): `a_tasas` devuelve las tasas del día (`tasas_demo`) en un documento y `b_aplica` las usa (`TASAS <- pieza a_tasas`, como `{ $literal: TASAS }`) para escribir `convertido_demo`. Si el día no tiene tasas, `a_tasas` no devuelve nada y la operación falla.

`dataFAST/Datafastprocess.json`, `dataFAST/workflows/*.json` y `dataFAST/test/*.json` de cada proceso son **generados** por `deploy/build/build_project.js`, y se versionan para que `--check` tenga contra qué comparar. Las operaciones son de ejemplo.

Sus operaciones llevan la cabecera del estándar de la plantilla (`CABECERA-GENERADOR`): `01_normaliza` usa `D`, la fecha de la corrida, borra su día antes (`Borrado previo: base_demo { day: D }`) y corre solo los lunes (`Cadencia: semanal (lunes)`); las otras dos son diarias y sin borrado.

Sus `blueprint.csv` siguen [`docs/guides/blueprint.md`](../../docs/guides/blueprint.md) (`retryAttempts` 3 y 1: admiten reintentos).

Su código de proyecto es `DEMO`: sus workflows se llaman `DEMO_DMS_01_base_demo`, `DEMO_DMS_01_base_demo_test_01_normaliza`… (T51). No tiene archivo de variables propio, así que el código se pasa como variable de entorno:

```bash
PROJECT_CODE=DEMO node deploy/build/build_project.js --project tests/proyecto_dfa [--check]
```

`tests/deploy_local.py` y las pruebas sin conexión se lo pasan solos.

**Bases** (plan `N8N-MULTIPROYECTO`): `src/DMS/module.yaml` declara `tool: dataFAST` y `database: demo`, y `build_project.js` la escribe en cada `Datafastprocess.json` con `projectCode: DEMO`. En `local`, con `LOCAL__DATABASE_PREFIX=datafast_`, la base de control es `datafast_dataFAST` y la operativa `datafast_demo`; en n8n hacen falta las credenciales `DEMO · MongoDB · datafast_dataFAST` y `DEMO · MongoDB · datafast_demo`, con sus IDs en `LOCAL__N8N_MONGO_CRED_ID_DATAFAST` y `LOCAL__N8N_MONGO_CRED_ID_DEMO`.

Lo usan `tests/offline/test_dfa_build_project.js` y `test_dfa_deploy.py` (copiándolo a un directorio temporal). Para un despliegue real en un n8n local, ver [`deploy/local/README.md`](../../deploy/local/README.md) y las variables de [`docs/guides/environment-configuration.md`](../../docs/guides/environment-configuration.md) (plantilla: [`.env.example`](../../.env.example)). Con el archivo de variables del repo: `python3 tests/deploy_local.py --general` y después `python3 tests/deploy_local.py` (añade `--branch local` y `PROJECT_CODE=DEMO`).
