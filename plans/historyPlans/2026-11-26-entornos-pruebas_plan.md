# Plan: entornos de pruebas y tests del proyecto

`ID: ENTORNOS-PRUEBAS` | `Estado: En Progreso (aprobado el 2026-11-26)` | `Creado: 2026-11-26`

## 1. Objetivo

Pedido del usuario (2026-11-26): «tenemos que configurar los entornos de pruebas... y los test del proyecto». Poder probar dataFAST de punta a punta en la máquina de desarrollo, y correr todas las pruebas con un solo comando, sabiendo cuáles tocan una base o un n8n.

## 2. Diagnóstico (2026-11-26, solo lectura)

| Pieza | Estado |
| :--- | :--- |
| Herramientas | node 25.8.2, python 3.13.7, mongosh 2.8.2, Docker 29.9.1 |
| Docker | El servicio está apagado: no se puede levantar el n8n local ni ver imágenes |
| Puertos 5678 y 27017 | Libres |
| `.env` | Apunta a la instancia `app.sidis.ai`; `deploy.py --dry-run` falla por falta de `N8N_MONGO_CRED_NAME` |
| Pruebas sin conexión | 13 `test_*.js`, `test_dfa_deploy.py` y 2 `check_*.js` en `tests/offline/`: en verde tras el renombrado |
| Pruebas con base | `test_errorhandler_metricas.js` (está en `offline/` pero escribe en la base), `duration_metrics/`, `validator_probe.js`, los `seed_*` |
| Punta a punta | `tests/simulation/` apunta a `app.sidis.ai`, con sus IDs de workflow versionados en `n8n_targets.json` |
| Lanzador y CI | No hay: cada prueba se ejecuta a mano |

Hallazgos que hay que corregir:

1. Los ajustes para n8n 1.89 (`deploy.py`, `self.local = branch == "local"`) solo se aplican si la rama se llama `local`. Con la decisión de probar `development`, `quality` y `production` contra el mismo n8n local, esas tres desplegarían sin ajustar.
2. `.gitignore` ignora `.github/` entero (capa de agentes generada): un CI en `.github/workflows/` quedaría fuera de git.

## 3. Propuesta: tres niveles

| Nivel | Qué prueba | Necesita | Comando |
| :--- | :--- | :--- | :--- |
| `offline` | Código de nodos, generador, despliegue contra n8n falso, validación estática | node, python | `tests/run.sh offline` |
| `db` | Pipelines reales contra MongoDB, en colecciones `zz_*` que se borran | MongoDB de pruebas | `tests/run.sh db` |
| `e2e` | Despliegue y simulación en el n8n local | Docker + MongoDB de pruebas | `tests/run.sh e2e` |

## 4. Pasos

| Paso | Qué | Quién |
| :--- | :--- | :--- |
| E1 | `tests/run.sh [offline\|db\|e2e]`: ejecuta el nivel, resume y sale con error si algo falla. `db` y `e2e` muestran el host de destino y se niegan si no está marcado como de pruebas | Agente |
| E2 | Mover a `tests/db/` lo que toca la base; actualizar los README (`tests/offline/README.md` aún dice «el agente escribe, tú ejecutas») | Agente |
| E3 | MongoDB de pruebas (pregunta 1). Si es local: servicio `mongo` opcional en `deploy/local/docker-compose.yml` | Agente |
| E4 | Corregir el hallazgo 1: una variable que declare la versión del n8n de destino, en lugar de depender del nombre de la rama | Agente |
| E5 | Abrir Docker Desktop, levantar el n8n local, crear usuario, API key y las dos credenciales (`deploy/local/README.md`) | Usuario (la interfaz de n8n) |
| E6 | `.env` con las URLs de `localhost` y los nombres de credenciales | Usuario |
| E7 | Desplegar `tests/proyecto_dfa` en el n8n local (cierra la fase 1 de `INTEGRACION-DFA`: ¿la API 1.89 lista credenciales?, ¿ErrorHandler inactivo?) y sembrar `Datafastprocess` | Agente |
| E8 | Migrar `tests/simulation` al n8n local usando `deploy.py`; quitar los IDs de la instancia vieja. Regresión S01, S08, S11, S20 | Agente |
| E9 | CI del nivel `offline` en GitHub Actions (después de D8); `.gitignore`: `.github/*` con `!.github/workflows/` | Agente |

Orden: E1, E2 y E4 no dependen de nada. E7 y E8 requieren E3, E5 y E6.

## 5. Verificación

- `tests/run.sh offline` en verde sin `.env` ni red.
- `tests/run.sh db` no deja colecciones `zz_*`.
- Un despliegue en el n8n local desde la rama `development` activa los workflows sin editar ninguno a mano.
- Regresión S01, S08, S11, S20 en verde en local.

## 6. Decisiones del usuario (2026-11-26)

- **Base de pruebas: un clúster MongoDB dummy**, no un MongoDB en Docker: la base de la rama `local` de la plantilla, con datos de muestra. Su URI lleva usuario y contraseña, así que es secreto en todas las ramas, `local` incluida. E3 queda sin servicio `mongo` en el compose.
- **n8n de pruebas en Docker** (`deploy/local/`, 1.89.0), configurado como el de la instancia dummy de SUICHE7B.

## 7. Avance (2026-11-26)

| Paso | Estado |
| :--- | :--- |
| E4 | Hecho: `N8N_VERSION<=1.89` activa los ajustes de nodos en cualquier rama (`deploy.py`, pruebas `M`). |
| E5 | n8n levantado: `datafast-datafast-n8n-1`, `n8nio/n8n:1.89.0`, `127.0.0.1:5678`, `/healthz` 200; desde el contenedor responden `localhost` y `127.0.0.1` (`N8N_LISTEN_ADDRESS=::`). Falta lo del usuario: crear el propietario, la API key y las credenciales «MongoDB» (al dummy) y «n8n API» (Base URL `http://localhost:5678`, sin `/api/v1`). |
| E6 | Lo hace el usuario: en el `.env` del repo, `N8N_API_URL`, `N8N_BASE_URL`, `N8N_WEBHOOK_URL` en `http://localhost:5678`, `N8N_VERSION=1.89.0`, los nombres de las credenciales y los secretos (`N8N_API_KEY`, `MONGODB_URI`). |
| E5, E6 | Hechos por el usuario: propietario, API key, credenciales `Mongo_DataFAST_n8n` (clúster dummy) y `n8n_api_claude_dev`, y el `.env` (nombres **e IDs**: la API 1.89 no lista credenciales). |
| E7 | **Despliegue real hecho por el usuario el 2026-11-26** desde `development`, paso a paso: `--only mongo` en la base `DataFAST` del dummy (creó `Datafastoperationlogs` y `Datafastprocessmetrics` con validador e índices, `collMod` en `Datafastprocess`, 2 blueprints insertados; la segunda pasada los actualizó: idempotente), `--only general` (6 generales; ErrorHandler `seiny6aKgm3infbc`, inactivo como corresponde) y `--only process` (2 ejecutores). Todos los `errorWorkflow` y el aviso del controlador de fechas apuntan al ErrorHandler real. Falta: volver a desplegar los generales tras quitar Gmail y las URLs viejas, y probar una corrida. |
| E7 | Cerrado el 2026-11-26: humo `SUCCESS`, `01_base_demo` `SUCCESS` (47 s, 2 operaciones en orden) y el ErrorHandler inactivo se ejecuta ante un fallo (sonda temporal, borrada). `tests/simulation/lib.js` usa los valores por rama y la base de la URI, como `deploy.py`. |
| E8 | Pasa al plan `PRUEBAS-WORKFLOWS` (todos los workflows, procesos de prueba desplegados con `deploy.py`). |
| E1, E2, E9 | Pasan al plan `PRUEBAS-WORKFLOWS` (pasos C0, C1 y C3) al cerrar este plan el 2026-11-26. |

## 8. Cierre (2026-11-26)

Cerrado por decisión del usuario: hechos E3–E7 (n8n local en Docker 1.89 con sus credenciales, base de pruebas `DataFAST` en el clúster dummy, `N8N_VERSION`, despliegue real y primera corrida). E8 se amplió en `PRUEBAS-WORKFLOWS`, que también recoge E1, E2 y E9.

**Respondido (2026-11-26): la API pública de n8n 1.89 no lista credenciales** (`openapi.yml` del n8n local: `/credentials` solo `POST`, `/credentials/{id}` solo `DELETE`; `GET /api/v1/credentials` → 405). Con 1.89, `deploy.py` usa `N8N_MONGO_CRED_ID` y `N8N_API_CRED_ID` (además de los nombres). Cierra la duda de D11 para esta versión.

Aprendido de la instancia dummy de SUICHE7B: Docker Desktop y Cloudflare WARP no conviven en esta máquina (hay que desconectar WARP); la credencial «n8n API» va sin `/api/v1`; con `N8N_LISTEN_ADDRESS=::` las llamadas internas por `localhost` funcionan.
