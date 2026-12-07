# Plan: la fila de un fallo por validador, los valores en la base de control y lo que quedó de un proceso borrado (`FILAS-Y-HUERFANOS`)

`ID: FILAS-Y-HUERFANOS` | `Estado: Completado (aprobado el 2026-12-07, con las decisiones y la corrección del §3; walkthrough en ../walkthroughs/2026-12-07-filas-y-huerfanos_walkthrough.md)` | `Creado: 2026-12-07`

## 1. Contexto

El piloto probó `d624ad8..2c5a93c` (`AJUSTES-PILOTO` y `AVISOS-DESPLIEGUE`) en su n8n 1.89.0, y todo lo probado se cumplió. Quedó sin probar:
- la pieza vacía;
- el error por `PROJECT_CODE` distinto;
- `--migrate-control`, porque no hay base vieja;
- la key revocada;
- `--force`.

Ninguno de esos pide nada nuevo: los cubren las pruebas sin conexión y la corrida desechable.

El usuario trajo tres observaciones. Van en un plan y no en el backlog por dos razones:
- la segunda es protección de datos en un general que ya corre en el piloto;
- la tercera esconde un fallo: el blueprint del proceso borrado (§2, P3).

La primera va junto a la segunda: si el log deja de llevar los valores, hace falta otra forma de ver la fila.

## 2. Los puntos

### P1. Encontrar la fila de un fallo por validador (observación 1)

**Hoy [VERIFICADO]:**
- El `_id` del log es `errInfo.failingDocumentId`.
- Con un `$merge` cuyo pipeline no fija `_id` (un `$group`, un `$project` sin `_id`…), MongoDB genera ese `_id` al insertar. Por eso no está en ninguna colección.
- `errInfo` de `DocumentValidationFailure` trae solo `failingDocumentId` y las reglas, no el documento. En la corrida desechable del 2026-12-05, `errorDetails` llevaba exactamente eso.
- Así que `lastSourceId`, o cualquier campo del documento rechazado, no se puede sacar del error.

**Propuesta: un diagnóstico que corre una persona.** `deploy.py --find-rejected --process P --operation OP --date D [--fields lastSourceId,…] [--limit 20]`:
1. Toma la operación de `src/<módulo>/<proceso>/operations/mongo/OP.mongodb` y la captura como hoy `adapt_operation.js`, con `D` = la fecha. Ya está en el log: `operationName` y `operationSpecificDate`.
2. Le quita el `$merge`/`$out` final y le añade:
   - `{ $match: { $nor: [ { $jsonSchema: <validador de la colección destino> } ] } }`; el validador se lee con `getCollectionInfos`;
   - `$limit` y, con `--fields`, un `$project` de esos campos.
3. Lo corre con `mongosh` y `MONGODB_URI` del entorno, como `check_control_base.js`. Muestra las filas en la terminal y no escribe en ninguna base: es un `aggregate` sin `$merge`.

Además:
- El `errorMessage` de un fallo por validador termina con la orden para verlas: «… · filas: deploy.py --find-rejected --process P --operation OP --date D».

**Límites:**
- En una operación compuesta, el diagnóstico corre la pieza que escribe.
- Con `whenMatched` en pipeline, el documento validado es la mezcla con el que ya existía. El diagnóstico valida la salida del pipeline, que es exacta para los insertados y aproximada para los actualizados; lo dice en su salida.

### P2. Los valores rechazados en la base de control (observación 2)

**Hoy [VERIFICADO]:** `Code_AnalyzeExecution` del ErrorHandler copia `consideredValue` en dos sitios:
- en `errorMessage` («…, valor "…"»);
- en `errorDetails`, que guarda `errInfo` entero.

Un reintento los pasa a `errorHistory`. Con datos de un cliente, ese valor puede ser un dato personal.

**Corrección del usuario (2026-12-07):** el valor tampoco está solo en los logs. En el piloto, tras la prueba del validador, aparece en `Datafastoperationlogs.errorMessage` y `errorDetails`, y en `Datafastprocessmetrics.errorsHistory`. **[VERIFICADO]** `MongoDB_UpdateMetricsFailed` del ErrorHandler escribe en `errorsHistory[].message` el `errorMessage` de `Code_AnalyzeExecution`. Es la única vía: el mensaje propio de MongoDB («Document failed validation») no lleva valores, y el fallo lógico del orquestador escribe un texto fijo.

**Propuesta:** el ErrorHandler no guarda valores, siempre.
- **Quita:** `consideredValue` y `consideredValues` de `errInfo`, antes de escribir `errorDetails` y el mensaje.
- **Deja:** `operatorName`, `propertyName`, `specifiedAs` (es del esquema, no de los datos), `reason`, `consideredType` y `missingProperties`.
- **En su lugar:** pone `"consideredValue": "<omitido>"`, para que se vea que había un valor.

Los valores se ven con P1, desde la base operativa donde ya están, y nunca pasan a la de control. Como el ErrorHandler los quita en `Code_AnalyzeExecution`, tampoco llegan a `errorsHistory` de las métricas.

**Sigue igual:**
- **El `_id`:** hace falta para encontrar el documento. Si el `_id` de un proyecto es un dato personal (un documento de identidad, por ejemplo), lo es también en su propia colección. La guía lo dirá.
- **Fuera del alcance de dataFAST:** n8n guarda el error en los datos de la ejecución, con los valores, según su propia retención (`EXECUTIONS_DATA_PRUNE`, `EXECUTIONS_DATA_MAX_AGE`). La guía lo dirá.

**Los logs y las métricas que ya tienen valores:** `deploy.py --redact-error-values [--yes]` los limpia.
- Quita `consideredValue` y `consideredValues` de `errorDetails` y de `errorHistory[].errorDetails`.
- Quita «, valor …» de `errorMessage` y de `errorHistory[].errorMessage`.
- Quita «, valor …» de `errorsHistory[].message` en `Datafastprocessmetrics`.
- Solo toca los documentos de las dos colecciones con el `projectCode` del proyecto.
- Sin `--yes`, solo cuenta qué cambiaría. La ejecuta una persona contra la base del proyecto, como `--migrate-control`.

### P3. Lo que queda de un proceso que ya no está en `src/` (observación 3)

**Hoy [VERIFICADO]:**
- **Workflows:** el aviso de obsoletos de `AVISOS-DESPLIEGUE` cubre solo los generales. Los workflows del proceso borrado (ejecutor y pruebas) quedan en n8n sin aviso.
- **Blueprint:** también queda, porque el despliegue hace un upsert por `processName` en `Datafastprocess` y nunca borra.
- **Métricas:** tampoco avisa de ellas el aviso de `AVISOS-DESPLIEGUE`. Las métricas del proceso borrado tienen blueprint, así que no entran en «sin blueprint».
- **Orquestador de módulos:** lee todos los blueprints de su `moduleName` y no filtra por `isActive`, que es de cada operación.

**El fallo que esconde** (lo confirmó el usuario el 2026-12-07: en el piloto sigue el blueprint `01_reconciliation_summary`, `moduleName` REP, `moduleStage` 1; no lo borra): si el blueprint de `SB7_REP_01_reconciliation_summary` sigue en la base del piloto y alguien lanza su módulo, el orquestador lo despachará a un ejecutor inactivo y esa etapa fallará. Lo confirma, en solo lectura:

```js
db.Datafastprocess.find({ projectCode: "SB7", processName: /reconciliation_summary/ }, { processName: 1, moduleName: 1, webhookUrl: 1 })
```

**Propuesta: avisar sin tocar nada**, como con los obsoletos.
- **El despliegue de procesos y `--check-n8n`** listan los workflows `<PROJECT_CODE>_*` de ese n8n que no salen de ningún proceso de `src/` ni de `dataFAST/workflows/`. Comparan con el proyecto entero, también con `--process` o `--module`. Para cada uno dan su nombre, si está activo y que su proceso ya no existe.
- **El despliegue de procesos y el general** listan los blueprints de `Datafastprocess` con el `projectCode` del proyecto y sin proceso en `src/`. El aviso dice claro qué pasa: si se lanza su módulo, el orquestador lo despacha a un ejecutor que ya no existe y esa etapa falla. También dice cómo quitarlo: borrar ese documento a mano.
- **Las métricas** de esos procesos entran en el aviso de métricas sin escritor.

## 3. Lo que decidió el usuario (2026-12-07)

1. **P1:** `--find-rejected`, que corre una persona, porque imprime datos de la base operativa en la terminal. **No** va la recomendación del `_id` derivado: cómo se identifica un documento es modelado, de la plantilla y del proyecto, y no sirve para una salida agregada (`merchants` junta varias filas de origen y hace `$merge` por `rif`).
2. **P2:** no guardar los valores nunca, más `--redact-error-values`. **Corrección:** también en las métricas. `--redact-error-values` limpia `errorsHistory` del proyecto, el ErrorHandler no los escribe ahí, y la verificación desechable lo comprueba en las dos colecciones.
3. **P3:** solo avisar. El aviso de un blueprint sin proceso dice claro que, si se lanza su módulo, esa etapa falla.

### Las opciones que se plantearon

1. **P1:** el diagnóstico `--find-rejected` más la recomendación del `_id` (recomendado), o solo la recomendación en la guía.
2. **P2:** no guardar valores nunca, más `--redact-error-values` para los logs que ya los tienen (recomendado). O hacerlo configurable por ambiente (`DATAFAST_ERROR_VALUES=keep|omit`, parcheado como la base de `collection_management`), o no limpiar los logs viejos.
3. **P3:** solo avisar, de workflows y blueprints (recomendado). La otra opción: que el despliegue de procesos se detenga si hay un blueprint sin proceso en un módulo que todavía existe, salvo con una opción para seguir.

## 4. Pasos

| Paso | Qué | Pruebas |
| :--- | :--- | :--- |
| C1 | P2: el ErrorHandler no guarda valores | Sin conexión (`test_c1_errorhandler_api.js`) y desechable: un fallo con un validador de tipo, para que haya `consideredValue`, y ni el log ni `errorsHistory` de la métrica lo llevan |
| C2 | P2: `--redact-error-values` | Sin conexión (mongosh falso) y desechable: logs y métricas con valores (`errorMessage`, `errorDetails`, `errorHistory`, `errorsHistory`), conteo sin `--yes`, limpieza con `--yes` en las dos colecciones, y nada de otro `projectCode` tocado |
| C3 | P1: `--find-rejected` y la orden en el `errorMessage` | Sin conexión (captura y pipeline del diagnóstico) y desechable (la fila rechazada sale con su `lastSourceId`; nada escrito) |
| C4 | P3: avisos de workflows y blueprints sin proceso | Sin conexión (`test_dfa_deploy.py`) y desechable (un proceso borrado de la copia de `tests/proyecto_dfa`) |
| C5 | Docs (`deploy/README.md`, guía de configuración, doc del ErrorHandler, `CHANGELOG.md`), walkthrough y cierre | Batería completa |

Un commit por paso en `main`. La verificación se hace en mi n8n y mi base desechables. Al piloto no se le escribe nada: la consulta de P3 y `--redact-error-values` las ejecuta una persona.

## 5. Fuera de este plan

- **Borrar los workflows, blueprints o métricas del proceso borrado:** lo hace una persona.
- **La retención de las ejecuciones de n8n:** es configuración de ese n8n.
