# Plan: guía del `blueprint.csv` de un proceso (`GUIA-BLUEPRINT`)

`ID: GUIA-BLUEPRINT` | `Estado: Completado (2026-12-01)` | `Creado: 2026-12-01`

## 1. Objetivo

Pedido desde `template-data-flow-automation` (2026-12-01). Qué columnas lleva `blueprint.csv`, qué significa cada una, qué valores admite y cuál usar por defecto no está en las guías: el agente del piloto leyó el generador, el workflow principal y los esquemas (54 llamadas a herramientas) para proponer una línea. Caso concreto: `retryAttempts` es el límite de reintentos manuales y con 0 dataFAST rechaza cualquier reintento con un 409 (`workflows/core/dataFAST.json`, `Code_ValidateAndPrepareReset`); el proyecto de ejemplo usa 0 sin decirlo.

## 2. Lo que dice el código (verificado)

| Columna | Al generar (`build_project.js`) | Al ejecutar |
| :--- | :--- | :--- |
| `operationName` | obligatoria; = archivo o carpeta de `operations/mongo/` | ruta del Switch del ejecutor, nombre de los logs y de `RETRY_GROUP` |
| `operationType` | vacía → `aggregation` | solo nombra el nodo vacío `NoOp_<op>_<tipo>` |
| `processStage` | vacía → 1; aviso si una dependencia está en la misma etapa o posterior | ninguno: el orden lo dan las dependencias (`Code_EvaluateDependencies`) |
| `dependencies` | separadas por coma; error si no existen o hay ciclo | lista cuando todas están `COMPLETED` o `SKIPPED` |
| `parallelBatchCount` | vacía → 1 | N logs con `parallelizationValue` 0..N-1, uno por llamada al ejecutor; el nodo adaptado de `operations/mongo/` no particiona |
| `retryAttempts` | vacía → **0** | límite de reintentos manuales por log; `retryCount >= retryAttempts` → 409 «Reintentos agotados». El workflow usa 3 solo si el campo falta en `Datafastprocess`, y el generador siempre lo escribe |
| `isActive` | vacía → `true` | `false`: el log nace `SKIPPED` y cuenta como hecho |
| `processType` | vacía → `DailyExecution`; aviso si no es de la lista | elige el lanzador (la `webhookUrl` que escribe el despliegue) |
| `moduleStage` | vacía → 1 | el orquestador de módulos corre las etapas en orden; las de una etapa, a la vez |
| `version` | vacía → 1 | no se usa al ejecutar |
| `collectionName`, `batchSize` | obligatorias si `Batch` | solo `Batch` |
| `processDescription` | texto | no se usa al ejecutar |

## 3. Pasos

| Paso | Qué |
| :--- | :--- |
| B1 | Guía nueva `docs/guides/blueprint.md`: formato del archivo, qué no va, cada columna (qué es, valores, si se deja vacía, recomendado, qué hace dataFAST con ella), `processType` y su lanzador, un ejemplo de una operación con lo que genera, y cómo se comprueba |
| B2 | Proyecto de ejemplo: `retryAttempts` 3 donde tenía 0 (la recomendación de la guía), regenerado; la prueba que cambia esa columna, ajustada |
| B3 | Enlaces: `process-table-prompt.md` (su variante `blueprint.csv` remite a la guía y deja de proponer 0 por defecto), `deploy/README.md`, `README.md`, `tests/proyecto_dfa/README.md`, `CHANGELOG.md` |

No cambia el generador: el valor por defecto de `retryAttempts` con la columna vacía (0) se documenta y se deja como propuesta en el resultado.

## 4. Verificación

- Cada afirmación de la guía, comprobada en el código (archivo y nodo citados en la guía).
- `build_project.js --check` del proyecto de ejemplo y la batería sin conexión en verde.

## 5. Resultado (2026-12-01)

B1–B3 hechos.

- `docs/guides/blueprint.md`: formato, columnas que no van, las 7 de operación y las 6 de proceso (qué es, valores, si va vacía, recomendado y qué hace dataFAST con ella), `processType` y su lanzador, un ejemplo de una operación con la salida real del generador (`Datafastprocess.json`, `DEMO_DMS_01_tasas`, `DEMO_DMS_01_tasas_test_00_tasas_demo`) y cómo se comprueba.
- Hallazgos que la guía deja dichos: `processStage` no ordena (lo hacen las dependencias); `parallelBatchCount` va en 1 con `operations/mongo/` (el nodo adaptado no lee `parallelizationValue`); en los enteros de operación un valor que no es entero (y el 0 en `processStage`/`parallelBatchCount`) se toma como vacío sin error; con `Batch`, `Little` o `CollectionManagement` el ejecutor generado no lo llama nadie.
- Proyecto de ejemplo: `retryAttempts` 3 donde tenía 0 y `collectionName` vacía en `01_base_demo` (no es `Batch`), regenerado. `test_dfa_build_project.js` ajustada.
- Enlaces: `process-table-prompt.md` (la columna J deja de proponer 0), `deploy/README.md`, `README.md`, `tests/proyecto_dfa/README.md`, `CHANGELOG.md`.
- Queda en `plans/PREGUNTAS.md`: alinear el valor por defecto de `retryAttempts` con la celda vacía (generador 0, workflow 3).

Verificación: `build_project.js --check` del proyecto de ejemplo, `test_dfa_build_project.js` 36/36, `test_dfa_deploy.py` 96/96 y el resto de la batería sin conexión en verde.
