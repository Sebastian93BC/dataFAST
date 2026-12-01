# Adaptar una operación a n8n (forma de desarrollo → forma n8n)

Paso D5 de `INTEGRACION-DFA`. Cada operación de un proceso se escribe primero en su **forma de desarrollo**, la que corre en MongoDB Compass o `mongosh` (`src/<módulo>/<proceso>/operations/mongo/NN_nombre.mongodb`), y llega a n8n en su **forma n8n**: el mismo pipeline dentro de un nodo MongoDB, con expresiones de n8n. La plantilla de proyecto delega en dataFAST esta adaptación; esta guía dice cómo se hace, qué se puede hacer solo y qué necesita revisión.

**La fuente es la forma de desarrollo.** Se edita esa y se adapta; nunca al revés. En un proyecto real, las tres versiones de un archivo de n8n que se editaron por separado quedaron más viejas que su original de Compass.

Trazabilidad: el estándar es de la plantilla; la extensión n8n, en [`n8n-traceability.md`](n8n-traceability.md).

## 1. Reglas

### 1.1 El envoltorio

En n8n el pipeline va en el parámetro `query` del nodo (operación *Aggregate*), envuelto para que n8n evalúe las expresiones al construirlo. Un borrado usa el mismo envoltorio con un objeto (`={{ JSON.stringify({ ... }) }}`).

```javascript
={{ JSON.stringify([
  { $match: { dia: $('Code_DateParams').first().json.dia } },
  // ... etapas de la operación y su $set de trazabilidad (creación y modificación) ...
  { $merge: {
      into: "base_demo",
      on: "_id",
      whenNotMatched: "insert",
      // T47: solo los campos de esta operación y los de la modificación; los de creación no se nombran
      whenMatched: [{ $set: {
        amountUsd:     "$$new.amountUsd",
        updatedAt:     "$$new.updatedAt",
        updatedAtDate: "$$new.updatedAtDate",
        updatedBy:     "$$new.updatedBy",
        lastUserId:    "$$new.lastUserId",
        lastUserName:  "$$new.lastUserName",
        blame_02_enriquece: "$$new.blame_02_enriquece"
      } }]
  } }
]) }}
```

- El `db.getCollection("x").aggregate([...])` de desarrollo se quita. La colección va en el parámetro `collection` del nodo y conviene declararla en la cabecera del archivo (`// Source Collection: x`).
- Dentro del envoltorio se escribe JavaScript: las claves pueden ir sin comillas y los comentarios son válidos, pero se pierden al serializar.
- El `$merge` que escribe documentos con trazabilidad sigue la forma de la decisión T47 de la plantilla (`docs/standards/traceability-metadata.md` del proyecto): `whenNotMatched: "insert"` y `whenMatched` como pipeline `$set` que nombra solo los campos de negocio de la operación y los de la modificación, cada uno con `"$$new.<campo>"`. Nunca `whenMatched: "merge"`, que al actualizar copia también `createdAt`, `createdBy`, `userId` y `userName`, ni `"replace"`, que borra lo que el documento nuevo no trae. Los campos de trazabilidad en n8n: [`n8n-traceability.md`](n8n-traceability.md). Lo mismo vale para la operación de negocio que ocupe el hueco `MongoDB_ExecuteBatchBusinessPipeline` de `template_datafast_batch`: el `$merge` con `"merge"` que trae la plantilla solo marca el lote sobre el mismo documento y no escribe trazabilidad.

### 1.2 Parámetros

En desarrollo son literales; en n8n se leen **siempre de un nodo con nombre**, nunca de `$json`. Delante de la operación puede haber un borrado o un IF, y un nodo con *Always Output Data* entrega un ítem vacío: `$json` ya no es lo que se espera.

| Desarrollo | n8n |
| :--- | :--- |
| `"2026-03-01"` (la fecha de la corrida) | `$('Code_PrepareRunning').first().json.operationConfig.operationSpecificDate`, o el nodo de parámetros de fecha del proceso |
| la partición (`parallelBatchCount > 1`) | `$('Code_PrepareRunning').first().json.operationConfig.parallelizationValue` |
| un valor que sale de otra consulta | `$('Nodo_Lectura').first().json.campo`, con su valor por defecto (`?? null`) |

En el ejecutor generado, `operationConfig` es el documento del log que despachó el splitter. `customParameters` de la llamada **no llega** al ejecutor: el orquestador no lo guarda en el log.

### 1.3 Fechas

- Si el campo guarda la fecha como texto (`"YYYY-MM-DD"`), no hay nada que convertir. Es el caso de la mayoría de las operaciones observadas.
- Si el campo es BSON `date`, **`new Date(...)` no sirve**: dentro de `JSON.stringify` un `Date` se vuelve texto, y el nodo MongoDB lee la consulta como JSON y no lo convierte. Se compara con `$expr` y `$dateFromString`, y se revisa con `explain` que el índice se siga usando:

  ```javascript
  { $match: { $expr: { $eq: ["$campoFecha", { $dateFromString: { dateString: P.dia + "T00:00:00.000Z" } }] } } }
  ```

- Las fechas que dataFAST escribe en logs y métricas son siempre BSON `date`.

### 1.4 Trazabilidad

En desarrollo `createdBy`, `updatedBy` y el blame se escriben como literales, para poder correr la operación en Compass. En n8n, el subobjeto `n8n` del blame toma sus valores de `$workflow` y `$execution` ([`n8n-traceability.md`](n8n-traceability.md)). Si la operación alterna entre las dos formas con los marcadores `// DEVELOPMENT` / `// PRODUCTION`, se escriben exactamente así: las herramientas los buscan por coincidencia de texto.

### 1.5 Ventanas de varios días

1. **Borrado del día.** Antes de que la operación inserte, un nodo de borrado elimina el día (`{ dia: D }`) en la colección destino, para que reprocesar no duplique. No forma parte del pipeline: es un nodo aparte y tiene que declararse (sección 2).
2. **Fechas de la ventana**, dos estilos válidos, nunca desde `$$NOW`:
   - calculadas en n8n (`D-29`, `D-59`, inicio y fin de mes o semana) y pasadas como constantes: el primer `$match` usa el índice;
   - derivadas de D dentro del pipeline (`$dateSubtract`, `$substrBytes`): sin adaptación.
3. **Condición de calendario** (solo los domingos, solo a fin de mes): un nodo IF antes de la operación, que lee el indicador del nodo de parámetros de fecha.

### 1.6 `$merge` y `Always Output Data`

Un `$merge` no devuelve documentos. Sin **Always Output Data** en el nodo, n8n corta ahí el flujo y el ejecutor no cierra el log. Va activado en todo nodo Mongo con consulta.

### 1.7 Operaciones compuestas

Una operación con piezas (lectura de reglas o percentiles, validación, la operación, una poda) sigue siendo una fila del blueprint. En n8n es una cadena de nodos dentro de su rama del ejecutor, en orden. La forma de carpeta con piezas `NN_nombre/a_…`, `b_…` (D4) todavía no la ha usado ningún proyecto.

## 2. Qué se adapta solo y qué necesita revisión

| Transformación | Tipo | Observado |
| :--- | :--- | :--- |
| Envoltorio `={{ JSON.stringify(...) }}` | Mecánica | 30 de 30 |
| Alternar bloques `// DEVELOPMENT` / `// PRODUCTION` | Mecánica (frágil: el fin del bloque se detecta por sangría) | 32 de 33 |
| Trazabilidad: literales → `$workflow` / `$execution` | Mecánica | 28 de 30 |
| Parámetros de fecha → nodo de parámetros, con nombres de un contrato fijo | Mecánica con contrato | 27 |
| Colección del nodo desde la cabecera | Mecánica | 30 de 30 |
| *Always Output Data* | Mecánica (siempre) | 30 de 30 |
| Partición en paralelo, si está marcada | Mecánica | 2 |
| Ventana con constantes calculadas fuera | Mecánica | 9 |
| Quitar comentarios o comillas de claves | Opcional | — |
| Parámetros que salen de otra consulta (nombre, nodo de origen, valor por defecto) | **Revisión** | 4, con nodos de lectura y de validación creados a mano |
| Fechas BSON → `$expr` + `$dateFromString` (cuál literal es D, D-1…) | **Revisión** | 2 |
| Borrado previo o poda | **Revisión** | 9 con nodo de borrado; en otras 9 el comentario lo promete y el workflow no lo tiene |
| Condición de calendario (IF) | **Revisión** | 4 |
| Operación compuesta como cadena | **Revisión** | 4 ramas |
| Valores por defecto `??` | **Revisión** | 2 |

Resultado: 27 de 30 operaciones se adaptaron solo con reglas mecánicas, y en ninguna cambió la lógica de negocio. Los casos de revisión tienen una causa común: el requisito vivía en comentarios de texto libre.

**Para volverlos mecánicos**, cada operación declara en su cabecera, con formato fijo, lo que hoy va en comentarios:

```javascript
// Source Collection: raw_demo
// Params: dia <- Code_DateParams.dia; tasas <- MongoDB_Lee_Tasas.tasas ?? []
// PreDelete: base_demo { dia: P.dia }        (antes de la operación)
// RunsWhen: esFinDeMes                       (opcional)
```

Con esa cabecera, el generador de ejecutores (I6) puede crear el nodo de parámetros, el borrado previo y el IF, y validar que cada parámetro tiene origen. Es la entrada que espera la inyección de `operations/mongo/` en el ejecutor (backlog: plantilla JSON del ejecutor).

## 3. Base de la evaluación

Comparación, el 2026-11-26, de las 33 operaciones de desarrollo de un proyecto real con su archivo n8n y con los 30 nodos desplegados (las 3 restantes no tienen workflow). Se contó cada transformación por par. La herramienta de conversión de ese proyecto solo cubría el cambio de marcadores; el envoltorio, los parámetros y el resto se hacían a mano.
