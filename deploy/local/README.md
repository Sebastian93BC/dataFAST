# n8n local de un proyecto (rama `local`)

Plan `INTEGRACION-DFA` (plan en `plans/`), D3. Un n8n en Docker por proyecto, como el de SUICHE7B, para que los agentes desplieguen y prueben sin tocar los ambientes del cliente.

## Levantarlo

Desde la raíz del proyecto (Docker Desktop abierto), con `DATAFAST_LOCAL_PROJECT` y `DATAFAST_LOCAL_PORT` en el `.env` (ver [`.env.example`](../../.env.example)):

```bash
docker compose --env-file .env -f .modules/dataFAST/deploy/local/docker-compose.yml up -d
# en este repo: docker compose --env-file .env -f deploy/local/docker-compose.yml up -d
```

- `DATAFAST_LOCAL_PROJECT` da nombre al proyecto de compose, al contenedor y al volumen (`datafast-<nombre>`): dos proyectos no se pisan.
- `DATAFAST_LOCAL_PORT` es el puerto del host (5678 por defecto). Dos proyectos levantados a la vez necesitan puertos distintos.
- Escucha solo en `127.0.0.1`. Versión fijada: `n8nio/n8n:1.89.0`.
- `N8N_LISTEN_ADDRESS=::` hace que n8n escuche en IPv6 e IPv4: dentro del contenedor `localhost` resuelve a `::1`, y sin ello las llamadas entre workflows fallan con `ECONNREFUSED ::1:5678`. Comprobado el 2026-11-26: `localhost` y `127.0.0.1` responden desde dentro.
- En este Mac, Docker Desktop y Cloudflare WARP no conviven: desconecta WARP antes de abrir Docker.
- Sin variables en un `.env` junto al compose, se pueden pasar en el comando: `DATAFAST_LOCAL_PROJECT=datafast DATAFAST_LOCAL_PORT=5678 docker compose -f deploy/local/docker-compose.yml up -d`.

## Prepararlo (una vez)

1. Abrir `http://localhost:<puerto>` y crear el usuario.
2. Crear una API key (Settings → n8n API) y ponerla en `N8N_API_KEY` (en el `.env`, ignorado por git, o como variable de entorno).
3. Crear **una credencial MongoDB por base** (plan `N8N-MULTIPROYECTO`), con el nombre `<PROJECT_CODE> · MongoDB · <base real>`:
   - la de control, `<LOCAL__DATABASE_PREFIX>dataFAST` (en el piloto, `SB7 · MongoDB · piloto_suiche7b_dataFAST`);
   - una por cada `database` que declaren los módulos, con el mismo prefijo (`SB7 · MongoDB · piloto_suiche7b_suiche7b`).

   Cada una apunta a su base del clúster dummy. Su **ID** va en `LOCAL__N8N_MONGO_CRED_ID_<BASE>` (`…_DATAFAST`, `…_SUICHE7B`): la API de n8n 1.89 no lista credenciales, así que el despliegue no puede buscar el ID por nombre. El ID sale en la URL al abrir la credencial (`/home/credentials/<ID>`). Si falta alguna, el despliegue lo dice con el nombre exacto y la variable.
4. Crear la credencial «n8n API» con esa API key y la Base URL **`http://localhost:5678`, sin `/api/v1`** (n8n la añade; comprobado en la instancia dummy de un proyecto el 2026-11-25), y poner su nombre en `N8N_API_CRED_NAME` y su ID en `N8N_API_CRED_ID`.
5. Las credenciales MongoDB apuntan al clúster dummy de pruebas (con usuario y contraseña): su URI es un secreto, también en local.
6. Desplegar primero lo general (`deploy.py --general`) y después los procesos ([`deploy/README.md`](../README.md)).

## Valores del `.env` para el n8n local

```dotenv
N8N_API_URL=http://localhost:<puerto>      # la API vista desde esta máquina
N8N_BASE_URL=http://localhost:5678         # la URL interna: n8n llamándose a sí mismo dentro del contenedor
N8N_WEBHOOK_URL=http://localhost:<puerto>/webhook/
LOCAL__DATABASE_PREFIX=...                # prefijo de las bases en local (lo pone la plantilla)
N8N_MONGO_CRED_ID_DATAFAST=...            # n8n 1.89 no lista credenciales: el ID de cada base
N8N_MONGO_CRED_ID_<BASE>=...              # una línea por cada database de los módulos
N8N_API_CRED_NAME=...
N8N_API_CRED_ID=...
N8N_VERSION=1.89.0                        # el despliegue adapta los nodos a esta versión, en cualquier rama
```

`N8N_BASE_URL` es `http://localhost:5678` sea cual sea el puerto del host, porque las llamadas entre workflows salen de dentro del contenedor. En un proyecto con un n8n por ambiente, estas variables llevan el prefijo de la rama (`LOCAL__…`). El despliegue desactiva cron y correo en todos los ambientes y, en la rama `local`, además ajusta los nodos a la versión 1.89. Reglas completas: [`docs/guides/environment-configuration.md`](../../docs/guides/environment-configuration.md).

## Apagarlo

```bash
docker compose --env-file .env -f .modules/dataFAST/deploy/local/docker-compose.yml down      # conserva el volumen
```

`down -v` borra el volumen con los workflows, credenciales y ejecuciones de ese n8n local: pide confirmación al usuario antes.
