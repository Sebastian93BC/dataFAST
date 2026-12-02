# Plan: nodos `Respond_*` con "?" en el editor de n8n 1.89 (`RESPOND-1.1`)

`ID: RESPOND-1.1` | `Estado: Completado (2026-12-02)` | `Creado: 2026-12-02`

## 1. Objetivo

Pedido desde `template-data-flow-automation` (2026-12-02). En el n8n local (1.89.0) los nodos `Respond_*` salen con "?" y "Install this node to use it" en el editor, en el splitter, el orquestador de módulos, `collection_management`, `sequential_dates_controller`, `dataFAST` y el ejecutor generado. En ejecución funcionan: el curl de la segunda prueba del piloto recibió la respuesta de `Respond_New`. Reproducirlo, explicar la causa y corregirlo si está en los JSON de dataFAST.

## 2. Lo que se encontró

| Hecho | Evidencia |
| :--- | :--- |
| n8n 1.89.0 trae `respondToWebhook` en las versiones `[1, 1.1]`, no la 1.2 | `n8n@1.89.0` depende de `n8n-nodes-base@1.88.0`: `RespondToWebhook.node.js` dice `version: [1, 1.1]`; `GET /types/nodes.json` de un contenedor `n8nio/n8n:1.89.0` dice lo mismo |
| Los JSON de dataFAST declaraban 1.2 | 28 nodos en `workflows/` y el que escribe `deploy/build/build_executor.js` (el ejecutor versionado del piloto, `SB7_DMS_01_transactions.json`, lleva 1.2) |
| Con 1.2, el editor 1.89 muestra exactamente el síntoma | n8n 1.89.0 desechable (puerto 5699), splitter con sus `Respond_*` en 1.2, abierto en Chrome sin ventana: "?" en el lienzo y, al abrir el nodo, "Install this node to use it — This node is not currently installed. It is either from a newer version of n8n…" |
| Con 1.1 se ve bien | Mismo n8n, el mismo splitter en 1.1 y el ejecutor del piloto: nodos normales, el panel muestra "Respond With / Response Body / Response Code" |
| Por qué en ejecución funciona | El editor busca el tipo por nombre **y** versión (`nodeTypesStore.getNodeType`: `nodeVersions[version] ?? null`; con `null`, `NodeSettings` pone `nodeValid = false` y el aviso). El motor no: `respondToWebhook` no es un nodo versionado por clase y se ejecuta con cualquier `typeVersion` |
| Lo que hoy guarda el n8n del piloto | Su volumen (`datafast-piloto-suiche7b_n8n_data`, leído en solo lectura) tiene los 20 `Respond_*` en **1.1**, también en las instantáneas de sus 4 ejecuciones: el despliegue en rama `local` ya los baja. Con esa misma base (una copia sin credenciales en un n8n 1.89.0 desechable) no se reproduce |

La causa en dataFAST es que los JSON declaran una versión que n8n 1.89 no trae, y que solo la bajada del despliegue (`patch.downgrade_local_nodes`, en rama `local` o con `N8N_VERSION` ≤ 1.89) la tapaba. Cualquier camino que lleve el JSON a ese n8n sin esa bajada (otra rama sin `N8N_VERSION`, importar a mano el ejecutor versionado o un JSON de `workflows/`) produce el "?". Con lo que guarda hoy el n8n del piloto (1.1) el síntoma no se reproduce: si sigue apareciendo después de esta corrección hace falta saber en qué workflow y en qué n8n.

## 3. Pasos

| Paso | Qué |
| :--- | :--- |
| P1 | `respondToWebhook` 1.2 → 1.1 en los 28 nodos de `workflows/` (núcleo, plantillas, marketing) y en `build_executor.js`; regenerar los dos ejecutores de `tests/proyecto_dfa`. Entre 1.1 y 1.2 solo cambia que "Respond With" no admite expresión (`noDataExpression`), y aquí siempre es el literal `json` |
| P2 | Prueba nueva `tests/offline/test_n8n_node_versions.js` con la lista de tipos y versiones de n8n 1.89.0 (`tests/offline/fixtures/n8n-1.89.0-node-versions.json`): cada nodo de `workflows/` y de lo que generan `build_project.js` y `adapt_operation.js` existe en 1.89.0 |
| P3 | La bajada de `deploy.py` se queda como red para lo del proyecto editado en un n8n nuevo (`control.json`); `test_dfa_deploy.py` la sigue probando con un panel en 1.2 (rama `local`, `N8N_VERSION` 1.89 y 1.95) |
| P4 | Docs: D25 en `design-decisions.md`, fila en la historia de cada `docs/workflows/*_doc.md` afectado, `deploy/README.md`, `environment-configuration.md`, `tests/offline/README.md`, `CHANGELOG.md` |

No se tocan las copias ignoradas de `tests/simulation/` (respaldos y banco viejo, que `PRUEBAS-WORKFLOWS` retira).

## 4. Resultado (2026-12-02)

P1–P4 hechos. `test_n8n_node_versions.js` 6/6 (sin la corrección falla en los 28 nodos de `workflows/` y en los dos ejecutores generados); `test_dfa_deploy.py` 96/96; resto de la batería sin conexión en verde. Contenedores desechables de la reproducción (`n8n-repro-189`, `n8n-repro-pilot` y su volumen) borrados al terminar; el volumen del piloto no se modificó.
