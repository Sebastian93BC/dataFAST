# Configuración del entorno: variables normalizadas

Única referencia de cómo se configura dataFAST en un proyecto (y en este repo). Todo sale de **variables con nombres fijos**: no hay `credentials.json`, `settings.json` ni valores escritos en los workflows. La plantilla copiable es [`.env.example`](../../.env.example) en la raíz del módulo (en un proyecto: `.modules/dataFAST/.env.example`).

## Cómo se usa

1. Copia `.env.example` como `.env` en la raíz del proyecto.
2. Asegúrate de que `.env` está en el `.gitignore` del proyecto.
3. Rellena los valores. Las credenciales de n8n se crean primero en n8n (MongoDB y n8n API) y aquí se pone su **nombre**.
4. Despliega con `deploy/deploy.py` (ver [`deploy/README.md`](../../deploy/README.md)).

## Reglas

- **Precedencia:** variable de entorno > `<RAMA>__VARIABLE` del `.env` > `VARIABLE` del `.env`.
- **Una sola configuración o una por rama.** Sin prefijo, el valor vale para todas las ramas. Con prefijo (`LOCAL__`, `DEVELOPMENT__`, `QUALITY__`, `PRODUCTION__`; la rama en mayúsculas y los caracteres no alfanuméricos como `_`), cada rama usa el suyo, y entonces **cada rama debe definir las mismas variables**: así nunca se mezclan dos ambientes.
- **Secretos** (`N8N_API_KEY`, `DATAFAST_MONGO_URI`): pueden ir en el `.env` **solo si git lo ignora**; si el `.env` está versionado y los contiene, el despliegue se niega. También pueden llegar como variables de entorno, que es lo que hace `dfa` en `template-data-flow-automation` (los toma de su llavero): la variable de entorno gana. Nunca se imprimen ni se escriben en las copias desplegadas.
- **Referencias a credenciales de n8n** (`N8N_*_CRED_NAME`): no son secretos. El despliegue busca el ID por nombre en ese n8n; `N8N_*_CRED_ID` solo hace falta si la API de esa versión de n8n no permite listar credenciales.
- **Nada del ambiente va en git**: ni URLs, ni IDs de credencial, ni IDs de workflow. El despliegue los pone en copias (`dataFAST/.deploy/<rama>/`, ignorada por git).

## Variables

| Variable | Secreto | Obligatoria | Qué es | Ejemplo | La usan |
| :--- | :---: | :---: | :--- | :--- | :--- |
| `N8N_API_KEY` | sí | sí | API key del n8n del ambiente (Settings → n8n API). | — | `deploy.py`, `tests/simulacion` |
| `DATAFAST_MONGO_URI` | sí | para MongoDB | Cadena de conexión de la base del ambiente. | `mongodb+srv://usuario:password@cluster.mongodb.net` | `deploy.py` (colecciones y blueprints), `collections/scripts/db.sh`, `tests/simulacion` |
| `DATAFAST_MONGO_DB` | no | recomendada | Base de trabajo, si no es la de la URI. | `datafast` | igual que la anterior |
| `N8N_API_URL` | no | sí | URL de la API pública de n8n, con su prefijo de ruta si lo tiene. La API queda en `<N8N_API_URL>/api/v1`. | `http://localhost:5678` · `https://host/workflow` | `deploy.py`, `tests/simulacion` |
| `N8N_BASE_URL` | no | sí | URL **interna** para las llamadas entre workflows: la que n8n alcanza desde sí mismo. Reemplaza el ejemplo `http://localhost:5678` de los workflows (R-URL1) y forma la `webhookUrl` de los blueprints. | Docker: `http://localhost:5678` · k8s: `http://<servicio>.<ns>.svc.cluster.local:5678` | `deploy.py` |
| `N8N_WEBHOOK_URL` | no | para pruebas | URL pública de los webhooks, para llamarlos desde fuera. | `http://localhost:5678/webhook/` | `tests/simulacion` |
| `N8N_MONGO_CRED_NAME` | no | sí | Nombre de la credencial MongoDB en ese n8n. | `MongoDB dataFAST` | `deploy.py`, `tests/simulacion` |
| `N8N_MONGO_CRED_ID` | no | a veces | Su ID, solo si la API no lista credenciales. | — | `deploy.py`, `tests/simulacion` |
| `N8N_API_CRED_NAME` | no | sí | Nombre de la credencial «n8n API» en ese n8n (la usan el ErrorHandler y el controlador de fechas para consultar ejecuciones). | `n8n API dataFAST` | `deploy.py`, `tests/simulacion` |
| `N8N_API_CRED_ID` | no | a veces | Su ID, solo si la API no lista credenciales. | — | `deploy.py`, `tests/simulacion` |
| `N8N_GMAIL_CRED_NAME` / `_ID` | no | no | Credencial de correo del ErrorHandler. El despliegue deja los nodos de correo desactivados. | — | `deploy.py` |
| `DATAFAST_ALERT_EMAIL` | no | no | Destinatario de los avisos por correo del ErrorHandler (sustituye `alertas@example.com`). | `equipo@empresa.com` | `deploy.py` |
| `DATAFAST_LOCAL_PROJECT` | no | para Docker | Nombre del n8n local (contenedor y volumen `datafast-<nombre>`). | `datafast` | `deploy/local/docker-compose.yml` |
| `DATAFAST_LOCAL_PORT` | no | no | Puerto del host del n8n local (5678 por defecto). | `5678` | `deploy/local/docker-compose.yml` |

## Nombres anteriores

Se aceptan con un aviso que pide renombrarlos; conviene migrarlos.

| Antes | Ahora |
| :--- | :--- |
| `MONGODB_URI` | `DATAFAST_MONGO_URI` |
| `MONGODB_DATABASE` | `DATAFAST_MONGO_DB` |
| `N8N_MONGO_CREDENTIALS` / `N8N_MONGODB_CRED_ID` (SUICHE7B) | `N8N_MONGO_CRED_ID` |
| `N8N_MONGO_CREDENTIALS_NAME` / `N8N_MONGODB_CRED_NAME` (SUICHE7B) | `N8N_MONGO_CRED_NAME` |
| `N8N_API_CREDENTIALS` | `N8N_API_CRED_ID` |
| `N8N_API_CREDENTIALS_NAME` | `N8N_API_CRED_NAME` |
| `N8N_BASE_URL` **de la simulación** (era la URL de la API) | `N8N_API_URL`; `N8N_BASE_URL` pasa a ser la URL interna |
| `proyectos/<p>/credentials.json` y `settings.json` | las variables de esta tabla |

## En este repo

dataFAST se prueba con **un solo n8n local en Docker** y **una sola base MongoDB** para sus tres ramas (`development`, `quality`, `production`): su `.env` va sin prefijos. Los proyectos de cliente sí tienen un n8n por ambiente y usan prefijos.
