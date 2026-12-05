# [dataFAST_operations] Ejecutor Atómico

`Version beta 0.0.7` | `Development` | `MongoDB` | `n8n`

`lastUpdated: 2026-12-04`

---

## 0. PENDIENTES & MEJORAS
*   [ ] **Fase 2 - Inyección desde Git (GitOps):** Migrar los sub-procesos estáticos del Switch hacia nodos autogenerados dinámicamente (`Code` y `MongoDB Aggregation`) a partir del repositorio Git.
*   [ ] **Integración Real de APIs:** Reemplazar los mocks y nodos Wait de simulación por los endpoints y pipelines productivos finales.

---

## 1. CONTROL DE CAMBIOS (CHANGE LOG)

| Versión | Fecha | Autor | Descripción | Tasks |
| :--- | :--- | :--- | :--- | :--- |
| `beta 0.0.7` | 2026-12-04 | Claude Code | **Ejecutores generados** (`build_executor.js`, plan `AJUSTES-PILOTO`; esta plantilla de demostración no cambia): la rama de una operación puede llevar una **cadena** de nodos previos, no solo su borrado previo. Una operación compuesta es `Switch` → `[borrado previo de a]` → `MongoDB_<operación>_a_<pieza>` → `Code_<operación>_a_<pieza>_Comprueba` (si otra pieza la lee: falla, con un mensaje que la nombra, si no devolvió documentos) → … → `MongoDB_<operación>` (la última pieza) → `Code_CalculateDuration`; una columna del lienzo por nodo previo. Verificado en un n8n 1.89.0 desechable. Composición: `deploy/build/compose_operation.js` (`docs/guides/n8n-adaptation.md` §2.4). | `AJUSTES-PILOTO` |
| `beta 0.0.6` | 2026-12-02 | Claude Code | **Ejecutores generados** (`build_executor.js`, plan `CABECERA-GENERADOR`; esta plantilla de demostración no cambia): un nodo `Set_RunDate` (Set 3.4) entre `MongoDB_UpdateToRunning` y `Switch_RouteOperation` da `D`, la fecha de la corrida, desde `operationConfig.operationSpecificDate` (el día en UTC a las 00:00; vacío si no es una fecha, para no romper las operaciones que no la usan). El nodo de cada operación la lee con `$('Set_RunDate').first().json.D`. Si la cabecera de la operación declara un borrado previo, su rama es `Switch` → `MongoDB_<operación>_BorradoPrevio` (MongoDB *Delete*, *Always Output Data*) → `MongoDB_<operación>`. Verificado en un n8n 1.89.0 desechable. | `CABECERA-GENERADOR` |
| `beta 0.0.5` | 2026-12-02 | Claude Code | Nodos `Respond_*` en `respondToWebhook` **1.1** (antes 1.2): n8n 1.89.0 no trae la 1.2 y su editor los pintaba con "?" e "Install this node to use it", aunque en ejecución respondían. Mismo comportamiento (D25 en `docs/knowledge/design-decisions.md`). | `RESPOND-1.1` |
| `beta 0.0.4` | 2026-11-26 | Claude Code | Pasa de `workflows/dataFAST_operations.json` a **`workflows/templates/template_datafast_operations.json`**: es la plantilla del ejecutor, no un workflow general, y el despliegue ya no la sube. Los ejecutores reales los genera `build_executor.js` por proceso. | `INTEGRACION-DFA` |
| `beta 0.0.3 (D22)` | 2026-11-26 | Claude Code | Renombrado `sidis` → `dataFAST` (D22 en `docs/knowledge/design-decisions.md`): nombres de workflows, colecciones `Datafast*` y rutas `datafast-*`. Sin cambios de lógica. | `INTEGRACION-DFA` |
| `beta 0.0.3` | 2026-11-20 | Claude Code | R-OP1: se elimina el nodo `error` (deshabilitado, `jsCode: "adgfg"`); la salida `op3_transformacion_consolidada` del Switch va directa a `Code_CalculateDuration`, con el mismo comportamiento de antes (sella `COMPLETED` sin trabajo: es un mock de demostración). N13: el comentario de `Code_PrepareRunning` ya no dice que el ejecutor graba su `n8nExecutionId`; solo viaja en el item y lo persiste el splitter. N14: la transición `RUNNING → FAILED` de `MongoDB_MarkUnrouted` queda documentada (§5). Sincronización: `Code_PrepareRunning` escribe también `updatedAtDate` y `updatedBy`. Sin cambios en `dataFAST_operations` de la instancia de n8n (no está en el alcance de despliegue: es el demo). | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.2` | 2026-10-13 | Claude Code | Sincronización del doc con el JSON: nodos de demostración (`process`, `process4`, `process5`, `error`), cuatro rutas del Switch, qué escribe realmente `MongoDB_UpdateToRunning`, `errorWorkflow`/`callerPolicy` y sección 8. **Sin cambios en el workflow.** | `REVIEW-EVAL-VALIDATION` |
| `beta 0.0.1` | 2026-07-15 | Antigravity | Reestructuración y estandarización del documento según la guía de documentación y metadatos del proyecto. | `[Initial Documentation Setup]` |

### Workflow Information
*   **Owner:** Sebastian
*   **Environments:**
    *   Development Cloud
    *   Development On-Premise
    *   Production: On-Premise

---

## 2. DESCRIPCIÓN FUNCIONAL

El workflow `dataFAST_operations` actúa como el **Músculo o Trabajador (Worker)** del ecosistema. Su responsabilidad funcional es:
1.  Recibir una única sub-operación desde el Splitter.
2.  Responder inmediatamente con su ID de ejecución de n8n al Splitter (patrón *Pase de Testigo Inmediato*) para no colgar la cola.
3.  Escribir el estado inicial `RUNNING` y el inicio del tiempo de cómputo en `Datafastoperationlogs`.
4.  Derivar la ejecución según el nombre de la operación (`operationName`) utilizando un nodo conmutador.
5.  Ejecutar el pipeline de transformación o consulta correspondiente.
6.  Calcular la duración neta de ejecución y sellar la tarea en la base de datos como `COMPLETED`.

---

## 3. DIAGRAMA DE FLUJO (LÓGICA)

```
[Webhook_ReceiveSingleOp] ◄── Recibe 1 sola operación (Instancia paralela aislada)
         │
         ▼
 ┌────────────────────────────────────────┐
 │ 1. Respond_ReturnExecutionId           │ ◄── [PASE DE TESTIGO] Devuelve $execution.id al
 └────────────────────────────────────────┘     Splitter en milisegundos y libera la red.
         │
         ▼
 ┌────────────────────────────────────────┐
 │ 2. Code_PrepareRunning                 │ ◄── [TRANSACCIÓN ATÓMICA] Setea estado RUNNING
 └────────────────────────────────────────┘     y captura startTimestamp simultáneamente.
         │
         ▼
 ┌────────────────────────────────────────┐
 │ 3. MongoDB_UpdateToRunning             │ ◄── Escribe RUNNING y startTimestamp en BD
 └────────────────────────────────────────┘
         │
         ▼
 ┌────────────────────────────────────────┐
 │ 4. Switch_RouteOperation               │ ◄── Enruta evaluando $('Code_PrepareRunning')
 └────┬───────────┬───────────┬───────────┘
      ▼           ▼           ▼
   [Op: 1]     [Op: 2]     [Op: 3]  [Op: 4]  [Ruta Extra / No Encontrada]
   (el Switch tiene 4 reglas + fallback; ver sección 4)
      │           │           │                     │
      ▼           ▼           ▼                     ▼
 ┌────────────────────────────────────────┐   ┌──────────────────────────────┐
 │ 5. Nodos de Mock / Pipelines Nativos   │   │ 8. Code_UnroutedFailure      │
 └────────────────────────────────────────┘   └──────────────────────────────┘
         │                                          │
         ▼                                          ▼
 ┌────────────────────────────────────────┐   ┌──────────────────────────────┐
 │ 6. Code_CalculateDuration              │   │ 9. MongoDB_MarkUnrouted      │
 └────────────────────────────────────────┘   └──────────────────────────────┘
         │                                    (Sella a FAILED por error)
         ▼
 ┌────────────────────────────────────────┐
 │ 7. MongoDB_UpdateToCompleted           │
 └────────────────────────────────────────┘
```

---

## 4. DETALLE TÉCNICO DE OPERACIONES (NODO POR NODO)

*   **`Webhook_ReceiveSingleOp`**: Webhook de entrada que recibe el objeto `operationConfig` con los parámetros y dependencias.
*   **`Respond_ReturnExecutionId`**: Responde inmediatamente un código HTTP 200 con `{"n8nExecutionId": "{{ $execution.id }}"}` para liberar al Splitter.
*   **`Code_PrepareRunning`**: Prepara el objeto de actualización en memoria. Establece el estado a `RUNNING`, guarda la fecha actual en `startTimestamp` para el posterior cálculo analítico y añade `updatedAt`, `updatedAtDate` y `updatedBy`. Incluye `n8nExecutionId` en el item, pero **no se escribe en el log desde aquí**: lo persiste el splitter (`MongoDB_UpdateChildId`).
*   **`MongoDB_UpdateToRunning`**: Escribe en `Datafastoperationlogs` los campos `status`, `updatedAt`, `updatedAtDate`, `updatedBy` y `startTimestamp` (fechas como BSON date vía `dateFields`). **No persiste `n8nExecutionId`**: `Code_PrepareRunning` lo calcula, pero quien lo guarda en el log es `MongoDB_UpdateChildId` del splitter.
*   **`Switch_RouteOperation`**: Conmutador condicional que evalúa la variable `operationName` para guiar el flujo a la rama operativa adecuada. Si no encuentra la rama, bifurca hacia la salida fallback.
*   **Rutas del Switch** (`Switch_RouteOperation`, 4 reglas por `operationName` + fallback): `op1_descarga_ventas_fisicas` → `process`, `op2_descarga_ventas_online` → `process5`, `op3_transformacion_consolidada` → `Code_CalculateDuration` (sin trabajo: mock que sella `COMPLETED`), `op4_calculo_kpis` → `process4`. `process`, `process4` y `process5` son nodos `Wait` de 15 s que **simulan** trabajo (mocks de demostración). Los ejecutores reales por proceso los genera `deploy/build/build_executor.js` (lo llaman `build_project.js` y `generate_process_json.js`). Llevan además `Set_RunDate` entre `MongoDB_UpdateToRunning` y el Switch (la fecha de la corrida, `D`) y, en la rama de cada operación con borrado previo en su cabecera, `MongoDB_<operación>_BorradoPrevio` delante de su nodo (`docs/guides/n8n-adaptation.md` §1.5).
*   **`Code_CalculateDuration`**: Utiliza el contexto absoluto de n8n para recuperar el `startTimestamp` desde el nodo `Code_PrepareRunning` y calcula los segundos netos transcurridos (`durationSeconds`). Establece el estado de cierre a `COMPLETED`.
*   **`MongoDB_UpdateToCompleted`**: Sella el registro en `Datafastoperationlogs` a `COMPLETED` actualizando la duración y marcas de tiempo.
*   **`Code_UnroutedFailure`**: Nodo de contingencia. Si una operación no coincide con ninguna ruta del Switch, este nodo arma el log de error indicando `"operationName sin ruta en el ejecutor"`.
*   **`MongoDB_MarkUnrouted`**: Escribe el fallo en la base de datos estableciendo el estado a `FAILED`.

---

## 5. REGLAS DE NEGOCIO Y MATRIZ DE ESTADOS

*   **Pase de Testigo:** El ejecutor devuelve su ID antes de cualquier escritura para evitar cuellos de botella por latencia en el Splitter.
*   **Transición Operativa:** El estado pasa de `QUEUED` $\rightarrow$ `RUNNING` al iniciar la operación $\rightarrow$ `COMPLETED` al finalizar exitosamente.
*   **Gestión de Rutas Huérfanas:** Si un proceso posee una operación que no está físicamente cableada en el Switch, se aborta esa tarea marcándola como `FAILED` de forma controlada. Esta es la transición `RUNNING → FAILED` que escribe el propio ejecutor (`MongoDB_MarkUnrouted`): el log ya pasó a `RUNNING` en `MongoDB_UpdateToRunning` y se sella `FAILED` con `errorMessage` «operationName sin ruta en el ejecutor: <nombre>». Es intencional (N14) y complementa a D05, que cubre los `FAILED` que escribe el Sanador.

---

## 6. ESTÁNDARES DE INGENIERÍA APLICADOS

*   **Aislamiento y Concurrencia:** Cada Ejecutor corre de manera independiente. Un fallo en una rama de cómputo solo afecta a esa sub-operación, permitiendo que el resto de ejecuciones en paralelo continúen sin afectación alguna.
*   **Recuperación Absoluta de Contexto:** Se emplea la expresión `$('<Node>').first()` para extraer los parámetros de inicio, garantizando la consistencia de los datos analíticos inclusive si las ramas transforman y alteran la estructura JSON.

---

## 7. MONITOREO Y EXCEPCIONES

*   **Configuración del workflow:** `settings.errorWorkflow = AbgAI4dfkto9XyCU` (el `dataFAST_ErrorHandler`) y `callerPolicy = workflowsFromSameOwner`.
*   **Integración con el Sanador:** Si ocurre un desbordamiento de memoria u otro fallo físico fatal en los nodos de ejecución de este workflow, el disparador de errores `dataFAST_ErrorHandler` intercepta el `failedId` ($execution.id), localiza la operación atascada en `RUNNING` y la sella quirúrgicamente como `FAILED` adjuntando el stacktrace para auditoría.

---

## 8. COMPORTAMIENTOS INTENCIONALES Y DEFECTOS CONOCIDOS

Catálogo completo en [`docs/knowledge/design-decisions.md`](../../docs/knowledge/design-decisions.md). Lo que aplica a este workflow:

**Intencional (no es un error):**
*   **ACK-immediate cumplido:** el webhook (`responseMode: responseNode`) va directo a `Respond_ReturnExecutionId`; nada pesado corre antes (Pase de Testigo).
*   Los `Wait` de 15 s (`process*`) no tienen `unit`: en `typeVersion 1.1` el default es **segundos** (D01). Son mocks de demostración (D14).
*   Los tres `MongoDB_Update*` filtran solo por `_id` (D11, D12): limitación del nodo `update`; la guarda de estado es **endurecimiento**, no un bug observado.
*   `updatedAtDate`, `updatedBy` y otros campos extra no figuran en el schema, que no usa `additionalProperties: false` (D09).
*   Los nombres `process`, `process4`, `process5` son genéricos por ser mocks (D14).

**Defectos abiertos:**
*   Ninguno abierto. R-OP1 (nodo `error` deshabilitado) se resolvió en beta 0.0.3.

**Puntos a vigilar (no confirmados):**
*   `durationSeconds` es `(end - start) / 1000`: si el resultado es exactamente entero, el driver lo serializa como `int` y el schema pide `double`. Probabilidad muy baja; lo cubre el caso B del plan de validación.
*   `Code_PrepareRunning` lee `$input.first().json.body` sin validar; un payload vacío lanza excepción **después** de responder 200 (el Sanador la atrapa).
