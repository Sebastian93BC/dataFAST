# [dataFAST_splitter] Distribuidor y Amortiguador de Carga

`Version beta 0.0.10` | `Development` | `MongoDB` | `n8n`

`lastUpdated: 2026-11-26`

---

## 0. PENDIENTES & MEJORAS
*   [ ] **Fase 3 - Acelerador Dinámico:** Reemplazar la pausa fija del nodo `Wait` (throttle) por un cálculo dinámico de latencia/carga de CPU.
*   [x] **Fase 2 - Enrutamiento Dinámico:** `HTTP_CallExecutor` ya calcula la URL del ejecutor a partir del nombre del proceso (`<URL interna>/webhook/<processName>`; la URL interna va escrita literal y el despliegue la reemplaza con la del ambiente, ver beta 0.0.9). Falta, en su caso, tener en cuenta la versión del proceso.

---

## 1. CONTROL DE CAMBIOS (CHANGE LOG)

| Versión | Fecha | Autor | Descripción | Tasks |
| :--- | :--- | :--- | :--- | :--- |
| `beta 0.0.11` | 2026-12-02 | Claude Code | Nodos `Respond_*` en `respondToWebhook` **1.1** (antes 1.2): n8n 1.89.0 no trae la 1.2 y su editor los pintaba con "?" e "Install this node to use it", aunque en ejecución respondían. Mismo comportamiento (D25 en `docs/knowledge/design-decisions.md`). | `RESPOND-1.1` |
| `beta 0.0.10` | 2026-11-26 | Claude Code | Notas adhesivas sin enlaces a la instancia vieja (`app.sidis.ai` con IDs de workflow): nombran el workflow como texto. Regla: ningún valor del ambiente en los JSON. Lienzo reordenado con `deploy/build/layout_workflows.js` (columnas por distancia al disparador, ramas debajo, sin solapes; solo cambian posiciones). | `ENTORNOS-PRUEBAS` |
| `beta 0.0.9 (D22)` | 2026-11-26 | Claude Code | Renombrado `sidis` → `dataFAST` (D22 en `docs/knowledge/design-decisions.md`): nombres de workflows, colecciones `Datafast*` y rutas `datafast-*`. Sin cambios de lógica. | `INTEGRACION-DFA` |
| `beta 0.0.9` | 2026-11-25 | Claude Code | R-URL1 (plan `INTEGRACION-DFA`, D0): `HTTP_CallExecutor` lleva la URL **interna** de ejemplo escrita literal (`http://localhost:5678`) en lugar de derivarla de `$execution.resumeUrl`, que da la URL pública y no siempre es alcanzable desde el propio n8n (caso SUICHE7B, k8s). El despliegue (`deploy/deploy.py`) la reemplaza en la copia con el `N8N_BASE_URL` del ambiente; el JSON versionado no cambia por ambiente. Mismo arreglo que la copia de SUICHE7B, que queda reconciliada. No cambia el número de nodos. Pendiente de subir a n8n. | `INTEGRACION-DFA` |
| `beta 0.0.8` | 2026-11-22 | Claude Code | G5 (URL base de la instancia): `HTTP_CallExecutor` calcula `<base>/webhook/<processName>`. La URL base se obtiene de la propia instancia con `$execution.resumeUrl.split("/webhook-waiting/")[0]` (n8n la construye con su `WEBHOOK_URL`; verificado en `app.sidis.ai`: `https://app.sidis.ai/sidis/workflow/webhook-waiting/<id>`), así que ya no va escrita a mano. Es portabilidad, no cambia el número de nodos. |
| `beta 0.0.7` | 2026-11-21 | Claude Code | G3 (limpieza): se elimina `NoOp_EndLoop` (la salida `done` del bucle queda sin conectar). 18 a 17 nodos. Pendiente de subir a n8n. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.6` | 2026-11-21 | Claude Code | R-NET1 (B1, pasos 3 y 4 de la tabla de reintentos). **Reclamo guardado:** `MongoDB_UpdateToQueued` pasa de `update` por `_id` a `aggregate` por operación con `$match` de la clave única y `status: PENDING`, así un lote reenviado (corte de red con respuesta perdida) no re-marca ni re-despacha lo que ya está `QUEUED`, `RUNNING` o terminado. Nuevos `MongoDB_FetchClaimed` (lee los logs que este splitter reclamó, `executeOnce`) y `Code_KeepClaimed` (descarta el item vacío): el bucle despacha solo lo reclamado. `Respond_ReleaseOrchestrator` informa `received` y `claimed`. **Fallo por operación:** `HTTP_CallExecutor` con `onError: continueErrorOutput` hacia `Code_PrepareDispatchFailure` y `MongoDB_MarkDispatchFailed`, que sella FAILED solo esa operación (si sigue `QUEUED`) y devuelve el control al bucle; antes un fallo abortaba el lote y el ErrorHandler sellaba todo lo que quedó `QUEUED`. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.5` | 2026-11-20 | Claude Code | A10 (N6): `Limit_SingleResponse` declara `maxItems: 1` (antes iba sin parámetros, con el default de n8n). N8, sincronización del doc: `HTTP_CallExecutor` ya calcula la URL por `processName` (`.../webhook/<processName>`); el diagrama incluye `Respond_Rejected`; se corrige el punto a vigilar del lote vacío, que desde la beta 0.0.3 responde 400. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.4` | 2026-11-20 | Claude Code | R-TRZ1 (A7): los logs que escribe el workflow llevan `updatedAtDate` y `updatedBy` (y `createdAtDate` en los inserts), con las fechas como BSON date. `Code_FormatForQueued` y `Set_PrepareExecutionId` aportan los campos; `MongoDB_UpdateToQueued` y `MongoDB_UpdateChildId` los escriben. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.3` | 2026-11-20 | Claude Code | R-SPL1: `Code_FormatForQueued` valida la entrada (`operationsToExecute` array con al menos una operación, cada una con `_id`) antes de marcar nada y tiene salida de error (`continueErrorOutput`) hacia el nuevo `Respond_Rejected`, que responde 400 `{status: "rejected", reason}`. Antes un payload `{}` o un lote vacío terminaba en 200 vacío y rompía el nodo HTTP del orquestador. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.2` | 2026-10-13 | Claude Code | Sincronización del doc con el JSON: nombre real del nodo `Wait`, nodos faltantes (`NoOp_EndLoop`, `Merge_LoopEntry`), escritura de `updatedAt` como BSON date, nombre correcto del ErrorHandler y sección 8. **Sin cambios en el workflow.** | `REVIEW-EVAL-VALIDATION` |
| `beta 0.0.1` | 2026-07-15 | Antigravity | Reestructuración y estandarización del documento según la guía de documentación y metadatos del proyecto. | `[Initial Documentation Setup]` |

### Workflow Information
*   **Owner:** Sebastian
*   **Environments:**
    *   Development Cloud
    *   Development On-Premise
    *   Production: On-Premise

---

## 2. DESCRIPCIÓN FUNCIONAL

El workflow `dataFAST_splitter` actúa como el **Distribuidor o Amortiguador de Carga** del ecosistema. Su responsabilidad funcional es:
1.  Recibir los lotes de operaciones (batches) enviadas por el Orquestador.
2.  Apropiarse de las operaciones en la base de datos cambiando su estado a `QUEUED`.
3.  Liberar la conexión HTTP de inmediato (patrón *Wait and Pass-Through*) para evitar bloqueos por timeout en el Orquestador.
4.  Despachar de forma dosificada y secuencial ("gota a gota") el lote de operaciones hacia sus correspondientes flujos Ejecutores (`dataFAST_operations`).
5.  Actualizar la base de datos con los IDs de ejecución individuales devueltos por los ejecutores hijos para mantener la trazabilidad.

---

## 3. DIAGRAMA DE FLUJO (LÓGICA)

```
[ Webhook: ReceiveBatch ] ◄── Recibe el lote de operaciones (POST)  
         │  
         ▼  
[ Code: FormatForQueued ] ◄── Inyecta estado "QUEUED" y el ID del Splitter  
         │  
         ▼  
[ MongoDB: UpdateToQueued ] ◄── Reclama (PENDING → QUEUED), un ítem por vez y solo si sigue PENDING  
         │  
         ▼  
[ MongoDB: FetchClaimed ] ◄── Lee lo que este Splitter reclamó (una sola vez por lote)  
         │  (si el payload es inválido: Code_FormatForQueued ──► Respond_Rejected, HTTP 400)  
         │  
         ├──────────────────────────────────────────┐  
         ▼ (Rama 1: Liberación)                     ▼ (Rama 2: Bucle)  
[ Limit_SingleResponse ]                    [ Merge_LoopEntry ]  
         │                                          │  
         ▼                                          ▼  
[ Respond_ReleaseOrchestrator ] ──(Unifica)──► [ Loop_SplitInBatches ]                    
(Envía HTTP 200 OK al Orquestador)                  │        ▲                                  
                                                    ▼        │  
                                                [ Wait ]     │  
                                                    │        │  
                                                    ▼        │  
                                            [ HTTP_CallExecutor ] ◄── Dispara el workflow "Operations"  
                                                    │        │  
                                                    ▼        │  
                                            [ Set_PrepareExecutionId ]  
                                                    │        │  
                                                    ▼        │  
                                            [ MongoDB_UpdateChildId ] ◄── Guarda el ID del hijo en BD  
                                                    └────────┘
```

---

## 4. DETALLE TÉCNICO DE OPERACIONES (NODO POR NODO)

*   **`Webhook_ReceiveBatch`**: Endpoint que escucha las llamadas del Orquestador. Recibe un JSON con el identificador del proceso y la lista de operaciones libres de dependencias.
*   **`Respond_Rejected`** (beta 0.0.3, R-SPL1): Responde 400 con `{status: "rejected", reason}` cuando `Code_FormatForQueued` rechaza el payload (sin `operationsToExecute`, array vacío u operación sin `_id`). No se marca ningún log.
*   **`Code_FormatForQueued`**: Valida la entrada (R-SPL1) y modifica en memoria los ítems del lote. Asocia el estado de destino `QUEUED` e inyecta el `$execution.id` actual como `n8nParentExecutionId` en cada registro.
*   **`MongoDB_UpdateToQueued`** (reescrito en beta 0.0.6): `aggregate` por operación del lote. `$match` por la clave única (`processCustomId` + `operationName` + `parallelizationValue`) **y `status: PENDING`**, `$set` de `status: QUEUED`, `n8nParentExecutionId`, `updatedAt` (BSON date vía `$$NOW`), `updatedAtDate`, `updatedBy` y `operationConfig` (con `$literal`), y `$merge` con `whenNotMatched: discard`. Una operación que ya no está `PENDING` no se toca. Con `alwaysOutputData`, siempre sale un ítem y el flujo responde.
*   **`MongoDB_FetchClaimed`** (beta 0.0.6): `find` de `Datafastoperationlogs` con `n8nParentExecutionId` = `$execution.id` y `status: QUEUED`, es decir, solo lo que este Splitter reclamó. `executeOnce` (una consulta por lote, no una por ítem) y `alwaysOutputData`.
*   **`Code_KeepClaimed`** (beta 0.0.6): descarta el ítem vacío de `alwaysOutputData`. Si el lote se reenvió y no hay nada reclamado, el bucle no despacha nada.
*   **`Code_PrepareDispatchFailure`** y **`MongoDB_MarkDispatchFailed`** (beta 0.0.6): salida de error de `HTTP_CallExecutor`. Arman y escriben el sellado FAILED de esa operación (solo si sigue `QUEUED`; si el ejecutor ya pasó a `RUNNING` no se toca), con `errorMessage` «Fallo al despachar el ejecutor (HTTP_CallExecutor) …», `n8nNodeNameOnError` y una entrada en `errorHistory`; `alwaysOutputData` para que el bucle continúe. El reintento lo hace el usuario con `RETRY_FULL`.
*   **`Limit_SingleResponse`** (`maxItems: 1`): Aplana e interrumpe la iteración en la Rama de respuesta para que se genere un único acuse de recibo HTTP.
*   **`Respond_ReleaseOrchestrator`**: Retorna inmediatamente un HTTP 200 OK con el mensaje `{"status": "success", "message": "Batch received and QUEUED"}` al Orquestador, liberando su conexión.
*   **`Merge_LoopEntry`**: Merge en modo `chooseBranch` (`useDataOfInput: 2`): deja pasar los datos originales del lote hacia el bucle una vez que `Respond_ReleaseOrchestrator` terminó, así el procesamiento continúa en segundo plano.
*   **`Loop_SplitInBatches`**: Itera sobre la lista de operaciones procesando de a **1 elemento por vez**.
*   **`Wait`** (Throttle Delay): Retardo entre despachos. Está exportado sin parámetros: en `typeVersion 1.1` el default es **5 segundos** (ver D01 en `docs/knowledge/design-decisions.md`). Para cambiarlo hay que editar el nodo en n8n; no se lee de ninguna configuración.
*   **`HTTP_CallExecutor`**: Dispara mediante POST síncrono al Ejecutor del proceso (URL `.../webhook/<processName>`; los ejecutores reales se llaman como el proceso, `dataFAST_operations` es el demo), pasándole el payload de la operación y esperando de retorno su execution ID.
*   **`Set_PrepareExecutionId`**: Mapea y prepara el ID del hijo devuelto en la respuesta HTTP para actualizar el registro del log.
*   **`MongoDB_UpdateChildId`**: Actualiza el log de la operación específica en `Datafastoperationlogs` agregando el campo `n8nExecutionId` del hijo ejecutor. Es el único nodo que persiste ese ID (el ejecutor calcula el suyo, pero no lo escribe).
*   **`Loop_SplitInBatches`** (salida `done`): queda sin conectar a propósito; marca el fin del lote (el `NoOp_EndLoop` se quitó en G3).
*   Una `Sticky Note` anota el patrón *Wait and Pass-Through*.

---

## 5. REGLAS DE NEGOCIO Y MATRIZ DE ESTADOS

*   **Bloqueo y Apropiación:** Para evitar colisiones lógicas en el orquestador, el Splitter cambia de inmediato el estado de `PENDING` a `QUEUED` en base de datos.
*   **Trazabilidad Unidireccional:** Todo registro despachado por el Splitter adquiere el identificador de su padre (`n8nParentExecutionId`) y posteriormente se le asocia el de su ejecutor físico (`n8nExecutionId`).

---

## 6. ESTÁNDARES DE INGENIERÍA APLICADOS

*   **Bifurcación de Hilo de Conexión (Pass-Through):** Implementación de ramas paralelas asíncronas para el acuse de recibo temprano. Esto elimina las posibilidades de caídas por límites de tiempo (timeout) en llamadas REST internas.
*   **Protección de Infraestructura (Load Shield):** Dosificación forzada de llamadas asíncronas de un ítem a la vez para evitar la saturación en n8n.

---

## 7. MONITOREO Y EXCEPCIONES

*   **Gestión de Procesos Zombies:** Este workflow está vinculado a `dataFAST_ErrorHandler` (`errorWorkflow: AbgAI4dfkto9XyCU`). Si el Splitter falla o colapsa por memoria a mitad del procesamiento del lote, el Gestor de Errores detecta el `n8nParentExecutionId`, busca todas las sub-operaciones que hayan quedado atrapadas en estado `QUEUED` bajo ese ID y las cancela pasándolas a `FAILED` de forma masiva, liberando al orquestador en su siguiente ciclo.

---

## 8. COMPORTAMIENTOS INTENCIONALES Y DEFECTOS CONOCIDOS

Catálogo completo en [`docs/knowledge/design-decisions.md`](../../docs/knowledge/design-decisions.md). Lo que aplica a este workflow:

**Intencional (no es un error):**
*   **El ACK espera el update a `QUEUED`** (D02): primero apropiarse del lote y después liberar al orquestador, para que el siguiente ciclo de polling no relance las mismas operaciones. No es un ACK instantáneo.
*   `Wait` sin parámetros espera 5 s en `typeVersion 1.1` (D01).
*   `MongoDB_UpdateChildId` actualiza por `_id` sin filtrar el estado previo: limitación del nodo `update` de n8n (D11). `MongoDB_UpdateToQueued` ya no tiene esa limitación desde la beta 0.0.6 (reclama solo lo que sigue `PENDING`).
*   **`HTTP_CallExecutor` no reintenta, a propósito** (R-NET1): un segundo envío ejecutaría otra vez el trabajo. Un fallo sella solo esa operación. Si la respuesta se perdió pero el ejecutor sí arrancó, sus propias escrituras (`RUNNING` → `COMPLETED`) pisan el `FAILED`; en el intervalo, el orquestador del proceso podría ver `FAILED` sin nada en curso (ventana parecida a N15).
*   El webhook no tiene autenticación (D06) y la URL del ejecutor usa un host fijo (D16).

**Puntos a vigilar (no confirmados como fallo):**
*   Un lote vacío o sin `operationsToExecute` responde 400 (R-SPL1, desde la beta 0.0.3); antes dejaba el webhook sin respuesta. El orquestador no envía lotes vacíos. Cubierto por S08.
*   `HTTP_CallExecutor` no tiene `onError` ni `retryOnFail`: un fallo de red aborta el lote y el Sanador sella lo que quedó en `QUEUED` como `FAILED` (D05).
