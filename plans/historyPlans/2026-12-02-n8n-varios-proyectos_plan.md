# Plan: un n8n por proyecto, con base de control propia (`N8N-MULTIPROYECTO`, A20 de la plantilla)

`ID: N8N-MULTIPROYECTO` | `Estado: Completado (aprobado el 2026-12-02 con las seis decisiones recomendadas; M1–M9 hechos y verificados)` | `Creado: 2026-12-02`

## 1. El modelo (decisión del usuario, 2026-12-02)

El usuario descartó el n8n compartido entre proyectos (opciones A, B y C del estudio anterior) y eligió la D, con una base de control propia:

| Regla | Qué dice |
| :--- | :--- |
| n8n | Un proyecto usa un solo n8n por ambiente; no hay n8n compartido. No hay prefijos de ruta ni generales por proyecto |
| Base de control | `Datafastprocess`, los logs y las métricas viven en una base llamada `dataFAST`, separada de las bases de los módulos. Hoy viven en la base del proyecto |
| Bases operativas | Cada módulo dice la suya en `module.yaml` (`database: bdv`), obligatoria si el módulo usa dataFAST. El nombre es el mismo en todas las ramas: cambia el clúster (la URI), como cambia el n8n. El despliegue usa la del módulo y `dataFAST` para la de control. `DATAFAST_MONGO_DB` sobra y `MONGODB_DATABASE` deja de usarse |
| `local` | Todos los proyectos comparten el clúster dummy, y cada base lleva delante el prefijo del proyecto, `LOCAL__DATABASE_PREFIX` del `.env`: con `piloto_suiche7b_`, las bases son `piloto_suiche7b_dataFAST` y `piloto_suiche7b_bdv`. Desaparece el sufijo `_dummy`. En las demás ramas no hay prefijo |
| `processName` | Sigue sin el código del proyecto. Cada documento de la base de control lleva `projectCode`, y el despliegue se detiene si esa base ya tiene documentos de otro proyecto |
| Credenciales | Una por base en cada n8n, con la base en su nombre (`SB7 · MongoDB · bdv`). La de control va en los generales y en los nodos de log del ejecutor; la de la base del módulo, en los nodos de sus operaciones. Si falta alguna, el despliegue se detiene y dice cuál |
| `collection_management` | Uno por base operativa. `Databasecollection` vive en cada base operativa; los logs de `collection_management` van a la base de control |
| Despliegues | Dos, separados. El **general** (workflows generales y colecciones de control) solo si se pide expresamente: al configurar el proyecto o al subir de versión de dataFAST. El de un **módulo o proceso** (blueprint y ejecutor) nunca toca los generales |
| Migración | Los `Datafast*` que ya existen en la base de cada proyecto (en el piloto, `piloto_suiche7b_dummy`) se copian a la base de control. Nunca se borran |

La plantilla ya hizo su parte en T55 (commit 810c259):
- `naming-and-structure.md` documenta `database` en `module.yaml`;
- `.env.example` cambia `LOCAL__MONGODB_DATABASE=<proyecto>_dummy` por `LOCAL__DATABASE_PREFIX=<proyecto>_`;
- su plan dice que "los `Datafast*` los copia el script de migración de dataFAST".

Para el piloto propone `database: suiche7b`, es decir, `piloto_suiche7b_suiche7b`.

## 2. Lo que hay hoy y choca con el modelo

| Hoy | Dónde | Con el modelo |
| :--- | :--- | :--- |
| Una sola base: `DATAFAST_MONGO_DB`, o si no `MONGODB_DATABASE`, o la de la URI | `deploy/deploy.py` (`MONGO_NAMES`), `collections/scripts/db.sh` | La de control es `[prefijo]dataFAST`; las operativas, `[prefijo]<database del módulo>` |
| Una credencial MongoDB para todos los nodos `mongoDb` de todos los workflows: `patch_credentials` cambia cada nodo por la de su tipo | `deploy/patch.py`, `resolve_credentials` | Dos clases de nodo: de control (colecciones `Datafast*`) y operativos (el resto) |
| `N8N_MONGO_CRED_NAME` y, en n8n 1.89 (la API no lista credenciales: HTTP 405), `N8N_MONGO_CRED_ID` | `resolve_credentials` | Una credencial por base, con su ID |
| `deploy.py` sin opciones despliega todo: generales, ejecutores, `control.json`, los workflows del proyecto y Mongo | `collect_workflows`, `main` | El general solo si se pide |
| `collection_management` es uno por instancia, con rutas fijas (`datafast-collection-management` y `-worker`). Tiene 13 nodos `mongoDb`: 10 de control y 3 operativos (2 en `Databasecollection` y el de borrado, cuya colección es una expresión) | `workflows/core/dataFAST_collection_management.json` | Uno por base operativa |
| Los documentos de control no llevan `projectCode` | `collections/schemas/`, los insert de `dataFAST`, `collection_management`, el orquestador de módulos y el controlador de fechas | Lo llevan todos |
| `module.yaml` no se lee | `build_project.js` | `database` obligatoria con `tool: dataFAST`; un `process.yaml` sustituye entero al `module.yaml` (estándar de la plantilla) |

En n8n 1.89 sí funciona **crear** credenciales por la API pública: se probó el 2026-12-02 en un n8n desechable. `POST /api/v1/credentials` devuelve el ID, y el esquema de `mongoDb` exige `host`, `port`, `user` y `password` aunque se use `connectionString`. Lo que no funciona es listarlas.

## 3. Propuestas

### 3.1 Qué base y qué credencial lleva cada nodo

La regla es la **colección del nodo**, para no marcar los JSON a mano:
- `Datafastprocess`, `Datafastoperationlogs` y `Datafastprocessmetrics` van con la credencial de **control**.
- Cualquier otra colección, también `Databasecollection` o una expresión, va con la de la **base operativa** del workflow.

| Workflow | Base operativa |
| :--- | :--- |
| Generales (`dataFAST`, `ErrorHandler`, `splitter`, orquestador de módulos, controlador de fechas) | Ninguna: si uno tuviera un nodo operativo, el despliegue para con error |
| `collection_management` | La de su copia (§3.4) |
| Ejecutor y workflows de prueba de un proceso | La de su `module.yaml`, o la de su `process.yaml` si lo tiene. `build_project.js` la escribe en `Datafastprocess.json` (`database`, el nombre lógico, igual en todas las ramas), así el despliegue y `collection_management` la conocen sin leer YAML |
| Workflows del proyecto (`dataFAST/workflows/*.json`, como las copias de marketing) y el panel `dataFAST/control.json` | Decisión 4 |

Un nodo *Aggregate* trabaja en una sola base, la de su credencial: la colección que lee, la de un `$lookup` o `$unionWith` y la del `$merge` o `$out` tienen que ser de la misma clase. Si un nodo mezcla las dos, el despliegue para con error y dice cuál. Hoy no hay ninguno: por ejemplo, `MongoDB_AppendDeletionHistory` de `collection_management` lee y escribe `Databasecollection`, y su `MongoDB_InitMetrics` va de logs a métricas.

Así, `MongoDB_UpdateToRunning`, `MongoDB_UpdateToCompleted` y `MongoDB_MarkUnrouted` del ejecutor van con la de control, y `MongoDB_<operación>` y `MongoDB_<operación>_BorradoPrevio`, con la del módulo. Los JSON versionados siguen llevando la credencial de ejemplo y siguen siendo iguales en todas las ramas.

### 3.2 Cómo encuentra el despliegue el ID de cada credencial (propuesta pedida)

**El nombre lo fija dataFAST; el ID lo dice el `.env`.**

1. **Nombre:** `<PROJECT_CODE> · MongoDB · <base real>`, por ejemplo `SB7 · MongoDB · dataFAST` y `SB7 · MongoDB · bdv`. En `local` la base real lleva el prefijo (`SB7 · MongoDB · piloto_suiche7b_bdv`): así el nombre dice a qué base apunta de verdad (decisión 2). `N8N_MONGO_CRED_NAME` deja de usarse, con aviso.
2. **ID:** con una variable por base, **`N8N_MONGO_CRED_ID_<BASE>`**, con el nombre lógico en mayúsculas y lo que no sea letra o número cambiado por `_`: `N8N_MONGO_CRED_ID_DATAFAST`, `N8N_MONGO_CRED_ID_BDV`. Cambia de un n8n a otro, así que va con el prefijo de la rama (`DEVELOPMENT__N8N_MONGO_CRED_ID_BDV`). No es secreto: puede vivir en el `.env`. `N8N_MONGO_CRED_ID` sin base deja de usarse, con aviso.
3. **Si el n8n sabe listar credenciales** (versiones posteriores a 1.89), el despliegue busca el ID por el nombre del paso 1 y no necesita la variable.
4. **Comprobación cruzada:** el despliegue lee las credenciales `mongoDb` que ya usan los workflows de ese n8n (`GET /api/v1/workflows`, `nodes[].credentials`). Si un ID del `.env` aparece ahí con otro nombre, se detiene: el ID es de otra base.
5. **Si falta alguna,** se detiene antes de tocar nada y dice, por cada base: "falta la credencial de la base `bdv`: créala en n8n con el nombre `SB7 · MongoDB · bdv` y pon su ID en `LOCAL__N8N_MONGO_CRED_ID_BDV`".

**Alternativa (no recomendada):** `deploy.py --create-credentials` las crea él con `POST /api/v1/credentials`, desde `MONGODB_URI` y la base, y guarda los IDs en `dataFAST/.deploy/<rama>/credentials.json`. Quita el paso a mano, pero dataFAST pasaría el secreto a n8n, y como n8n 1.89 no lista, no sabría si alguien borró la credencial: el registro se perdería y aparecerían duplicados.

La URI es la del clúster de la rama: `MONGODB_URI` (secreto, desde `dfa`), igual que hoy. `DATAFAST_MONGO_URI` y `DATAFAST_MONGO_DB` dejan de usarse, con aviso: la base de control está en el mismo clúster.

### 3.3 Los dos despliegues

| | General | Módulo o proceso (por defecto) |
| :--- | :--- | :--- |
| Cómo se pide | `deploy.py --general`, sin combinarlo con `--module` ni `--process` (decisión 6) | `deploy.py`, `--module <m>`, `--process <p>`, `--only test` |
| n8n | Los seis generales, un `collection_management` por base operativa (§3.4) y el panel `control.json` | Los ejecutores (o los workflows de prueba) de lo pedido |
| MongoDB | Validadores e índices de las colecciones de control en la base de control | Siembra `Datafastprocess` de lo pedido en la base de control |
| Antes de tocar nada | Credenciales de todas las bases (§3.2) y `projectCode` de la base de control (§3.5) | Credenciales de control y de las bases de lo pedido, `projectCode`, y que los generales existan en ese n8n: si no, se detiene ("falta el despliegue general") |

Un despliegue sin opciones deja de desplegar los generales: es el cambio que pide el modelo. `dfa` tendrá que distinguir los dos (§5).

### 3.4 `collection_management` por base operativa

- **Una copia por base** que declaren los módulos: `dataFAST_collection_management_<base>`, con las rutas `datafast-collection-management-<base>` y `datafast-collection-management-<base>-worker`. El despliegue pone el nombre y las rutas en la copia; el JSON versionado no cambia.
- **Credenciales:** con §3.1, sus nodos de `Databasecollection` y el de borrado llevan la credencial de la base; los de `Datafast*`, la de control.
- **Dónde se lanza:** en `Datafastprocess`, un proceso `CollectionManagement` llama a la ruta de su base, la que dice su `database`. `LAUNCHER_PATHS` pasa a depender de la base para ese tipo.
- **Cuándo se despliega** (decisión 3): en el despliegue general, una copia por cada base que declaran los módulos ese día. Si un módulo trae una base nueva, su despliegue avisa de que su `collection_management` sale en el próximo despliegue general.

### 3.5 `projectCode` en la base de control

- **El campo:** `projectCode` obligatorio en `Datafastprocess`, `Datafastoperationlogs` y `Datafastprocessmetrics`, en el esquema, el validador, las descripciones, las muestras y el diccionario.
- **Quién lo escribe:**
  - `build_project.js` lo pone en `Datafastprocess.json`. Es el `PROJECT_CODE`, igual en todas las ramas, así que lo generado sigue siendo igual en todas.
  - Los nodos que crean logs o métricas lo copian del documento de `Datafastprocess` o del log que acaban de leer:
    - en `dataFAST`, `MongoDB_InsertPending` (vía `Code_PreExpandLogs`) y los `$merge` a métricas con `whenNotMatched: "insert"` (`MongoDB_InitMetrics`, `MongoDB_UpdateMetricsSuccess`, `MongoDB_UpdateMetricsFailed_Logical`, `MongoDB_RetryMetrics`);
    - en `collection_management`, `MongoDB_InsertControllerLog`, `MongoDB_InsertPendingLogs` y `MongoDB_InitMetrics`;
    - en el `ErrorHandler`, `MongoDB_UpdateMetricsFailed`, que también puede crear el documento.

    El orquestador de módulos y el controlador de fechas solo leen métricas.
  - Los generales no llevan el código fijo: siguen siendo los mismos para todos los proyectos.
- **El índice no cambia:** sigue siendo único por `processName`. La base es de un solo proyecto.
- **La comprobación:** antes de escribir, el despliegue cuenta en las tres colecciones de control los documentos con `projectCode` distinto del suyo, o sin el campo. Si hay alguno, se detiene y dice cuántos y de qué código. Sin el campo quiere decir que quedan datos sin migrar (decisión 5).

### 3.6 La migración

- **El script:** `collections/scripts/migrate_control_base.js`, que se lanza desde `deploy.py --migrate-control --from <base>`.
- **Qué copia:** los `Datafast*` de la base vieja (en el piloto, `piloto_suiche7b_dummy`) a la de control (`piloto_suiche7b_dataFAST`), con `projectCode` añadido. Usa `$merge` por `_id` con `whenMatched: "keepExisting"`: se puede repetir y nunca pisa lo que ya está.
- **Nunca borra** la base vieja.
- **Por defecto es `--dry-run`:** dice cuántos documentos copiaría de cada colección y cuántos ya están. Escribe solo con `--yes`.
- **Si la base de control tiene documentos de otro proyecto,** se detiene.
- **Qué más copia:** `Databasecollection`, si está en la base vieja, a cada base operativa que no lo tenga. Las muestras de datos las copia la plantilla.
- **Quién lo lanza:** contra la base de un proyecto, la persona (aviso del 2026-12-02). dataFAST lo prueba en su base propia.

### 3.7 Lo de dataFAST que también cambia

- **Las herramientas de base de datos de dataFAST:** `collections/scripts/db.sh` y `apply_validators.js` trabajan sobre la base de control: `[prefijo]dataFAST`.
- **`tests/proyecto_dfa`:** `module.yaml` con `database: demo`. Su prueba en `local` usaría `datafast_dataFAST` y `datafast_demo` si el `.env` del repo pone `LOCAL__DATABASE_PREFIX=datafast_`; ese cambio en el `.env` lo hace el usuario.
- **Las guías:**
  - `environment-configuration.md`: variables nuevas y las que dejan de usarse;
  - `deploy/README.md` y `deploy/local/README.md`: los dos despliegues y las credenciales por base;
  - `architecture.md`: la base de control y las bases operativas;
  - una guía de migración.

## 4. Pasos

| Paso | Qué | Pruebas |
| :--- | :--- | :--- |
| M1 | `build_project.js` lee `database` de `module.yaml` o `process.yaml` (obligatoria con `tool: dataFAST`) y escribe `database` y `projectCode` en `Datafastprocess.json` | `test_dfa_build_project.js`: sin `database`, error; con `process.yaml`, la suya |
| M2 | Esquemas: `projectCode` (obligatorio) y `database` (en `Datafastprocess`) | `validator_probe.js` |
| M3 | Generales: `projectCode` en los logs y métricas que crean | Pruebas de los nodos Code reales, como `test_cabecera_generador.js` §E |
| M4 | `patch.py`: credencial por clase de nodo (§3.1); `collection_management` por base (§3.4) | `test_dfa_deploy.py` |
| M5 | `deploy.py`: bases con prefijo en `local`, credenciales por base (§3.2), los dos despliegues (§3.3), comprobación de `projectCode` (§3.5) | `test_dfa_deploy.py` con el n8n falso |
| M6 | Migración (§3.6) | Sobre una base propia en un MongoDB desechable |
| M7 | `db.sh` y `tests/proyecto_dfa` (§3.7) | La batería sin conexión |
| M8 | Docs y `CHANGELOG.md` | — |
| M9 | **Verificación:** un n8n 1.89.0 y un MongoDB desechables con dos bases operativas y la de control. Despliegue general, despliegue de un módulo, una corrida, una credencial que falta (se detiene), un `projectCode` ajeno (se detiene) y la migración. **Nunca contra la base de un proyecto anfitrión.** La migración del piloto la lanza el usuario | — |

## 5. Lo que tiene que cambiar fuera de dataFAST

- **Plantilla (`dfa` y su guía):**
  - `dfa deploy` distingue el despliegue general del de un módulo, y el general solo con orden expresa;
  - el `.env.example` lleva las variables `N8N_MONGO_CRED_ID_<BASE>`, con el prefijo de la rama;
  - las URL de entrada no cambian (no hay prefijos de ruta).
- **Piloto** (lo hace el usuario o la plantilla):
  - `database: suiche7b` en `src/DMS/module.yaml`;
  - `LOCAL__DATABASE_PREFIX=piloto_suiche7b_`;
  - dos credenciales en su n8n (`SB7 · MongoDB · piloto_suiche7b_dataFAST` y `SB7 · MongoDB · piloto_suiche7b_suiche7b`) y sus IDs en el `.env`;
  - la migración con `--dry-run` y después `--yes`;
  - el despliegue general.

  *Corrección del 2026-12-04 (`AJUSTES-PILOTO`, P2): este orden, migración antes del general, chocaba con la implementación: la migración exigía las colecciones de control, que crea el general. El orden es regenerar, general, migración, procesos. Desde `AJUSTES-PILOTO`, la migración con `--yes` crea las colecciones que falten (con `apply_validators.js`, nunca `drop()`), así que también funciona en el orden de aquí arriba.*

## 6. Lo que decide el usuario

**Decidido el 2026-12-02: las seis, con la recomendación.** 1) IDs por variable `N8N_MONGO_CRED_ID_<BASE>` con la comprobación cruzada; el despliegue no crea credenciales, las crea una persona en cada n8n. 2) En `local`, el nombre lleva la base real con el prefijo. 3) El `collection_management` de una base nueva sale en el general; el del módulo solo avisa. 4) `control.json` va en el general; los workflows de `dataFAST/workflows/` con nodos operativos declaran su base y el despliegue se detiene mientras no lo hagan. 5) Documentos sin `projectCode` en la base de control: el despliegue se detiene y pide migrar. 6) `deploy.py --general`.

1. **IDs de credencial:** variables `N8N_MONGO_CRED_ID_<BASE>` con comprobación cruzada (recomendado), o que el despliegue cree las credenciales (`--create-credentials`).
2. **Nombre de la credencial en `local`:** con la base real, prefijo incluido (`SB7 · MongoDB · piloto_suiche7b_bdv`, recomendado: dice a qué base apunta de verdad), o el nombre lógico (`SB7 · MongoDB · bdv`), igual en todas las ramas.
3. **`collection_management` de una base nueva:** sale en el despliegue general, y el de módulo solo avisa (recomendado), o lo crea el despliegue del módulo si no existe.
4. **Workflows del proyecto y panel de control:**
   - `control.json` va en el despliegue general: solo toca la base de control.
   - Los de `dataFAST/workflows/*.json` con nodos operativos tienen que declarar su base (recomendado: el despliegue se detiene hasta que la declaren), o se mueven a la carpeta de su módulo.
5. **Documentos sin `projectCode` en la base de control:** el despliegue se detiene y pide migrar (recomendado), o los adopta como del proyecto.
6. **Forma de pedir el general:** `deploy.py --general` (recomendado) o un subcomando (`deploy.py general`).

Con estas decisiones se implementa M1–M9.

## 7. Resultado (2026-12-02)

M1–M9 hechos. Resumen; el detalle está en el walkthrough ([`../walkthroughs/2026-12-02-n8n-varios-proyectos_walkthrough.md`](../walkthroughs/2026-12-02-n8n-varios-proyectos_walkthrough.md)).

| Paso | Hecho | Pruebas |
| :--- | :--- | :--- |
| M1 | `build_project.js`: `readToolYaml`, `readProcessConfig` (process.yaml sustituye entero a module.yaml), `database` obligatoria con `tool: dataFAST` (no `dataFAST`, regla de nombre), `projectCode` y `database` en `Datafastprocess.json`. `generate_process_json.js` con `--project-code` y `--database` | `test_dfa_build_project.js` §F (53/53) |
| M2 | Esquemas, descripciones, muestras, semillas, modelos y diccionario: `projectCode` en las tres, `database` en `Datafastprocess`. `apply_validators.js` no cambia (D17: validador mínimo) | `test_n8n_multiproyecto.js` |
| M3 | `projectCode` en `dataFAST` (`Code_PreExpandLogs` y los cuatro `$merge` a métricas), `collection_management` (`MongoDB_ReadProjectCode` nuevo), `batch`, `little` (`MongoDB_ReadProjectCode` + `Code_AddProjectCode`) y `MKT_01` regenerado. El ErrorHandler no cambia: su `MongoDB_UpdateMetricsFailed` parte del propio documento de métricas (`$match` en la misma colección), así que si lo inserta lleva su `projectCode` | `test_n8n_multiproyecto.js` (36/36), batería completa |
| M4 | `patch.py`: `mongo_node_class` (colección, pipeline, `db:` explícito), `patch_credentials` por clase, `collection_management_for` | `test_dfa_deploy.py`, `test_n8n_multiproyecto.js` |
| M5 | `deploy.py`: bases con prefijo en `local`, credenciales por base con comprobación cruzada, los dos despliegues, `dataFAST/workflows.yaml`, `check_control_base.js`, `projectCode` de los blueprints | `test_dfa_deploy.py` reescrito (136/136) |
| M6 | `migrate_control_base.js` y `--migrate-control --from [--yes]` | `test_dfa_deploy.py` §T y M9 |
| M7 | `db.sh` sobre la base de control (rama `DFA_BRANCH`, precedencia del despliegue); `tests/proyecto_dfa/src/DMS/module.yaml` | `test_db_sh.py` (9/9) |
| M8 | Guías, READMEs, arquitectura, D27, docs de workflows, `CHANGELOG.md`, `AGENTS.md`, `.env.example` y la guía nueva `docs/guides/migracion-base-de-control.md` | — |
| M9 | n8n 1.89.0 y MongoDB 7.0 desechables (`docker run --rm`), bases propias `m9_*`, dos bases operativas | Ver abajo |

**Cambios sobre lo planeado:**
- **La migración no usa `$merge`** (§3.6) sino `insertMany` desordenado de lo que falta por `_id`. Con `$merge`, un documento cuya clave única ya existe con otro `_id` paraba la colección entera; así se cuenta como conflicto y sigue.
- **La migración también marca** los documentos que la base de control ya tenía sin `projectCode`. Sin eso, el despliegue que pide migrar (decisión 5) quedaba sin salida. Con `--from` igual a la base de control, solo marca.
- **Documentos que no cumplen el validador:** salió en M9. La migración no se salta el validador: los cuenta como rechazados, dice su `_id` y sigue con el resto.
- **`DATABASE_PREFIX` queda fuera de la paridad entre ramas**, porque solo existe en `local`.

**M9, verificado** (n8n `127.0.0.1:5699`, MongoDB `127.0.0.1:27099`, proyecto copia de `tests/proyecto_dfa` con `02_resumen_demo` en la base `resumen` por su `process.yaml`):
1. Despliegue de procesos antes del general: se detiene, «falta el despliegue general». Nada escrito.
2. General con dos credenciales sin ID: se detiene y nombra las dos («créala en n8n con el nombre «DEMO · MongoDB · m9_demo» y pon su ID en LOCAL__N8N_MONGO_CRED_ID_DEMO»).
3. General: 5 generales y `collection_management_demo` y `_resumen` (rutas con la base; 3 nodos operativos con la credencial de su base, 11 con la de control). Colecciones de control creadas en `m9_dataFAST`.
4. Un log con `projectCode: OTRO` en la base de control: se detiene. Un log sin `projectCode`: se detiene y pide migrar.
5. Migración desde `m9_dummy`: cuenta; con `--yes`, 3 logs viejos rechazados por el validador con su `_id` y el resto copiado; con los logs corregidos, copia 3 y marca el log sin código; la segunda pasada copia 0. `Databasecollection` repartido: `raw_demo` a `m9_demo`, `base_demo` a `m9_resumen`, dos entradas sin base nombradas.
6. Despliegue del módulo tras migrar: pasa la comprobación, siembra los dos blueprints y actualiza los dos ejecutores.
7. Corrida de los dos procesos (lunes 2026-03-02): logs `COMPLETED` y métricas `SUCCESS` con `projectCode: DEMO` en `m9_dataFAST`; `m9_demo.base_demo` con los dos movimientos del día y `amountUsd`; `m9_resumen.resumen_demo` con el total de su propia base. La base de control solo tiene sus tres colecciones.
8. IDs de `demo` y `resumen` intercambiados en las variables: se detiene, «ese ID es el de otra base».
9. `db.sh register-models` contra `m9_dataFAST`.

Contenedores parados (`--rm`: sin volúmenes); Docker Desktop apagado. No se tocó ninguna base de un proyecto.

**No se probó en real:** la corrida de una copia de `collection_management` (sí su despliegue, rutas y credenciales). `tests/simulation` sigue con una base y una credencial (pendiente en el backlog).
