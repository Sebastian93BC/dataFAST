# Walkthrough: avisos del despliegue (tercera vuelta del piloto)

Plan: [2026-12-05-avisos-despliegue_plan.md](../historyPlans/2026-12-05-avisos-despliegue_plan.md) (`AVISOS-DESPLIEGUE`). Aprobado el 2026-12-05 con las tres recomendaciones:
- los obsoletos solo se avisan;
- la credencial se comprueba con `dataFAST_check` más `--check-n8n`, y el ErrorHandler dice el motivo del modo degradado;
- los workflows idénticos no se suben, salvo con `--force`, tras comprobar antes que n8n no cambia nada al guardar.

## Commits (un paso, un commit; en `main`)

| Paso | Commit | Qué |
| :--- | :--- | :--- |
| plan | `d7994b5` | Plan aprobado |
| B1 | `c4dc7b6` | `build_project.js --process` acepta el nombre, `<módulo>/<proceso>` o la ruta |
| B2 | `c7debad` | El general avisa de los generales que ya no genera y de las métricas que ya no escribe nadie |
| B3 | `e62f4b8` | `dataFAST_check`, su llamada al terminar el general, `deploy.py --check-n8n` y el motivo del modo degradado en el log |
| B4 | `c139523` | No se vuelve a subir un workflow que no cambió; `--force` sube igual |
| B5 | este commit | Walkthrough y cierre |

## Qué cambió para quien usa dataFAST

| Antes | Ahora |
| :--- | :--- |
| `build_project.js --process` solo aceptaba una forma | Acepta `01_transactions`, `DMS/01_transactions`, `src/DMS/01_transactions` o la ruta. Si el nombre está en dos módulos, pide cuál; si no existe, lista los procesos del proyecto |
| `dataFAST_collection_management` sin sufijo seguía en n8n sin que nadie lo dijera | El general lista los `dataFAST*` que ya no genera, con su estado y el motivo. No los desactiva ni los borra |
| La métrica `collection_management` de antes quedaba sin escritor, en silencio | El general avisa de las métricas sin blueprint ni copia vigente de `collection_management` |
| Una API key revocada en la credencial «n8n API» pasaba a modo degradado sin aviso | El general llama a `dataFAST_check` al terminar y avisa del 401/403 o de una `N8N_BASE_URL` que no llega desde n8n |
| No había forma de comprobar ese n8n sin desplegar | `deploy.py --check-n8n` solo comprueba: la API, los obsoletos, los generales que faltan y `dataFAST_check`. Sale con 1 si algo no funcionará |
| El log decía «Fallo (modo degradado: sin contexto de la API)» | Dice «Fallo (modo degradado: la API de n8n respondio 401; revisa la credencial n8n API)», o el motivo si no hubo respuesta |
| Cada despliegue hacía `PUT` de todo: `versionId` nuevo y reactivación | Lo que no cambió no se sube: `versionId` igual, `sin cambios` en el registro. `--force` sube igual |

## Lo que se apartó del plan

- **`--check-n8n` también dice qué generales faltan** en ese n8n, además de lo que pedía el plan. Es una línea más en la misma lista y explica por qué no está `dataFAST_check`.
- **`--check-n8n` sale con 0 si solo hay obsoletos.** Un obsoleto no rompe nada, y la decisión fue solo avisar. Sale con 1 si la API no autoriza o si `dataFAST_check` falta o falla.
- **`--dry-run` no compara**, porque no se conecta a n8n. Dice lo que enviaría, como antes.
- **El código HTTP del modo degradado sale de `error.cause.message` o de la pila.** n8n 1.89.0 no lo deja en un campo propio, como se vio en la corrida desechable.

## Verificación

- **Sin conexión:** todos los `tests/offline/test_*.js` (salvo `test_errorhandler_metricas.js`, que escribe en una base) pasan, más:
  - `test_dfa_deploy.py` 178/178: §W obsoletos, §X `dataFAST_check` y `--check-n8n`, §B sin cambios y `--force`;
  - `test_dfa_build_project.js` 69/69 (§I);
  - `test_c1_errorhandler_api.js` 53/53 (§G);
  - `test_db_sh.py` 9/9;
  - `check_workflows_static.js` sin defectos.
- **n8n 1.89.0 y MongoDB 7 desechables** (`--rm`, puertos propios), con una copia de `tests/proyecto_dfa`:
  - **Condición de B4, antes de implementarlo:** `GET /workflows/{id}` devuelve exactamente lo que recibió el `PUT` o el `POST`. Se compararon los diez workflows.
  - **B4:** un segundo despliegue general y de procesos dijo `sin cambios` en los diez, sin `PUT`. Sus `versionId` y su estado activo quedaron iguales. Un cambio hecho a mano en `dataFAST_splitter` se sobrescribió, y solo cambió el `versionId` de ese.
  - **B3, key buena:** «la credencial «n8n API local» autoriza en la API de n8n y N8N_BASE_URL (…) llega desde n8n», y `--check-n8n` salió con 0.
  - **B3, key revocada** (otra credencial con una key falsa): el general avisó «… no autoriza en la API de n8n (HTTP 401): el ErrorHandler trabajará en modo degradado …». Un fallo real dejó en el log «Fallo (modo degradado: la API de n8n respondio 401; revisa la credencial n8n API): … documento _id "m1": faltan zz_obligatorio». Con la key buena, el mismo fallo dejó «Operacion caida en su ejecutor: …».
  - **B3, `N8N_BASE_URL=http://localhost:5678`** (no llega dentro del contenedor): «N8N_BASE_URL (…) no se alcanza desde dentro de n8n (The service refused the connection …)», y `--check-n8n` salió con 1.
  - **B2:** con un `dataFAST_collection_management` sin sufijo en n8n y una métrica `collection_management` en la base de control, el general dio los dos avisos y no tocó ninguno.

## Para el piloto (fuera de este repo)

- **El primer `--general` con esta versión cambia dos `versionId`:**
  - el del ErrorHandler, porque cambió en B3;
  - el de `dataFAST_check`, que es nuevo.

  Los demás generales no cambiaron en este plan, así que quedan `sin cambios`. Desde el segundo despliegue, ninguno cambia si no cambió su copia.
- **Ese general avisará de `dataFAST_collection_management` sin sufijo y de la métrica `collection_management`.** Se desactivan o borran a mano cuando quieran; dataFAST no los toca.
- **Si avisa del 401:** pongan una API key vigente en la credencial «n8n API» de ese n8n y confirmen con `deploy.py --check-n8n`.
- **Llamada a `dataFAST_check`:** el despliegue lo llama por `N8N_WEBHOOK_URL` o, si no está, por `<N8N_API_URL>/webhook`. Tiene que alcanzarse desde la máquina que despliega.
