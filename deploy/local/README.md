# n8n local de un proyecto (rama `local`)

Plan `INTEGRACION-DFA` (plan, en `plans/` local), D3. Un n8n en Docker por proyecto, como el de SUICHE7B, para que los agentes desplieguen y prueben sin tocar los ambientes del cliente.

## Levantarlo

Desde la raíz del proyecto (Docker Desktop abierto), con `DATAFAST_LOCAL_PROJECT` y `DATAFAST_LOCAL_PORT` en el `.env` (ver [`.env.example`](../../.env.example)):

```bash
docker compose --env-file .env -f .modules/dataFAST/deploy/local/docker-compose.yml up -d
# en este repo: docker compose --env-file .env -f deploy/local/docker-compose.yml up -d
```

- `DATAFAST_LOCAL_PROJECT` da nombre al proyecto de compose, al contenedor y al volumen (`datafast-<nombre>`): dos proyectos no se pisan.
- `DATAFAST_LOCAL_PORT` es el puerto del host (5678 por defecto). Dos proyectos levantados a la vez necesitan puertos distintos.
- Escucha solo en `127.0.0.1`. Versión fijada: `n8nio/n8n:1.89.0`.

## Prepararlo (una vez)

1. Abrir `http://localhost:<puerto>` y crear el usuario.
2. Crear una API key (Settings → n8n API) y ponerla en `N8N_API_KEY` (en el `.env`, ignorado por git, o como variable de entorno).
3. Crear la credencial MongoDB hacia la base de pruebas y poner su **nombre** en `N8N_MONGO_CRED_NAME`.
4. Crear la credencial «n8n API» con esa API key y la URL `http://localhost:5678/api/v1`, y poner su nombre en `N8N_API_CRED_NAME`.

## Valores del `.env` para el n8n local

```dotenv
N8N_API_URL=http://localhost:<puerto>      # la API vista desde esta máquina
N8N_BASE_URL=http://localhost:5678         # la URL interna: n8n llamándose a sí mismo dentro del contenedor
N8N_WEBHOOK_URL=http://localhost:<puerto>/webhook/
N8N_MONGO_CRED_NAME=...
N8N_API_CRED_NAME=...
```

`N8N_BASE_URL` es `http://localhost:5678` sea cual sea el puerto del host, porque las llamadas entre workflows salen de dentro del contenedor. En un proyecto con un n8n por ambiente, estas variables llevan el prefijo de la rama (`LOCAL__…`). El despliegue desactiva cron y correo en todos los ambientes y, en la rama `local`, además ajusta los nodos a la versión 1.89. Reglas completas: [`docs/guides/configuracion_entorno.md`](../../docs/guides/configuracion_entorno.md).

## Apagarlo

```bash
docker compose --env-file .env -f .modules/dataFAST/deploy/local/docker-compose.yml down      # conserva el volumen
```

`down -v` borra el volumen con los workflows, credenciales y ejecuciones de ese n8n local: pide confirmación al usuario antes.
