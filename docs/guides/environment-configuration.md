# Configuración del entorno: variables normalizadas

Única referencia de cómo se configura dataFAST en un proyecto (y en este repo). Todo sale de **variables con nombres fijos**: no hay `credentials.json`, `settings.json` ni valores escritos en los workflows. Plantilla copiable: [`.env.example`](../../.env.example) en la raíz del módulo (en un proyecto, `.modules/dataFAST/.env.example`).

## Cómo se usa

El despliegue lee el `.env` de la raíz del proyecto (o el que indiques con `--env-file`). Ese archivo nunca se versiona.

**Quién define qué.** La plantilla define las variables del proyecto, las que usan varias herramientas: `PROJECT_CODE`, `ENVIRONMENT`, `MONGODB_URI` y `MONGODB_DATABASE`. Cada herramienta documenta su propio bloque; el de dataFAST son las `N8N_*` y las `DATAFAST_*`. dataFAST usa `PROJECT_CODE` para el nombre de los workflows de cada proceso (`<PROJECT_CODE>_<módulo>_<proceso>`, decisión T51 de la plantilla) y la base del proyecto (`MONGODB_URI`, `MONGODB_DATABASE`); `DATAFAST_MONGO_URI`/`DATAFAST_MONGO_DB` solo hacen falta si dataFAST tiene que usar otra base, y entonces ganan.

**A. Proyecto de `template-data-flow-automation`** (tiene `.copier-answers.yml` en la raíz). El proyecto ya trae su `.env.example` y su `.gitignore` excluye el `.env`. **No copies el de dataFAST encima:** añade al final de tu `.env` el bloque de abajo y rellénalo, sin repetir la base. Los secretos **no** van en el `.env`: llegan del llavero a través de `dfa`, como variables de entorno (decisión T30 de la plantilla). Si el `.env` trae alguno, `deploy.py` lo ignora y avisa.

**B. Cualquier otro proyecto, o este repo.** Si no hay `.env`, cópialo desde la raíz del proyecto:

```bash
cp .modules/dataFAST/.env.example .env     # en este repo: cp .env.example .env
```

Si ya existe, no lo sobrescribas: añade las variables que falten. Comprueba que git lo ignora (`git check-ignore .env`) y cambia `DATAFAST_LOCAL_PROJECT` por el nombre del proyecto.

En los dos casos: las credenciales de n8n se crean primero en n8n (MongoDB y n8n API) y en el `.env` va su **nombre**. Después, `python3 .modules/dataFAST/deploy/deploy.py --project . --dry-run` muestra qué falta antes de desplegar ([`deploy/README.md`](../../deploy/README.md)).

### Bloque para un proyecto con un n8n por ambiente

Cópialo tal cual al final del `.env` del proyecto. Cada rama necesita las mismas variables (menos los secretos, que pueden llegar como variables de entorno). Las ramas que todavía no tengan n8n se rellenan cuando lo tengan: hasta entonces, desplegar en esa rama se niega.

```dotenv
# ---------------------------------------------------------------- dataFAST
# Reglas: .modules/dataFAST/docs/guides/environment-configuration.md
# Secretos (N8N_API_KEY, MONGODB_URI): no van aquí; llegan como variables de entorno (dfa, desde el llavero).
# N8N_VERSION: la versión del n8n de esa rama; con 1.89 o anterior el despliegue adapta los nodos.

# local: n8n en Docker (.modules/dataFAST/deploy/local/)
LOCAL__N8N_API_URL=http://localhost:5678
LOCAL__N8N_BASE_URL=http://localhost:5678
LOCAL__N8N_WEBHOOK_URL=http://localhost:5678/webhook/
LOCAL__N8N_MONGO_CRED_NAME=MongoDB dataFAST
LOCAL__N8N_API_CRED_NAME=n8n API dataFAST
LOCAL__N8N_VERSION=1.89.0
DATAFAST_LOCAL_PROJECT=mi-proyecto
DATAFAST_LOCAL_PORT=5678

# development
DEVELOPMENT__N8N_API_URL=
DEVELOPMENT__N8N_BASE_URL=
DEVELOPMENT__N8N_WEBHOOK_URL=
DEVELOPMENT__N8N_MONGO_CRED_NAME=
DEVELOPMENT__N8N_API_CRED_NAME=
DEVELOPMENT__N8N_VERSION=

# quality
QUALITY__N8N_API_URL=
QUALITY__N8N_BASE_URL=
QUALITY__N8N_WEBHOOK_URL=
QUALITY__N8N_MONGO_CRED_NAME=
QUALITY__N8N_API_CRED_NAME=
QUALITY__N8N_VERSION=

# production
PRODUCTION__N8N_API_URL=
PRODUCTION__N8N_BASE_URL=
PRODUCTION__N8N_WEBHOOK_URL=
PRODUCTION__N8N_MONGO_CRED_NAME=
PRODUCTION__N8N_API_CRED_NAME=
PRODUCTION__N8N_VERSION=
```

Si el proyecto no trae la base (caso B), añade también `<RAMA>__MONGODB_DATABASE` en cada rama. Para un proyecto con un solo n8n, quita los prefijos y deja un solo grupo, como en `.env.example`.

## Reglas

- **Precedencia:** variable de entorno > `<RAMA>__VARIABLE` del `.env` > `VARIABLE` del `.env`.
- **Una sola configuración o una por rama.** Sin prefijo, el valor vale para todas las ramas. Con prefijo (`LOCAL__`, `DEVELOPMENT__`, `QUALITY__`, `PRODUCTION__`; la rama en mayúsculas y los caracteres no alfanuméricos como `_`), cada rama usa el suyo, y entonces **cada rama debe definir las mismas variables no secretas**: así nunca se mezclan dos ambientes. Los secretos quedan fuera de esa comprobación porque pueden llegar como variables de entorno.
- **Secretos** (`N8N_API_KEY`, `MONGODB_URI` o `DATAFAST_MONGO_URI`): la URI es secreto **en todas las ramas, `local` incluida** (la base de pruebas es un clúster dummy con usuario y contraseña).
  - En un proyecto de la plantilla, solo como variables de entorno (`dfa` los toma del llavero): el despliegue nunca los lee del `.env`.
  - En los demás, como variable de entorno (recomendado) o en el `.env` **solo si git lo ignora**, con un aviso; si el `.env` está versionado y los contiene, el despliegue se niega.
  - La variable de entorno gana. Nunca se imprimen ni se escriben en las copias desplegadas.
- **Referencias a credenciales de n8n** (`N8N_*_CRED_NAME`): no son secretos. El despliegue busca el ID por nombre en ese n8n; `N8N_*_CRED_ID` solo hace falta si la API de esa versión de n8n no permite listar credenciales. **n8n 1.89 no las lista** (comprobado el 2026-11-26 en su `openapi.yml`: `/credentials` solo admite `POST`; `GET` da 405): con esa versión van el nombre **y** el ID. El ID aparece en la URL al abrir la credencial en n8n (`/home/credentials/<ID>`).
- **Nada del ambiente va en git**: ni URLs, ni IDs de credencial, ni IDs de workflow. El despliegue los pone en copias (`dataFAST/.deploy/<rama>/`), y esa carpeta se ignora sola: el despliegue deja dentro un `.gitignore` con `*`. No hace falta añadirla al `.gitignore` del proyecto.

## Variables

| Variable | Secreto | Obligatoria | Qué es | Ejemplo | La usan |
| :--- | :---: | :---: | :--- | :--- | :--- |
| `PROJECT_CODE` | no | sí | Código del proyecto (lo define la plantilla). Va **sin prefijo de rama**: es el mismo en todas. Va delante del nombre de los workflows de cada proceso: `<PROJECT_CODE>_<módulo>_<proceso>` y `…_test_<operación>` (T51). Mayúsculas y números, de 2 a 10, empezando por letra. Sin él, `build_project.js` no genera. | `SB7` | `build_project.js`, `deploy.py` (comprobación del paso 0) |
| `N8N_API_KEY` | sí | sí | API key del n8n del ambiente (Settings → n8n API). | — | `deploy.py`, `tests/simulation` |
| `MONGODB_URI` | sí | para MongoDB | Cadena de conexión de la base del proyecto en ese ambiente (la define la plantilla). | `mongodb+srv://usuario:password@cluster.mongodb.net` | `deploy.py` (colecciones y blueprints), `collections/scripts/db.sh`, `tests/simulation` |
| `MONGODB_DATABASE` | no | recomendada | Base de trabajo, si no es la de la URI. | `datafast` | igual que la anterior |
| `DATAFAST_MONGO_URI` / `DATAFAST_MONGO_DB` | sí / no | no | Solo si dataFAST usa una base distinta de la del proyecto; ganan a las dos anteriores. | — | igual que la anterior |
| `N8N_VERSION` | no | recomendada | Versión del n8n de esa rama. Con `1.89` o anterior el despliegue baja los nodos que esa versión no trae (`respondToWebhook` 1.2 → 1.1), en cualquier rama. Los JSON de dataFAST ya traen versiones de 1.89; la bajada cubre lo del proyecto editado en un n8n nuevo. | `1.89.0` | `deploy.py` |
| `N8N_API_URL` | no | sí | URL de la API pública de n8n, con su prefijo de ruta si lo tiene. La API queda en `<N8N_API_URL>/api/v1`. | `http://localhost:5678` · `https://host/workflow` | `deploy.py`, `tests/simulation` |
| `N8N_BASE_URL` | no | sí | URL **interna** para las llamadas entre workflows: la que n8n alcanza desde sí mismo. Reemplaza el ejemplo `http://localhost:5678` de los workflows (R-URL1) y forma la `webhookUrl` de los blueprints. | Docker: `http://localhost:5678` · k8s: `http://<servicio>.<ns>.svc.cluster.local:5678` | `deploy.py` |
| `N8N_WEBHOOK_URL` | no | para pruebas | URL pública de los webhooks, para llamarlos desde fuera. | `http://localhost:5678/webhook/` | `tests/simulation` |
| `N8N_MONGO_CRED_NAME` | no | sí | Nombre de la credencial MongoDB en ese n8n. | `MongoDB dataFAST` | `deploy.py`, `tests/simulation` |
| `N8N_MONGO_CRED_ID` | no | a veces | Su ID, solo si la API no lista credenciales. | — | `deploy.py`, `tests/simulation` |
| `N8N_API_CRED_NAME` | no | sí | Nombre de la credencial «n8n API» en ese n8n (la usan el ErrorHandler y el controlador de fechas para consultar ejecuciones). | `n8n API dataFAST` | `deploy.py`, `tests/simulation` |
| `N8N_API_CRED_ID` | no | a veces | Su ID, solo si la API no lista credenciales. | — | `deploy.py`, `tests/simulation` |
| `DATAFAST_LOCAL_PROJECT` | no | para Docker | Nombre del n8n local (contenedor y volumen `datafast-<nombre>`). | `datafast` | `deploy/local/docker-compose.yml` |
| `DATAFAST_LOCAL_PORT` | no | no | Puerto del host del n8n local (5678 por defecto). | `5678` | `deploy/local/docker-compose.yml` |

## Nombres anteriores

Se aceptan con un aviso que pide renombrarlos; conviene migrarlos.

| Antes | Ahora |
| :--- | :--- |
| `N8N_MONGO_CREDENTIALS` / `N8N_MONGODB_CRED_ID` | `N8N_MONGO_CRED_ID` |
| `N8N_MONGO_CREDENTIALS_NAME` / `N8N_MONGODB_CRED_NAME` | `N8N_MONGO_CRED_NAME` |
| `N8N_API_CREDENTIALS` | `N8N_API_CRED_ID` |
| `N8N_API_CREDENTIALS_NAME` | `N8N_API_CRED_NAME` |
| `N8N_BASE_URL` **de la simulación** (era la URL de la API) | `N8N_API_URL`; `N8N_BASE_URL` pasa a ser la URL interna |
| `proyectos/<p>/credentials.json` y `settings.json` | las variables de esta tabla |

## En este repo

dataFAST tiene una sola rama, `main` (las versiones son etiquetas `vX.Y.Z`): no se despliega en un ambiente propio, lo usan los proyectos. Se prueba con **un solo n8n local en Docker** (1.89.0, [`deploy/local/`](../../deploy/local/README.md)) y **un clúster MongoDB dummy** (la base de la rama `local` de la plantilla, con datos de muestra), y `N8N_VERSION=1.89.0`. Los proyectos de cliente sí tienen un n8n por ambiente y usan prefijos.

**Las pruebas usan el ambiente `local` por defecto**, no la rama activa de dataFAST: `tests/deploy_local.py` despliega `tests/proyecto_dfa` con `--branch local` y `tests/simulation/lib.js` lee los valores `LOCAL__*`. `--branch <ambiente>` (en `deploy_local.py`) o `DFA_BRANCH=<ambiente>` (en ambos) lo cambian. Los valores van sin prefijo o con `LOCAL__`. El proyecto de prueba tiene el código `DEMO` (sus workflows son `DEMO_DMS_…`): `deploy_local.py` se lo pasa como `PROJECT_CODE`, así que el `PROJECT_CODE` del archivo de variables del repo no cuenta para él.
