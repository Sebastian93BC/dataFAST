# Despliegue de dataFAST por la API de n8n

Cómo despliega un proyecto de `template-data-flow-automation` sus procesos de dataFAST en el n8n y la base de su rama. Plan: `INTEGRACION-DFA` (plan en `plans/`), fase 1. Sustituye a la importación a mano y a los scripts copiados en SUICHE7B (`SUICHE7B/sidis_dataFAST/deploy/`), de los que sale.

## Qué hay aquí

| Archivo | Qué hace |
| :--- | :--- |
| `deploy.py` | El despliegue completo de un ambiente, en orden. Lo llama `dfa deploy`. |
| `patch.py` | El parcheo de una copia de cada workflow para un ambiente: URL interna, credenciales, `errorWorkflow`, referencias entre workflows y ajustes de `local`. Funciones puras. |
| `seed_datafastprocess.js` | Upsert de los blueprints en `Datafastprocess` (lo ejecuta `deploy.py` con `mongosh`). |
| `check_control_base.js` | Antes de escribir: cuenta en la base de control los documentos de otro proyecto o sin `projectCode` (solo lee). |

La migración de los datos de control de antes (`deploy.py --migrate-control`) ejecuta [`collections/scripts/migrate_control_base.js`](../collections/scripts/migrate_control_base.js): ver [`docs/guides/migracion-base-de-control.md`](../docs/guides/migracion-base-de-control.md).

El generador de los artefactos de cada proceso es [`deploy/build/build_project.js`](../deploy/build/build_project.js), y el n8n de la rama `local`, [`deploy/local/docker-compose.yml`](../deploy/local/README.md). Qué lleva el `blueprint.csv` de un proceso, columna por columna: [`docs/guides/blueprint.md`](../docs/guides/blueprint.md).

## La regla

Lo que es igual para todos los proyectos vive en dataFAST (el submódulo `.modules/dataFAST`); lo que es de un proyecto vive en el proyecto; lo que depende del ambiente no se versiona: se calcula al desplegar. Por eso los JSON versionados (los de este repo y los generados en cada proceso) son iguales en las cuatro ramas, y el despliegue trabaja siempre sobre **copias** en `dataFAST/.deploy/<rama>/` del proyecto. Esa carpeta se ignora sola: el despliegue deja dentro `dataFAST/.deploy/.gitignore` con una sola línea, `*`, así que el proyecto no tiene que añadir nada a su `.gitignore`.

## Uso

Desde la raíz del proyecto, en la rama del ambiente:

```bash
node .modules/dataFAST/deploy/build/build_project.js --project .          # genera; revisa el diff y haz commit
python3 .modules/dataFAST/deploy/deploy.py --project . --general --dry-run        # muestra lo que haría el general
python3 .modules/dataFAST/deploy/deploy.py --project . --general                  # el general: una vez por ambiente y versión de dataFAST
python3 .modules/dataFAST/deploy/deploy.py --project . --only test --process <proceso>   # workflows de prueba de sus operaciones
python3 .modules/dataFAST/deploy/deploy.py --project . --module <módulo>          # los procesos de un módulo (lo normal: dfa deploy)
python3 .modules/dataFAST/deploy/deploy.py --project .                            # todos los procesos
```

Opciones: `--general`, `--branch RAMA` (por defecto, la rama actual), `--env-file ARCHIVO`, `--secrets-fd N` (los secretos por un descriptor heredado; ver «Parámetros de cada ambiente»), `--only process|mongo|test`, `--process NOMBRE`, `--module NOMBRE`, `--skip-mongo`, `--skip-check`, `--allow-legacy`, `--result ARCHIVO`, y para la migración `--migrate-control --from BASE [--yes]`. `--find-rejected --process P --operation OP --date AAAA-MM-DD [--fields A,B] [--limit N]` muestra las filas que el validador del destino rechaza (ver abajo). `--redact-error-values [--yes]` quita de la base de control los valores rechazados que el ErrorHandler guardaba antes (ver abajo). `--force` sube cada workflow aunque sea igual al de ese n8n. `--check-n8n` solo comprueba ese n8n, sin subir nada (la API, los generales que ya no se generan y, con `dataFAST_check`, la credencial «n8n API» y `N8N_BASE_URL` desde dentro de n8n), y sale con 1 si algo no funcionará. `--env-template [--branch RAMA]` imprime el bloque de variables de dataFAST sin valores, con una `N8N_MONGO_CRED_ID_<BASE>` por base de los módulos; no lee el archivo de variables ([guía de configuración](../docs/guides/environment-configuration.md)). `--only general` es el nombre anterior de `--general` (avisa).

### Los dos despliegues (plan `N8N-MULTIPROYECTO`)

Un n8n por proyecto y ambiente. El despliegue está partido en dos, porque lo general cambia poco y es de todo el proyecto:

| | General (`--general`) | De procesos (sin `--general`) |
| :--- | :--- | :--- |
| Cuándo | Al configurar el proyecto en un ambiente y al subir de versión de dataFAST. También cuando un módulo trae una base nueva | Cada vez que cambia un proceso |
| n8n | Los generales (`ErrorHandler`, `dataFAST`, `splitter`, orquestador de módulos, controlador de fechas y `dataFAST_check`), un `dataFAST_collection_management_<base>` por base operativa, el panel `dataFAST/control.json` y los workflows del proyecto entero (`dataFAST/workflows/*.json`) | Los ejecutores (o con `--only test`, los workflows de prueba) de lo pedido: `--module`, `--process` o todos |
| MongoDB | Validadores e índices de las colecciones de control en la base de control (`apply_validators.js`, crea las que faltan, nunca `drop()`) | Siembra `Datafastprocess` de lo pedido en la base de control |
| Se detiene si | Faltan credenciales; la base de control tiene documentos de otro proyecto o sin `projectCode` | Lo mismo, y además si ese n8n no tiene los generales o la base de control no tiene sus colecciones: «falta el despliegue general» |

`--general` no se combina con `--module`, `--process` ni `--only process|test`. Si un módulo trae una base nueva, su despliegue avisa de que su `collection_management` sale en el próximo general.

El general no depende de los procesos: en un proyecto recién generado, sin ninguno, no ejecuta `build_project.js --check` (lo dice) y despliega los generales, el panel y las colecciones de control, sin `collection_management` (ningún módulo declara base todavía). El despliegue de procesos, sin procesos, se detiene: no hay nada que desplegar.

### Las bases y sus credenciales

- **Base de control** `dataFAST` (en `local`, `<LOCAL__DATABASE_PREFIX>dataFAST`): `Datafastprocess`, `Datafastoperationlogs` y `Datafastprocessmetrics` del proyecto, cada documento con su `projectCode`.
- **Bases operativas:** la `database` del `module.yaml` de cada módulo, o la del `process.yaml` de un proceso (que sustituye entero al `module.yaml`). `build_project.js` la escribe en `Datafastprocess.json`; sin ella no genera. En `local` lleva el mismo prefijo.
- **Qué credencial lleva cada nodo MongoDB:** la regla es la colección del nodo. `Datafast*` van con la de control; cualquier otra, `Databasecollection` o una expresión incluidas, con la de la base operativa del workflow. Cuentan también las colecciones de un pipeline (`from`, `into`, `coll`, `$out`, `$unionWith`). Un nodo que mezcle las dos clases detiene el despliegue: un nodo trabaja en una sola base.
- **Base operativa de cada workflow:** la del proceso para su ejecutor y sus pruebas; la de su copia para cada `collection_management`; ninguna para los generales (un nodo operativo en ellos detiene el despliegue). Un workflow del proyecto entero (`dataFAST/workflows/*.json`) con nodos operativos declara la suya en `dataFAST/workflows.yaml`, una línea `<archivo sin .json>: <base>` (el panel, `control: <base>`). Mientras no la declare, el despliegue se detiene y dice qué línea falta.
- **Credenciales:** una por base, `<PROJECT_CODE> · MongoDB · <base real>`, creada a mano en cada n8n. El despliegue la busca por ese nombre o, si ese n8n no lista credenciales (1.89), por `N8N_MONGO_CRED_ID_<BASE>`. Antes de tocar nada comprueba los IDs contra los workflows que ya están en ese n8n: si un ID aparece allí con el nombre de otra base, se detiene. Si falta alguna, dice cuál crear y en qué variable va su ID. Detalle: [`docs/guides/environment-configuration.md`](../docs/guides/environment-configuration.md).

### Datos de control de antes del modelo

Si la base de control tiene documentos sin `projectCode`, el despliegue se detiene y pide migrar. La migración copia los `Datafast*` de la base vieja del proyecto a la de control, con su `projectCode`, y marca los que ya estaban sin él. Por defecto solo cuenta; nunca borra. Con `--yes` crea antes las colecciones de control que falten (`apply_validators.js`, como el general), así que no depende del general. El orden habitual: regenerar, general, migración, procesos:

```bash
python3 .modules/dataFAST/deploy/deploy.py --project . --general                                  # crea las colecciones de control
python3 .modules/dataFAST/deploy/deploy.py --project . --migrate-control --from <base vieja>      # cuenta
python3 .modules/dataFAST/deploy/deploy.py --project . --migrate-control --from <base vieja> --yes  # copia
```

Contra la base de un proyecto la lanza una persona. Guía: [`docs/guides/migracion-base-de-control.md`](../docs/guides/migracion-base-de-control.md).

### El nombre de los workflows de un proceso (`PROJECT_CODE`)

Los workflows que genera `build_project.js` llevan delante el código del proyecto, para reconocerlos en n8n (decisión T51 de la plantilla):

| Workflow | Nombre | Archivo |
| :--- | :--- | :--- |
| Ejecutor del proceso | `<PROJECT_CODE>_<módulo>_<proceso>`, p. ej. `SB7_DMS_01_transactions` | `src/<módulo>/<proceso>/dataFAST/workflows/<nombre>.json` |
| Prueba de una operación | `<PROJECT_CODE>_<módulo>_<proceso>_test_<operación>`, p. ej. `SB7_DMS_01_transactions_test_00_bcv_rates` | `src/<módulo>/<proceso>/dataFAST/test/<operación>.json` |

El código sale de `PROJECT_CODE`: la variable de entorno; si no está, la línea **sin prefijo de rama** del `.env` del proyecto, donde la pone la plantilla (no es secreto); y si tampoco (un clon recién hecho, sin `.env`), `project_code` de `.copier-answers.yml`, la respuesta que dio la plantilla al generar el proyecto. Si el `.env` y `.copier-answers.yml` dicen códigos distintos, es un error: `build_project.js` y el despliegue se detienen y nombran los dos. Es el mismo en todas las ramas, así que lo generado sigue siendo igual en todas. Si falta, solo está con prefijo o no cumple la regla de la plantilla (mayúsculas y números, de 2 a 10, empezando por letra), `build_project.js` lo dice y no genera nada. El `--check` del paso 0 usa el `PROJECT_CODE` que resuelve el despliegue, también con `--env-file`.

Qué cambia con el nombre y qué no:

- **Webhook:** nada. La ruta del ejecutor sigue siendo `/webhook/<processName>`, sin el código: es la que arma el splitter (`HTTP_CallExecutor`) con el `processName` del log.
- **`Datafastprocess`:** nada. `processName`, `moduleName` y la `webhookUrl` (la del lanzador según el `processType`) no llevan el código, así que no hay que volver a sembrar.
- **ErrorHandler:** su lógica no cambia. Reconoce el ejecutor por el nodo `Webhook_ReceiveSingleOp` y por los IDs de ejecución, no por el nombre del workflow. El nombre nuevo aparece en el aviso (`failedWorkflowName`) y, si la caída fue de infraestructura y no hay log que sellar, como `operationName` del error en `Datafastprocessmetrics`.
- **Lo que ya estaba desplegado con el nombre anterior** (`DMS_01_transactions`): el despliegue va por nombre exacto y nunca borra, así que no lo reemplaza. Si ese n8n tiene el ejecutor con el nombre anterior, el despliegue aborta y lo nombra, porque el nuevo tendría la misma ruta de webhook y no podría activarse. Bórralo en n8n y vuelve a desplegar; si ya está inactivo y lo has comprobado, `--allow-legacy` sigue con un aviso. Un workflow de prueba con el nombre anterior solo da un aviso, porque no tiene webhook: bórralo cuando quieras.
- **Los archivos generados:** al regenerar, `build_project.js` borra de `dataFAST/workflows/` y `dataFAST/test/` los `.json` que ya no genera ningún blueprint (el ejecutor con el nombre anterior) y dice cuáles. `--check` los señala como sobrantes y no borra nada.

### Probar una operación antes de desplegar el proceso

`build_project.js` pone en el ejecutor el nodo de cada operación de `operations/mongo/` (`MongoDB_<operación>`) y genera, además, un workflow de prueba por operación en `src/<módulo>/<proceso>/dataFAST/test/<operación>.json`: un disparador manual y **el mismo nodo**, con `Set_RunDate` (la fecha de ejemplo de `D`) y el borrado previo delante si la cabecera de la operación los pide. `--only test` despliega solo esos workflows, parcheados como el ejecutor (la misma credencial) y sin activar. En n8n se abre el de la operación y se ejecuta con *Test workflow*. Después se despliega el proceso: el nodo es idéntico. Un despliegue sin `--only test` no los incluye. Qué adapta el generador de cada operación y qué deja todavía con el nodo vacío: [`docs/guides/n8n-adaptation.md`](../docs/guides/n8n-adaptation.md) §1.

### Actualizar solo uno o varios blueprints

`--process` (repetible) acepta el nombre del proceso, `<módulo>/<proceso>` o `src/<módulo>/<proceso>`; `--module` (repetible) toma todos los procesos del módulo. Con cualquiera de los dos se despliegan **solo** los blueprints y los ejecutores de esos procesos (los generales, el panel y los workflows del proyecto entero son del despliegue general). La comprobación de generados (`--check`) se limita a ellos, así que otro proceso a medio editar no bloquea.

```bash
python3 .modules/dataFAST/deploy/deploy.py --project . --process 01_base_transaccional              # blueprint + ejecutor
python3 .modules/dataFAST/deploy/deploy.py --project . --process DMS/01_a --process DMS/02_b --only mongo   # solo los blueprints
python3 .modules/dataFAST/deploy/deploy.py --project . --module DMS --only process                    # solo los ejecutores del módulo
```

Antes, genera solo lo que cambió: `node .modules/dataFAST/deploy/build/build_project.js --project . --process src/<módulo>/<proceso>`. `--process` acepta, en `build_project.js` y en `deploy.py`, el nombre (`01_transactions`), `<módulo>/<proceso>` o `src/<módulo>/<proceso>`. El registro (`deploy-result.json`) anota la selección. Un proceso que no existe en `src/` aborta y lista los que hay.

### n8n con los nombres anteriores (`Sidis_*`)

Si ese n8n todavía tiene workflows `Sidis_*` o `template_sidis_*`, el despliegue se niega: crearía duplicados en las mismas rutas de webhook. Procedimiento: [`docs/guides/migration-from-sidis.md`](../docs/guides/migration-from-sidis.md). `--allow-legacy` lo fuerza, solo si ya están inactivos.

### Las filas que rechaza un validador (plan `FILAS-Y-HUERFANOS`)

Cuando un validador rechaza un documento, MongoDB da su `_id` y la regla, no el documento. En una salida agregada, como un `$group` con `$merge` por otra clave, MongoDB genera ese `_id` al insertar: no existe en ninguna colección y no lleva a la fila de origen. Por eso el `errorMessage` del log termina con la orden que muestra las filas, ya rellenada:

```
… · filas: python3 .modules/dataFAST/deploy/deploy.py --find-rejected --process 03_compuesta_demo --operation 01_convierte --date 2026-03-07
```

Se pega tal cual desde la raíz del proyecto: `--project` y `--branch` toman la carpeta y la rama de git actuales. Si el fallo fue en otro ambiente, añade `--branch`.

`--find-rejected` repite la operación como el ejecutor, en la base operativa del proceso y sin escribir:
- usa `D` = la fecha;
- en una compuesta, corre antes las piezas que leen las siguientes, con su misma comprobación;
- quita el `$merge`/`$out` final y filtra con `$nor: [<validador del destino>]`.

Imprime las filas, o solo `--fields` y `_id`, con un máximo de `--limit` (20). Los campos de origen que la operación conserve, como un `lastSourceId`, llevan a la fila. Con `whenMatched: "merge"` o un pipeline, el documento que se valida es la mezcla con el que ya existía. En ese caso el resultado es exacto para los documentos nuevos y aproximado para los que se actualizan, y la salida lo dice. Lo ejecuta una persona: imprime datos de la base operativa en la terminal y no los guarda en ningún registro. Con `--dry-run` enseña el script de mongosh sin conectarse.

### Los valores rechazados por un validador (plan `FILAS-Y-HUERFANOS`)

Desde `FILAS-Y-HUERFANOS` (decisión D30), el ErrorHandler no guarda el valor que un validador rechazó, porque con datos de un cliente puede ser un dato personal. En el log quedan el `_id`, el campo, la regla, la razón y el tipo, y `consideredValue` sale como `<omitido>` en `errorDetails`. Para ver los valores está `--find-rejected`.

Antes sí lo guardaba, en tres sitios:
- `errorMessage` y `errorDetails` de `Datafastoperationlogs`;
- su `errorHistory`, tras un reintento;
- `errorsHistory` de `Datafastprocessmetrics`.

`deploy.py --redact-error-values` los limpia en los documentos del `projectCode` del proyecto. Sin `--yes` solo cuenta; con `--yes` deja esos textos como los escribe hoy el ErrorHandler. No imprime ningún valor ni borra ningún documento, y no pisa un documento que cambie mientras tanto: lo cuenta y pide repetir. Escribe en la base de control del proyecto, así que lo ejecuta una persona.

n8n también guarda el error con el valor en los datos de cada ejecución. Eso depende de su retención (`EXECUTIONS_DATA_PRUNE`, `EXECUTIONS_DATA_MAX_AGE`), no de dataFAST.

### La credencial de la API y la URL interna (plan `AVISOS-DESPLIEGUE`)

Al terminar, el despliegue general llama a `dataFAST_check` ([doc](../docs/workflows/dataFAST_check_doc.md)). Desde dentro de n8n, comprueba que la credencial «n8n API» del ambiente autoriza y que `N8N_BASE_URL` llega. Si no, avisa:
- con una key revocada o vencida, el ErrorHandler trabajaría en modo degradado sin que nadie lo viera;
- con una URL interna que no llega, fallarían las llamadas entre workflows.

`deploy.py --check-n8n` hace solo las comprobaciones. En ejecución, el log de un fallo en modo degradado dice el código: «Fallo (modo degradado: la API de n8n respondio 401; revisa la credencial n8n API)».

### Lo que queda de un proceso que ya no está en `src/` (plan `FILAS-Y-HUERFANOS`)

Borrar o renombrar un proceso en `src/` no quita nada de n8n ni de la base de control: el despliegue nunca borra. Avisa, sin tocar nada, de tres cosas:

| Qué queda | Quién avisa | Qué pasa si se deja |
| :--- | :--- | :--- |
| Workflows `<PROJECT_CODE>_*` que no salen de ningún proceso de `src/` ni de `dataFAST/workflows/` (su ejecutor y sus pruebas), con su estado | El despliegue de procesos y `--check-n8n` | Nada de dataFAST los llama, salvo el blueprint de la fila siguiente |
| Su blueprint en `Datafastprocess`, con su módulo y su etapa | El despliegue de procesos y el general | **Si se lanza su módulo, esa etapa falla.** El orquestador de módulos lanza todos los blueprints del módulo, y el despacho a un ejecutor inactivo o borrado recibe un 404 |
| Sus métricas | El general, con las métricas que no escribe nadie | Nada |

La comparación es con el proyecto entero, también con `--process` o `--module`. Los workflows de otro `PROJECT_CODE` y los que no siguen ese nombre no entran. Se quitan a mano: el blueprint, de `Datafastprocess`; los workflows, desactivándolos y borrándolos en n8n.

### Lo que el general ya no genera (plan `AVISOS-DESPLIEGUE`)

El despliegue general **avisa, y no toca**, de lo que dataFAST dejó de generar. Desactivar o borrar es decisión de la persona: un workflow viejo puede recibir llamadas de algo ajeno a dataFAST.

| Qué | Aviso | Qué hace la persona |
| :--- | :--- | :--- |
| Un workflow `dataFAST*` de ese n8n que el general ya no genera. Por ejemplo, `dataFAST_collection_management` sin sufijo, de antes de `N8N-MULTIPROYECTO`, o la copia de una base que ya no declara ningún módulo | Su nombre, si está activo y por qué sobra | Lo desactiva en n8n si nada ajeno lo llama, y lo borra cuando quiera |
| Un documento de `Datafastprocessmetrics` que ya no escribe nadie: sin blueprint y sin ser la copia vigente de `collection_management`. Por ejemplo, `collection_management` de antes de `AJUSTES-PILOTO` | Su `processName` | Lo deja, porque no estorba, o lo borra a mano |

Los `Sidis_*` y los ejecutores anteriores a T51 siguen deteniendo el despliegue (sección anterior). El despliegue de procesos no da estos avisos.

## Orden

0. `build_project.js --check`: si un generado está editado a mano o un blueprint cambió sin regenerar, no se despliega nada. Sin procesos no hay nada que comprobar y se salta.
1. Comprobaciones, antes de escribir nada: la base operativa de cada workflow y la clase de cada nodo MongoDB; en ese n8n, los nombres anteriores, los generales (en el de procesos) y las credenciales de cada base; en MongoDB, la base de control (`check_control_base.js`).
2. MongoDB, en la base de control. General: `collections/scripts/apply_validators.js`, que crea las colecciones que faltan con su validador e índices y en las existentes hace `collMod` e índices. **Nunca `drop()`** (el `setup_collections.js` greenfield queda fuera del despliegue). De procesos: upsert por `processName` de cada `src/<módulo>/<proceso>/dataFAST/Datafastprocess.json` de lo pedido, con `webhookUrl = N8N_BASE_URL + /webhook/<lanzador del processType>` (para `CollectionManagement`, `datafast-collection-management-<base>`); `createAt` y `createBy` solo al insertar. Se detiene si un blueprint tiene otro `projectCode`. Nunca borra documentos.
3. Workflows. General: los de `workflows/core/` desde este repo (el submódulo), el `ErrorHandler` primero, tal cual y solo parcheados; una copia de `collection_management` por base operativa; el panel y los workflows del proyecto entero. De procesos: los ejecutores generados. Las plantillas de `workflows/templates/` no se despliegan solas: se instancian por proceso o se copian al proyecto.
4. Activación de los que tienen webhook o disparador por tiempo (un `PUT` los deja inactivos; un workflow sin cambios no se sube y solo se activa si hace falta).
5. Registro en `dataFAST/.deploy/<rama>/deploy-result.json` (el último despliegue) y `workflow-ids.json` (el ID de cada workflow en ese n8n, acumulado entre despliegues parciales: ahí está, por ejemplo, el del `ErrorHandler`). En `deploy-result.json`: modo (`general` o `process`), commit de dataFAST (y si tenía cambios sin commit), rama, código del proyecto, base de control, bases operativas, y por workflow su nombre, origen, base, id, acción y si quedó activo. `dfa deploy` lo lleva a `plans/`.

Cada workflow se busca por **nombre exacto** en ese n8n: `PUT` si existe, `POST` si no. Nunca se borra un workflow.

**Lo que no cambió no se sube** (plan `AVISOS-DESPLIEGUE`). Antes del `PUT`, el despliegue lee el workflow de ese n8n y lo compara con la copia parcheada: el nombre, los nodos por nombre con todos sus campos, las conexiones y los ajustes. n8n 1.89.0 devuelve exactamente lo que recibió, comprobado en un n8n desechable. Si son iguales, no hay `PUT`, así que el `versionId` no cambia y el workflow no se desactiva. Si tiene que estar activo y no lo está, solo se activa. La salida y el registro dicen `sin cambios`. Un cambio hecho a mano en n8n sí se sobrescribe. `--force` sube todo igual. `--dry-run` no se conecta a n8n, así que no sabe qué cambió: dice lo que enviaría.

Si hay dos con el mismo nombre, se aborta. Si hay dos con el mismo nombre, se aborta. Por eso un cambio de nombre deja el workflow anterior en n8n: ver [el nombre de los workflows de un proceso](#el-nombre-de-los-workflows-de-un-proceso-project_code).

## Parámetros de cada ambiente

Todo sale de variables con nombres normalizados: la tabla completa, la precedencia y las reglas de secretos están en [`docs/guides/environment-configuration.md`](../docs/guides/environment-configuration.md), y la plantilla copiable es [`.env.example`](../.env.example). En resumen:

- **Secretos** (`N8N_API_KEY`, `MONGODB_URI`): por un descriptor heredado (`--secrets-fd N`), variable de entorno o el `.env` del proyecto **solo si git lo ignora** (nunca en un proyecto de la plantilla); si el `.env` está versionado y los trae, el despliegue se niega. Nunca se imprimen, y nunca van en los argumentos ni en el entorno de un proceso que lance el despliegue (D31): `mongosh` recibe la URI por una tubería, y `mongosh`, `node` y `git` arrancan sin secretos.
- **El contrato con `dfa`** (plan `SECRETOS-FD`): `dfa deploy` arranca `deploy.py` con un entorno sin secretos y le hereda un descriptor con un objeto JSON, `{"N8N_API_KEY": "…", "MONGODB_URI": "…"}` (una o las dos claves; ninguna otra), y le pasa su número con `--secrets-fd N`. `deploy.py` lo lee hasta el final y lo cierra antes de hacer nada más, también con `--dry-run`. Gana al entorno y al `.env`; si un secreto llega también por ahí, avisa nombrando solo la variable. Los errores (no es un objeto JSON, una clave que no se acepta, un valor que no es texto, un descriptor que no está abierto) no muestran ningún valor. Desde el shell: `python3 .modules/dataFAST/deploy/deploy.py --project . --secrets-fd 3 … 3< <(printf '%s' "$json")`, con `printf` interno del shell; desde Python, `os.pipe()` y `pass_fds`. `--secrets-fd 0` lee la entrada estándar.
- **n8n:** `N8N_API_URL` (la API pública), `N8N_BASE_URL` (la URL interna para las llamadas entre workflows; puede llevar ruta, sin barra final).
- **Credenciales dentro de n8n:** MongoDB, una por base con el nombre `<PROJECT_CODE> · MongoDB · <base real>` y, si la API no lista credenciales, su ID en `N8N_MONGO_CRED_ID_<BASE>`; n8n API por nombre, `N8N_API_CRED_NAME`, y `N8N_API_CRED_ID` si la API no lista (n8n 1.89 no lista).
- **Bases:** `MONGODB_URI` es el clúster; la de control es `dataFAST` y las operativas, la `database` de cada módulo. En `local`, con el prefijo `LOCAL__DATABASE_PREFIX`.
- **Proyecto:** `PROJECT_CODE`, sin prefijo de rama (lo pone la plantilla): el código delante del nombre de los workflows de cada proceso.
- Precedencia: variable de entorno > `<RAMA>__VAR` > `VAR`. Sin prefijos, el valor vale para todas las ramas. Con `--env-file` se usa otro archivo en lugar de `<proyecto>/.env`.

## Qué se parchea en la copia

| Qué | Cómo |
| :--- | :--- |
| URL interna | `http://localhost:5678` (el ejemplo de los JSON, R-URL1) → `N8N_BASE_URL` en los nodos HTTP a `/webhook/` y `/api/v1/` y en la línea `const base = "..."; // N8N_BASE_URL` de los Code |
| Credenciales | MongoDB: la de control en los nodos de `Datafast*` y la de la base operativa del workflow en los demás ([las bases y sus credenciales](#las-bases-y-sus-credenciales)); n8n API y Gmail, por nombre en ese n8n o el ID del `.env`. También los marcadores `CONFIGURAR_*` de `workflows/templates/marketing/` |
| `collection_management` | una copia por base operativa: nombre `dataFAST_collection_management_<base>`, rutas `datafast-collection-management-<base>` y `…-<base>-worker`, y la URL de su worker |
| `settings.errorWorkflow` | el ID del `ErrorHandler` en ese n8n, en los workflows que lo declaran (little no: D21) |
| Llamadas entre workflows | los `executeWorkflow` apuntan al ID que tiene en ese n8n el workflow de su `cachedResultName` |
| Panel de control | `Config.baseUrl` = `http://localhost:5678/webhook` → `N8N_BASE_URL` + `/webhook` |
| Cron y correo | **desactivados en todos los ambientes** (decisión del usuario, 2026-11-26): quien opera el ambiente los habilita en n8n a propósito. Ojo: incluye `Schedule_Reconcile` del `ErrorHandler` (el reconciliador que cada 10 min sella las ejecuciones muertas o detenidas a mano): actívalo al habilitar un ambiente real |
| Solo en `local` (o con `N8N_VERSION` ≤ 1.89) | `respondToWebhook` 1.2 → 1.1 para n8n 1.89. Los JSON de dataFAST ya traen 1.1 (RESPOND-1.1): la bajada queda para lo del proyecto editado en un n8n nuevo, como su `control.json` |
| Para la API | sin `id`, `active`, `meta`, `pinData`, `versionId`… ni `settings.callerPolicy` |

## Aprendizajes de la API v1 (de SUICHE7B)

- La activación es `POST /api/v1/workflows/{id}/activate`; un `PATCH {active:true}` no activa.
- Un `PUT` deja el workflow inactivo: hay que reactivarlo.
- Si n8n corre con prefijo de ruta, la API está en `<host>/<prefijo>/api/v1`.
- La URL pública (`WEBHOOK_URL`, de la que sale `$execution.resumeUrl`) puede no ser alcanzable desde el propio pod: por eso las llamadas entre workflows van por la URL interna (R-URL1).

## Pruebas

- `python3 -I tests/offline/test_dfa_deploy.py`: los dos despliegues contra un n8n falso en memoria (sin MongoDB): credenciales por base, comprobación cruzada, workflows del proyecto entero, selección, migración en seco.
- `node tests/offline/test_n8n_multiproyecto.js`: la clase de cada nodo MongoDB, las copias de `collection_management` y el `projectCode` en los nodos que crean logs y métricas.
- `python3 -I tests/offline/test_db_sh.py`: `db.sh` sobre la base de control.
- `node tests/offline/test_dfa_build_project.js`: el generador.
- `node tests/offline/test_adapt_operation.js`: de la forma de desarrollo al nodo de n8n, el ejecutor y el workflow de prueba con el mismo nodo.
