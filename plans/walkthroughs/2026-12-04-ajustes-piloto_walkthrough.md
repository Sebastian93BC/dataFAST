# Walkthrough: lo que salió de las cinco tareas del piloto

Plan: [2026-12-03-ajustes-tareas-piloto_plan.md](../historyPlans/2026-12-03-ajustes-tareas-piloto_plan.md) (`AJUSTES-PILOTO`). Aprobado el 2026-12-04 con las tres recomendaciones y seis puntos más (P7–P12).

## Commits (un paso, un commit; en `main`)

| Paso | Commit | Qué |
| :--- | :--- | :--- |
| plan | `1035e3b` | Plan aprobado, con P7–P12 |
| A1 | `a8a9f66` | El despliegue general no depende de los procesos |
| A2 | `b4509e0` | `--migrate-control --yes` crea las colecciones de control que falten (`apply_validators.js`, nunca `drop()`) |
| A4 | `85e9116` | `n8n-adaptation.md` sin `00_bcv_rates` como cabecera vieja |
| A5 | `6bd865c` | El aviso de la credencial renombrada dice qué despliegue lo quita |
| A6 | `1f99373` | `PROJECT_CODE` desde `.copier-answers.yml` cuando falta; error si no coincide |
| A7 | `280b4c1` | El generador se detiene si una operación nombra otra base |
| A3 | `022b524` | Operaciones compuestas en el generador (y P12) |
| A8 | `431370c` | `deploy.py --env-template` |
| A9 | `dc5509d` | Contrato de `Databasecollection` |
| A10 | `339727b` | La base de cada copia de `collection_management` en sus logs y métricas |
| A11 | `bfb7f64` | El detalle de MongoDB (`errInfo`) en el log |
| A12 | este commit | Decisiones D28 y D29, walkthrough y cierre |

A3 se hizo después de A7 porque es el paso más grande; el orden de los commits no cambia nada.

## Qué cambió para quien usa dataFAST

| Antes | Ahora |
| :--- | :--- |
| `deploy.py --general` fallaba en un proyecto sin procesos | Despliega los generales y dice que no hay generados que comprobar. Sin `--general` y sin procesos, se detiene con un mensaje claro |
| La migración pedía el general antes | Con `--yes` crea antes las colecciones de control que falten |
| Una operación compuesta quedaba con el nodo vacío y el piloto la componía con un script | La compone `build_project.js`: un nodo por pieza; `X <- pieza a_x` con `{ $literal: X }`; si la pieza leída no devuelve documentos, la operación falla y el log lo dice |
| `PROJECT_CODE` solo del entorno o del archivo de variables | También de `.copier-answers.yml` (`project_code`) |
| Un `$merge`/`$lookup` a otra base pasaba | Error del generador: un módulo trabaja con una sola base |
| Las variables de dataFAST se escribían a mano | `deploy.py --env-template [--branch B]` imprime el bloque sin valores, con una `N8N_MONGO_CRED_ID_<BASE>` por base |
| Las copias de `collection_management` compartían `processName` y métricas | `database` en sus logs y métricas; `processName` por defecto `collection_management_<base>` |
| «Document failed validation», sin más | «… · documento _id "m1": faltan zz_obligatorio» y `errorDetails` con el detalle entero |

## Lo que se apartó del plan

- **La comprobación de la pieza vacía es un nodo Code** (`Code_<op>_<pieza>_Comprueba`), no una expresión que lanza. La primera versión lanzaba dentro de la expresión del nodo siguiente. Funcionaba en las pruebas sin conexión, pero en n8n 1.89.0 el log decía «"undefined" is not valid JSON». Después, el nodo Code partía el mensaje en su primer `: ` y el log perdía el nombre de la pieza. Los mensajes ya no llevan `: ` (D28). Respecto al script del piloto, los nodos y conexiones son los mismos, más ese nodo.
- **`executeOnce`** solo hace falta detrás de una pieza que ni se lee ni escribe: detrás de una pieza leída, la comprobación ya deja un elemento.
- **`errorDetails` es texto JSON**, no un objeto (D29).
- **`--env-template`** también toma las bases de `dataFAST/workflows.yaml`, y no pide `PROJECT_CODE` si está `.copier-answers.yml`.
- **`--check`** da el `--process` de cada proceso desactualizado, no un aviso propio de las compuestas (P12 queda dentro de A3).

## Verificación

- **Sin conexión:** todos los `tests/offline/test_*.js` (salvo `test_errorhandler_metricas.js`, que escribe en una base), `test_dfa_deploy.py` 158/158, `test_db_sh.py` 9/9 y `check_workflows_static.js` sin defectos. Pruebas nuevas: `test_compuesta.js` (39), `test_dfa_deploy.py` §T, §U y §V, `test_n8n_multiproyecto.js` §C2 y `test_c1_errorhandler_api.js` §F.
- **Piloto, solo lectura:** se copiaron `src/` y `.copier-answers.yml` al scratchpad. El generador compone `00_switch_reconciliation` con los nodos y conexiones del script del piloto, más la comprobación. La copia pasa `--check` con `PROJECT_CODE` `SB7` tomado de `.copier-answers.yml`.
- **n8n 1.89.0 y MongoDB 7 desechables** (`--rm`, puertos propios; volúmenes sin cambios; Docker apagado al terminar), con una copia de `tests/proyecto_dfa`:
  - **A2:** `--migrate-control --yes` sobre una base de control vacía creó las tres colecciones con validador y copió los documentos con `projectCode`.
  - **A3, día con tasas:** `COMPLETED`, y `convertido_demo` con la tasa real (0.5), no la del ejemplo (0.92).
  - **A3, día sin tasas:** `FAILED`, con el log «… la pieza a_tasas de 01_convierte no devolvió documentos, así que b_aplica no corre (su parámetro TASAS sale de ella)» y nada escrito.
  - **A10:** la copia `demo` dejó `database: demo` y `processName: collection_management_demo` en sus dos logs y su métrica.
  - **A11:** un `$merge` que viola un validador `required` dejó el `_id` y la regla en `errorMessage` y el detalle en `errorDetails`. El reintento quedó `COMPLETED`, con `errorDetails: null` y el detalle en `errorHistory`.

## Para el piloto (fuera de este repo)

- Con esta versión puede borrar `compose_00_switch_reconciliation.js` y quitar `--skip-check`. Antes tiene que regenerar: el ejecutor gana `Code_00_switch_reconciliation_a_rates_Comprueba`.
- El documento de métricas `collection_management` de antes queda sin uso: cada copia escribe ahora `collection_management_<base>`.
