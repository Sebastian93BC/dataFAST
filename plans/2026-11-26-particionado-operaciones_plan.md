# Plan: particionado de operaciones por distintos campos

`ID: PARTICIONADO` | `Estado: Pausado (2026-11-26: el usuario lo deja como está; ver backlog.md)` | `Creado: 2026-11-26`

## 1. Pedido del usuario (2026-11-26)

«Paralelización (partición de operaciones), por distintos campos: dates, shardId, chunkId, otros».

## 2. Hoy

- `parallelBatchCount: N` crea N logs con `parallelizationValue` 0..N-1.
- La operación filtra por un campo numérico `parallelizationValue` que los datos deben traer precalculado. Solo `collection_management` admite otro nombre de campo (`parallelizationField`), también con valores 0..N-1.
- `parallelizationValue` es numérico (o nulo) y parte de la clave única de los logs: el validador de la base rechaza otro tipo.
- El splitter despacha todas las particiones, de una en una, sin tope de ejecuciones simultáneas.

## 3. Diseño propuesto

`parallelizationValue` sigue siendo el ordinal (clave única intacta, sin migrar nada) y el log gana un objeto `partition` con el campo y su valor. En el blueprint, cada operación puede declarar:

```json
{ "type": "bucket",   "field": "parallelizationValue", "count": 8 }
{ "type": "values",   "field": "shardId", "values": ["s0", "s1", "s2"] }
{ "type": "dates",    "field": "file_date", "unit": "day", "from": -7, "to": 0 }
{ "type": "distinct", "field": "chunkId", "collection": "raw_demo" }
```

| Tipo | Particiones | Lo que recibe la operación en `operationConfig.partition` |
| :--- | :--- | :--- |
| `bucket` | `count`, como hoy | `{ field, value: 0..N-1 }` |
| `values` | Una por valor declarado (shardId u otros) | `{ field, value }` |
| `dates` | Una por día, semana o mes, relativo a `operationSpecificDate` | `{ field, from, to }` (desde inclusivo, hasta exclusivo) |
| `distinct` | Los valores que existan en la colección al iniciar la corrida (chunkId) | `{ field, value }` |

Reglas:

- Sin `partition`, `parallelBatchCount > 1` equivale a `bucket`: los blueprints actuales no cambian.
- Las particiones se calculan al iniciar la corrida. Por eso `distinct` no sirve sobre datos que produce una operación anterior del mismo proceso.
- Sin ninguna partición (p. ej. `distinct` vacío): un log `SKIPPED` con el motivo.
- `maxParallel` por operación: tope de particiones en curso a la vez (lo aplica `Code_EvaluateDependencies`).
- Los dependientes esperan a todas las particiones y el reintento actúa por partición (como hoy).
- El splitter no cambia: el log viaja entero al ejecutor.
- `blueprint.csv`: columnas `partitionType`, `partitionField`, `partitionValues`, `maxParallel`.
- El filtro por partición lo inyecta el generador (I6); hasta entonces, el nodo hecho a mano lee `operationConfig.partition`.

## 4. Fases

| Fase | Qué | Depende de |
| :--- | :--- | :--- |
| P1 | Esquema, generador y `Code_PreExpandLogs`: `bucket`, `values`, `dates`; campo `partition` en logs; pruebas | — |
| P2 | `maxParallel` | P1 |
| P3 | `distinct` | P1 |
| P4 | Inyección del filtro en el ejecutor | I3, I6 |
| P5 | Mismo esquema en `collection_management` | P1 |

`batch` reparte por lotes de `batchSize` y queda fuera.

## 5. Verificación

- Un blueprint actual genera exactamente los mismos logs.
- Cada tipo genera sus particiones sin huecos ni solapes (en `dates`, límites de mes y año).
- Con `maxParallel: 2` nunca hay más de dos en `QUEUED`/`RUNNING` por operación.

## 6. Preguntas

1. ¿Una dimensión por operación (propuesta) o hace falta combinar, por ejemplo fecha × `shardId`?
2. En `dates`, ¿basta el rango relativo a la fecha de operación o también rangos fijos?
3. ¿Hace falta relanzar particiones concretas desde la llamada (p. ej. solo `s1`)?
