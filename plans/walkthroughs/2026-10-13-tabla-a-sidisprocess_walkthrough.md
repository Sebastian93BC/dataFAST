# Walkthrough: tabla de procesos y generación de Datafastprocess

Plan: [2026-10-13-tabla-a-sidisprocess_plan.md](../historyPlans/2026-10-13-tabla-a-sidisprocess_plan.md)

## Qué se hizo

- `collections/scripts/generate_process_json.js`: nuevo generador. Lee `Process_template.xlsx` (una pestaña por proceso), aplica la misma transformación que `built_process_json` y escribe el EJSON de `Datafastprocess` en `collections/generated/`. No se conecta a MongoDB.
- `guides/prompt_generar_tabla_process_template.md`: prompt para construir la tabla fuera del repo, con el formato de 14 columnas, reglas, autocomprobación y un ejemplo.
- `collections/README.md`, `CHANGELOG.md` y `plans/registry.md` actualizados.

## Verificación

1. **Template real:** `node collections/scripts/generate_process_json.js` genera 2 procesos (`Sidis_Ingesta_Ventas_Diarias` con 4 operaciones, `Sidis_ETL_DWH_Global` con 8). Sin errores.
2. **Comparación con el sample** (`collections/samples/Datafastprocess.sample.json`), ignorando `_id`, `createAt`, `updateAt` y `updateBy`: los campos coinciden. La única diferencia es `processDescription`, que la planilla no tiene como columna.
3. **`--set`:** `--set Sidis_ETL_DWH_Global.collectionName=RawDataCollection --set Sidis_ETL_DWH_Global.batchSize=1000` escribe `batchSize` como `{"$numberInt":"1000"}` y elimina la advertencia de batch.
4. **Errores de flags:** `--set` con campo inexistente y `--process` con nombre inexistente salen con código 1 y mensaje claro.
5. **Casos negativos** (copias modificadas del xlsx en el scratchpad): dependencia inexistente, ciclo y fila con operación sin `processName` salen con código 1 y no escriben archivo.

## No probado

- La advertencia de etapa (dependencia en la misma o posterior etapa) no se ejercitó con un caso real.
- El JSON generado no se ha importado a MongoDB. Esto es deliberado: el plan solo genera el JSON para revisión.

## Archivos

- Nuevos: `collections/scripts/generate_process_json.js`, `guides/prompt_generar_tabla_process_template.md`, `plans/historyPlans/2026-10-13-tabla-a-sidisprocess_plan.md`, este walkthrough.
- Editados: `collections/README.md`, `CHANGELOG.md`, `plans/registry.md`.
- Generado (no versionar sin revisar): `collections/generated/Datafastprocess.generated.json`.
