# Configuración del entorno: variables normalizadas

Única referencia de cómo se configura dataFAST en un proyecto (y en este repo). Todo sale de **variables con nombres fijos**: no hay `credentials.json`, `settings.json` ni valores escritos en los workflows. Plantilla copiable: [`.env.example`](../../.env.example) en la raíz del módulo (en un proyecto, `.modules/dataFAST/.env.example`).

## Cómo se usa

El despliegue lee el `.env` de la raíz del proyecto (o el que indiques con `--env-file`). Ese archivo nunca se versiona.

**Quién define qué.** La plantilla define las variables del proyecto, las que usan varias herramientas: `PROJECT_CODE`, `ENVIRONMENT`, `MONGODB_URI` y `LOCAL__DATABASE_PREFIX`. Cada herramienta documenta su propio bloque; el de dataFAST son las `N8N_*`. dataFAST usa `PROJECT_CODE` para el nombre de los workflows de cada proceso (`<PROJECT_CODE>_<módulo>_<proceso>`, decisión T51 de la plantilla) y para marcar sus documentos de control (`projectCode`), y `MONGODB_URI` para el clúster de la rama.

**Las bases** (plan `N8N-MULTIPROYECTO`). No hay una variable con el nombre de la base: salen del proyecto.
- **La de control,** `dataFAST`: las colecciones `Datafastprocess`, `Datafastoperationlogs` y `Datafastprocessmetrics` del proyecto, cada documento con su `projectCode`. Es de un solo proyecto: el despliegue se detiene si encuentra documentos de otro.
- **Las operativas:** la `database` del `module.yaml` de cada módulo (o del `process.yaml` de un proceso, que lo sustituye entero). Es un nombre lógico, igual en todas las ramas.
- **En `local`** las dos llevan delante `LOCAL__DATABASE_PREFIX` (en el piloto, `piloto_suiche7b_`: `piloto_suiche7b_dataFAST`, `piloto_suiche7b_suiche7b`). En las demás ramas, el nombre tal cual.

**A. Proyecto de `template-data-flow-automation`** (tiene `.copier-answers.yml` en la raíz). El proyecto ya trae su `.env.example` y su `.gitignore` excluye el `.env`. **No copies el de dataFAST encima:** añade al final de tu `.env` el bloque de abajo y rellénalo, sin repetir la base. Los secretos **no** van en el `.env`: llegan del llavero a través de `dfa`, como variables de entorno (decisión T30 de la plantilla). Si el `.env` trae alguno, `deploy.py` lo ignora y avisa.

**B. Cualquier otro proyecto, o este repo.** Si no hay `.env`, cópialo desde la raíz del proyecto:

```bash
cp .modules/dataFAST/.env.example .env     # en este repo: cp .env.example .env
```

Si ya existe, no lo sobrescribas: añade las variables que falten. Comprueba que git lo ignora (`git check-ignore .env`) y cambia `DATAFAST_LOCAL_PROJECT` por el nombre del proyecto.

En los dos casos: las credenciales de n8n se crean primero en n8n, a mano. Una «n8n API», cuyo **nombre** va en el `.env`, y **una MongoDB por base** (la de control y cada operativa), con el nombre que fija dataFAST: `<PROJECT_CODE> · MongoDB · <base real>`, por ejemplo `SB7 · MongoDB · piloto_suiche7b_dataFAST`. Si ese n8n no sabe listar credenciales (1.89), su ID va en `<RAMA>__N8N_MONGO_CRED_ID_<BASE>`. Después, `python3 .modules/dataFAST/deploy/deploy.py --project . --general --dry-run` muestra qué falta antes de desplegar ([`deploy/README.md`](../../deploy/README.md)).

### Bloque para un proyecto con un n8n por ambiente

**Con las bases de tu proyecto, sin valores** (`AJUSTES-PILOTO`, P8): `python3 .modules/dataFAST/deploy/deploy.py --project . --env-template [--branch local]` imprime este bloque con una `N8N_MONGO_CRED_ID_<BASE>` por cada base que declaran los `module.yaml`/`process.yaml` de los procesos de dataFAST y `dataFAST/workflows.yaml`. No hace falta haber generado. Sin `--branch` imprime las cuatro ramas. No lee el `.env` ni ningún secreto: los secretos salen solo como comentario. Con `.copier-answers.yml` no pide `PROJECT_CODE`. La plantilla puede llamarlo al generar su `.env.example`.

El bloque general, para copiar a mano: cópialo tal cual al final del `.env` del proyecto. Cada rama necesita las mismas variables (menos los secretos, que pueden llegar como variables de entorno). Las ramas que todavía no tengan n8n se rellenan cuando lo tengan: hasta entonces, desplegar en esa rama se niega.

```dotenv
# ---------------------------------------------------------------- dataFAST
# Reglas: .modules/dataFAST/docs/guides/environment-configuration.md
# Secretos (N8N_API_KEY, MONGODB_URI): no van aquí; llegan de dfa, desde el llavero (--secrets-fd o variables de entorno).
# N8N_VERSION: la versión del n8n de esa rama; con 1.89 o anterior el despliegue adapta los nodos.

# N8N_MONGO_CRED_ID_<BASE>: ID de la credencial «<PROJECT_CODE> · MongoDB · <base real>» de cada base (la de
#   control, DATAFAST, y la de cada módulo, en mayúsculas). Hace falta si ese n8n no lista credenciales (1.89).

# local: n8n en Docker (.modules/dataFAST/deploy/local/)
LOCAL__N8N_API_URL=http://localhost:5678
LOCAL__N8N_BASE_URL=http://localhost:5678
LOCAL__N8N_WEBHOOK_URL=http://localhost:5678/webhook/
LOCAL__N8N_API_CRED_NAME=n8n API dataFAST
LOCAL__N8N_API_CRED_ID=
LOCAL__N8N_MONGO_CRED_ID_DATAFAST=
LOCAL__N8N_MONGO_CRED_ID_MIBASE=
LOCAL__N8N_VERSION=1.89.0
DATAFAST_LOCAL_PROJECT=mi-proyecto
DATAFAST_LOCAL_PORT=5678

# development
DEVELOPMENT__N8N_API_URL=
DEVELOPMENT__N8N_BASE_URL=
DEVELOPMENT__N8N_WEBHOOK_URL=
DEVELOPMENT__N8N_API_CRED_NAME=
DEVELOPMENT__N8N_API_CRED_ID=
DEVELOPMENT__N8N_MONGO_CRED_ID_DATAFAST=
DEVELOPMENT__N8N_MONGO_CRED_ID_MIBASE=
DEVELOPMENT__N8N_VERSION=

# quality
QUALITY__N8N_API_URL=
QUALITY__N8N_BASE_URL=
QUALITY__N8N_WEBHOOK_URL=
QUALITY__N8N_API_CRED_NAME=
QUALITY__N8N_API_CRED_ID=
QUALITY__N8N_MONGO_CRED_ID_DATAFAST=
QUALITY__N8N_MONGO_CRED_ID_MIBASE=
QUALITY__N8N_VERSION=

# production
PRODUCTION__N8N_API_URL=
PRODUCTION__N8N_BASE_URL=
PRODUCTION__N8N_WEBHOOK_URL=
PRODUCTION__N8N_API_CRED_NAME=
PRODUCTION__N8N_API_CRED_ID=
PRODUCTION__N8N_MONGO_CRED_ID_DATAFAST=
PRODUCTION__N8N_MONGO_CRED_ID_MIBASE=
PRODUCTION__N8N_VERSION=
```

`MIBASE` es un ejemplo: pon una línea por cada `database` que declaren los módulos. Si el proyecto no trae el prefijo de `local` (caso B), añade también `LOCAL__DATABASE_PREFIX`. Para un proyecto con un solo n8n, quita los prefijos y deja un solo grupo, como en `.env.example`.

## Reglas

- **Precedencia:** variable de entorno > `<RAMA>__VARIABLE` del `.env` > `VARIABLE` del `.env`.
- **Una sola configuración o una por rama.** Sin prefijo, el valor vale para todas las ramas. Con prefijo (`LOCAL__`, `DEVELOPMENT__`, `QUALITY__`, `PRODUCTION__`; la rama en mayúsculas y los caracteres no alfanuméricos como `_`), cada rama usa el suyo, y entonces **cada rama debe definir las mismas variables no secretas**: así nunca se mezclan dos ambientes. Los secretos quedan fuera de esa comprobación porque pueden llegar como variables de entorno.
- **Secretos** (`N8N_API_KEY`, `MONGODB_URI`): la URI es secreto **en todas las ramas, `local` incluida** (la base de pruebas es un clúster dummy con usuario y contraseña).
  - En un proyecto de la plantilla, por `--secrets-fd` o como variables de entorno (`dfa` los toma del llavero): el despliegue nunca los lee del `.env`.
  - En los demás, como variable de entorno (recomendado) o en el `.env` **solo si git lo ignora**, con un aviso; si el `.env` está versionado y los contiene, el despliegue se niega.
  - **`--secrets-fd N`** (plan `SECRETOS-FD`, D31): `deploy.py` lee los secretos de un descriptor heredado, como un objeto JSON (`{"N8N_API_KEY": "…", "MONGODB_URI": "…"}`, una o las dos), y lo cierra al arrancar. Así no van en el entorno de arranque de `deploy.py`, que otro proceso del mismo usuario puede leer aunque el proceso borre la variable. Es la vía para `dfa`; el entorno sigue valiendo para quien lo corre a mano. El nombre antiguo `DATAFAST_MONGO_URI` no se acepta por aquí.
  - Precedencia de los secretos: `--secrets-fd` > variable de entorno > `.env`. Si uno llega por el descriptor y también por el entorno o el `.env`, gana el descriptor y el despliegue avisa nombrando solo la variable. Nunca se imprimen ni se escriben en las copias desplegadas.
  - **Nunca van en los argumentos ni en el entorno de un proceso que lance dataFAST** (D31): `mongosh` recibe la URI por una tubería, y `mongosh`, `node` y `git` arrancan sin `N8N_API_KEY`, `MONGODB_URI`, `DATAFAST_MONGO_URI` ni sus formas con rama. `collections/scripts/db.sh` hace lo mismo con su `mongosh`.
- **Referencias a credenciales de n8n:** no son secretos. El despliegue nunca crea credenciales: las crea una persona en cada n8n.
  - **MongoDB, una por base:** el nombre lo fija dataFAST, `<PROJECT_CODE> · MongoDB · <base real>`. Si ese n8n lista credenciales, el despliegue encuentra el ID por ese nombre. Si no, lo toma de `N8N_MONGO_CRED_ID_<BASE>`: el nombre lógico de la base en mayúsculas, con lo que no sea letra o número cambiado por `_` (`dataFAST` → `N8N_MONGO_CRED_ID_DATAFAST`, `pagos-2` → `N8N_MONGO_CRED_ID_PAGOS_2`).
  - **Comprobación cruzada:** antes de tocar nada, el despliegue mira qué credencial MongoDB usan los workflows que ya están en ese n8n. Si el ID de una base aparece allí con el nombre de otra base de dataFAST, se detiene (IDs cruzados). Si aparece con un nombre anterior, avisa de que la renombres y repitas el despliegue general. Cada nodo guarda el nombre que tenía la credencial cuando se guardó el workflow, y renombrarla en n8n no lo cambia: el aviso se va cuando ningún workflow de ese n8n guarde el nombre viejo. Por eso nombra los workflows que lo guardan y qué lo quita de cada uno: el despliegue en curso, el general, el de su proceso (los ejecutores y sus pruebas, que el general no toca) o, si no es de dataFAST, abrirlo y guardarlo en n8n. También se detiene si dos bases comparten ID o si falta alguna, y entonces dice qué credencial crear y en qué variable va su ID.
  - **n8n API y Gmail:** `N8N_API_CRED_NAME` / `N8N_GMAIL_CRED_NAME`, buscadas por nombre; `N8N_API_CRED_ID` / `N8N_GMAIL_CRED_ID` si la API no lista.
  - **n8n 1.89 no lista credenciales** (comprobado el 2026-11-26 en su `openapi.yml`: `/credentials` solo admite `POST`; `GET` da 405): con esa versión hacen falta los IDs. El ID aparece en la URL al abrir la credencial en n8n (`/home/credentials/<ID>`).
- **Nada del ambiente va en git**: ni URLs, ni IDs de credencial, ni IDs de workflow. El despliegue los pone en copias (`dataFAST/.deploy/<rama>/`), y esa carpeta se ignora sola: el despliegue deja dentro un `.gitignore` con `*`. No hace falta añadirla al `.gitignore` del proyecto.

## Variables

| Variable | Secreto | Obligatoria | Qué es | Ejemplo | La usan |
| :--- | :---: | :---: | :--- | :--- | :--- |
| `PROJECT_CODE` | no | sí | Código del proyecto (lo define la plantilla). Va **sin prefijo de rama**: es el mismo en todas. Va delante del nombre de los workflows de cada proceso: `<PROJECT_CODE>_<módulo>_<proceso>` y `…_test_<operación>` (T51). Mayúsculas y números, de 2 a 10, empezando por letra. Si falta en el entorno y en el `.env` (un clon recién hecho), se toma `project_code` de `.copier-answers.yml`; si el `.env` y `.copier-answers.yml` no coinciden, es un error. Sin ninguno, `build_project.js` no genera. | `SB7` | `build_project.js`, `deploy.py` (comprobación del paso 0) |
| `N8N_API_KEY` | sí | sí | API key del n8n del ambiente (Settings → n8n API). | — | `deploy.py`, `tests/simulation` |
| `MONGODB_URI` | sí | para MongoDB | Cadena de conexión del clúster del proyecto en ese ambiente (la define la plantilla). Ahí están la base de control y las operativas. | `mongodb+srv://usuario:password@cluster.mongodb.net` | `deploy.py` (colecciones, blueprints, comprobación y migración), `collections/scripts/db.sh`, `tests/simulation` |
| `LOCAL__DATABASE_PREFIX` | no | en `local` | Prefijo de las bases en `local` (la define la plantilla). Solo vale en `local`: en otra rama se ignora con un aviso. | `piloto_suiche7b_` | `deploy.py`, `collections/scripts/db.sh` |
| `N8N_VERSION` | no | recomendada | Versión del n8n de esa rama. Con `1.89` o anterior el despliegue baja los nodos que esa versión no trae (`respondToWebhook` 1.2 → 1.1), en cualquier rama. Los JSON de dataFAST ya traen versiones de 1.89; la bajada cubre lo del proyecto editado en un n8n nuevo. | `1.89.0` | `deploy.py` |
| `N8N_API_URL` | no | sí | URL de la API pública de n8n, con su prefijo de ruta si lo tiene. La API queda en `<N8N_API_URL>/api/v1`. | `http://localhost:5678` · `https://host/workflow` | `deploy.py`, `tests/simulation` |
| `N8N_BASE_URL` | no | sí | URL **interna** para las llamadas entre workflows: la que n8n alcanza desde sí mismo. Reemplaza el ejemplo `http://localhost:5678` de los workflows (R-URL1) y forma la `webhookUrl` de los blueprints. | Docker: `http://localhost:5678` · k8s: `http://<servicio>.<ns>.svc.cluster.local:5678` | `deploy.py` |
| `N8N_WEBHOOK_URL` | no | para pruebas | URL pública de los webhooks, para llamarlos desde fuera. Por ella llama `deploy.py` a `dataFAST_check`; si no está, usa `<N8N_API_URL>/webhook`. | `http://localhost:5678/webhook/` | `deploy.py`, `tests/simulation` |
| `N8N_MONGO_CRED_ID_<BASE>` | no | si el n8n no lista credenciales | ID de la credencial `<PROJECT_CODE> · MongoDB · <base real>` de cada base: `…_DATAFAST` (control) y una por `database` de los módulos. | `N8N_MONGO_CRED_ID_DATAFAST=Ab12Cd34Ef56Gh78` | `deploy.py` |
| `N8N_API_CRED_NAME` | no | sí | Nombre de la credencial «n8n API» en ese n8n. La usan el ErrorHandler y el controlador de fechas para consultar ejecuciones, y `dataFAST_check` para comprobar que autoriza (`deploy.py --check-n8n`). | `n8n API dataFAST` | `deploy.py`, `tests/simulation` |
| `N8N_API_CRED_ID` | no | a veces | Su ID, solo si la API no lista credenciales. | — | `deploy.py`, `tests/simulation` |
| `DATAFAST_LOCAL_PROJECT` | no | para Docker | Nombre del n8n local (contenedor y volumen `datafast-<nombre>`). | `datafast` | `deploy/local/docker-compose.yml` |
| `DATAFAST_LOCAL_PORT` | no | no | Puerto del host del n8n local (5678 por defecto). | `5678` | `deploy/local/docker-compose.yml` |

## Nombres anteriores

Se aceptan con un aviso que pide renombrarlos; conviene migrarlos.

| Antes | Ahora |
| :--- | :--- |
| `N8N_API_CREDENTIALS` | `N8N_API_CRED_ID` |
| `N8N_API_CREDENTIALS_NAME` | `N8N_API_CRED_NAME` |
| `N8N_BASE_URL` **de la simulación** (era la URL de la API) | `N8N_API_URL`; `N8N_BASE_URL` pasa a ser la URL interna |
| `proyectos/<p>/credentials.json` y `settings.json` | las variables de esta tabla |

**Dejan de usarse con `N8N-MULTIPROYECTO`** (el despliegue y `db.sh` los ignoran con un aviso): `MONGODB_DATABASE` y `DATAFAST_MONGO_DB` (la base sale del proyecto: la de control y la `database` de cada módulo), `N8N_MONGO_CRED_NAME` (el nombre lo fija dataFAST), `N8N_MONGO_CRED_ID` sin base (va uno por base) y sus nombres anteriores (`N8N_MONGODB_CRED_NAME`, `N8N_MONGODB_CRED_ID`, `N8N_MONGO_CREDENTIALS*`). `DATAFAST_MONGO_URI` se acepta con un aviso si falta `MONGODB_URI`; si están las dos, se ignora: la base de control está en el mismo clúster. `tests/simulation` todavía usa una sola base y una sola credencial (`N8N_MONGO_CRED_ID`): ver su README.

## En este repo

dataFAST tiene una sola rama, `main` (las versiones son etiquetas `vX.Y.Z`): no se despliega en un ambiente propio, lo usan los proyectos. Se prueba con **un solo n8n local en Docker** (1.89.0, [`deploy/local/`](../../deploy/local/README.md)) y **un clúster MongoDB dummy** (la base de la rama `local` de la plantilla, con datos de muestra), y `N8N_VERSION=1.89.0`. Los proyectos de cliente sí tienen un n8n por ambiente y usan prefijos.

**Las pruebas usan el ambiente `local` por defecto**, no la rama activa de dataFAST: `tests/deploy_local.py` despliega `tests/proyecto_dfa` con `--branch local` y `tests/simulation/lib.js` lee los valores `LOCAL__*`. `--branch <ambiente>` (en `deploy_local.py`) o `DFA_BRANCH=<ambiente>` (en ambos) lo cambian. Los valores van sin prefijo o con `LOCAL__`. El proyecto de prueba tiene el código `DEMO` (sus workflows son `DEMO_DMS_…`): `deploy_local.py` se lo pasa como `PROJECT_CODE`, así que el `PROJECT_CODE` del archivo de variables del repo no cuenta para él. Su módulo declara `database: demo`: con `LOCAL__DATABASE_PREFIX=datafast_` en el archivo del repo, sus bases son `datafast_dataFAST` (control, también la de `db.sh`) y `datafast_demo`, y sus credenciales `DEMO · MongoDB · datafast_dataFAST` y `DEMO · MongoDB · datafast_demo`, con los IDs en `LOCAL__N8N_MONGO_CRED_ID_DATAFAST` y `LOCAL__N8N_MONGO_CRED_ID_DEMO`.
