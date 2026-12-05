# Pruebas: validación manual del repo (núcleo `dataFAST`)

Solo para ambiente de **desarrollo**. El agente escribe; **tú ejecutas**. Plan original: `plans/historyPlans/2026-10-13-validacion-manual-repo_plan.md`. Desde el 2026-11-13 estas pruebas se ejecutan de forma automatizada dentro del plan `plans/historyPlans/2026-11-13-validacion-y-simulacion_plan.md`.

| Archivo | Uso |
| :--- | :--- |
| `PLAN_DE_PRUEBAS.md` | Casos A01–F10, E01: qué hacer, resultado correcto y qué hallazgo cierra cada uno. |
| `RESULTADOS.md` | Plantilla donde pegas resultados y salidas. El agente la analiza después. |
| `check_workflows_static.js` | `node` · lee los JSON de `workflows/` y reporta `errorWorkflow` ausente, `"$NOW"`, nodos deshabilitados conectados, `Wait`, sintaxis de Code. Sin BD. |
| `check_docs_sync.js` | `node` · compara los nodos de cada workflow con su doc y la fecha del doc con la del último commit. Sin BD. |
| `validator_probe.js` | `_MONGOSH` · lee los validators **reales**, crea colecciones temporales `zz_probe_*`, prueba documentos candidatos y las elimina. |
| `seed_test_process.js` | `_MONGOSH` · blueprint de prueba (`seed_ok`, `seed_fail`, `cleanup`) para `processName = webhook-process`. |
| `test_cabecera_generador.js` | `node` · `CABECERA-GENERADOR`: la cabecera de la operación (`Parámetros`, `Cadencia`, `Borrado previo`; la vieja da aviso y `diaria`/`ninguno`, `catálogo` es error), `D` sustituida por `Set_RunDate` dentro de `$expr` (en un filtro directo, u otra fecha, nodo vacío), el nodo `MongoDB_<op>_BorradoPrevio`, `Set_RunDate` y el borrado en el ejecutor y en la prueba, la cadencia en `Datafastprocess` y su evaluación en `Code_PreExpandLogs` de `dataFAST` (código real: `SKIPPED` con `skipReason`). Sin BD ni n8n. |
| `test_n8n_node_versions.js` | `node` · cada nodo de `workflows/` y de lo que generan `build_project.js` y `adapt_operation.js` (sobre una copia de `tests/proyecto_dfa`) usa un tipo y una versión que trae n8n 1.89.0 (`fixtures/n8n-1.89.0-node-versions.json`, `RESPOND-1.1`). Sin BD ni n8n. |
| `test_compuesta.js` | `node` · operaciones compuestas (`AJUSTES-PILOTO`, P3): un nodo por pieza en cadena (ejecutor y prueba), `<- pieza` sustituido por lo que devuelve la pieza, el nodo que la comprueba (falla si no devuelve nada, sin `: ` en el mensaje), los errores del contrato, el borrado previo de una pieza, `executeOnce` y el mensaje de `--check`, sobre `tests/proyecto_dfa/src/DMS/03_compuesta_demo`. Sin BD ni n8n. |
| `test_dfa_build_project.js` | `node` · generador de proyectos (`build_project.js`, plan `INTEGRACION-DFA`): blueprint desde la carpeta, filas ↔ operaciones, columnas prohibidas, `processName` único, `--check` y el código del proyecto (`PROJECT_CODE`, T51), sobre copias de `tests/proyecto_dfa/`. Sin BD ni n8n. |
| `test_dfa_deploy.py` | `python3 -I` · despliegue (`deploy/deploy.py`) contra un n8n falso en memoria: orden, IDs y credenciales por nombre, URL interna, `local`, idempotencia, protecciones y registro. Sin BD (`--skip-mongo`). |

## Orden recomendado

1. Bloque A (terminal): `node tests/offline/check_workflows_static.js --solo-hallazgos` y `node tests/offline/check_docs_sync.js`.
2. Bloque B: consultas de RESULTADOS.md y `validator_probe.js`.
3. Bloque C: revisar *Error workflow* en n8n.
4. Bloque F: `seed_test_process.js` → casos → `cleanup`.
5. Bloque E: correr el agente.

## Cómo ejecutar los scripts de Mongo

En Compass: selecciona la base de **desarrollo**, abre `_MONGOSH`, pega **todo** el archivo (cada script imprime el nombre de la base activa al iniciar) y Enter. Alternativa por terminal: `mongosh "$DATAFAST_MONGO_URI" --quiet --file tests/offline/<script>.js`.

## Reglas

- `FALLA` confirma un defecto; no lo "arregles" antes de anotarlo.
- Los casos que editan un workflow en n8n (F07, F08, F09) **se restauran** al terminar.
- Si algo aborta con `[ABORTADO]`, no sigas: hay datos reales con ese `processName`.
