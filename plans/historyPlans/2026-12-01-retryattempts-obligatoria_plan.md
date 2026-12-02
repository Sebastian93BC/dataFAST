# Plan: `retryAttempts` obligatoria en `blueprint.csv` (`RETRY-OBLIGATORIA`)

`ID: RETRY-OBLIGATORIA` | `Estado: Completado (2026-12-01)` | `Creado: 2026-12-01`

## 1. Objetivo

Decisión del usuario (2026-12-01), respuesta a la pregunta abierta de `GUIA-BLUEPRINT`. Con la celda de `retryAttempts` vacía, `build_project.js` escribía `0` (ningún reintento: 409), mientras que `dataFAST` usa `3` cuando el campo falta en `Datafastprocess`. Decisión: `0` sigue siendo un valor válido y significa lo mismo, pero la columna pasa a ser obligatoria. `build_project.js` falla si va vacía.

## 2. Pasos

| Paso | Qué |
| :--- | :--- |
| R1 | `build_project.js`: fila con `retryAttempts` vacío (o sin la columna) → error y no genera nada. Un valor que no es un entero ≥ 0 también es error: si no, `tres` seguiría quedando en `0` en silencio, que es lo que la columna obligatoria quiere evitar |
| R2 | Pruebas: `test_dfa_build_project.js` (vacía, sin la columna, no entera: error; `0` explícito: vale) y el blueprint de `test_adapt_operation.js`, que no la traía |
| R3 | `docs/guides/blueprint.md` (tabla, avisos y errores), `process-table-prompt.md` (variante `blueprint.csv`), `CHANGELOG.md`; la pregunta sale de `plans/PREGUNTAS.md` |

No cambia `generate_process_json.js` (la planilla): la decisión es sobre `blueprint.csv`.

## 3. Verificación

- El proyecto de ejemplo y el piloto (que ya la traen) siguen generando igual.
- Batería sin conexión en verde.

## 4. Resultado (2026-12-01)

R1–R3 hechos. `build_project.js` da error, con la fila y la operación, si `retryAttempts` va vacía (también si falta la columna) o no es un entero ≥ 0, y no escribe nada. `test_dfa_build_project.js` 41/41 (5 nuevas: vacía, no escribe, sin la columna, `tres`, `0` explícito vale); el blueprint de `test_adapt_operation.js` (26/26) lleva ahora la columna. El proyecto de ejemplo (`--check`) y el piloto (en memoria, `retryAttempts` 1) generan igual. Guías (`blueprint.md`, `process-table-prompt.md`) y `CHANGELOG.md` al día; la pregunta sale de `PREGUNTAS.md`. Batería sin conexión en verde.
