# Despliegue de dataFAST por la API de n8n

Cómo despliega un proyecto de `template-data-flow-automation` sus procesos de dataFAST en el n8n y la base de su rama. Plan: `INTEGRACION-DFA` (plan en `plans/`), fase 1. Sustituye a la importación a mano y a los scripts copiados en SUICHE7B (`SUICHE7B/sidis_dataFAST/deploy/`), de los que sale.

## Qué hay aquí

| Archivo | Qué hace |
| :--- | :--- |
| `deploy.py` | El despliegue completo de un ambiente, en orden. Lo llama `dfa deploy`. |
| `patch.py` | El parcheo de una copia de cada workflow para un ambiente: URL interna, credenciales, `errorWorkflow`, referencias entre workflows y ajustes de `local`. Funciones puras. |
| `seed_datafastprocess.js` | Upsert de los blueprints en `Datafastprocess` (lo ejecuta `deploy.py` con `mongosh`). |

El generador de los artefactos de cada proceso es [`deploy/build/build_project.js`](../deploy/build/build_project.js), y el n8n de la rama `local`, [`deploy/local/docker-compose.yml`](../deploy/local/README.md).

## La regla

Lo que es igual para todos los proyectos vive en dataFAST (el submódulo `.modules/dataFAST`); lo que es de un proyecto vive en el proyecto; lo que depende del ambiente no se versiona: se calcula al desplegar. Por eso los JSON versionados (los de este repo y los generados en cada proceso) son iguales en las cuatro ramas, y el despliegue trabaja siempre sobre **copias** en `dataFAST/.deploy/<rama>/` del proyecto. Esa carpeta se ignora sola: el despliegue deja dentro `dataFAST/.deploy/.gitignore` con una sola línea, `*`, así que el proyecto no tiene que añadir nada a su `.gitignore`.

## Uso

Desde la raíz del proyecto, en la rama del ambiente:

```bash
node .modules/dataFAST/deploy/build/build_project.js --project .          # genera; revisa el diff y haz commit
python3 .modules/dataFAST/deploy/deploy.py --project . --only test --process <proceso>   # workflows de prueba de sus operaciones
python3 .modules/dataFAST/deploy/deploy.py --project . --dry-run                  # muestra lo que haría
python3 .modules/dataFAST/deploy/deploy.py --project .                            # despliega (lo normal: dfa deploy)
```

Opciones: `--branch RAMA` (por defecto, la rama actual), `--env-file ARCHIVO`, `--only general|process|mongo|test`, `--process NOMBRE`, `--module NOMBRE`, `--skip-mongo`, `--skip-check`, `--allow-legacy`, `--result ARCHIVO`.

### Probar una operación antes de desplegar el proceso

`build_project.js` pone en el ejecutor el nodo de cada operación de `operations/mongo/` (`MongoDB_<operación>`) y genera, además, un workflow de prueba por operación en `src/<módulo>/<proceso>/dataFAST/test/<operación>.json`: un disparador manual y **el mismo nodo**. `--only test` despliega solo esos workflows, parcheados como el ejecutor (la misma credencial) y sin activar. En n8n se abre el de la operación y se ejecuta con *Test workflow*. Después se despliega el proceso: el nodo es idéntico. Un despliegue sin `--only test` no los incluye. Cómo se adapta cada operación y qué queda todavía con el nodo vacío: [`docs/guides/n8n-adaptation.md`](../docs/guides/n8n-adaptation.md) §1.8 y §1.9.

### Actualizar solo uno o varios blueprints

`--process` (repetible) acepta el nombre del proceso, `<módulo>/<proceso>` o `src/<módulo>/<proceso>`; `--module` (repetible) toma todos los procesos del módulo. Con cualquiera de los dos se despliegan **solo** los blueprints y los ejecutores de esos procesos: ni los generales, ni el panel de control, ni los workflows del proyecto entero. La comprobación de generados (`--check`) se limita a ellos, así que otro proceso a medio editar no bloquea.

```bash
python3 .modules/dataFAST/deploy/deploy.py --project . --process 01_base_transaccional              # blueprint + ejecutor
python3 .modules/dataFAST/deploy/deploy.py --project . --process DMS/01_a --process DMS/02_b --only mongo   # solo los blueprints
python3 .modules/dataFAST/deploy/deploy.py --project . --module DMS --only process                    # solo los ejecutores del módulo
```

Antes, genera solo lo que cambió: `node .modules/dataFAST/deploy/build/build_project.js --project . --process src/<módulo>/<proceso>`. El registro (`deploy-result.json`) anota la selección. Un proceso que no existe en `src/` aborta y lista los que hay.

### n8n con los nombres anteriores (`Sidis_*`)

Si ese n8n todavía tiene workflows `Sidis_*` o `template_sidis_*`, el despliegue se niega: crearía duplicados en las mismas rutas de webhook. Procedimiento: [`docs/guides/migration-from-sidis.md`](../docs/guides/migration-from-sidis.md). `--allow-legacy` lo fuerza, solo si ya están inactivos.

## Orden

0. `build_project.js --check`: si un generado está editado a mano o un blueprint cambió sin regenerar, no se despliega nada.
1. Colecciones de dataFAST con `collections/scripts/apply_validators.js`: crea las que faltan con su validador e índices; en las existentes, `collMod` e índices. **Nunca `drop()`** (el `setup_collections.js` greenfield queda fuera del despliegue).
2. `Datafastprocess`: upsert por `processName` de cada `src/<módulo>/<proceso>/dataFAST/Datafastprocess.json`, con `webhookUrl = N8N_BASE_URL + /webhook/<lanzador del processType>`; `createAt` y `createBy` solo al insertar. Nunca borra documentos.
3. Los workflows de `workflows/core/` desde este repo (el submódulo), el `ErrorHandler` primero: se despliegan tal cual, solo parcheados. Las plantillas de `workflows/templates/` no se despliegan solas: se instancian por proceso (los ejecutores generados, paso 4).
4. Los ejecutores de cada proceso, el panel de control del proyecto (`dataFAST/control.json`, si existe) y los workflows del proyecto entero (`dataFAST/workflows/*.json`, por ejemplo copias de `workflows/templates/marketing/`).
5. Activación de los que tienen webhook o disparador por tiempo (un `PUT` los deja inactivos).
6. Registro en `dataFAST/.deploy/<rama>/deploy-result.json` (el último despliegue) y `workflow-ids.json` (el ID de cada workflow en ese n8n, acumulado entre despliegues parciales: ahí está, por ejemplo, el del `ErrorHandler`). En `deploy-result.json`: commit de dataFAST (y si tenía cambios sin commit), rama, y por workflow su nombre, origen, id, acción y si quedó activo. `dfa deploy` lo lleva a `plans/`.

Cada workflow se busca por **nombre exacto** en ese n8n: `PUT` si existe, `POST` si no. Nunca se borra un workflow. Si hay dos con el mismo nombre, se aborta.

## Parámetros de cada ambiente

Todo sale de variables con nombres normalizados: la tabla completa, la precedencia y las reglas de secretos están en [`docs/guides/environment-configuration.md`](../docs/guides/environment-configuration.md), y la plantilla copiable es [`.env.example`](../.env.example). En resumen:

- **Secretos** (`N8N_API_KEY`, `DATAFAST_MONGO_URI`): variable de entorno (lo que hace `dfa`) o el `.env` del proyecto **solo si git lo ignora**; si el `.env` está versionado y los trae, el despliegue se niega. Nunca se imprimen.
- **n8n:** `N8N_API_URL` (la API pública), `N8N_BASE_URL` (la URL interna para las llamadas entre workflows; puede llevar ruta, sin barra final).
- **Credenciales dentro de n8n**, por nombre: `N8N_MONGO_CRED_NAME`, `N8N_API_CRED_NAME`; `N8N_*_CRED_ID` solo si la API no lista credenciales (n8n 1.89 no las lista: ahí van el nombre y el ID).
- **Base:** `DATAFAST_MONGO_DB`.
- Precedencia: variable de entorno > `<RAMA>__VAR` > `VAR`. Sin prefijos, el valor vale para todas las ramas. Con `--env-file` se usa otro archivo en lugar de `<proyecto>/.env`.

## Qué se parchea en la copia

| Qué | Cómo |
| :--- | :--- |
| URL interna | `http://localhost:5678` (el ejemplo de los JSON, R-URL1) → `N8N_BASE_URL` en los nodos HTTP a `/webhook/` y `/api/v1/` y en la línea `const base = "..."; // N8N_BASE_URL` de los Code |
| Credenciales | por nombre en ese n8n, o el ID del `.env`. También los marcadores `CONFIGURAR_*` de `workflows/templates/marketing/` |
| `settings.errorWorkflow` | el ID del `ErrorHandler` en ese n8n, en los workflows que lo declaran (little no: D21) |
| Llamadas entre workflows | los `executeWorkflow` apuntan al ID que tiene en ese n8n el workflow de su `cachedResultName` |
| Panel de control | `Config.baseUrl` = `http://localhost:5678/webhook` → `N8N_BASE_URL` + `/webhook` |
| Cron y correo | **desactivados en todos los ambientes** (decisión del usuario, 2026-11-26): quien opera el ambiente los habilita en n8n a propósito. Ojo: incluye `Schedule_Reconcile` del `ErrorHandler` (el reconciliador que cada 10 min sella las ejecuciones muertas o detenidas a mano): actívalo al habilitar un ambiente real |
| Solo en `local` | `respondToWebhook` 1.2 → 1.1 para el n8n 1.89 local |
| Para la API | sin `id`, `active`, `meta`, `pinData`, `versionId`… ni `settings.callerPolicy` |

## Aprendizajes de la API v1 (de SUICHE7B)

- La activación es `POST /api/v1/workflows/{id}/activate`; un `PATCH {active:true}` no activa.
- Un `PUT` deja el workflow inactivo: hay que reactivarlo.
- Si n8n corre con prefijo de ruta, la API está en `<host>/<prefijo>/api/v1`.
- La URL pública (`WEBHOOK_URL`, de la que sale `$execution.resumeUrl`) puede no ser alcanzable desde el propio pod: por eso las llamadas entre workflows van por la URL interna (R-URL1).

## Pruebas

- `python3 -I tests/offline/test_dfa_deploy.py`: el despliegue completo contra un n8n falso en memoria (sin MongoDB).
- `node tests/offline/test_dfa_build_project.js`: el generador.
- `node tests/offline/test_adapt_operation.js`: de la forma de desarrollo al nodo de n8n, el ejecutor y el workflow de prueba con el mismo nodo.
