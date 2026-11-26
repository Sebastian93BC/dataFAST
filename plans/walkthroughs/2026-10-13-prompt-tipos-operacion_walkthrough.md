# Walkthrough: prompt portable con tipo de proceso y colección origen

Plan: [2026-10-13-prompt-tipos-operacion_plan.md](../historyPlans/2026-10-13-prompt-tipos-operacion_plan.md)

## Qué se hizo

- **Schema:** regla `anyOf` en `collections/schemas/Datafastprocess.schema.json` que exige `collectionName` y `batchSize` cuando `processType` es batch. `field-descriptions.json` actualizado. `apply_validators.js`, `setup_collections.js` y `DICCIONARIO_DE_DATOS.md` regenerados.
- **Muestras y seeds:** `SampleBatchProcess` y el proceso `Batch` de `seed_data.js` y del sample reciben `collectionName` y `batchSize`.
- **Planilla:** columnas O (`collectionName`), P (`batchSize`) y Q (`processDescription`) añadidas a `Process_template.xlsx`. Los valores del proceso `Batch` son placeholders.
- **Generador:** `collections/scripts/generate_process_json.js` lee O, P y Q. Un batch sin `collectionName` o `batchSize` es error. Un `processType` fuera del mapeo estándar produce aviso.
- **Workflow Sync_Blueprint:** `built_process_json` mapea O, P y Q y aplica el Poka-Yoke batch. Verificado ejecutando el código con filas simuladas. Este workflow se eliminó después (ver `CHANGELOG.md`).
- **Prompt:** `guides/prompt_generar_tabla_process_template.md` reescrito: el tipo llega como parámetro, recibe la estructura del proyecto destino y produce 17 columnas.

## Verificación

- El prompt funciona con la estructura de otro proyecto para los cinco tipos (`normal`, `batch`, `sequential dates`, `little`, `management`). Confirmado por el usuario.

## Pendiente

- Los valores `RawDataCollection` y `1000` del proceso `Batch` de `Process_template.xlsx` son placeholders. Hay que sustituirlos por los reales.
- El cambio del validador en la base de datos (`db.sh apply-validators`) lo aplica el usuario.
