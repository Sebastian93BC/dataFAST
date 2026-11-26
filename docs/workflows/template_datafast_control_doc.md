# [template_datafast_control] Panel de control del proyecto

`Version 0.1.1 (beta)` | `Development` | `MongoDB` | `n8n`

---

## 1. CONTROL DE CAMBIOS

| Versión | Fecha | Autor | Descripción | Tasks |
| :--- | :--- | :--- | :--- | :--- |
| `0.1.1` | 2026-11-26 | Claude Code | `Config.baseUrl` pasa al ejemplo `http://localhost:5678/webhook` (antes la URL de la instancia vieja): `deploy/patch.py` lo cambia por `N8N_BASE_URL` + `/webhook` en la copia de cada ambiente, como el resto de URLs internas (R-URL1). | `ENTORNOS-PRUEBAS` |
| `0.1.0 (D22)` | 2026-11-26 | Claude Code | Renombrado `sidis` → `dataFAST` (D22 en `docs/knowledge/design-decisions.md`): nombres de workflows, colecciones `Datafast*` y rutas `datafast-*`. Sin cambios de lógica. | `INTEGRACION-DFA` |
| `0.1.0` | 2026-11-21 | Claude Code | Primera versión de la plantilla: carriles (disparador + definición) sobre una cadena de despacho compartida, con validación, fecha en zona horaria, solapamiento, despacho sin reintento, registro del resultado y aviso por el ErrorHandler. Solo plantilla: no hay un workflow de control creado ni subido a n8n. | `ROBUSTEZ-PENDIENTES` (F1) |

---

## 2. QUÉ ES

El panel de control de un proyecto vive en n8n: es un workflow cuyo lienzo es la pantalla donde se define **cuándo** y **qué** se ejecuta (módulo o proceso), mediante crons y webhooks. Esta plantilla es el esquema base; cada proyecto copia la plantilla en su n8n y añade sus carriles. La guía de uso también está dentro del workflow, en tres notas adhesivas.

```text
[disparador] ──► [Def_<carril>] ──► [Config] ──► cadena compartida ──► módulo / proceso
```

- **Carril** = un disparador (`Schedule Trigger`, `Webhook` o `Manual Trigger`) + su nodo `Def_<carril>` (`Set` en modo JSON).
- **`Config`**: la URL base de los webhooks, la zona horaria, el solapamiento por defecto y las horas tras las que una corrida `RUNNING` se considera colgada. Ningún otro nodo lleva URLs fijas.
- **Cadena compartida**: igual para todos los carriles; se cambia una sola vez.

## 3. CADENA COMPARTIDA

| Nodo | Qué hace |
| :--- | :--- |
| `Code_BuildDispatch` | Valida la definición (nombres como identificadores simples, `targetType`, `dateMode`, offsets, `overlap`, `customParameters`, `Config`), resuelve la fecha en la zona de `Config` y arma las consultas a Mongo. Nunca lanza una excepción: marca la definición como inválida. |
| `MongoDB_ReadBlueprint` | Comprueba que el módulo o proceso existe en `Datafastprocess` y trae el `webhookUrl` del proceso. |
| `MongoDB_CheckRunning` | Última métrica `RUNNING` del destino (`Datafastprocessmetrics`), para el solapamiento. |
| `Code_ResolveRoute` | Decide `DISPATCH`, `SKIP` o `REJECT` y arma URL y cuerpo (ver ruteo). |
| `If_ShouldDispatch` → `HTTP_Dispatch` | `POST` **sin reintento** (R-NET1: repetirlo crearía otra corrida) y con `continueRegularOutput`. |
| `Code_RecordResult` | Resultado uniforme del disparo y decisión de avisar. |
| `If_NeedsAlert` → `Code_BuildAlertPayload` → `ExecuteWorkflow_TriggerAlert` | Aviso por la entrada fail-fast del ErrorHandler (`source: "control"`, rol `CONTROL`: solo notifica, no sella nada). |
| `If_IsWebhookLane` → `Respond_Result` | Solo en carriles webhook: responde al llamador. |

### Ruteo

| Destino y fecha | Se llama a | Cuerpo clave |
| :--- | :--- | :--- |
| `MODULE`, una fecha | `<baseUrl>/module-orchestrator` | `moduleName`, `operationDate`, `mode: FULL` |
| `PROCESS`, una fecha | el `webhookUrl` del blueprint, o `<baseUrl>/datafast-entry` si no lo tiene | `processName`, `operationDate`, `operationSpecificDate` |
| `RANGE` (módulo o proceso) | `<baseUrl>/sequential-dates-controller` | `targetType`, nombre, `startDate`, `endDate`, `mode: FULL` |

Todas las llamadas llevan `triggeredBy: "control:<carril>"` y `customParameters`.

## 4. ESQUEMA DE LA DEFINICIÓN (`Def_<carril>`)

```json
{
  "lane": "MKT_cada_6h",
  "channel": "CRON",
  "targetType": "MODULE",
  "moduleName": "MKT",
  "dateMode": "TODAY",
  "overlap": "SKIP",
  "customParameters": {}
}
```

| Campo | Obligatorio | Valores | Efecto |
| :--- | :--- | :--- | :--- |
| `lane` | sí | identificador simple | Nombre del carril; debe coincidir con el nodo (`Def_` + `lane`). |
| `channel` | sí | `CRON`, `WEBHOOK`, `MANUAL` | `WEBHOOK` hace que el workflow responda al llamador. Es también el que decide si un error de definición avisa (un cron sí; un webhook o una prueba manual ya ven el error). |
| `targetType` | sí | `PROCESS`, `MODULE` | Qué se lanza. |
| `moduleName` / `processName` | según `targetType` | existe en `Datafastprocess` | Destino. Si no existe: `NOT_FOUND` y aviso. |
| `dateMode` | no (`TODAY`) | `TODAY`, `YESTERDAY`, `FIXED`, `RANGE` | Fecha de operación, resuelta en la zona de `Config`. `FIXED` requiere `fixedDate` (`YYYY-MM-DD`). `RANGE` requiere `startOffsetDays` y `endOffsetDays` (enteros respecto a hoy, el inicio no mayor que el fin) y pasa por el controlador de fechas. |
| `overlap` | no (`Config.defaultOverlap`) | `SKIP`, `ALLOW` | `SKIP`: no lanza si el destino tiene una corrida `RUNNING` que empezó hace menos de `Config.maxRunningHours`. |
| `customParameters` | no | objeto JSON (< 20000 caracteres) | Se entrega al destino. |

## 5. USO

### Crear el panel de un proyecto
1. Importar `workflows/templates/template_datafast_control.json` en el n8n del proyecto y renombrarlo (por ejemplo `<Proyecto>_control`).
2. Reasignar la credencial `MongoDB` de `MongoDB_ReadBlueprint` y `MongoDB_CheckRunning`.
3. Ajustar `Config`: `baseUrl` (URL base de los webhooks del proyecto, sin barra final), `timezone`, `defaultOverlap`, `maxRunningHours`.
4. Poner la **misma zona horaria** en *Settings → Timezone* del workflow: los crons se disparan en ella; `Config.timezone` resuelve «hoy» y «ayer».
5. Comprobar `settings.errorWorkflow` (ErrorHandler) y el `workflowId` de `ExecuteWorkflow_TriggerAlert`: ambos apuntan al `dataFAST_ErrorHandler` de la instancia.
6. Sustituir o borrar los carriles de ejemplo (sus destinos `EJEMPLO_...` no existen).

### Añadir una ejecución
1. Copiar un disparador de ejemplo y su `Def_...` (Ctrl+C, Ctrl+V en el lienzo).
2. Renombrarlos con el nombre del carril, sin espacios (`Cron_<carril>` y `Def_<carril>`) y poner ese nombre en `"lane"`.
3. Ajustar el disparador: hora o intervalo del cron, o el `path` del webhook (`control-<carril>`).
4. Editar el JSON del `Def_` según el esquema.
5. Conectar el `Def_` a `Config`, guardar y activar el workflow. Antes, probar el carril con el disparador manual.

Un disparador se conecta a un solo `Def_`.

### Carril webhook
`POST <base>/webhook/control-<carril>` con cuerpo vacío o `{ "date": "2026-11-20" }`. La fecha enviada sustituye a `dateMode` y no se admite en carriles `RANGE`; el resto lo fija el carril. Mantener en el `Def_` la línea `"requestDate": {{ JSON.stringify($json.body?.date ?? null) }}`.

Respuesta: el resultado del disparo con el código HTTP:

| Estado | HTTP | Significado |
| :--- | :--- | :--- |
| `DISPATCHED` | 200 | Lanzado; `httpResponse` trae la respuesta del destino (id de corrida). |
| `SKIPPED_OVERLAP` | 200 | No se lanzó: el destino sigue en curso (`runningProcessCustomId`). |
| `INVALID` | 400 | Definición o fecha inválida. |
| `NOT_FOUND` | 404 | El módulo o proceso no existe en `Datafastprocess`. |
| `DISPATCH_FAILED` | 502 | El destino no respondió o devolvió error. |

Avisan al ErrorHandler: `DISPATCH_FAILED`, `NOT_FOUND` e `INVALID` en carriles cron.

### Dónde mirar
Cada disparo es una ejecución del workflow de control; la salida de `Code_RecordResult` trae el estado, el destino, la fecha y la respuesta. Las corridas lanzadas llevan `triggeredBy: "control:<carril>"` en logs y métricas.

## 6. NOTAS Y LÍMITES

- El control **no cancela** corridas ni espera a que terminen: lanza y registra el despacho. El seguimiento lo hacen los workflows lanzados y el ErrorHandler.
- Un `RUNNING` colgado deja de bloquear pasadas `maxRunningHours` horas (`staleRunning: true` en el resultado).
- El solapamiento lee Mongo y no es atómico: dos disparos en el mismo segundo podrían lanzar ambos. Para el uso previsto (crons y llamadas externas espaciadas) es suficiente.
- Los carriles de webhook no llevan autenticación (como el resto de webhooks, D06). Si el proyecto la necesita, activar *Header Auth* en el nodo `Webhook`.
- La URL de los webhooks de n8n que despacha es `Config.baseUrl`; el `webhookUrl` del blueprint de un proceso se usa tal cual.
- Pruebas locales: `tests/offline/test_f1_control_template.js`.
