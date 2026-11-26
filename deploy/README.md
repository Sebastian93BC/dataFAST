# Despliegue de dataFAST por la API de n8n

Cómo despliega un proyecto de `template-data-flow-automation` sus procesos de dataFAST en el n8n y la base de su rama. Plan: [`INTEGRACION-DFA`](../plans/2026-11-25-integracion-template-dfa_plan.md), fase 1. Sustituye a la importación a mano y a los scripts copiados en SUICHE7B (`SUICHE7B/sidis_dataFAST/deploy/`), de los que sale.

## Qué hay aquí

| Archivo | Qué hace |
| :--- | :--- |
| `deploy.py` | El despliegue completo de un ambiente, en orden. Lo llama `dfa deploy`. |
| `patch.py` | El parcheo de una copia de cada workflow para un ambiente: URL interna, credenciales, `errorWorkflow`, referencias entre workflows y ajustes de `local`. Funciones puras. |
| `seed_datafastprocess.js` | Upsert de los blueprints en `Datafastprocess` (lo ejecuta `deploy.py` con `mongosh`). |

El generador de los artefactos de cada proceso es [`collections/scripts/build_project.js`](../collections/scripts/build_project.js), y el n8n de la rama `local`, [`local/docker-compose.yml`](../local/README.md).

## La regla

Lo que es igual para todos los proyectos vive en dataFAST (el submódulo `.modules/dataFAST`); lo que es de un proyecto vive en el proyecto; lo que depende del ambiente no se versiona: se calcula al desplegar. Por eso los JSON versionados (los de este repo y los generados en cada proceso) son iguales en las cuatro ramas, y el despliegue trabaja siempre sobre **copias** en `dataFAST/.deploy/<rama>/` del proyecto, que debe estar en su `.gitignore`.

## Uso

Desde la raíz del proyecto, en la rama del ambiente:

```bash
node .modules/dataFAST/collections/scripts/build_project.js --project .          # genera; revisa el diff y haz commit
python3 .modules/dataFAST/deploy/deploy.py --project . --dry-run                  # muestra lo que haría
python3 .modules/dataFAST/deploy/deploy.py --project .                            # despliega (lo normal: dfa deploy)
```

Opciones: `--branch RAMA` (por defecto, la rama actual), `--only general|process|mongo`, `--skip-mongo`, `--skip-check`, `--result ARCHIVO`.

## Orden

0. `build_project.js --check`: si un generado está editado a mano o un blueprint cambió sin regenerar, no se despliega nada.
1. Colecciones de dataFAST con `collections/scripts/apply_validators.js`: crea las que faltan con su validador e índices; en las existentes, `collMod` e índices. **Nunca `drop()`** (el `setup_collections.js` greenfield queda fuera del despliegue).
2. `Datafastprocess`: upsert por `processName` de cada `src/<módulo>/<proceso>/dataFAST/Datafastprocess.json`, con `webhookUrl = N8N_BASE_URL + /webhook/<lanzador del processType>`; `createAt` y `createBy` solo al insertar. Nunca borra documentos.
3. Los siete workflows generales desde este repo, el `ErrorHandler` primero. `template_datafast_collection_management` se despliega como `dataFAST_collection_management` (compartido por instancia).
4. Los ejecutores de cada proceso y el panel de control del proyecto (`dataFAST/control.json`, si existe).
5. Activación de los que tienen webhook o disparador por tiempo (un `PUT` los deja inactivos).
6. Registro en `dataFAST/.deploy/<rama>/deploy-result.json`: commit de dataFAST (y si tenía cambios sin commit), rama, y por workflow su nombre, origen, id, acción y si quedó activo. `dfa deploy` lo lleva a `plans/`.

Cada workflow se busca por **nombre exacto** en ese n8n: `PUT` si existe, `POST` si no. Nunca se borra un workflow. Si hay dos con el mismo nombre, se aborta.

## Parámetros de cada ambiente

**Secretos**, solo como variables de entorno (los toma `dfa` del llavero). Si aparecen en el `.env` del proyecto, el despliegue se niega:

| Variable | Para |
| :--- | :--- |
| `N8N_API_KEY` | la API del n8n del ambiente |
| `DATAFAST_MONGO_URI` | la base del ambiente (pasos 1 y 2) |

**No secretos**, en el `.env` del proyecto con prefijo por rama (`LOCAL__`, `DEVELOPMENT__`, `QUALITY__`, `PRODUCTION__`) o como variable de entorno, que gana:

| Variable | Qué es |
| :--- | :--- |
| `N8N_API_URL` | URL de la API pública de ese n8n, con su prefijo de ruta si lo tiene (la API queda en `<N8N_API_URL>/api/v1`) |
| `N8N_BASE_URL` | URL **interna** para las llamadas entre workflows: solo esquema y host:puerto. En k8s, el servicio (`http://<servicio>.<namespace>.svc.cluster.local:5678`); en `local`, `http://localhost:5678` |
| `N8N_MONGO_CRED_NAME` | nombre de la credencial MongoDB en ese n8n |
| `N8N_API_CRED_NAME` | nombre de la credencial n8nApi (ErrorHandler y controlador de fechas) |
| `N8N_GMAIL_CRED_NAME` | opcional: credencial de correo del ErrorHandler |
| `N8N_MONGO_CRED_ID`, `N8N_API_CRED_ID`, `N8N_GMAIL_CRED_ID` | solo si la API de esa versión de n8n no permite listar credenciales |
| `DATAFAST_MONGO_DB` | la base, si no es la de la URI (alias `MONGODB_DATABASE`) |

Con valores por rama, cada rama debe definir todas las variables que define cualquier otra: así nunca se mezclan dos ambientes. Ver el ejemplo en [`pruebas/proyecto_dfa/.env.example`](../pruebas/proyecto_dfa/.env.example).

## Qué se parchea en la copia

| Qué | Cómo |
| :--- | :--- |
| URL interna | `http://localhost:5678` (el ejemplo de los JSON, R-URL1) → `N8N_BASE_URL` en los nodos HTTP a `/webhook/` y `/api/v1/` y en la línea `const base = "..."; // N8N_BASE_URL` de los Code |
| Credenciales | por nombre en ese n8n, o el ID del `.env` |
| `settings.errorWorkflow` | el ID del `ErrorHandler` en ese n8n, en los workflows que lo declaran (little no: D21) |
| Llamadas entre workflows | los `executeWorkflow` apuntan al ID que tiene en ese n8n el workflow de su `cachedResultName` |
| Cron y correo | **desactivados en todos los ambientes** (decisión del usuario, 2026-11-26): quien opera el ambiente los habilita en n8n a propósito. Ojo: incluye `Schedule_Reconcile` del `ErrorHandler` (el reconciliador que cada 10 min sella las ejecuciones muertas o detenidas a mano): actívalo al habilitar un ambiente real |
| Solo en `local` | `respondToWebhook` 1.2 → 1.1 para el n8n 1.89 local |
| Para la API | sin `id`, `active`, `meta`, `pinData`, `versionId`… ni `settings.callerPolicy` |

## Aprendizajes de la API v1 (de SUICHE7B)

- La activación es `POST /api/v1/workflows/{id}/activate`; un `PATCH {active:true}` no activa.
- Un `PUT` deja el workflow inactivo: hay que reactivarlo.
- Si n8n corre con prefijo de ruta, la API está en `<host>/<prefijo>/api/v1`.
- La URL pública (`WEBHOOK_URL`, de la que sale `$execution.resumeUrl`) puede no ser alcanzable desde el propio pod: por eso las llamadas entre workflows van por la URL interna (R-URL1).

## Pruebas

- `python3 -I pruebas/validacion_repo/test_dfa_deploy.py`: el despliegue completo contra un n8n falso en memoria (sin MongoDB).
- `node pruebas/validacion_repo/test_dfa_build_project.js`: el generador.
