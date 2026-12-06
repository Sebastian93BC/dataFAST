# [dataFAST_check] Comprobación de la credencial de la API y de la URL interna

`Version 1.0.0` | `Development` | `n8n`

`lastUpdated: 2026-12-05`

---

## 0. PENDIENTES & MEJORAS
*   [ ] Ninguno.

---

## 1. CONTROL DE CAMBIOS (CHANGE LOG)

| Versión | Fecha | Autor | Descripción | Tasks |
| :--- | :--- | :--- | :--- | :--- |
| `1.0.0` | 2026-12-05 | Claude Code | Workflow nuevo (plan `AVISOS-DESPLIEGUE`, P2). En la tercera vuelta del piloto, la credencial «n8n API» guardaba una key que n8n ya no aceptaba. El ErrorHandler recibió 401 y pasó en silencio a modo degradado, y nadie lo vio. Este workflow lo comprueba desde dentro de n8n, y lo llaman el despliegue general al terminar y `deploy.py --check-n8n`. Verificado en un n8n 1.89.0 desechable con la key buena (200), con una revocada (401) y con `N8N_BASE_URL=http://localhost:5678`, que dentro del contenedor no llega. | `AVISOS-DESPLIEGUE` |

---

## 2. DESCRIPCIÓN FUNCIONAL

Es un general (`workflows/core/`): uno por n8n, desplegado por `deploy.py --general`. Hace desde dentro de n8n la misma llamada que el ErrorHandler: la API de n8n por `N8N_BASE_URL`, con la credencial «n8n API» del ambiente. Comprueba dos cosas a la vez:
- **que esa credencial autoriza**: una key vencida o revocada da 401;
- **que `N8N_BASE_URL` llega desde dentro de n8n**: es la URL con la que n8n se llama a sí mismo, y de ella dependen las llamadas entre workflows.

La API pública de n8n no prueba credenciales ni devuelve su secreto, así que esto solo se puede comprobar desde un workflow.

**Nodos:**
* **`Webhook_Check`** (`POST /webhook/datafast-check`): no recibe datos.
* **`HTTP_CheckApi`**: hace `GET <N8N_BASE_URL>/api/v1/workflows?limit=1` con la credencial `n8nApi`.
  - Lleva *Full Response* y *Never Error*: un 401 sale como `statusCode`, no como error.
  - Un error de red sale por `onError: continueRegularOutput`.
  - No reintenta.
* **`Code_SummarizeCheck`**: resume lo anterior en `{ check, reached, apiStatus, authorized, error }`. Solo lleva el código HTTP y, si no llegó, el motivo; nunca datos de la API.
* **`Respond_Check`**: responde ese resumen.

**Quién lo llama.** `deploy.py` llama a `<N8N_WEBHOOK_URL>/datafast-check` o, si esa variable no está, a `<N8N_API_URL>/webhook/datafast-check`:
- **Al terminar el despliegue general**, salvo en `--dry-run`. Lo anota en `n8nCheck` del registro.
- **Con `--check-n8n`**, que solo comprueba: además mira la API desde fuera y los generales que ya no se generan. Sale con 1 si algo no funcionará.

| Respuesta | Qué dice `deploy.py` |
| :--- | :--- |
| `apiStatus: 200` | La credencial autoriza y `N8N_BASE_URL` llega desde n8n |
| `apiStatus: 401` o `403` | **Aviso:** la credencial no autoriza. El ErrorHandler trabajará en modo degradado: pon una API key vigente en esa credencial |
| `reached: false` | **Aviso:** `N8N_BASE_URL` no se alcanza desde dentro de n8n, con el motivo |
| Otro código | **Aviso:** revisa que `N8N_BASE_URL` sea la URL interna de ese n8n |
| No responde el webhook | **Aviso:** no se pudo comprobar; repite con `--check-n8n` |

En el despliegue general son avisos y no errores, porque los generales ya están desplegados y corren.

**Exposición.** Quien llame al webhook solo obtiene un código HTTP y, si no llegó, el motivo, sin datos de la API. No escribe en ninguna base.
