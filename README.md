# dataFAST

Plataforma de orquestación de flujos de datos, dirigida por configuración, sobre **n8n** y **MongoDB**. MongoDB es la única fuente de verdad (blueprints, estado de ejecución y métricas) y los workflows de n8n son trabajadores sin estado. Hasta el 2026-11-26 se llamó `sidis_dataFAST`.

dataFAST se usa como **módulo de un proyecto de datos** (por ejemplo, como submódulo `.modules/dataFAST` de un proyecto de `template-data-flow-automation`), pero no depende de ninguna plantilla: cualquier proyecto con la estructura `src/<módulo>/<proceso>/{operations/mongo/, dataFAST/blueprint.csv}` puede generar y desplegar sus procesos con él.

## Componentes

| Pieza | Qué es |
| :--- | :--- |
| `workflows/` | La fuente n8n: `core/` (se despliegan tal cual: orquestadores, splitter, controlador de fechas, `dataFAST_ErrorHandler` y `dataFAST_collection_management`) y `templates/` (se copian y adaptan por proceso: ejecutor, batch, little, control y `marketing/`). Ver [`workflows/README.md`](workflows/README.md). |
| `collections/` | Esquemas, validadores, índices y diccionario de las colecciones `Datafastprocess` (blueprints), `Datafastoperationlogs` (máquina de estados) y `Datafastprocessmetrics` (métricas), con su toolkit `collections/scripts/db.sh`. |
| `deploy/build/build_project.js` | Genera, desde la carpeta de cada proceso, su `Datafastprocess.json` y su workflow ejecutor (`--check` detecta generados editados a mano). |
| `deploy/` | Despliegue por la API de n8n: credenciales por variables de entorno, copias parcheadas por ambiente (nunca en git) y registro de lo desplegado. Guía: [`deploy/README.md`](deploy/README.md). |
| `deploy/local/` | n8n local en Docker para desarrollar y probar sin tocar ambientes reales. Guía: [`deploy/local/README.md`](deploy/local/README.md). |
| `docs/` | Conocimiento versionado: [`docs/knowledge/architecture.md`](docs/knowledge/architecture.md), [`docs/knowledge/design-decisions.md`](docs/knowledge/design-decisions.md) (qué es intencional y qué es defecto) y el histórico [`docs/INCIDENT_REPORT.md`](docs/INCIDENT_REPORT.md). |
| `tests/` | Pruebas sin conexión (`tests/offline/`, incluido un n8n falso en memoria), banco de simulación (`tests/simulation/`) y un proyecto de ejemplo (`tests/proyecto_dfa/`). |
| `docs/guides/` | Configuración del entorno, el `blueprint.csv` de un proceso columna por columna, migración desde `sidis_dataFAST`, extensión n8n de la trazabilidad, adaptación de operaciones a n8n, ficha de workflow, y el prompt y la planilla de ejemplo para definir procesos en tabla. |

## Uso rápido (como módulo de un proyecto)

Desde la raíz del proyecto, en la rama del ambiente **del proyecto** (`local`, `development`, `quality`, `production`; dataFAST no tiene ramas de ambiente):

```bash
# 1. Generar los artefactos de cada proceso (revisar el diff y hacer commit)
node .modules/dataFAST/deploy/build/build_project.js --project .

# 2. Ver qué haría el despliegue
python3 .modules/dataFAST/deploy/deploy.py --project . --dry-run

# 3. Desplegar (secretos solo por variables de entorno)
N8N_API_KEY=... DATAFAST_MONGO_URI=... python3 .modules/dataFAST/deploy/deploy.py --project .
```

La configuración del ambiente sale de **variables con nombres normalizados**: copia [`.env.example`](.env.example) como `.env` (ignorado por git), rellénalo con tus URLs, nombres de credenciales de n8n y secretos, o pasa los secretos como variables de entorno. Reglas y tabla completa: [`docs/guides/environment-configuration.md`](docs/guides/environment-configuration.md). El despliegue deja cron y correo desactivados en todos los ambientes: se habilitan en n8n a propósito (incluido el reconciliador `Schedule_Reconcile` del ErrorHandler).

El módulo lleva consigo toda su documentación (`docs/`: arquitectura, decisiones, guías de configuración y la doc por workflow), así que un proyecto que lo incluya como submódulo tiene la referencia completa sin salir de `.modules/dataFAST`. Este repo trae a su vez el submódulo `.modules/universal-ide-agents` (por HTTPS; para usar SSH en tu máquina: `git config --global url."git@github.com:".insteadOf "https://github.com/"`), solo para desarrollar dataFAST: de él se generan `.agents/`, `.claude/` y `.github/`, que no se versionan aquí, salvo `.claude/settings.json` (permisos y guardián). Al usar dataFAST como submódulo de un proyecto, clónalo **sin** `--recursive`.

## Desarrollo de dataFAST

- Requisitos: `node`, `python3`, `mongosh`; Docker para el n8n local.
- Base de datos: copiar `.env.example` a `.env` y usar `collections/scripts/db.sh` (`inspect`, `apply-validators`, `dict`…).
- Pruebas sin conexión: `node tests/offline/test_*.js` y `python3 -I tests/offline/test_dfa_deploy.py`.
- Ramas: una sola, `main`; los PR van a `main` y las versiones son etiquetas `vX.Y.Z` (la primera, `v0.1.0`). Las pruebas usan **un solo** n8n local (Docker) y **una sola** base MongoDB, como ambiente `local` (`--branch`/`DFA_BRANCH` lo cambian).
- Convenciones completas para agentes y personas: [`AGENTS.md`](AGENTS.md). Documentación por workflow: `docs/workflows/`.
