# Plan: prompt portable de tabla de procesos con tipo de proceso y colección origen

**Estado:** En Progreso (pendiente de aprobación)

## Contexto

El prompt `guides/prompt_generar_tabla_process_template.md` se usará en otros proyectos. Esos proyectos ya tienen módulos, procesos y operaciones definidos, y Claude tiene acceso a ellos. Para cada operación puede saber de qué colección parte, y a veces tiene el campo de paralelización con sus valores.

El usuario indica el tipo de proceso al invocar el prompt, con uno de cinco valores: `normal`, `batch`, `sequential dates`, `little` o `management`. El prompt se copia desde este repo; no hay comandos en los otros proyectos.

Hoy el prompt no recibe el tipo, no usa la colección origen y no lee la paralelización de la estructura de origen.

## Decisiones ya tomadas

- El tipo se asigna **por proceso** (columna B, `processType`), no por operación.
- Mapeo estándar de `processType`:

| Tipo indicado | processType | Plantilla de ejecución |
|---|---|---|
| normal | `DailyExecution` | ejecutor base (`dataFAST_operations`) |
| batch | `Batch` | `workflows/templates/template_datafast_batch.json` |
| sequential dates | `SequentialDates` | `workflows/dataFAST_sequential_dates_controller.json` |
| little | `Little` | `workflows/templates/template_datafast_little.json` |
| management | `CollectionManagement` | `workflows/templates/template_datafast_collection_management.json` |

- El prompt se queda en `guides/` y se copia a cada proyecto. No se crea comando `/plan`.

## Hallazgo que requiere confirmación

`collections/schemas/Datafastprocess.schema.json` ya describe `collectionName` y `batchSize` como obligatorios para batch, y `processDescription` ya existe. Pero el validador no los exige (no hay regla condicional). Además, la planilla no tiene columnas para ninguno de los tres, así que el JSON generado no puede llevarlos desde la tabla.

**Propuesta (pendiente de confirmar):**

1. Hacer obligatorios `collectionName` y `batchSize` cuando `processType` sea batch, con una regla `anyOf` en el schema (MongoDB `$jsonSchema` no soporta `if/then`).
2. Añadir a la planilla las columnas O (`collectionName`), P (`batchSize`) y Q (`processDescription`), y mapearlas en `built_process_json` del workflow Sync_Blueprint.

El punto 2 cambia un workflow: hay que reimportarlo en n8n a mano y actualizar `workflows/docs/Sidis_dataFast_Sync_Blueprint.md`.

## Cambios previstos

1. **Schema:** regla condicional batch en `collections/schemas/Datafastprocess.schema.json`. Actualizar la descripción de `batchSize` en `collections/field-descriptions.json`. Regenerar con `db.sh apply-validators --dry-run` y luego `db.sh dict`. La aplicación real a la base la ejecuta el usuario.
2. **Muestras:** `collections/samples/Datafastprocess.sample.json`: `SampleBatchProcess` no tiene `batchSize`; añadirlo. Revisar `seed_data.js` por procesos batch sin `batchSize`, que fallarían con la nueva regla.
3. **Planilla y workflow** (solo si se confirma el punto 2): columnas O, P, Q en `Process_template.xlsx`; mapeo en `built_process_json`; Poka-Yoke: batch exige `collectionName` y `batchSize`; doc del workflow.
4. **Generador** `collections/scripts/generate_process_json.js`: leer O, P, Q cuando existan; mantener `--set` como respaldo; avisar si `processType` no está en la lista del mapeo.
5. **Prompt** `guides/prompt_generar_tabla_process_template.md`: reescribir para:
   - recibir la estructura del proyecto destino (módulos, procesos, operaciones, colección origen, paralelización con sus valores cuando existan);
   - recibir el tipo de proceso como parámetro y aplicar el mapeo;
   - usar `parallelBatchCount` de la estructura de origen cuando exista; si no, el valor por defecto;
   - para batch, pedir `collectionName` y `batchSize` si no están en la estructura de origen.
6. **Documentación:** `collections/README.md`, `CHANGELOG.md` (Unreleased), walkthrough al cerrar.

## Verificación

- `db.sh apply-validators --dry-run` sin errores de sintaxis.
- Con validador aplicado (lo ejecuta el usuario): un batch sin `batchSize` debe ser rechazado; uno completo, aceptado.
- `generate_process_json.js` sobre `Process_template.xlsx` sigue generando 2 procesos y el JSON de batch incluye `collectionName` y `batchSize` cuando se indican.
- Prompt: probarlo con una estructura de ejemplo de otro proyecto para cada uno de los cinco tipos.

## Estado de la implementación

Aprobado el punto 2 (columnas O, P, Q).

Hecho:

- Schema: regla `anyOf` batch en `Datafastprocess.schema.json`; `field-descriptions.json` actualizado; `apply_validators.js`, `setup_collections.js` y `DICCIONARIO_DE_DATOS.md` regenerados.
- Muestras y seeds: `SampleBatchProcess` y el proceso `Batch` de `seed_data.js` y del sample reciben `collectionName` y `batchSize`.
- `Process_template.xlsx`: columnas O, P, Q añadidas. Valores de ejemplo para el proceso `Batch` (`RawDataCollection`, 1000): **placeholders, sustituir por los reales**.
- `generate_process_json.js`: lee O, P, Q; batch sin `collectionName` o `batchSize` es error; aviso si `processType` no está en el mapeo estándar.
- `built_process_json` (Sync_Blueprint): mapea O, P, Q y aplica el Poka-Yoke batch. Verificado ejecutando el código con filas simuladas.
- Doc de Sync_Blueprint actualizada con la tabla de columnas A–Q.
- Prompt `guides/prompt_generar_tabla_process_template.md` reescrito: tipo como parámetro, estructura del proyecto destino, 17 columnas.

Pendiente (lo ejecuta el usuario):

- ~~Reimportar `workflows/Sidis_dataFast_Sync_Blueprint.json` en n8n~~: el workflow se eliminó (ver CHANGELOG.md).
- Probar el prompt con la estructura de otro proyecto para los cinco tipos.
