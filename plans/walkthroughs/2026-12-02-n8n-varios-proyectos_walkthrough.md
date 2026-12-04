# Walkthrough: un n8n por proyecto, con base de control propia

Plan: [2026-12-02-n8n-varios-proyectos_plan.md](../historyPlans/2026-12-02-n8n-varios-proyectos_plan.md) (`N8N-MULTIPROYECTO`, A20 de la plantilla). Aprobado el 2026-12-02 con las seis decisiones recomendadas (§6 del plan).

## Qué cambió para quien despliega

| Antes | Ahora |
| :--- | :--- |
| Una base: `DATAFAST_MONGO_DB`, `MONGODB_DATABASE` o la de la URI | Base de control `dataFAST` y una base operativa por módulo (`database` de su `module.yaml`); en `local`, con `LOCAL__DATABASE_PREFIX` delante |
| Una credencial MongoDB para todos los nodos (`N8N_MONGO_CRED_NAME`/`_ID`) | Una por base, `<PROJECT_CODE> · MongoDB · <base real>`; ID en `N8N_MONGO_CRED_ID_<BASE>` si n8n no lista. Cada nodo lleva la de su colección |
| `deploy.py` desplegaba todo | `deploy.py --general` (generales, `collection_management` por base, panel, workflows del proyecto, colecciones de control) y `deploy.py [--module/--process]` (ejecutores y blueprints) |
| Un `collection_management` por instancia | `dataFAST_collection_management_<base>`, con rutas `datafast-collection-management-<base>` |
| Documentos de control sin dueño | `projectCode` en los tres; el despliegue se detiene si hay de otro proyecto o sin código |
| — | `deploy.py --migrate-control --from <base vieja> [--yes]` |

## Piezas

- **Generador** (`deploy/build/build_project.js`): `readProcessConfig` lee `process.yaml` o `module.yaml`. Con `tool: dataFAST`, `database` es obligatoria. El nombre de base admite letras, números, `_` y `-`, hasta 48 caracteres, y no puede ser `dataFAST`. `projectCode` y `database` van a `Datafastprocess.json`.
- **Esquemas** (`collections/`): `projectCode` (patrón de la plantilla) en las tres colecciones y `database` en `Datafastprocess`. El validador de la base no cambia (D17).
- **Workflows:** `dataFAST`, `collection_management`, `batch`, `little` y `MKT_01` escriben `projectCode` en lo que crean, tomado del blueprint o del log. `collection_management` y `little` ganan `MongoDB_ReadProjectCode`, que no corta el flujo si no hay blueprints (`alwaysOutputData`).
- **`deploy/patch.py`:**
  - `mongo_node_class` clasifica cada nodo por su colección y las de su pipeline (`from`, `into`, `coll`, `$out`, `$unionWith`). Un `db:` explícito cuenta como operativo.
  - `patch_credentials` pone la credencial que toca o falla con `PatchError`.
  - `collection_management_for` hace la copia de una base.
- **`deploy/deploy.py`:**
  - `Config`: prefijo, base de control, `real_db` con el límite de 63 bytes y avisos de las variables retiradas.
  - Credenciales: `resolve_mongo_credentials`, con la comprobación cruzada.
  - Selección: `collect_workflows` por modo; `project_workflows` con `dataFAST/workflows.yaml`.
  - Comprobaciones previas: `prepare_n8n` y `check_control_base`.
  - MongoDB: `deploy_mongo` por modo y `migrate_control`.
- **`deploy/check_control_base.js`** (solo lee) y **`collections/scripts/migrate_control_base.js`**.
- **`collections/scripts/db.sh`:** base de control de `DFA_BRANCH`, con la precedencia del despliegue.

## Lo que salió al verificar

- **En M9, la primera migración con `--yes` se cayó a mitad.** Mis logs viejos de prueba tenían `parallelizationValue: ""`, y el validador pide `null` o número. Con datos reales de antes puede pasar lo mismo. La migración ahora cuenta esos documentos como rechazados, dice su `_id` y sigue con las demás colecciones, sin saltarse el validador.
- **Faltaba una salida para la decisión 5.** Si la base de control ya tenía documentos sin `projectCode`, la migración (que solo copiaba) no los arreglaba. Ahora también los marca, y `--from` igual a la base de control solo marca.
- **La salida de `mongosh` perdía la sangría de la primera línea** (`strip()`), y `db.sh` mostraba «mongodb:» como host de una URI sin usuario: corregidos.
- **`DATABASE_PREFIX` solo existe en `local`:** queda fuera de la comprobación de paridad entre ramas.

## Pruebas

| Prueba | Resultado |
| :--- | :--- |
| `tests/offline/test_dfa_deploy.py` (reescrita: general y procesos, credenciales por base, comprobación cruzada, `workflows.yaml`, selección, migración en seco, `Config`) | 136/136 |
| `tests/offline/test_dfa_build_project.js` (§F: `module.yaml`, `process.yaml`, `tool`, nombres) | 53/53 |
| `tests/offline/test_n8n_multiproyecto.js` (clase de nodo, copias, `projectCode` en los nodos Code reales) | 36/36 |
| `tests/offline/test_db_sh.py` (nueva) | 9/9 |
| Resto de la batería `tests/offline/test_*.js`, `build_project.js --check`, `build_marketing_templates.js update --check`, `check_workflows_layout.js` | en verde |
| M9 en n8n 1.89.0 + MongoDB 7.0 desechables | ver §7 del plan: 9 escenarios |

## Lo que queda fuera

- **La migración del piloto la lanza el usuario** (guía `docs/guides/migracion-base-de-control.md`, sección del piloto).
- **El piloto necesita:**
  - `database: suiche7b` en `src/DMS/module.yaml`;
  - `LOCAL__DATABASE_PREFIX=piloto_suiche7b_`;
  - dos credenciales en su n8n con sus IDs;
  - la regeneración con `build_project.js`, el despliegue general y la migración.

  *Corregido el 2026-12-04 (`AJUSTES-PILOTO`, P2): decía «el despliegue general, la migración y la regeneración», con la regeneración al final. El orden es regenerar, general, migración, procesos; y desde `AJUSTES-PILOTO` la migración con `--yes` crea las colecciones de control que falten, así que el general puede ir antes o después.*
- **La plantilla** tiene que hacer que `dfa deploy` distinga el general del de módulo y añadir las `N8N_MONGO_CRED_ID_<BASE>` a su `.env.example` (§5 del plan).
- **El archivo de variables de este repo necesita `LOCAL__DATABASE_PREFIX`** (por ejemplo `datafast_`) y los IDs `LOCAL__N8N_MONGO_CRED_ID_DATAFAST` y `LOCAL__N8N_MONGO_CRED_ID_DEMO` para `tests/deploy_local.py` y `db.sh`. Lo cambia el usuario.
- **`tests/simulation`** sigue con una base y una credencial: queda en el backlog.
- **No se probó en real** la corrida de una copia de `collection_management`. Sí se probaron su despliegue, sus rutas y sus credenciales.
