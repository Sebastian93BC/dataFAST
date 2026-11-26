# Plan: de módulo/proceso a tabla Process_template y de tabla a JSON de Datafastprocess

**Estado:** Completado (ver [walkthrough](../walkthroughs/2026-10-13-tabla-a-sidisprocess_walkthrough.md))

## Contexto

El blueprint de un proceso se define hoy en una hoja de Google Sheets (una pestaña por proceso, columnas A–N) que `Sidis_dataFast_Sync_Blueprint` convierte en `Datafastprocess`. Se quiere:

1. Poder pedir a una IA, fuera del repo, la tabla de un módulo o proceso con el formato de `Process_template.xlsx`.
2. Dentro del repo, un script que lea `Process_template.xlsx` y genere el EJSON de `Datafastprocess` para revisarlo antes de insertar. No toca la base.

Son dos pasos independientes. Su contrato compartido es el formato de columnas.

Decisiones: tabla en formato Sync_Blueprint; salida EJSON para revisar; la parte 1 se entrega solo como prompt reutilizable.

## Contrato de columnas (A–N)

Una pestaña por proceso (nombre = `processName`), fila 1 = encabezado, una fila por operación. Campos de proceso repetidos en cada fila.

| Col | Header | Regla |
|---|---|---|
| A | processName | obligatorio |
| B | processType | por defecto `DailyExecution` |
| C | moduleName | por defecto `DefaultModule` |
| D | moduleStage | entero ≥ 1 |
| E | operationName | único dentro del proceso |
| F | operationType | por defecto `code` |
| G | processStage | entero ≥ 1 |
| H | dependencies | nombres separados por coma, deben existir en la pestaña |
| I | parallelBatchCount | entero, por defecto 1 |
| J | retryAttempts | entero, por defecto 0 |
| K | version | entero, por defecto 1 |
| L | isActive | `FALSE`/`0` = false; otro = true |
| M | createAt | `DD-MM-YYYY` o serial de Excel |
| N | createBy | por defecto `dataFAST_Sync_System` |

Fuente del mapeo: nodo `built_process_json` de `workflows/Sidis_dataFast_Sync_Blueprint.json`.

## Entregables

- **Parte 1 (fuera del repo):** `guides/prompt_generar_tabla_process_template.md`.
- **Parte 2 (en el repo):** `collections/scripts/generate_process_json.js`. Lee el xlsx con `unzip` y un parser XML mínimo (sin dependencias), replica `built_process_json`, valida contra `Datafastprocess.schema.json` leído en tiempo de ejecución y escribe EJSON en `collections/generated/Datafastprocess.generated.json`. Fechas como `$date`, enteros como `$numberInt`.
- Documentación: `collections/README.md`, `CHANGELOG.md` (Unreleased).

## Decisiones durante la ejecución

- Se descartó añadir credenciales de MongoDB: el script no se conecta a la base. Decisión del usuario.
- Sin soporte para CSV de entrada; el prompt pide tabla markdown y CSV para pegar en Sheets y guardar como xlsx.
- Filas con datos pero sin `processName` son error; filas totalmente vacías se ignoran.
- `--set NOMBRE.campo=valor` completa campos que la hoja no tiene (`collectionName`, `batchSize`, `processDescription`).
- Los enteros usan `parseInt(...) || default`, igual que el workflow, así que un `0` en `processStage` o `parallelBatchCount` se convierte en el default.

## Verificación

Ver walkthrough.
