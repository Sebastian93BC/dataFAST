# Adaptar una operación a n8n

**La forma de desarrollo de una operación la define la plantilla**, en dos estándares del proyecto:
- `docs/standards/operation-development.md`: la cabecera, los parámetros, el `$merge` y las operaciones compuestas.
- `docs/standards/traceability-metadata.md`: los campos de trazabilidad y el `blame_<operación>`.

Esta guía no define otra. Dice qué hace dataFAST con esa forma para llevarla a n8n:
- qué parte adapta su generador;
- qué convierte;
- qué deja con el nodo vacío;
- qué hace falta en n8n mientras tanto.

En §3 está lo que la plantilla respondió a las peticiones de esta guía (su commit 650c871) y lo que le falta al generador para aprovecharlo.

**La fuente es la forma de desarrollo.** Se edita esa y se regenera; nunca al revés. En un proyecto real, tres archivos de n8n editados por separado quedaron más viejos que su original de Compass.

**La forma n8n no se guarda aparte.** La genera `deploy/build/adapt_operation.js`, al que llama `build_project.js`, y vive solo en dos generados del proceso, en `src/<módulo>/<proceso>/dataFAST/` (T21 de la plantilla). En los dos es el mismo nodo:
- el ejecutor, `workflows/<PROJECT_CODE>_<módulo>_<proceso>.json`, con un nodo `MongoDB_<operación>` en la rama de cada operación;
- un workflow de prueba por operación, `test/<operación>.json` (en n8n, `<PROJECT_CODE>_<módulo>_<proceso>_test_<operación>`), con un disparador manual y ese nodo.

El código del proyecto va delante de los dos nombres (T51 de la plantilla): ver [`deploy/README.md`](../../deploy/README.md#el-nombre-de-los-workflows-de-un-proceso-project_code). Las columnas del blueprint: [`blueprint.md`](blueprint.md).

`build_project.js --check` falla si alguno no está al día con `operations/mongo/`. El orden de trabajo es este:
1. `build_project.js` genera los dos workflows.
2. `deploy.py --only test` despliega los workflows de prueba.
3. En n8n se prueba la operación sola (*Test workflow*).
4. `deploy.py` despliega el proceso, con el mismo nodo.

## 1. Qué hace el generador

### 1.1 Cómo lee la operación

1. Sustituye las constantes de §1.2, si la operación las declara.
2. Ejecuta el archivo `.mongodb` en un contexto aislado de Node, con un `db` simulado. No conecta a ninguna base.
3. Toma la colección y el pipeline de la única llamada `aggregate` que hace el archivo, `$merge` incluido. La base no la toma: es la de la credencial del nodo.

El nodo que escribe es un MongoDB *Aggregate*. Su `query` es el pipeline dentro de `={{ JSON.stringify([...]) }}`, para que n8n evalúe las expresiones al construirlo. Lleva **Always Output Data**: un `$merge` no devuelve documentos, y sin esa opción n8n cortaría el flujo y el ejecutor no cerraría el log. La cabecera del `query` dice de qué archivo sale y cada conversión que hizo.

```javascript
={{ JSON.stringify(
// 00_tasas_demo: generado por build_project.js desde operations/mongo/00_tasas_demo.mongodb. No editar: se edita la operación y se regenera.
// Convertido (guía §1.3): pipeline[0].$match.$expr.$and[3].$lt[1]: Infinity → { $toDouble: "Infinity" }
[
  { "$match": { "$expr": { "$and": [ ..., { "$lt": ["$tasa", { "$toDouble": "Infinity" }] } ] } } },
  // ... el resto de etapas, tal como salen de la forma de desarrollo ...
  { "$merge": { "into": "tasas_demo", "on": ["moneda", "dia"], "whenNotMatched": "insert",
      "whenMatched": [{ "$set": { "tasa": "$$new.tasa", "updatedAt": "$$new.updatedAt", "blame_00_tasas_demo": "$$new.blame_00_tasas_demo" } }] } }
]) }}
```

El `$merge` llega tal como lo escribe la operación. La forma T47 del estándar (`whenMatched` como pipeline `$set` que nombra solo los campos de esta operación y los de la modificación) sirve igual en n8n. Lo mismo vale para la operación de negocio que ocupe el hueco `MongoDB_ExecuteBatchBusinessPipeline` de `template_datafast_batch`: el `$merge` con `"merge"` que trae la plantilla solo marca el lote sobre el mismo documento y no escribe trazabilidad.

### 1.2 Las constantes que sustituye

El estándar pone los parámetros arriba, como constantes, para que la herramienta sepa qué sustituir. El generador sustituye estas, si la operación las declara con ese nombre:

| Constante | En n8n |
| :--- | :--- |
| `TOOL` | `"dataFAST"` |
| `RUN_ID` | `$execution.id` |
| `MODE` | `"run"` (si la operación tiene un modo de prueba que no escribe) |

Todas las demás se quedan con su valor: los parámetros de negocio, el identificador de la operación y la colección. Una constante con la base de datos no se usa, porque la base es la de la credencial.

A cada `blame_*` (un objeto con `operation`, `tool` y `runId`) le añade el subobjeto `n8n` ([`n8n-traceability.md`](n8n-traceability.md) §2). Si `tool` o `runId` no salen de esas constantes (un `"manual"` o un `null` escrito a mano), avisa: el nodo escribiría `"manual"` y `null`. Desde el commit 650c871 de la plantilla, el estándar exige las constantes y prohíbe los literales (§3).

### 1.3 Lo que convierte: valores que `JSON.stringify` no conserva

Dentro de `={{ JSON.stringify(...) }}` hay valores de JavaScript que no sobreviven:
- `Infinity`, `-Infinity` y `NaN` se vuelven `null`;
- un `Date` se vuelve texto;
- `undefined` y las funciones desaparecen.

El nodo no da error: ejecuta otra consulta. Caso real: un filtro `{ $lt: ["$rate", Infinity] }` llega como `{ $lt: ["$rate", null] }`. En el orden de BSON ningún número es menor que `null`, así que no pasa ningún documento, y el nodo termina en verde sin escribir nada.

| Valor | Dentro de una expresión (`$expr`, `$set`, `$project`, `$group`…) | Dentro de un filtro de consulta (`$match` sin `$expr`) |
| :--- | :--- | :--- |
| `Infinity`, `-Infinity`, `NaN` | **lo convierte** en `{ $toDouble: "Infinity" }` (o `"-Infinity"`, `"NaN"`) y lo anota en la cabecera del `query` | nodo vacío: en un filtro no hay expresión que lo sustituya |
| `Date` | nodo vacío (§1.4) | nodo vacío (§1.4) |
| `undefined`, funciones, expresiones regulares, `NumberDecimal`/`ObjectId`… de mongosh | nodo vacío | nodo vacío |

Cuando deja el nodo vacío, el aviso dice dónde está el valor; por ejemplo, `pipeline[1].$match.$expr.$and[5].$lt[1]`. Se corrige en la forma de desarrollo.

### 1.4 Lo que deja con el nodo vacío

En estos casos, el ejecutor lleva el nodo vacío de antes (`NoOp_<operación>_<tipo>`) y `build_project.js` da un aviso con el motivo. La operación se hace a mano en n8n (§2), o espera a que el generador la cubra:

- **Una fecha en el pipeline** (`Date`), sea en una expresión o en un filtro. Casi siempre es la fecha de la corrida (la `D` del estándar). El generador todavía no la sustituye por la del log (plan `CABECERA-GENERADOR`, §3), y convertirla la dejaría fija en el valor de ejemplo. Hasta el 2026-12-01 la convertía, y ese fallo se corrigió. Una fecha escrita como texto (`"2026-03-01"`) no se puede distinguir de otro texto: se queda fija, sin aviso.
- **Una escritura fuera del pipeline**, como un borrado previo (`deleteMany`) u otra.
- **Más de un `aggregate`** en el archivo.
- **Una operación compuesta** (una carpeta con piezas `a_`, `b_`…).
- **Un archivo `.js` o `.json`**: solo adapta los `.mongodb`.
- **Un valor de §1.3** que no tiene conversión.

Además avisa, sin dejar el nodo vacío, si el pipeline no termina en `$merge` o `$out`, porque entonces el nodo no escribe nada.

## 2. En n8n, mientras el generador no lo hace

Así se resuelven en el nodo de n8n hecho a mano los casos de §1.4. Este es el lado n8n, que es de dataFAST. La forma de desarrollo no cambia.

### 2.1 Parámetros

En el nodo, los parámetros se leen **siempre de un nodo con nombre**, nunca de `$json`. Delante de la operación puede haber un borrado o un IF, y un nodo con *Always Output Data* entrega un ítem vacío: `$json` ya no es lo que se espera.

| Parámetro | En el nodo de n8n |
| :--- | :--- |
| la fecha de la corrida | `$('Code_PrepareRunning').first().json.operationConfig.operationSpecificDate`, o el nodo de parámetros de fecha del proceso |
| la partición (`parallelBatchCount > 1`) | `$('Code_PrepareRunning').first().json.operationConfig.parallelizationValue` |
| un valor que sale de otra consulta | `$('Nodo_Lectura').first().json.campo`, con su valor por defecto (`?? null`) |

En el ejecutor generado, `operationConfig` es el documento del log que despachó el splitter. `customParameters` de la llamada **no llega** al ejecutor: el orquestador no lo guarda en el log.

### 2.2 Fechas en el nodo

- Si el campo guarda la fecha como texto (`"YYYY-MM-DD"`), no hay nada que convertir.
- Si el campo es BSON `date`, `new Date(...)` no sirve. El nodo MongoDB lee la consulta como JSON: un `Date` llega como texto y en un filtro directo no hay forma de escribir una fecha. Se compara dentro de `$expr`, con `$dateFromString` sobre la fecha del log, y se revisa con `explain` que el índice se siga usando:

  ```javascript
  { $match: { $expr: { $eq: ["$campoFecha", { $dateFromString: { dateString: $('Code_PrepareRunning').first().json.operationConfig.operationSpecificDate } }] } } }
  ```

- Las fechas que dataFAST escribe en logs y métricas son siempre BSON `date`.

### 2.3 Borrado previo, ventanas y condiciones de calendario

- **Borrado previo** (reprocesar un día sin duplicar): un nodo de borrado aparte antes de la operación, con el mismo envoltorio y un objeto (`={{ JSON.stringify({ ... }) }}`).
- **Ventana de varios días**: las fechas de la ventana salen de la fecha de la corrida, nunca de `$$NOW`. O se calculan en un nodo de parámetros y se pasan como valores, y así el primer `$match` usa el índice, o se derivan dentro del pipeline (`$dateSubtract`, `$dateTrunc`).
- **Condición de calendario** (solo los domingos, solo a fin de mes): un nodo IF antes de la operación, que lee el indicador del nodo de parámetros de fecha.

### 2.4 Operaciones compuestas

Una operación con piezas sigue siendo una fila del blueprint. En n8n es una cadena de nodos dentro de su rama del ejecutor, en el orden de las piezas.

## 3. Lo que respondió la plantilla y lo que falta en el generador

Las cuatro peticiones que estaban aquí las respondió la plantilla en su commit 650c871 (`docs/standards/operation-development.md` y `traceability-metadata.md`). Ya son reglas del estándar, no peticiones:

| Petición | Lo que dice ahora el estándar | Lo que hace hoy el generador | Lo que falta |
| :--- | :--- | :--- | :--- |
| 1. Las constantes de la herramienta | `const TOOL = "manual";`, `const RUN_ID = null;` y, si hay modo de prueba, `const MODE = "run";`. Toda la trazabilidad sale de ellas (el blame, el historial y los campos de autoría), nunca de literales. `version` del blame es texto | Las sustituye (§1.2) y avisa si un blame no sale de ellas | Nada |
| 2. La fecha de la corrida | Se llama `D`: `const D = new Date("2026-11-01T00:00:00Z");`. Las fechas derivadas se calculan en el pipeline desde `D` (`$dateSubtract`, `$dateTrunc`). Toda comparación con una fecha, y con `Infinity` o `NaN`, va dentro de `$expr` | Convierte `Infinity` y `NaN` (§1.3). Con una fecha deja el nodo vacío (§1.4) | Sustituir `D` por la fecha del log |
| 3. Una escritura por operación | Una sola llamada `aggregate` por operación o por pieza; la que escribe termina en `$merge` | Toma esa única llamada; con más de una, nodo vacío; avisa si no termina en `$merge` u `$out` | Nada |
| 4. Lo que va fuera del pipeline | La cabecera tiene forma fija: `// Parámetros: D <- fecha de la corrida · rates <- pieza a_exchange_rates`, `// Cadencia: diaria \| semanal (<día>) \| fin de mes \| catálogo` y `// Borrado previo: ninguno \| <colección> { <filtro> }` (nunca un filtro vacío) | No lee la cabecera. Un `deleteMany` en el archivo deja el nodo vacío (§1.4) | Leer y validar la cabecera; crear el borrado previo y la condición de calendario |

Lo que falta (la sustitución de `D`, la lectura de la cabecera, el borrado previo y la cadencia) está planificado en `plans/2026-12-02-cabecera-operacion-generador_plan.md` (`CABECERA-GENERADOR`). Se implementa lo que el usuario apruebe de ese plan; hasta entonces, el generador hace lo que describe §1 y esos casos se resuelven a mano en n8n (§2).

Dos orígenes de parámetro de la línea `Parámetros` siguen fuera del generador incluso con ese plan: `pieza <letra>_<nombre>` (las operaciones compuestas siguen con el nodo vacío) y `operación <NN>_<nombre>` (el valor sale de lo que escribió otra operación, y el nodo que lo lee se hace a mano, §2.1). El generador los reconocerá y avisará.

Las operaciones escritas antes del 650c871 no traen las líneas `Cadencia` y `Borrado previo`, y su línea `Parámetros` no tiene la forma `<-`. Por ejemplo, `00_bcv_rates` del piloto. Qué hace el generador con ellas también lo decide el plan.

## 4. Base de la evaluación

El 2026-11-26 se compararon las 33 operaciones de desarrollo de un proyecto real con su archivo n8n y con los 30 nodos desplegados (las 3 restantes no tenían workflow). Se contó cada transformación por par. La herramienta de conversión de ese proyecto solo cambiaba unos marcadores de texto; el envoltorio, los parámetros y el resto se hacían a mano.

| Transformación | Tipo | Observado |
| :--- | :--- | :--- |
| Envoltorio `={{ JSON.stringify(...) }}` | Mecánica | 30 de 30 |
| Trazabilidad: literales → `$workflow` / `$execution` | Mecánica | 28 de 30 |
| Parámetros de fecha → nodo de parámetros, con nombres de un contrato fijo | Mecánica con contrato | 27 |
| Colección del nodo | Mecánica | 30 de 30 |
| *Always Output Data* | Mecánica (siempre) | 30 de 30 |
| Partición en paralelo, si está marcada | Mecánica | 2 |
| Ventana con constantes calculadas fuera | Mecánica | 9 |
| Parámetros que salen de otra consulta (nombre, nodo de origen, valor por defecto) | **Revisión** | 4, con nodos de lectura y de validación creados a mano |
| Fechas BSON → `$expr` + `$dateFromString` (cuál literal es D, D-1…) | **Revisión** | 2 |
| Borrado previo o poda | **Revisión** | 9 con nodo de borrado; en otras 9 el comentario lo promete y el workflow no lo tiene |
| Condición de calendario (IF) | **Revisión** | 4 |
| Operación compuesta como cadena | **Revisión** | 4 ramas |
| Valores por defecto `??` | **Revisión** | 2 |

Resultado: 27 de 30 operaciones se adaptaron solo con reglas mecánicas, y en ninguna cambió la lógica de negocio. Los casos de revisión tienen una causa común: el requisito vivía en comentarios de texto libre. De ahí salen las peticiones 2 y 4 de §3.
