# R-BATCH2: la plantilla `batch` cierra antes de que terminen sus workers

`Plan: ROBUSTEZ-PENDIENTES` | `Fecha: 2026-11-23` | `Estado: opción A aprobada por el usuario (2026-11-23) e implementada en el repo`

## 1. El defecto

El controlador de `template_datafast_batch.json` reclama lotes y despacha un worker por lote. Cuando no quedan documentos pendientes pasa a `Code_PrepareFinishController` y cierra:

- su log `batch_controller` en `COMPLETED`;
- la métrica del proceso en `SUCCESS` (`totalSuccessCount + 1`).

Lo hace al terminar de **lanzar** los lotes, no cuando los workers terminan. Los workers siguen trabajando después del cierre.

### Consecuencias

| Quién lee | Qué ve | Efecto |
| :--- | :--- | :--- |
| `ModuleOrchestrator` (`MongoDB_VerifyStageStatus` lee `Datafastprocessmetrics` por `moduleExecutionId`) | `SUCCESS` del proceso batch | Lanza la etapa siguiente mientras el batch aún procesa. **Caso real:** el módulo `MKT` de seniat (`MKT_01_processwebhook_Batch` en la etapa 1). |
| Controlador de fechas (G1: métrica `SUCCESS` de un PROCESS = terminado) | `SUCCESS` | Pasa a la fecha siguiente con el batch a medias. Por eso S26 no encadena `batch` por fechas. |
| ErrorHandler cuando un worker falla después del cierre | Métrica ya en `SUCCESS` | `MongoDB_UpdateMetricsFailed` solo actúa con `currentStatus` `RUNNING` o `FAILED`, así que **el fallo no llega a la métrica**: queda `SUCCESS` con un worker `FAILED`. El aviso por correo sí sale. |
| Log del controlador | `COMPLETED` | Contradice un worker `FAILED` del mismo `processCustomId`. |

Con workers rápidos (S11, S15) no se nota porque terminan casi a la vez que el lanzamiento.

## 2. Opciones

### A. El controlador espera a sus workers (recomendada)

El controlador es el único que sabe cuándo no quedan documentos nuevos (`If_HasClaimedDocs` o `If_HasMorePending` en falso): en ese momento `batchesLaunched` deja de crecer y se conoce el total de lotes. Desde ahí entra en un bucle de sondeo como el de `dataFAST` (15 s):

```
... If_HasMorePending (false) / If_HasClaimedDocs (false)
  → Wait_WorkersPolling (15 s)
  → MongoDB_CountWorkerLogs   (logs batch_worker del processCustomId agrupados por status, más batchesLaunched del controlador)
  → Code_EvalWorkers          (terminados = COMPLETED + FAILED; listo si terminados == batchesLaunched)
  → If_WorkersDone
       false → Wait_WorkersPolling
       true  → Code_PrepareFinishController (COMPLETED si no hay FAILED, si no FAILED)
             → nodos de cierre actuales, parametrizados con el estado
```

- **+4 nodos** (`Wait`, Mongo, Code, If). Los nodos de cierre se reutilizan: el estado pasa a ser un dato y no se duplica la rama.
- Métrica: `SUCCESS` si todos los lotes terminaron bien; `FAILED` (`totalFailedCount + 1` y una entrada en `errorsHistory` con los lotes fallidos) si alguno falló.
- Si el ErrorHandler ya marcó la métrica `FAILED` por un worker caído (el controlador sigue vivo y la métrica está en `RUNNING`), el cierre lo respeta y **no suma otro fallo**.
- Sin lotes lanzados (no había pendientes) cierra en la primera vuelta: `0 == 0`.

**Sin topes de tiempo.** El bucle termina porque todo worker lanzado acaba con su log terminal:

1. El worker termina bien y su log queda `COMPLETED`.
2. El worker falla con un error que n8n captura: el ErrorHandler (rol `BATCH_WORKER`) lo sella `FAILED`.
3. La ejecución del worker muere sin error capturado (caída): el reconciliador (G2) ve el log activo con la ejecución muerta y lo sella `FAILED`.

El único hueco es un worker que muere **antes** de insertar su log, porque hoy responde el ACK y después inserta. Para cerrarlo, la opción A incluye un cambio en el worker: **insertar el log `RUNNING` antes del ACK**. Así, un despacho con respuesta 2xx garantiza que el log existe, y un despacho que falla tras los reintentos hace caer al controlador (ErrorHandler, rol `BATCH_CONTROLLER`). El ACK tarda lo que tarda un `insert` más (en la instancia actual los ACK ya van de 3 a 13 s; el timeout del despacho es de 30 s).

**Coste:** el controlador vive hasta que terminan los workers, como ya hace `dataFAST`. Las esperas de 15 s se quedan en memoria con un contexto pequeño; no cambia el reparto «Zero-RAM» del trabajo, que sigue en el servidor de Mongo.

### B. El último worker cierra el proceso — DESCARTADA

> Descartada por el usuario (2026-11-23): en un proceso batch nunca se sabe cuál va a ser el último worker hasta que el flujo ya no reconoce más documentos nuevos que procesar. Solo el controlador llega a ese punto, así que es él quien debe cerrar.

Cada worker, al terminar, incrementa `batchesCompleted` de forma atómica y, si es el último (y el controlador ya terminó de lanzar), cierra el log y la métrica. El controlador sigue terminando pronto.

- Hace falta una marca `launchFinished` para la carrera «el controlador aún lanza y los workers ya acabaron».
- Un worker que **falla** no llega a ese paso: el cierre tendría que hacerlo el ErrorHandler (lógica de la plantilla repartida en el workflow global) o se quedaría sin cerrar.
- Más estados y más sitios donde se decide el cierre. **No la recomiendo.**

### C. No cambiar nada y documentarlo

Dejar `batch` fuera del encadenamiento por fechas y avisar en la plantilla de que su `SUCCESS` significa «lanzado». **No resuelve** el módulo `MKT` de seniat ni el fallo de un worker que no llega a la métrica.

## 3. Qué tocaría la opción A

| Pieza | Cambio |
| :--- | :--- |
| `workflows/templates/template_datafast_batch.json` | +4 nodos de sondeo; `Code_PrepareFinishController`, `MongoDB_FinishControllerLog` y `Code_PrepareProcessMetricsCompleted` reciben el estado (`COMPLETED`/`FAILED`, `SUCCESS`/`FAILED`); en el worker, `Respond_WorkerAck` pasa detrás de `MongoDB_InsertWorkerRunningLog`. |
| Documentación | La plantilla no tiene doc en `workflows/docs/`: crear `template_datafast_batch_doc.md` (flujo, contrato, cierre) o, como mínimo, actualizar sus notas del lienzo. Entrada en `CHANGELOG.md`, cierre de R-BATCH2 en `design-decisions.md`. |
| Pruebas locales | `test_r_batch2_cierre.js`: cableado del bucle, evaluación (todos bien, alguno falló, cero lotes, logs aún no creados), cierre que respeta un `FAILED` previo, ACK detrás del insert. |
| Pruebas en n8n (con confirmación) | S11 (batch solo) y S15 (módulo `MKT`) deben seguir en verde; un escenario nuevo con un worker que falla tras el lanzamiento (controlador y métrica `FAILED`); con eso, S26 puede encadenar `batch` por fechas. |
| Ejecutores ya generados | (Decisión 2026-11-23: no se modifica `proyectos/seniat`; los workflows de marketing se rehacen desde la plantilla en el plan `TEMPLATES-MARKETING`.) `proyectos/seniat/workflows/MKT_01_processwebhook_Batch.json` se derivó de la plantilla: hay que aplicarle el mismo cambio (o regenerarlo) y reimportarlo. Es un workflow fuera del alcance `dataFAST*`: lo haría solo en el repo y lo importarías tú. |

Fuera de alcance: el reintento del despacho (R-NET1, fila 5) puede lanzar un segundo worker para el mismo lote si se pierde la respuesta; el segundo falla al insertar su log (clave única) y es ruido, no daño. Con el insert antes del ACK el caso es el mismo.
