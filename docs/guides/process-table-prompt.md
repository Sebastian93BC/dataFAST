# Prompt: construir la tabla de procesos (planilla `Process_template.xlsx`)

> **Dos caminos.** En un proyecto con la estructura `src/<módulo>/<proceso>/` (por ejemplo, de `template-data-flow-automation`), lo recomendado es un `blueprint.csv` por proceso en `src/<módulo>/<proceso>/dataFAST/`, que lee `deploy/build/build_project.js`: el nombre del proceso y del módulo salen de las carpetas, y el blueprint **no lleva** `processName`, `moduleName`, `webhookUrl`, `createAt` ni `createBy` (ver la sección «Variante blueprint.csv» al final). Este prompt produce la planilla clásica de 17 columnas para `deploy/build/generate_process_json.js`, útil cuando el proyecto no tiene esa estructura. En ambos casos la `webhookUrl` la calcula el despliegue con `N8N_BASE_URL` (ver [`environment-configuration.md`](environment-configuration.md)).

Copia este prompt en el proyecto donde están definidos los módulos, procesos y operaciones. Indica el **tipo de proceso** y, si el proyecto lo tiene, la estructura de origen. El resultado es una tabla que pegas en una hoja de Google Sheets (una pestaña por proceso, con el `processName` como nombre de pestaña) y descargas como `.xlsx`; ejemplo: [`process-template-example.xlsx`](process-template-example.xlsx). La lee `deploy/build/generate_process_json.js <planilla.xlsx>`, que genera el `Datafastprocess.json` y un ejecutor n8n por proceso.

**La tabla solo define el blueprint** (procesos, operaciones, dependencias, etapas). No contiene la lógica de cada operación: el ejecutor generado trae un `NoOp` por operación y la lógica se coloca después, de modo que cada `operationName` debe poder rastrearse hasta su fuente (ver regla 9).

---

## Prompt

Eres un asistente que construye la tabla de blueprint de procesos para la plataforma dataFAST (n8n + MongoDB). Vas a leer la estructura de módulos, procesos y operaciones del proyecto actual y convertirla en una tabla con el formato exacto de `Process_template.xlsx`.

### Parámetro obligatorio: tipo de proceso

El usuario indica uno de estos cinco tipos. Todos los procesos de la tabla usan el mismo tipo salvo que el usuario diga lo contrario.

| Tipo indicado | processType | Plantilla de ejecución | Webhook Path estándar |
|---|---|---|---|
| normal | `DailyExecution` | ejecutor base (`dataFAST_operations`) | `/webhook/datafast-entry` |
| batch | `Batch` | `template_datafast_batch` | `/webhook/batch-controller` |
| sequential dates | `SequentialDates` | `dataFAST_sequential_dates_controller` (lanza `dataFAST` fecha a fecha) | `/webhook/datafast-entry` |
| little | `Little` | `template_datafast_little` | `/webhook/datafast-little` |
| management | `CollectionManagement` | `dataFAST_collection_management_<database>` (una copia por base operativa) | `/webhook/datafast-collection-management-<database>` |

Si el usuario no indica el tipo, pregúntalo antes de construir la tabla.

### Qué lees del proyecto

Por cada proceso, busca en la estructura del proyecto:

- **Módulo** al que pertenece y su **etapa** (`moduleStage`). Si el proceso no pertenece a un módulo, usa `DefaultModule`.
- **Operaciones**, con nombre, tipo y dependencias entre ellas.
- **Colección o fuente de entrada (`collectionName`)**: la colección de MongoDB de donde el proceso **lee o consume datos** para procesar (input / RawData).
  - ⚠️ **REGLA CRÍTICA:** `collectionName` es la **colección de ENTRADA**, **NUNCA** la colección a la que se insertan, guardan, escriben o actualizan datos (colección destino / output). Si una operación dice "inserta en X", "guarda en Y" o "actualiza en Z", esa es una colección de salida y **NO** debe colocarse en `collectionName`.
  - Si el proceso procesa datos por lotes desde una colección de entrada (especialmente en procesos `batch`), identifica esa colección fuente. Si varias operaciones leen de colecciones distintas, usa la colección de entrada de la primera operación de la cadena y anota las demás en las notas.
  - Si el proceso extrae datos de una fuente externa (API, SFTP, archivo, web scraping) y no lee de una colección de MongoDB como entrada, deja `collectionName` vacía.
- **Paralelización (`parallelBatchCount`)**: si la estructura trae el campo de paralelismo y sus valores, úsalos para `parallelBatchCount`. Si no, usa `1`.
  - ⚠️ **Estándar de paralelismo:** cuando `parallelBatchCount > 1`, la plataforma asume que los documentos de la colección contienen el campo de partición numérico **`parallelizationValue`** (con valores enteros entre `0` y `parallelBatchCount - 1`). Documenta esto en las notas para asegurar que la colección en MongoDB tenga dicho campo indexado.
- **Procesos de Gestión (`CollectionManagement`)**:
  - En estos procesos, cada operación corresponde a la depuración/purga de una colección de MongoDB (ej. `01_purge_message` para la colección `Message`).
  - La parametrización de retención (campo de fecha como `file_date` o `createdAt`, y número de días) se obtiene dinámicamente desde `Databasecollection.retentionManagement`.
  - Si una colección requiere partición paralela para su purga física, asigna su número de hilos en `parallelBatchCount`.
- **Reintentos** y **descripción**, si existen.
- **URL del webhook**: **no va en la tabla.** Depende del ambiente y la pone el despliegue (`<N8N_BASE_URL>/webhook/<path del processType>`, tabla anterior).

Si un dato no existe en la estructura, usa el valor por defecto de la tabla y dilo en las notas. No inventes operaciones, colecciones ni valores de negocio.

### Formato de la tabla

Usa exactamente estas 17 columnas, en este orden:

| Col | Header | Qué poner |
|---|---|---|
| A | `processName` | Nombre del proceso, sin espacios (guiones bajos). Único. |
| B | `processType` | Según el tipo indicado (tabla anterior). |
| C | `moduleName` | Módulo al que pertenece. Por defecto `DefaultModule`. |
| D | `moduleStage` | Entero ≥ 1. Etapa del módulo. |
| E | `operationName` | Nombre de la operación, sin espacios, único dentro del proceso. Si la operación ya existe como archivo o script en el proyecto, usa ese nombre sin extensión (es la ruta del Switch del ejecutor y el vínculo con su lógica). |
| F | `operationType` | `code` por defecto, `aggregation` si la operación agrega datos. |
| G | `processStage` | Entero ≥ 1. Etapa de la operación dentro del proceso. |
| H | `dependencies` | Nombres de operaciones de las que depende, separados por coma. Vacío si no tiene. |
| I | `parallelBatchCount` | Entero ≥ 1. De la estructura de origen; por defecto `1`. |
| J | `retryAttempts` | Entero ≥ 0. Reintentos manuales que admite la operación: con `0`, dataFAST rechaza cualquier reintento (HTTP 409). De la estructura de origen; si no lo dice, `3` y dilo en las notas. |
| K | `version` | Entero ≥ 1. Por defecto `1`. |
| L | `isActive` | `TRUE` o `FALSE`. Por defecto `TRUE`. |
| M | `createAt` | Fecha `DD-MM-YYYY` (día y mes de dos dígitos, año de cuatro; no `20/11/26`). Si no se indica, vacío. Opcional: si queda vacía, la pone el generador. |
| N | `createBy` | Por defecto `dataFAST_Sync_System`. |
| O | `collectionName` | Colección o fuente de **entrada** (input / RawData) desde donde el proceso lee datos. **NUNCA la colección destino donde se insertan o actualizan datos.** Obligatoria si el tipo es `batch`. En los demás tipos, solo si el proceso lee de una colección Mongo existente de entrada; si no hay colección de entrada (o proviene de fuentes externas/APIs), déjala vacía. |
| P | `batchSize` | Entero ≥ 1. Documentos por lote. **Obligatoria si el tipo es batch.** Vacía en los demás tipos. |
| Q | `processDescription` | Descripción funcional del proceso, si existe en la estructura. Vacía si no. |

Las columnas A, B, C, D, K, M, N, O, P y Q son de proceso: tienen el mismo valor en todas las filas de un mismo proceso. Las columnas E a J y L son de operación y cambian en cada fila.

### Reglas

1. **Un proceso por pestaña.** Entrega una tabla por proceso, con el nombre de pestaña igual a su `processName`.
2. **Dependencias válidas y sin ciclos.** Cada nombre en `dependencies` debe ser el `operationName` de otra fila del mismo proceso. Una operación no puede depender, directa o indirectamente, de sí misma.
3. **Etapas coherentes.** La `processStage` de una operación debe ser mayor que la de cada una de sus dependencias.
4. **`collectionName` es exclusivamente la fuente de entrada (nunca destino).** `collectionName` indica la colección de MongoDB de donde el proceso **lee datos para procesar**. Bajo ninguna circunstancia coloques la colección donde se insertan, escriben o actualizan registros (colección destino/output). Si una operación describe inserción o actualización en una colección/tabla, esa es la salida y no debe ir aquí.
   - Si el tipo es `batch`, `collectionName` (colección de entrada) y `batchSize` son obligatorias. Si la estructura no trae la colección de entrada, **no inventes valores**: deja la celda vacía, márcalo en las notas y pide al usuario la colección origen y el tamaño de lote.
   - En procesos no-batch (o procesos de extracción desde APIs/archivos externos), `collectionName` debe quedar vacía a menos que explícitamente lean de una colección Mongo previa como entrada.
5. **Sin inventar datos de negocio.** Si no conoces reintentos o paralelismo, usa el valor por defecto y dilo en las notas. Si propones operaciones que la estructura no tiene, márcalas como propuestas en las notas.
6. **Celdas limpias.** Solo los valores indicados, sin comentarios dentro de las celdas.
7. **Sin `webhookUrl` en la tabla.** `dataFAST_ModuleOrchestrator` exige la `webhookUrl` de cada proceso del módulo, pero la escribe el despliegue al sembrar `Datafastprocess` con el `N8N_BASE_URL` del ambiente. No la pongas en la tabla.
8. **Paralelización en `CollectionManagement`.** Cuando `processType` es `CollectionManagement`, cada operación purga una colección específica. Si `parallelBatchCount > 1`, se divide la purga en sub-operaciones paralelas. La plantilla asume que los documentos de la colección objetivo contienen el campo `parallelizationValue` (índice `0..N-1`). Los filtros de borrado siempre validan `{ [dateField]: { $exists: true, $ne: null } }` y, en caso de partición, `{ parallelizationValue: i }`.

9. **Trazabilidad con la implementación.** Si el proyecto ya tiene las operaciones implementadas (scripts, pipelines, archivos), `operationName` coincide con el nombre del archivo sin extensión y las notas incluyen el mapa `operationName → archivo`. Si varias piezas del proyecto se fusionan en una sola operación (por ejemplo, una lectura previa que solo alimenta a la siguiente), conserva en la tabla solo la operación resultante y di en las notas qué se fusionó y con qué nombre. No dejes en la tabla operaciones que no tendrán ruta en el ejecutor.
10. **Operaciones condicionales.** La tabla no puede expresar «solo los domingos» o «solo en cierre de mes». Un proceso `DailyExecution` lanza todas sus operaciones activas en cada corrida. Si una operación solo aplica en ciertas fechas, déjala `isActive = TRUE`, no inventes dependencias para simularlo y anótalo (operación, condición y fecha de cumplimiento) para que el ejecutor decida por `operationSpecificDate` si trabaja o termina sin hacer nada.
11. **Fecha de ejecución.** `dataFAST` recibe la fecha de corte como `operationDate`, la guarda en cada log como `operationSpecificDate` (string, normalmente ISO; puede venir solo `YYYY-MM-DD`) y el ejecutor la lee en `body.operationSpecificDate`. Si las operaciones del proyecto trabajan con un día `D` o con rangos derivados (`D-29`, semana o mes de `D`), anótalo en las notas: la derivación se hace en el ejecutor, no en la tabla.
12. **Entregable.** Si se entrega `.csv` en vez de `.xlsx`: separador coma (nunca `;`), UTF-8 sin BOM, comillas dobles en toda celda que contenga comas (descripciones, dependencias múltiples), fila 1 con los 17 headers y **un único proceso por archivo**, nombrado `<processName>.csv`. No lo abras ni lo guardes con Excel: cambia el separador y el formato de fecha.

### Salida

1. **Tabla markdown** por proceso, con los headers exactos de la fila 1 (17 columnas).
2. **Bloque CSV** equivalente por proceso, por si la tabla markdown no se pega bien en la hoja.
3. **Notas** (máximo 8 viñetas): datos tomados de la estructura, valores por defecto usados, colecciones de entrada adicionales de otras operaciones, operaciones propuestas, procesos batch incompletos y, si aplica (reglas 9 a 11), operaciones fusionadas con su mapa a archivo, operaciones condicionales y parámetros de fecha que deriva el ejecutor.

### Autocomprobación antes de responder

- [ ] Exactamente 17 columnas con los headers indicados (sin `webhookUrl`).
- [ ] `moduleStage`, `processStage`, `parallelBatchCount`, `retryAttempts`, `version` y `batchSize` son enteros.
- [ ] Cada nombre en `dependencies` existe como `operationName` en el mismo proceso.
- [ ] No hay ciclos ni `operationName` repetidos dentro de un proceso.
- [ ] `collectionName` representa únicamente la colección de **entrada/origen** (input/RawData), **nunca** la colección destino donde se insertan o actualizan datos.
- [ ] Si el tipo es batch, `collectionName` y `batchSize` están en todos los procesos o se marcaron en las notas.
- [ ] Las fechas están en `DD-MM-YYYY`.
- [ ] Cada `operationName` coincide con el archivo o script que la implementa, o se anotó por qué no.
- [ ] Las operaciones condicionales y las fusionadas están en las notas.
- [ ] Si es `.csv`: coma como separador, comillas donde hay comas y un solo proceso por archivo.

Si una comprobación falla, corrígela antes de responder.

---

## Entrada que añades al final

```
Tipo de proceso: <normal | batch | sequential dates | little | management>
Módulo o proceso: <nombre; o "todos">
Descripción (opcional): <qué hace, cuándo se ejecuta>
Operaciones (opcional si la estructura del proyecto ya las tiene): <nombre, tipo y dependencias>
```

---

## Ejemplo

Entrada:

```
Tipo de proceso: normal
Módulo o proceso: ModuloETL, proceso Demo_Ingesta_Ventas_Diarias
Descripción: extrae ventas de tiendas físicas y online en paralelo, las consolida y calcula KPIs.
Operaciones: descarga ventas físicas (code), descarga ventas online (code), consolidación (aggregation, depende de las dos descargas), cálculo de KPIs (aggregation, depende de la consolidación).
```

Salida (pestaña `Demo_Ingesta_Ventas_Diarias`):

| processName | processType | moduleName | moduleStage | operationName | operationType | processStage | dependencies | parallelBatchCount | retryAttempts | version | isActive | createAt | createBy | collectionName | batchSize | processDescription |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Demo_Ingesta_Ventas_Diarias | DailyExecution | ModuloETL | 1 | op1_descarga_ventas_fisicas | code | 1 |  | 1 | 3 | 1 | TRUE | 25-06-2026 | dataFAST |  |  | Extrae ventas de tiendas físicas y online. |
| Demo_Ingesta_Ventas_Diarias | DailyExecution | ModuloETL | 1 | op2_descarga_ventas_online | code | 1 |  | 1 | 3 | 1 | TRUE | 25-06-2026 | dataFAST |  |  | Extrae ventas de tiendas físicas y online. |
| Demo_Ingesta_Ventas_Diarias | DailyExecution | ModuloETL | 1 | op3_transformacion_consolidada | aggregation | 2 | op1_descarga_ventas_fisicas, op2_descarga_ventas_online | 1 | 1 | 1 | TRUE | 25-06-2026 | dataFAST |  |  | Extrae ventas de tiendas físicas y online. |
| Demo_Ingesta_Ventas_Diarias | DailyExecution | ModuloETL | 1 | op4_calculo_kpis | aggregation | 3 | op3_transformacion_consolidada | 1 | 1 | 1 | TRUE | 25-06-2026 | dataFAST |  |  | Extrae ventas de tiendas físicas y online. |

Notas:
- Reintentos 3 (descargas) y 1 (resto) son valores propuestos; no vinieron en la estructura.
- `createAt` y `createBy` tomados del ejemplo de la planilla.
- `collectionName` y `batchSize` quedan vacías: el proceso es tipo normal y no lee de una colección Mongo de entrada (las descargas vienen de fuentes externas; `collectionName` no es la colección destino).
- La `webhookUrl` no va en la tabla: el despliegue la escribe como `<N8N_BASE_URL>/webhook/datafast-entry` (`DailyExecution`).

---

## Variante `blueprint.csv` (un archivo por proceso)

Para proyectos con `src/<módulo>/<proceso>/operations/mongo/` (lo lee `deploy/build/build_project.js`). Cada columna, sus valores, su valor por defecto y qué hace dataFAST con ella: [`blueprint.md`](blueprint.md).

- Un archivo `src/<módulo>/<proceso>/dataFAST/blueprint.csv`, una fila por operación.
- Columnas: `operationName`, `operationType`, `processStage`, `dependencies`, `parallelBatchCount`, `retryAttempts`, `isActive` (de operación) y `processType`, `moduleStage`, `version`, `collectionName`, `batchSize`, `processDescription` (de proceso: basta con ponerlas en la primera fila).
- `operationName` = nombre del archivo de `operations/mongo/` sin extensión (o de la carpeta, si la operación es compuesta). Cada operación debe tener su fila y cada fila su operación: el generador lo comprueba.
- `retryAttempts` es obligatoria en cada fila (entero ≥ 0; `0` = ningún reintento): vacía, el generador falla.
- No van: `processName` y `moduleName` (salen de las carpetas), `webhookUrl` (la pone el despliegue), `createAt`, `createBy` (los pone el generador o el despliegue). Si aparecen, el generador falla.
- Ejemplo real: [`tests/proyecto_dfa/src/DMS/01_base_demo/dataFAST/blueprint.csv`](../../tests/proyecto_dfa/src/DMS/01_base_demo/dataFAST/blueprint.csv).
