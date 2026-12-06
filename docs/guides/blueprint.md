# El blueprint de un proceso (`blueprint.csv`)

Qué lleva el `blueprint.csv` de un proceso, columna por columna: qué es, qué valores admite, qué pasa si la dejas vacía, qué valor usar y qué hace dataFAST con ella al ejecutar. Lo lee `deploy/build/build_project.js`, junto con las carpetas del proceso, para generar `Datafastprocess.json` y los workflows del proceso ([`deploy/README.md`](../../deploy/README.md)).

## El archivo

- Uno por proceso: `src/<módulo>/<proceso>/dataFAST/blueprint.csv`. Un proceso es de dataFAST si tiene ese archivo.
- CSV con **coma** como separador, UTF-8 y una fila de cabecera. Una celda con comas va entre comillas dobles: una lista de dependencias (`"00_a,00_b"`) o una descripción. No lo abras ni lo guardes con Excel, que cambia el separador.
- **Una fila por operación.** Las filas dan el orden de las operaciones en `Datafastprocess` y en el ejecutor, pero no deciden cuándo corre cada una: eso lo deciden las dependencias. Lo más claro es seguir el orden de `operations/mongo/`.
- Las columnas **de proceso** basta con ponerlas en la primera fila; en las demás, vacías. Si otra fila trae un valor distinto, se usa el primero no vacío y se avisa.
- El orden de las columnas da igual. Una columna desconocida se ignora con un aviso.

**No van en el blueprint**, porque salen de otro sitio. Si aparecen, el generador falla:

| Columna | De dónde sale |
| :--- | :--- |
| `processName` | el nombre de la carpeta del proceso. Se admite solo si coincide con ella |
| `moduleName` | el nombre de la carpeta del módulo. Se admite solo si coincide con ella |
| `webhookUrl` | la calcula el despliegue con el `N8N_BASE_URL` de la rama y el `processType` (ver [el lanzador](#processtype-y-el-lanzador)) |
| `createAt`, `createdAt`, `updateAt` | las pone el despliegue al sembrar `Datafastprocess` |
| `createBy`, `createdBy`, `updateBy` | las pone el generador |

El nombre de la carpeta del proceso es el `processName`: tiene que ser único en el proyecto y usar solo letras, números y `_ . - :`, porque `dataFAST` rechaza cualquier otro carácter en la entrada (`Code_RouteEntryMode`). También es la ruta del webhook de su ejecutor.

## Columnas de operación

| Columna | Qué es | Valores | Si va vacía | Recomendado |
| :--- | :--- | :--- | :--- | :--- |
| `operationName` | La operación. Es el nombre de su archivo en `operations/mongo/` sin la extensión, o el de su carpeta si es compuesta. | `NN_nombre`, único en el proceso | error | — |
| `operationType` | Una etiqueta del tipo de trabajo. | texto: `aggregation` o `code` | `aggregation` | `aggregation` |
| `processStage` | La etapa de la operación dentro del proceso, como documentación. | entero ≥ 1 | `1` | `1` sin dependencias; si no, la mayor etapa de sus dependencias + 1 |
| `dependencies` | Las operaciones del mismo proceso que tienen que terminar antes. | `operationName` separados por coma | ninguna | las que de verdad leen su salida |
| `parallelBatchCount` | En cuántas partes se divide la operación. | entero ≥ 1 | `1` | `1` |
| `retryAttempts` | Cuántos reintentos manuales admite la operación. **Obligatoria.** | entero ≥ 0 (`0`: ningún reintento) | **error** | `3` |
| `isActive` | Si la operación corre. | `true` / `false` | `true` | `true` |

Qué hace dataFAST con cada una:

- **`operationName`**: es la ruta de la operación en el Switch del ejecutor (`Switch_RouteOperation`), el nombre de su nodo (`MongoDB_<operationName>`) y de su workflow de prueba (`test/<operationName>.json`), el `operationName` de sus logs y el nombre que se da en un reintento `RETRY_GROUP`. El generador comprueba que cada fila tiene su operación en `operations/mongo/` y cada operación su fila.
- **`operationType`**: dataFAST no lo usa al ejecutar. Solo da nombre al nodo vacío `NoOp_<operación>_<tipo>` cuando el generador no puede adaptar la operación. Para las operaciones de `operations/mongo/`, `aggregation`.
- **`processStage`**: dataFAST **no ordena por etapa**: una operación se lanza cuando sus dependencias terminan (`Code_EvaluateDependencies` en `dataFAST`). La etapa sirve para leer el blueprint, y el generador avisa si una operación depende de otra de su misma etapa o de una posterior.
- **`dependencies`**: el generador da error si una dependencia no existe en el proceso o si hay un ciclo. Al ejecutar, una operación pasa a la cola cuando todas sus dependencias están `COMPLETED` o `SKIPPED`. Las operaciones sin dependencias salen a la vez, y el splitter las despacha de una en una. Si una operación falla, las que dependen de ella no corren, y el proceso termina en `FAILED` cuando ya no queda nada en curso ni listo para lanzar.
- **`parallelBatchCount`**: con N > 1, dataFAST crea N logs de la operación (`parallelizationValue` de 0 a N-1) y llama al ejecutor una vez por cada uno. La operación tiene que repartir su trabajo según ese valor. **Con las operaciones de `operations/mongo/`, deja `1`**: el nodo que genera `build_project.js` no lee `parallelizationValue`, así que con N > 1 la misma operación correría N veces sobre todos los datos.
- **`retryAttempts`**: es el límite de **reintentos manuales** de la operación. dataFAST no reintenta solo. Un reintento se pide con `POST /webhook/datafast-entry`, con el `processCustomId` de la corrida y `mode`: `RETRY_FULL` repite lo que quedó `FAILED`, `RUNNING` o `QUEUED` (y se rechaza con 409 mientras la corrida sigue en marcha), y `RETRY_GROUP` repite las `operations` que indiques. Cada reintento suma 1 al `retryCount` de cada log que reinicia. Si algún log a reiniciar tiene ya `retryCount >= retryAttempts`, dataFAST rechaza **todo** el reintento con **HTTP 409** («Reintentos agotados», `Code_ValidateAndPrepareReset`). **Con `0`, ningún reintento es posible**: solo queda lanzar el proceso de nuevo, que es otra corrida con otro `processCustomId`. Una operación de `operations/mongo/` termina en un `$merge` (T47) y repetirla no duplica nada, así que `3` es un buen valor. `0` es para prohibir los reintentos a propósito, en una operación que no se puede repetir.
- **`isActive`**: con `false` (o `0`), el log de la operación nace `SKIPPED`: no corre, y cuenta como terminada para las que dependen de ella. Sirve para apagar una operación sin borrarla. Cualquier otro valor cuenta como `true`.
- **Cuándo corre una operación (su cadencia) no va en el blueprint:** sale de la línea `Cadencia` de la cabecera de la operación (`diaria`, `semanal (<día>)` o `fin de mes`), y `build_project.js` la lleva a `Datafastprocess` (`cadence`). En una fecha en que no le toca, su log nace `SKIPPED`, como con `isActive` en `false`, y cuenta como terminada para las que dependen de ella. Ver [`n8n-adaptation.md`](n8n-adaptation.md) §1.5.

**Ojo con `processStage` y `parallelBatchCount`.** Un valor que no es un entero, o un `0`, se toma como vacío, sin error. Así, `parallelBatchCount=dos` queda en `1` en silencio. Revisa el `Datafastprocess.json` generado.

**`retryAttempts` es obligatoria.** Si va vacía, falta la columna o el valor no es un entero ≥ 0, `build_project.js` da error y no genera nada. Cuántos reintentos admite una operación lo decide quien escribe el blueprint, también cuando es `0`. El workflow `dataFAST` usa `3` cuando el campo falta en `Datafastprocess` (`Code_PreExpandLogs`), pero con `build_project.js` nunca falta.

## Columnas de proceso

| Columna | Qué es | Valores | Si va vacía | Recomendado |
| :--- | :--- | :--- | :--- | :--- |
| `processType` | Cómo se lanza el proceso. | `DailyExecution`, `SequentialDates`, `Batch`, `Little`, `CollectionManagement` | `DailyExecution` | `DailyExecution` |
| `moduleStage` | La etapa del proceso dentro de su módulo. | entero ≥ 1 | `1` | la etapa del módulo |
| `version` | La versión del blueprint. | entero ≥ 1 | `1` | `1`; súbela al cambiar las operaciones, si quieres llevar la cuenta |
| `collectionName` | La colección de **entrada** del proceso, nunca la de salida. | nombre de colección | — | solo con `Batch` |
| `batchSize` | Cuántos documentos van en cada lote. | entero ≥ 1 | — | solo con `Batch` |
| `processDescription` | Qué hace el proceso. | texto (entre comillas si tiene comas) | — | una línea |

Qué hace dataFAST con cada una:

- **`processType`**: elige el lanzador (la sección siguiente). Un valor fuera de la lista da un aviso.
- **`moduleStage`**: `dataFAST_ModuleOrchestrator` corre las etapas de un módulo en orden ascendente. Lanza a la vez los procesos de la misma etapa y no pasa a la siguiente si alguno falla. El módulo es la carpeta `src/<módulo>/`.
- **`version`**: queda en `Datafastprocess`, pero dataFAST no la usa al ejecutar.
- **`collectionName`** y **`batchSize`**: los usa la plantilla `Batch`, y en un proceso `Batch` faltar una de las dos es un error. En los demás tipos, déjalas vacías: dataFAST no las usa.
- **`processDescription`**: queda en `Datafastprocess` para quien lo lea.
- `moduleStage`, `version` y `batchSize` tienen que ser enteros: otro valor es un error.

## `processType` y el lanzador

El `processType` decide qué workflow recibe el proceso cuando alguien lo lanza: el orquestador de módulos, el controlador de fechas, el panel de control o una llamada directa. El despliegue escribe en `Datafastprocess` la `webhookUrl` de ese lanzador, `<N8N_BASE_URL>/webhook/<ruta>` (`LAUNCHER_PATHS` en `deploy/deploy.py`). Esa es la URL que llaman `dataFAST_ModuleOrchestrator` y `dataFAST_sequential_dates_controller`.

| `processType` | Lanzador | Ruta | ¿Usa el ejecutor que genera `build_project.js`? |
| :--- | :--- | :--- | :--- |
| `DailyExecution` | `dataFAST` (core) | `datafast-entry` | **Sí**: `dataFAST` → `dataFAST_splitter` → `/webhook/<processName>`, el ejecutor `<PROJECT_CODE>_<módulo>_<proceso>` con el nodo de cada operación |
| `SequentialDates` | `dataFAST` (core), igual que `DailyExecution` | `datafast-entry` | **Sí**, igual. La secuencia de fechas no la da el tipo: la da quien llama a `dataFAST_sequential_dates_controller`, que despacha cada fecha a la `webhookUrl` del blueprint con cualquier tipo |
| `Batch` | `template_datafast_batch`, instanciada en el proyecto | `batch-controller` | No: la lógica de negocio va dentro de la plantilla |
| `Little` | `template_datafast_little`, instanciada en el proyecto | `datafast-little` | No: es una sola operación dentro de la plantilla |
| `CollectionManagement` | `dataFAST_collection_management_<database>` (core, una copia por base operativa) | `datafast-collection-management-<database>` | No: cada operación es una colección que purgar |

**Para un proceso con operaciones en `operations/mongo/`, usa `DailyExecution`.** Es el tipo cuyo lanzador llama al ejecutor generado. Con `Batch`, `Little` o `CollectionManagement`, el ejecutor se genera igual, pero no lo llama nadie, y las operaciones tienen que vivir en la plantilla correspondiente.

Un proceso `DailyExecution` se lanza solo con `POST /webhook/datafast-entry` y `{"processName": "<proceso>", "operationDate": "<fecha ISO>"}`. Un módulo entero, con `dataFAST_ModuleOrchestrator`.

## Ejemplo: un proceso con una operación

Proyecto con `PROJECT_CODE=DEMO` y una operación en `src/DMS/01_tasas/operations/mongo/00_tasas_demo.mongodb`. Su `src/DMS/01_tasas/dataFAST/blueprint.csv`:

```csv
operationName,operationType,processStage,dependencies,parallelBatchCount,retryAttempts,isActive,processType,moduleStage,version,processDescription
00_tasas_demo,aggregation,1,,1,3,true,DailyExecution,1,1,"Tasas de cambio por día y moneda"
```

`node .modules/dataFAST/deploy/build/build_project.js --project .` genera tres archivos:

- `dataFAST/Datafastprocess.json`, el documento del proceso. `processName` y `moduleName` salen de las carpetas, y los enteros van tipados:

  ```json
  {
    "processName": "01_tasas", "processType": "DailyExecution", "moduleName": "DMS",
    "moduleStage": { "$numberInt": "1" }, "version": { "$numberInt": "1" },
    "createBy": "dataFAST_build_project", "updateBy": "dataFAST_build_project",
    "operations": [
      { "operationName": "00_tasas_demo", "operationType": "aggregation", "processStage": { "$numberInt": "1" },
        "dependencies": [], "parallelBatchCount": { "$numberInt": "1" }, "retryAttempts": { "$numberInt": "3" }, "isActive": true }
    ],
    "processDescription": "Tasas de cambio por día y moneda"
  }
  ```

- `dataFAST/workflows/DEMO_DMS_01_tasas.json`, el ejecutor: webhook `/webhook/01_tasas` y el nodo `MongoDB_00_tasas_demo`.
- `dataFAST/test/00_tasas_demo.json`, el workflow de prueba `DEMO_DMS_01_tasas_test_00_tasas_demo`.

Al desplegar, `Datafastprocess` recibe además `webhookUrl = <N8N_BASE_URL>/webhook/datafast-entry`, `createAt` y `updateAt`.

Una segunda operación que lea lo que escribe la primera iría en una fila así. Las columnas de proceso quedan vacías:

```csv
01_resumen,aggregation,2,00_tasas_demo,1,3,true,,,,
```

Si dependiera de dos operaciones, la celda iría entre comillas: `"00_tasas_demo,00_monedas"`.

## Cómo se comprueba

```bash
node .modules/dataFAST/deploy/build/build_project.js --project . --process src/<módulo>/<proceso>   # genera; errores y avisos
# --process también acepta el nombre (01_transactions) o <módulo>/<proceso>, como deploy.py
node .modules/dataFAST/deploy/build/build_project.js --project . --check                           # lo versionado está al día
```

**Errores** (no genera nada):
- una columna que no va en el blueprint;
- una fila sin operación, o una operación sin fila;
- una dependencia que no existe, o un ciclo;
- un `processName` repetido en el proyecto;
- un `Batch` sin `collectionName` o sin `batchSize`;
- un `retryAttempts` vacío, o que no es un entero ≥ 0;
- un entero de proceso que no lo es;
- que falte `PROJECT_CODE`.

**Avisos**: una columna desconocida, un valor de proceso distinto en otra fila, una dependencia en la misma etapa o en una posterior, y un `processType` fuera de la lista.

Proyecto de ejemplo con dos procesos: [`tests/proyecto_dfa/`](../../tests/proyecto_dfa/README.md).
