# Plan: un n8n por proyecto, con base de control propia (`N8N-MULTIPROYECTO`, A20 de la plantilla)

`ID: N8N-MULTIPROYECTO` | `Estado: En Progreso (plan reescrito con el modelo del usuario; espera su aprobación, no se implementa nada)` | `Creado: 2026-12-02`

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

## 6. Lo que decide el usuario

1. **IDs de credencial:** variables `N8N_MONGO_CRED_ID_<BASE>` con comprobación cruzada (recomendado), o que el despliegue cree las credenciales (`--create-credentials`).
2. **Nombre de la credencial en `local`:** con la base real, prefijo incluido (`SB7 · MongoDB · piloto_suiche7b_bdv`, recomendado: dice a qué base apunta de verdad), o el nombre lógico (`SB7 · MongoDB · bdv`), igual en todas las ramas.
3. **`collection_management` de una base nueva:** sale en el despliegue general, y el de módulo solo avisa (recomendado), o lo crea el despliegue del módulo si no existe.
4. **Workflows del proyecto y panel de control:**
   - `control.json` va en el despliegue general: solo toca la base de control.
   - Los de `dataFAST/workflows/*.json` con nodos operativos tienen que declarar su base (recomendado: el despliegue se detiene hasta que la declaren), o se mueven a la carpeta de su módulo.
5. **Documentos sin `projectCode` en la base de control:** el despliegue se detiene y pide migrar (recomendado), o los adopta como del proyecto.
6. **Forma de pedir el general:** `deploy.py --general` (recomendado) o un subcomando (`deploy.py general`).

Con estas decisiones se implementa M1–M9.
