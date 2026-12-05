# Adaptar una operación a n8n

**La forma de desarrollo de una operación la define la plantilla**, en dos estándares del proyecto:
- `docs/standards/operation-development.md`: la cabecera, los parámetros, el `$merge` y las operaciones compuestas.
- `docs/standards/traceability-metadata.md`: los campos de trazabilidad y el `blame_<operación>`.

Esta guía no define otra. Dice qué hace dataFAST con esa forma para llevarla a n8n:
- qué parte adapta su generador;
- qué convierte;
- qué deja con el nodo vacío;
- qué hace falta en n8n mientras tanto.

En §3 está lo que la plantilla respondió a las peticiones de esta guía (su commit 650c871) y cómo lo usa el generador desde el plan `CABECERA-GENERADOR`.

**La fuente es la forma de desarrollo.** Se edita esa y se regenera; nunca al revés. En un proyecto real, tres archivos de n8n editados por separado quedaron más viejos que su original de Compass.

**La forma n8n no se guarda aparte.** La genera `deploy/build/adapt_operation.js`, al que llama `build_project.js`, y vive solo en dos generados del proceso, en `src/<módulo>/<proceso>/dataFAST/` (T21 de la plantilla). En los dos es el mismo nodo:
- el ejecutor, `workflows/<PROJECT_CODE>_<módulo>_<proceso>.json`, con un nodo `MongoDB_<operación>` en la rama de cada operación;
- un workflow de prueba por operación, `test/<operación>.json` (en n8n, `<PROJECT_CODE>_<módulo>_<proceso>_test_<operación>`), con un disparador manual y ese nodo. Si la operación usa `D`, lleva antes `Set_RunDate` con la fecha de ejemplo; si tiene borrado previo, también lo lleva (§1.5).

El código del proyecto va delante de los dos nombres (T51 de la plantilla): ver [`deploy/README.md`](../../deploy/README.md#el-nombre-de-los-workflows-de-un-proceso-project_code). Las columnas del blueprint: [`blueprint.md`](blueprint.md).

`build_project.js --check` falla si alguno no está al día con `operations/mongo/`. El orden de trabajo es este:
1. `build_project.js` genera los dos workflows.
2. `deploy.py --only test` despliega los workflows de prueba.
3. En n8n se prueba la operación sola (*Test workflow*).
4. `deploy.py` despliega el proceso, con el mismo nodo.

## 1. Qué hace el generador

### 1.1 Cómo lee la operación

1. Lee la cabecera: `Parámetros`, `Cadencia` y `Borrado previo` (§1.5).
2. Sustituye las constantes de §1.2, si la operación las declara.
3. Ejecuta el archivo `.mongodb` en un contexto aislado de Node, con un `db` simulado. No conecta a ninguna base.
4. Toma la colección y el pipeline de la única llamada `aggregate` que hace el archivo, `$merge` incluido. La base no la toma: es la de la credencial del nodo.
5. Sustituye `D`, la fecha de la corrida, por la del log (§1.5).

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
| `D`, la fecha de la corrida | **la sustituye** por la fecha de `Set_RunDate` (§1.5) | nodo vacío: el estándar exige `$expr` |
| otra `Date` | nodo vacío (§1.4) | nodo vacío (§1.4) |
| `undefined`, funciones, expresiones regulares, `NumberDecimal`/`ObjectId`… de mongosh | nodo vacío | nodo vacío |

Cuando deja el nodo vacío, el aviso dice dónde está el valor; por ejemplo, `pipeline[1].$match.$expr.$and[5].$lt[1]`. Se corrige en la forma de desarrollo.

### 1.4 Lo que deja con el nodo vacío

En estos casos, el ejecutor lleva el nodo vacío de antes (`NoOp_<operación>_<tipo>`) y `build_project.js` da un aviso con el motivo. La operación se hace a mano en n8n (§2), o espera a que el generador la cubra:

- **Una fecha que no es `D`** (`Date`), sea en una expresión o en un filtro, y `D` en un filtro directo. Convertirla la dejaría fija en el valor de ejemplo: si es la fecha de la corrida, se escribe como `D`; si sale de ella, se calcula en el pipeline desde `D` (§1.5). Una copia (`new Date(D)`) tampoco es `D`. Una fecha escrita como texto (`"2026-03-01"`) no se puede distinguir de otro texto: se queda fija, sin aviso.
- **Una escritura fuera del pipeline**, como un `deleteMany` en el cuerpo. El borrado previo se declara en la cabecera y el generador lo crea (§1.5).
- **Más de un `aggregate`** en el archivo.
- **Una pieza de una operación compuesta** que cae en uno de estos casos (la operación entera queda con el nodo vacío; el aviso nombra la pieza y dice cómo se compone, §2.4).
- **Un archivo `.js` o `.json`**: solo adapta los `.mongodb`.
- **Un valor de §1.3** que no tiene conversión.

Además avisa, sin dejar el nodo vacío, si el pipeline no termina en `$merge` o `$out`, porque entonces el nodo no escribe nada.

**Una etapa que nombra una base es un error, no un nodo vacío** (`AJUSTES-PILOTO`, P7): `$merge: { into: { db, coll } }`, `$out: { db, coll }`, `$lookup` o `$graphLookup` con `from: { db, coll }` y `$unionWith: { db, coll }`, también dentro de un sub-pipeline. Un módulo trabaja con una sola base, la `database` de su `module.yaml` (regla de la plantilla, `naming-and-structure.md`), y en n8n el nodo trabaja en la base de su credencial; un `db` fijo, además, se saltaría el prefijo de `local`. `build_project.js` (también con `--check`) no genera nada y dice la etapa: la colección va en la base del módulo, sin `db`, o la operación va en un módulo cuya base sea esa.

### 1.5 La cabecera: la fecha de la corrida, el borrado previo y la cadencia

Desde el plan `CABECERA-GENERADOR` (2026-12-02), el generador lee la cabecera con la forma fija del estándar de la plantilla (§3):

```javascript
// Parámetros: D <- fecha de la corrida · MONEDAS <- constante
// Cadencia: semanal (lunes)
// Borrado previo: payments { day: D }
const D = new Date("2026-11-01T00:00:00Z");
```

**`D`, la fecha de la corrida.** El ejecutor tiene un nodo `Set_RunDate` entre `MongoDB_UpdateToRunning` y el Switch. Toma `operationConfig.operationSpecificDate` del log y lo deja en `D` como el día en UTC a las 00:00. Si no es una fecha, `D` queda vacío, para no romper las operaciones que no la usan. Cada `D` del pipeline que está dentro de una expresión pasa a ser:

```javascript
{ "$dateFromString": { "dateString": $('Set_RunDate').first().json.D } }
```

- **El workflow de prueba lleva el mismo `Set_RunDate`,** con la fecha de ejemplo de la operación. Se cambia en n8n antes de *Test workflow*, y el nodo de la operación es idéntico en los dos.
- **Las fechas derivadas,** como el día anterior o el inicio del mes, se calculan en el pipeline desde `D` (`$dateSubtract`, `$dateTrunc`) y no necesitan nada más.
- **`D` en un filtro directo** (`{ $match: { day: D } }`) deja el nodo vacío, con su ruta: el estándar exige `$expr`.

**El borrado previo.** `Borrado previo: <colección> { <filtro> }` se convierte en un nodo MongoDB *Delete*, `MongoDB_<operación>_BorradoPrevio`, con *Always Output Data*. En el ejecutor va en la rama de la operación (`Switch` → borrado → operación). En el workflow de prueba va entre `Set_RunDate` y la operación: la prueba también borra (decisión del usuario, 2026-12-02).

- **Las constantes:** el filtro se evalúa con las constantes de la operación.
- **`D` en el filtro:** `campo: D` pasa a `$expr` con `$eq`, y `campo: { $gte: D }` (o `$gt`, `$lt`, `$lte`, `$ne`) con ese operador.
- **Errores:** un filtro vacío, uno que no se puede evaluar, otra fecha en el filtro o `D` con otro operador son errores de `build_project.js`, que entonces no genera nada. Sin su borrado, reprocesar duplicaría.

**La cadencia.** `build_project.js` lleva la `Cadencia` de cada operación a `Datafastprocess`, en el campo `cadence` de la operación: `diaria`, `semanal (<día>)` o `fin de mes`. `dataFAST` la evalúa al expandir los logs contra la fecha de la corrida, en UTC. Si a la operación no le toca ese día, la marca `SKIPPED` con su motivo en `skipReason`: no se despacha y cuenta como hecha para las dependencias. Para correrla fuera de su día se nombra en un `RETRY_GROUP` (`docs/workflows/dataFAST_doc.md`). La plantilla quitó `catálogo` de su estándar: una operación que carga datos de referencia lleva una de las tres. `catálogo`, o cualquier otro valor, es un error.

**Los parámetros.** El origen `pieza …` lo resuelve el generador dentro de una operación compuesta (§2.4); fuera de una, da aviso. El origen `operación …` da aviso: el generador no lo crea, y en n8n se queda con su valor de ejemplo (§2.1). Con la forma nueva de la línea, también es un error que la cabecera y el cuerpo no coincidan:
- `D <- fecha de la corrida` sin `const D` en el cuerpo;
- `const D` sin esa línea;
- la fecha de la corrida con otro nombre que no sea `D`.

**Cabeceras viejas.** Una cabecera vieja es la de una operación escrita antes del estándar 650c871: le faltan las líneas `Cadencia` y `Borrado previo`, o su línea `Parámetros` no tiene la forma `<nombre> <- <origen>`. Dan un aviso y toman `Cadencia: diaria` y `Borrado previo: ninguno` mientras los proyectos se ponen al día (decisión del usuario, 2026-12-02). Su `const D`, si la tienen, también se sustituye.

## 2. En n8n, lo que el generador no hace

Así se resuelven en el nodo de n8n hecho a mano los casos de §1.4 y los parámetros que el generador no crea. Este es el lado n8n, que es de dataFAST. La forma de desarrollo no cambia.

### 2.1 Parámetros

En el nodo, los parámetros se leen **siempre de un nodo con nombre**, nunca de `$json`. Delante de la operación puede haber un borrado o un IF, y un nodo con *Always Output Data* entrega un ítem vacío: `$json` ya no es lo que se espera.

| Parámetro | En el nodo de n8n |
| :--- | :--- |
| la fecha de la corrida | `$('Set_RunDate').first().json.D`, la misma que usa el generador (§1.5) |
| la partición (`parallelBatchCount > 1`) | `$('Code_PrepareRunning').first().json.operationConfig.parallelizationValue` |
| un valor que sale de otra consulta | `$('Nodo_Lectura').first().json.campo`, con su valor por defecto (`?? null`) |

En el ejecutor generado, `operationConfig` es el documento del log que despachó el splitter. `customParameters` de la llamada **no llega** al ejecutor: el orquestador no lo guarda en el log.

### 2.2 Fechas en el nodo

- Si el campo guarda la fecha como texto (`"YYYY-MM-DD"`), no hay nada que convertir.
- Si el campo es BSON `date`, `new Date(...)` no sirve. El nodo MongoDB lee la consulta como JSON: un `Date` llega como texto y en un filtro directo no hay forma de escribir una fecha. Se compara dentro de `$expr`, con `$dateFromString` sobre la fecha del log, y se revisa con `explain` que el índice se siga usando:

  ```javascript
  { $match: { $expr: { $eq: ["$campoFecha", { $dateFromString: { dateString: $('Set_RunDate').first().json.D } }] } } }
  ```

- Las fechas que dataFAST escribe en logs y métricas son siempre BSON `date`.

### 2.3 Ventanas de varios días

Las fechas de la ventana salen de la fecha de la corrida, nunca de `$$NOW`. Se derivan dentro del pipeline desde `D` (`$dateSubtract`, `$dateTrunc`), y así el generador las cubre (§1.5). Hay que revisar con `explain` que el primer `$match` siga usando el índice.

El borrado previo y la condición de calendario ya no se hacen a mano: salen de la cabecera (§1.5).

### 2.4 Operaciones compuestas

Desde `AJUSTES-PILOTO` (P3) las compone el generador; antes quedaban con el nodo vacío. Una operación con piezas sigue siendo una fila del blueprint. En n8n es una cadena de nodos dentro de su rama del ejecutor, en el orden de las piezas.

**La forma.** Una carpeta `operations/mongo/<NN>_<nombre>/` con piezas `a_<nombre>.mongodb`, `b_<nombre>.mongodb`… Cada pieza tiene su cabecera y un solo `aggregate`, y se adapta como una operación (§1). La letra da el orden.

**Los nodos.**
- **La última pieza** es `MongoDB_<operación>`, el nombre de siempre de la operación: el ErrorHandler y las pruebas no cambian. Las demás son `MongoDB_<operación>_<pieza>`, por ejemplo `MongoDB_00_switch_reconciliation_a_rates`.
- **Comprobación:** detrás de cada pieza que otra lee va `Code_<operación>_<pieza>_Comprueba` (abajo).
- **Ejecutor:** `Switch → [borrado previo de a] → a → [comprobación de a] → [borrado previo de b] → b → … → cierre del log`.
- **Workflow de prueba:** `Trigger_Manual → Set_RunDate → la misma cadena`.

**Lo que una pieza pasa a otra.** La pieza que usa lo que devuelve otra lo declara en su línea `Parámetros`, `X <- pieza a_<nombre>`, y en el cuerpo:
- `const X = <ejemplo>;`: lo que devuelve esa pieza, en la forma JSON en que llega a n8n (fechas como texto). Un objeto si devuelve un documento; un array si devuelve varios.
- `X` se usa **exactamente una vez**, como `{ $literal: X }` (por ejemplo, en las `vars` de un `$let`). El generador cambia ahí el ejemplo por lo que devuelve el nodo de la pieza: `$('<nodo>').first().json` si el ejemplo es un objeto, o todos sus documentos si es un array.

**Si la pieza no devuelve lo esperado, la operación falla** (decisión del usuario, 2026-12-04). Con ningún documento, o con más de uno si el ejemplo es un objeto, su nodo de comprobación falla con un mensaje que nombra la pieza. La siguiente no corre, el ejecutor cae y el ErrorHandler sella el log `FAILED` con ese mensaje en `errorMessage`, por ejemplo «Operacion caida en su ejecutor: la pieza a_tasas de 01_convierte no devolvió documentos, así que b_aplica no corre (su parámetro TASAS sale de ella)». Nunca se pasa `{}`: escribiría con un valor vacío sin avisar. Si la pieza devuelve lo esperado, la comprobación deja un solo elemento y la pieza siguiente corre una vez.

La comprobación es un nodo Code y no la propia expresión por dos razones, vistas en n8n 1.89.0:
- **n8n se traga el error lanzado dentro de una expresión:** el nodo fallaba con «"undefined" is not valid JSON», sin decir la pieza.
- **El nodo Code parte el error en su primer `: `:** lo de antes va a `description`, que el ErrorHandler no lee. Por eso los mensajes no llevan `: `.

**Reglas que comprueba `build_project.js`** (si no se cumplen, es un error y no genera nada):
- el ejemplo aparece cero veces o más de una;
- falta `const X`;
- la pieza nombrada no existe o va después;
- **una pieza que otra lee no escribe** (`$merge`/`$out`), porque su nodo no devolvería documentos (no termina en `$merge`, y por eso no da el aviso de §1.4);
- dos piezas con la misma letra;
- **la cabecera es de la operación**: todas las piezas declaran la misma `Cadencia`, y la `D` de ejemplo, si la declaran, es la misma.

**`executeOnce`.** Un nodo que recibe varios elementos corre una vez por cada uno. Detrás de una pieza leída, la comprobación ya deja uno. Si una pieza ni se lee ni escribe, puede devolver varios documentos, y entonces el primer nodo de la pieza siguiente lleva *Execute Once*.

Una pieza que no se adapta (§1.4) deja la operación entera con el nodo vacío, y el aviso dice la pieza, el motivo y esta forma. Caso real: `00_switch_reconciliation` del piloto. El generador produce los mismos nodos y conexiones que el script que el piloto escribió para componerla (`compose_00_switch_reconciliation.js`), más el nodo que comprueba la pieza leída.

## 3. Lo que respondió la plantilla y lo que hace el generador

Las cuatro peticiones que estaban aquí las respondió la plantilla en su commit 650c871 (`docs/standards/operation-development.md` y `traceability-metadata.md`). Ya son reglas del estándar, no peticiones. El generador las usa desde el plan `CABECERA-GENERADOR` (2026-12-02):

| Petición | Lo que dice ahora el estándar | Lo que hace el generador |
| :--- | :--- | :--- |
| 1. Las constantes de la herramienta | `const TOOL = "manual";`, `const RUN_ID = null;` y, si hay modo de prueba, `const MODE = "run";`. Toda la trazabilidad sale de ellas (el blame, el historial y los campos de autoría), nunca de literales. `version` del blame es texto | Las sustituye (§1.2) y avisa si un blame no sale de ellas |
| 2. La fecha de la corrida | Se llama `D`: `const D = new Date("2026-11-01T00:00:00Z");`. Las fechas derivadas se calculan en el pipeline desde `D` (`$dateSubtract`, `$dateTrunc`). Toda comparación con una fecha, y con `Infinity` o `NaN`, va dentro de `$expr` | Sustituye `D` por la fecha del log, con `Set_RunDate` (§1.5). Convierte `Infinity` y `NaN` (§1.3). Con otra fecha deja el nodo vacío (§1.4) |
| 3. Una escritura por operación | Una sola llamada `aggregate` por operación o por pieza; la que escribe termina en `$merge` | Toma esa única llamada; con más de una, nodo vacío; avisa si no termina en `$merge` u `$out` |
| 4. Lo que va fuera del pipeline | La cabecera tiene forma fija: `// Parámetros: D <- fecha de la corrida · rates <- pieza a_exchange_rates`, `// Cadencia: diaria \| semanal (<día>) \| fin de mes` y `// Borrado previo: ninguno \| <colección> { <filtro> }` (nunca un filtro vacío). La plantilla quitó `catálogo` (2026-12-02) | Lee y valida la cabecera. Crea el borrado previo y lleva la cadencia a `Datafastprocess`, donde la evalúa `dataFAST` (§1.5) |

De los orígenes de parámetro de la línea `Parámetros`, `pieza <letra>_<nombre>` lo resuelve el generador en las operaciones compuestas desde `AJUSTES-PILOTO` (§2.4). Sigue fuera `operación <NN>_<nombre>`: el valor sale de lo que escribió otra operación, y el nodo que lo lee se hace a mano (§2.1). El generador lo reconoce y avisa.

Las operaciones escritas antes del 650c871 no traen las líneas `Cadencia` y `Borrado previo`, y su línea `Parámetros` no tiene la forma `<-`. Dan un aviso y toman `diaria` y `ninguno` (§1.5).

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
