# Fase G: simplificar los workflows con la API interna de n8n

Plan: `ROBUSTEZ-PENDIENTES`, Fase G. Fecha: 2026-11-21. Estado: **propuesta para elegir** (estudio de los JSON del repo; no se ha consultado ni modificado nada en n8n).

Criterio del usuario (2026-11-21): igual que en el ErrorHandler, **reducir nodos o simplificarlos** donde la API de n8n facilite identificar las ejecuciones.

## 1. Qué cambió con la API y qué no

- **Lo que la API sí da:** el estado real de una ejecución concreta (`running`, `success`, `error`, `crashed`, `canceled`; si ya no existe) y sus datos de entrada y salida. Basta con tener su id.
- **Lo que la API no da:** buscar una ejecución por su contenido (por ejemplo «la del `processCustomId` X»). Solo se puede listar por workflow y estado. Por eso el id de la ejecución tiene que viajar y guardarse (el «Pase de Testigo»: el ejecutor lo devuelve en su ACK y el splitter lo guarda en el log con `MongoDB_UpdateChildId`). **Eso se queda.**
- **Mongo sigue siendo la fuente de verdad** del resultado de negocio: una ejecución de `dataFAST` termina en `success` aunque el proceso acabe `FAILED`. La API responde «¿sigue vivo?»; Mongo responde «¿cómo terminó?».

## 2. Dónde aplicarlo

### G1. Los sondeos dejan de adivinar si algo murió (el cambio de más valor)

Hoy cada workflow que espera a otro decide por su cuenta si el destino murió, con heurísticas sobre Mongo:

| Dónde | Heurística actual | Con la API |
| :--- | :--- | :--- |
| `sequential_dates_controller` | Latido (`MongoDB_PollHeartbeat`), huella de progreso, dos regímenes (`IDLE` 15 min, `RUNNING` 6 h), presupuesto por módulo (`MongoDB_CountModuleProcesses`, `Code_SetExpectedCount`), `STALLED`/`TIMEOUT`. Son ~10 k caracteres de código y 4 nodos. | «¿La ejecución que despaché sigue viva?». Muerta ⇒ falla en el siguiente sondeo, no a los 15 min ni a las 6 h. Se conserva solo el techo `maxWaitSeconds`. |
| `dataFAST_ModuleOrchestrator` | R-MOD1: si a los 5 min no hay métrica del proceso, lo da por fallido (`Code_EvaluateStage`). Puede fallar un proceso que solo tarda en arrancar. | Con el id de la ejecución del proceso, se sabe al instante si arrancó, sigue o murió. Se elimina el temporizador de 5 min. |
| `dataFAST` (bucle de 15 s) | No detecta que un ejecutor murió: espera a que el ErrorHandler lo selle. Si n8n se reinicia o se queda sin memoria, nadie lo sella (B2). | Ver G2. |

Hace falta que los ACK devuelvan el id de su ejecución: `Respond_New` y `Respond_Retry` de `dataFAST` hoy devuelven solo `processCustomId`. Añadir `n8nExecutionId: $execution.id` (la plantilla `little` y los ejecutores ya lo devuelven; el módulo devuelve `n8nModuleExecutionId`). Esto además permite que el workflow de control y el controlador de fechas registren **qué ejecución lanzaron**.

Mejora: se detecta una ejecución muerta en segundos o minutos, en lugar de entre 15 min y 6 h, y desaparece código que es difícil de razonar. Límite: si el orquestador está vivo pero un ejecutor está colgado, la API sigue diciendo «running»; ese caso se cubre con un tope de tiempo (ver G4).

### G2. Un solo lugar que detecta ejecuciones muertas (en el ErrorHandler, no un workflow nuevo)

El ErrorHandler solo actúa cuando n8n lo dispara. Añadirle una segunda entrada con cron (cada 10 min, aprox.) que:

1. lee de Mongo los logs `QUEUED`/`RUNNING` sin actividad reciente (ya existe el índice `ix_n8nProcessExecutionId_status`),
2. consulta `GET /executions/{id}` de cada uno,
3. si la ejecución terminó en error, quedó `crashed` o ya no existe, la pasa por **la misma cadena de sellado y aviso** que ya tiene (`Code_BuildSeal`, `MongoDB_Unified_Update`, aviso).

Coste real tras construirlo: 7 nodos nuevos en el ErrorHandler (cron, lectura de logs, detección, confirmación por ejecución, armado del sellado y dos `aggregate`). Hallazgos de la API (1.89): `GET /executions` no devuelve `status` en el listado (solo `finished`), el filtro `?status=` admite solo `error`, `success` y `waiting` (no `running`: la primera versión de G2 abortó por eso) y una ejecución inexistente da 404. Por eso se confirma cada candidata con `GET /executions/{id}`. Con esto G1 funciona porque los sondeos pueden fiarse de que **un proceso muerto acaba `FAILED` en Mongo** sin detectarlo cada uno.

### G3. Limpieza de nodos que no aportan (sin API, pero va en el mismo espíritu)

| Qué | Nodos | Dónde |
| :--- | ---: | :--- |
| `NoOp` sin función (`pass`, `No Operation, do nothing`, `NoOp_EndLoop`, `NoOp_ModuleSuccessEnd`, `NoOp_SequenceFailedEnd`, `NoOp_SequenceSuccessEnd`) | 6 | `dataFAST`, splitter, módulo, controlador de fechas |
| Rama de prueba manual dentro del workflow de producción (`Trigger_Manual_Test`, `Set_TestMode`, `Switch_TestMode`, `Code_TestPayload_New`, `Code_RETRY_FULL`, `Code_RETRY_GROUP`; y los equivalentes en módulo, controlador de fechas, batch, collection_management y little) | ~17 | 6 workflows |
| ~~`Set_Mode_New` y `Set_Mode_Retry`~~ | 0 | **Se conservan:** no solo marcan el modo, construyen el contexto de la corrida desde fuentes distintas (error de esta propuesta, corregido al implementar) |

La rama de prueba se sustituye por la sección «Cómo probar» de cada doc con el `curl` equivalente; se pierde la prueba con un clic en n8n.

### G4. Topes de tiempo (`executionTimeout`) — DESCARTADO (2026-11-22)

> El usuario lo descartó: la carga del clúster y de n8n y la cantidad de datos y operaciones son tan variables que no se puede fijar un tiempo apropiado. No se miden duraciones ni se añade `executionTimeout` a ningún workflow. El caso «orquestador vivo pero ejecutor colgado» queda sin tope y se observa por el reconciliador (G2) y la alerta fail-fast.

Ningún workflow lo define. Con un tope, n8n corta una ejecución colgada y dispara el ErrorHandler. No quita nodos; cubre el caso que la API no resuelve (vivo pero colgado). Hay que medir primero las duraciones reales para no cortar corridas legítimas.

### G5. URL de la instancia

Fija en 5 nodos HTTP (`HTTP_SendToSplitter`, `HTTP_CallExecutor`, `HTTP_DispatchBatchWorkerAsync`, `HTTP_DispatchWorkerAsync`, `HTTP_GetFailedExecution`). Derivarla de la propia instancia (candidato: `$execution.resumeUrl`, a verificar) o de un `Config`. No reduce nodos; es portabilidad (D16/N11).

### Lo que no se toca
- **Pase de Testigo** (`Set_PrepareExecutionId` + `MongoDB_UpdateChildId`): es el único vínculo log → ejecución y la API no lo sustituye.
- **Campos de trazabilidad** (`n8nModuleExecutionId`, `n8nSequenceExecutionId`, `n8nProcessExecutionId`): son datos, no nodos, y se consultan en Mongo.
- **Código repetido** (UUID en 6 nodos, regex de identificadores en 3): no se extrae a un sub-workflow común; añadiría un punto de fallo por poco código.

## 3. Balance estimado

| | Nodos | Código |
| :--- | ---: | :--- |
| G1 controlador de fechas (hecho: −4 nodos, +1 HTTP; código −~8 k caracteres) | −3 | −~8 k caracteres |
| G1 módulo (descartado: la API exigiría +2 nodos para quitar una constante de 5 min) | 0 | 0 |
| G2 ErrorHandler | +7 | +~2 k |
| G3 limpieza (hecho: −20 nodos) | −20 | −~5 k (nodos de prueba y `NoOp`) |
| **Total** | **≈ −25** | **≈ −10 k** |

Y se gana: detección de ejecuciones muertas en minutos, un solo sitio que lo decide, y el id de la ejecución en cada ACK.

## 4. Orden propuesto

1. Ampliar los ACK con `n8nExecutionId` (cambio pequeño; lo usan G1 y el control).
2. **G2** (detector en el ErrorHandler) con su escenario: se mata o se simula una ejecución muerta y se comprueba el sellado.
3. **G1** (simplificar controlador de fechas y módulo) con regresión de S10, S10b, S11, S16, S18, S26 y S27.
4. **G3** (limpieza), uno o dos workflows por subida.
5. G4 y G5 al final, tras medir.

Cada subida sigue las reglas del plan: prueba local, respaldo, confirmación explícita y regresión.

## 5. Lecturas de n8n necesarias (solo lectura, con confirmación)

- Respuesta de `GET /executions/{id}` para una ejecución `crashed`, `error` y podada/inexistente (versión 1.89).
- Duración y tamaño de las ejecuciones de `dataFAST`, splitter, módulo y controlador de fechas (para G4).
- Valor de `$execution.resumeUrl` en un nodo `Code` (para G5).
