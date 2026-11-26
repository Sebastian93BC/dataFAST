# n8n local de un proyecto (rama `local`)

Plan [`INTEGRACION-DFA`](../plans/2026-11-25-integracion-template-dfa_plan.md), D3. Un n8n en Docker por proyecto, como el de SUICHE7B, para que los agentes desplieguen y prueben sin tocar los ambientes del cliente.

## Levantarlo

Desde la raíz del proyecto (Docker Desktop abierto):

```bash
DATAFAST_LOCAL_PROJECT=<proyecto> DATAFAST_LOCAL_PORT=5678 \
  docker compose -f .modules/dataFAST/deploy/local/docker-compose.yml up -d
```

- `DATAFAST_LOCAL_PROJECT` da nombre al proyecto de compose, al contenedor y al volumen (`datafast-<proyecto>`): dos proyectos no se pisan.
- `DATAFAST_LOCAL_PORT` es el puerto del host (5678 por defecto). Dos proyectos levantados a la vez necesitan puertos distintos.
- Escucha solo en `127.0.0.1`. Versión fijada: `n8nio/n8n:1.89.0`.

## Prepararlo (una vez)

1. Abrir `http://localhost:<puerto>` y crear el usuario.
2. Crear la credencial MongoDB apuntando a la base dummy de la rama `local`, y anotar su **nombre** en `LOCAL__N8N_MONGO_CRED_NAME`.
3. Crear una API key (Settings → n8n API) y guardarla en el llavero de `dfa` (nunca en el `.env`).
4. Crear la credencial n8nApi con esa API key y la URL `http://localhost:5678/api/v1`, y anotar su nombre en `LOCAL__N8N_API_CRED_NAME`.

## Valores del `.env` para `local`

```dotenv
LOCAL__N8N_API_URL=http://localhost:<puerto>     # la API vista desde esta máquina
LOCAL__N8N_BASE_URL=http://localhost:5678        # la URL interna: n8n llamándose a sí mismo dentro del contenedor
LOCAL__N8N_MONGO_CRED_NAME=...
LOCAL__N8N_API_CRED_NAME=...
```

`N8N_BASE_URL` es `http://localhost:5678` sea cual sea el puerto del host, porque las llamadas entre workflows salen de dentro del contenedor. En `local`, el despliegue desactiva cron y correo y ajusta los nodos a la versión 1.89.

## Apagarlo

```bash
DATAFAST_LOCAL_PROJECT=<proyecto> docker compose -f .modules/dataFAST/deploy/local/docker-compose.yml down      # conserva el volumen
```

`down -v` borra el volumen con los workflows, credenciales y ejecuciones de ese n8n local: pide confirmación al usuario antes.
