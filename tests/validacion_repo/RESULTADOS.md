# Resultados — validación manual del repo

Rellena este archivo mientras ejecutas [PLAN_DE_PRUEBAS.md](PLAN_DE_PRUEBAS.md). Pega las salidas tal cual (no las resumas): el agente las usa para reclasificar el reporte.

- **Fecha de ejecución:**
- **Ejecutó:**
- **Versión de n8n:**
- **Base de datos (nombre, sin credenciales):**

## Resumen por caso

| ID | Fecha | `processCustomId` | Resultado (PASA / FALLA / N/A) | Observaciones |
| :--- | :--- | :--- | :--- | :--- |
| A01 | | — | | |
| A02 | | — | | |
| A03 | | — | | |
| B01 | | — | | |
| B02 | | — | | |
| C01 | | — | | |
| F01 | | | | |
| F01b | | | | |
| F01c | | | | |
| F02 | | | | |
| F03 | | | | |
| F04 | | | | |
| F05 | | | | |
| F06 | | | | |
| F07 | | | | |
| F08 | | | | |
| F09 | | | | |
| F10 | | — | | |
| F11 | | — | | |
| E01 | | — | | |

## Consultas de la Fase 1 (solo lectura; pega la salida debajo de cada una)

Ejecútalas en `_MONGOSH` sobre la base de desarrollo. Son solo lectura.

**1. Validators reales**
```js
db.getCollectionInfos({ name: { $in: ["Datafastoperationlogs", "Datafastprocessmetrics"] } }, { nameOnly: false }).map(c => ({ name: c.name, options: c.options }))
```
Salida:
```

```

**2. Índices reales**
```js
db.Datafastoperationlogs.getIndexes()
```
```

```
```js
db.Datafastprocessmetrics.getIndexes()
```
```

```

**3. Métricas: documentos fuera de lo que escribe el orquestador**
```js
({ total: db.Datafastprocessmetrics.countDocuments({}), sin_updatedAt: db.Datafastprocessmetrics.countDocuments({ updatedAt: { $exists: false } }), sin_createdAt: db.Datafastprocessmetrics.countDocuments({ createdAt: { $exists: false } }), endTimestamp_null: db.Datafastprocessmetrics.countDocuments({ endTimestamp: null }), lastSuccessfulExecution_null: db.Datafastprocessmetrics.countDocuments({ lastSuccessfulExecution: null }), totalDurationSecondsSum_int: db.Datafastprocessmetrics.countDocuments({ totalDurationSecondsSum: { $type: "int" } }) })
```
```

```
```js
db.Datafastprocessmetrics.find({}, { processName: 1, currentStatus: 1, createdAt: 1, updatedAt: 1, endTimestamp: 1, moduleExecutionId: 1 }).sort({ _id: -1 }).limit(5).toArray()
```
```

```

**4. Logs: nulls y tipos del retry**
```js
({ errorMessage_null: db.Datafastoperationlogs.countDocuments({ errorMessage: null }), startTimestamp_null: db.Datafastoperationlogs.countDocuments({ startTimestamp: null }), con_retry: db.Datafastoperationlogs.countDocuments({ retryCount: { $gt: 0 } }), durationSeconds_int: db.Datafastoperationlogs.countDocuments({ durationSeconds: { $type: "int" } }) })
```
```

```
```js
db.Datafastoperationlogs.find({ retryCount: { $gt: 0 } }, { operationName: 1, status: 1, errorHistory: 1, errorMessage: 1, startTimestamp: 1 }).limit(3).toArray()
```
```

```

## Salidas de los demás casos

(Pega aquí, bajo el ID del caso, las salidas de `check_*.js`, `validator_probe.js`, Q1/Q2/Q3 y los mensajes de error de n8n.)

### A01


### B02


### D01


(…)

## Hallazgos nuevos o dudas

-
