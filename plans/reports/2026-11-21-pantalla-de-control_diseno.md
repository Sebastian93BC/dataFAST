# Workflow de control de dataFAST: diseño

Plan: `ROBUSTEZ-PENDIENTES`, Fase F. Fecha: 2026-11-21. Estado: **F0 y F1 implementadas en el repo** (plantilla `workflows/templates/template_datafast_control.json`, doc `workflows/docs/template_datafast_control_doc.md`, pruebas `tests/validacion_repo/test_f1_control_template.js`). No se creó ningún workflow de control de proyecto ni se subió nada a n8n.

**Decisión del usuario (2026-11-21):** el panel es específico de cada proyecto; el entregable es **la plantilla con su documentación de uso**, no un workflow por proyecto (F3 descartada). Los valores por defecto de las decisiones abiertas quedaron en `Config` y se cambian con un nodo: solapamiento `SKIP`, zona `America/Bogota` (a confirmar por proyecto; el ejemplo decía 22 h en el nodo y «7 am» en la nota), sin autenticación en los webhooks (opcional), rangos por el controlador de fechas.

Origen: nota del usuario («pantalla de control de ejecución donde se definen todo lo que se va a procesar, si se procesa un módulo o un proceso…, define los cron o webhooks de entrada y envía los parámetros») y el ejemplo [`archivos_temporales/Sidis_dataFast_control.json`](../../archivos_temporales/Sidis_dataFast_control.json).

**Aclaración del usuario (2026-11-21):** el panel **vive en n8n**. Es un workflow cuyo lienzo es la pantalla: ahí se ven y se editan los disparadores (cron y webhooks) y qué módulo o proceso ejecuta cada uno. No depende de la interfaz de Lovable ni de definiciones guardadas en Mongo.

## 1. El ejemplo y lo que le falta

`Sidis_dataFast_control` tiene dos programaciones hechas a mano: un `Schedule Trigger` diario que llama a `datafast-entry` con un proceso, y otro cada 6 h que llama a `module-orchestrator` con el módulo `MKT`. Funciona, pero:

| # | Limitación | Consecuencia |
| :--- | :--- | :--- |
| 1 | Una URL fija (interna del clúster de un cliente) en cada `HTTP Request`. | Cambiar de entorno exige editar cada nodo; es el caso de N11. |
| 2 | El proceso se despacha siempre a `datafast-entry`. | No sirve para procesos `little`, `batch` o `collection_management`, cuyo webhook es otro (ya resuelto con el `webhookUrl` del blueprint en D2). |
| 3 | Sin fecha de operación: el destino usa «hoy». | No se puede programar «ayer» ni un rango de fechas (el controlador de fechas ya existe y está probado). |
| 4 | Sin comprobación de solapamiento. | Si una corrida tarda más que el intervalo, se lanza otra encima. |
| 5 | Sin `triggeredBy` ni validación. | No se sabe en los logs qué programación lanzó cada corrida. |
| 6 | Un fallo al despachar pasa desapercibido. | Si el destino no responde, nadie se entera. |
| 7 | Sin disparo por webhook. | Un sistema externo no puede lanzar un módulo o proceso por nombre. |

## 2. Diseño: carriles y una cadena de despacho compartida

Un workflow `dataFAST_control` formado por **carriles** independientes que desembocan en **una sola cadena** de despacho.

### 2.1 Un carril = un disparador + su definición

```text
[Cron_MKT_cada_6h] ──► [Def_MKT_cada_6h] ─┐
[Webhook_MKT_ahora] ─► [Def_MKT_ahora]  ──┼──► [Code_BuildDispatch] ──► ...  (cadena compartida)
[Cron_Perfil_diario] ► [Def_Perfil_diario]┘
```

- **Disparador:** un `Schedule Trigger` (cron, con su zona horaria en los ajustes del workflow), un `Webhook` (`/webhook/control-<carril>`) o un `Manual Trigger` para pruebas.
- **`Def_<carril>`:** un nodo `Set` con la definición, declarativa y legible en el propio lienzo:

```json
{
  "lane": "MKT_cada_6h",
  "targetType": "MODULE",            // PROCESS | MODULE
  "moduleName": "MKT",               // o "processName"
  "dateMode": "TODAY",               // TODAY | YESTERDAY | FIXED | RANGE
  "fixedDate": null,
  "startOffsetDays": 0, "endOffsetDays": 0,   // RANGE: usa el controlador de fechas
  "mode": "FULL",
  "overlap": "SKIP",                 // SKIP | ALLOW
  "customParameters": {}
}
```

**Añadir una programación = copiar un disparador y su `Def_` y conectarlo a `Code_BuildDispatch`.** Esa edición en el lienzo es «la pantalla».

### 2.2 La cadena compartida

1. **`Code_BuildDispatch`**: valida la definición (identificadores simples, `targetType`, modo de fecha), **resuelve la fecha** en la zona horaria del workflow y arma destino y cuerpo con `triggeredBy: control:<carril>`.
   - `PROCESS` con fecha única → webhook del blueprint (`MongoDB_ReadBlueprint`, como en D2) o la entrada de `dataFAST` si no tiene `webhookUrl`.
   - `MODULE` con fecha única → `module-orchestrator`.
   - `RANGE` (proceso o módulo) → `sequential-dates-controller` con `startDate` y `endDate` calculados.
2. **Solapamiento** (`overlap: SKIP`): lee en Mongo si el destino sigue en curso (métrica `RUNNING` del proceso; para un módulo, procesos del módulo con métrica `RUNNING`). Si es así, no despacha y deja el motivo en el resultado.
3. **`HTTP_Dispatch`**: `POST` **sin reintento** (una llamada repetida crearía otra corrida; ver R-NET1) y con `continueRegularOutput`.
4. **`Code_RecordResult`**: resultado uniforme (`lane`, despachado o saltado, código HTTP, id de la corrida que devuelve el destino, error). Si el despacho falló, avisa por la entrada fail-fast del ErrorHandler (`ExecuteWorkflow` ya probada en S10b y S27), con el carril y el destino en el aviso.
5. **Webhook:** los carriles de webhook responden al llamador con ese resultado (`Respond_Result`), incluido el id de la corrida.

### 2.3 Configuración única

Un nodo `Config` al principio con la **URL base** de los webhooks y los parámetros comunes. Ningún nodo lleva una URL fija propia.

### 2.4 Webhooks de entrada

`POST /webhook/control-<carril>` con un cuerpo opcional `{ "date": "2026-11-20" }`, validado (formato `YYYY-MM-DD`) y que **solo puede sustituir la fecha**; el destino y el resto de parámetros los fija el carril. Un sistema externo necesita saber únicamente el nombre del carril.

## 3. Qué reutiliza y dónde puede ayudar la API de n8n

- **Reutiliza sin cambios:** `datafast-entry`, el `webhookUrl` del blueprint (D2), `module-orchestrator`, `sequential-dates-controller` y el aviso fail-fast del ErrorHandler.
- **Cron:** los `Schedule Trigger` nativos de n8n. No hace falta un evaluador de cron propio ni una colección nueva.
- **Historial:** el de las ejecuciones del propio workflow de control (cada disparo queda registrado con su entrada y salida) y el `triggeredBy` en los logs de cada corrida.
- **API interna de n8n (candidata, para la Fase G):** antes de despachar, comprobar con `GET /workflows/{id}` que el workflow destino está activo, para detectar un «not registered» antes de lanzar. Y como ya hace el ErrorHandler, leer ejecuciones para diagnosticar un despacho fallido.

## 4. Fuera de alcance por ahora

- La interfaz de Lovable (sus desajustes con los webhooks quedan anotados en este informe, abajo, para cuando se retome).
- Definiciones guardadas en Mongo y un despachador por sondeo (diseño descartado por ahora; se podría añadir más adelante si una pantalla externa tiene que editar programaciones).
- Cancelación de corridas (no existe en los workflows; requiere un estado `CANCELLED` y una lectura en el sondeo del orquestador).

## 5. Plan de trabajo por etapas

| Etapa | Qué | Pruebas |
| :--- | :--- | :--- |
| F0 | **Arreglo de contrato:** `dataFAST` y el orquestador de módulos aceptan también `operationSpecificDate` (hoy solo leen `operationDate` y, si falta, usan «hoy»). | Prueba local y escenario que lanza con cada nombre de campo. |
| F1 | Plantilla `workflows/templates/template_datafast_control.json` (o `dataFAST_control.json`) con la cadena compartida, dos carriles de ejemplo (cron y webhook) y un carril manual, más su doc. | Pruebas locales del `jsCode` real: validación, resolución de fechas (TODAY, YESTERDAY, FIXED, RANGE y zona horaria), elección del destino y cuerpo. |
| F2 | Subida a n8n y escenarios: webhook que lanza un proceso, un módulo y un rango; solapamiento (el segundo disparo se salta); destino caído (aviso); fecha inválida (400); un carril cron de prueba cada minuto. | Regresión de S01, S14, S18, S26 por el carril. |
| F3 | Instanciar el ejemplo del usuario con la plantilla, cuando se retome marketing. | Comparación con el ejemplo. |

Cada subida a n8n sigue las reglas del plan: respaldo, confirmación explícita y regresión de los escenarios afectados.

## 6. Decisiones abiertas

1. **¿Un workflow de control por proyecto o uno para todo?** Propuesta: uno por proyecto (cada cliente con sus carriles y su URL base), instanciado desde la plantilla, como el resto de plantillas.
2. **Solapamiento por defecto:** `SKIP` (propuesto) frente a `ALLOW`.
3. **Zona horaria:** la de los ajustes del workflow. Hay que fijar cuál (y confirmar la hora del ejemplo: el nodo dice 22 h y la nota «7 am»).
4. **Autenticación de los carriles de webhook:** hoy ningún webhook la lleva (D06). Propuesta: un `Header Auth` opcional en los carriles de webhook.
5. **Rango de fechas:** ¿los carriles con rango deben pasar por el controlador de fechas (propuesto, ya tiene fail-fast y watchdog)?

## 7. Anexo: desajustes de la interfaz de Lovable (para cuando se retome)

La interfaz `dataFAST` de Lovable (`lovable-interface/module_info.md`) llama a webhooks que no existen en estos workflows:

| La interfaz hace | Nuestros workflows |
| :--- | :--- |
| Lanza con `POST /webhook/webhook-process`. | La entrada es `datafast-entry` (y, por proceso, el `webhookUrl` del blueprint). |
| Envía la fecha como `operationSpecificDate`. | Se leen `operationDate`; con F0 se leerán ambos. |
| Reintenta con `POST /webhook/errorHandler` (`retry`). | El reintento es `datafast-entry` con `mode: RETRY_GROUP` y `operations`. |
| «Cancelar corrida» (`cancel_run`) y estado `CANCELLED`. | No existe. |
