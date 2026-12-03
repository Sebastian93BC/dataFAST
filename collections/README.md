# Estructura de Base de Datos y Colecciones MongoDB

Este directorio centraliza los archivos de definición de base de datos, esquemas de validación, muestras y scripts de inicialización de la base de datos MongoDB Atlas para el proyecto **dataFAST**.

---

## 📂 Organización de la Carpeta

La carpeta está organizada bajo la siguiente estructura:

*   **[Diccionario de datos.xlsx](Diccionario%20de%20datos.xlsx)**: Hoja de cálculo maestra con la definición detallada de todos los campos, descripciones, tipos de datos y constraints.
*   **[models/](models)**: Contiene los scripts individuales de registro (`mongosh`) para la colección `Model`:
    *   [Datafastprocess.model.js](models/Datafastprocess.model.js) (`name`: `Datafastprocess`, `collectionName`: `Datafastprocess`, `path`: `/sidisprocesses`)
    *   [Datafastoperationlog.model.js](models/Datafastoperationlog.model.js) (`name`: `Datafastoperationlog`, `collectionName`: `Datafastoperationlogs`, `path`: `/sidisoperationlogs`)
    *   [Datafastprocessmetric.model.js](models/Datafastprocessmetric.model.js) (`name`: `Datafastprocessmetric`, `collectionName`: `Datafastprocessmetrics`, `path`: `/sidisprocessmetrics`)
*   **[schemas/](schemas)**: Contiene los esquemas oficiales de validación JSON (JSON Schema) aplicados a nivel de colección para garantizar la integridad de los datos.
    *   [Datafastprocess.schema.json](schemas/Datafastprocess.schema.json)
    *   [Datafastoperationlogs.schema.json](schemas/Datafastoperationlogs.schema.json)
    *   [Datafastprocessmetrics.schema.json](schemas/Datafastprocessmetrics.schema.json)
*   **[samples/](samples)**: Contiene archivos JSON de muestra reales para servir de ejemplo de la estructura de datos que se almacena.
    *   [Datafastprocess.sample.json](samples/Datafastprocess.sample.json)
    *   [Datafastoperationlogs.sample.json](samples/Datafastoperationlogs.sample.json)
    *   [Datafastprocessmetrics.sample.json](samples/Datafastprocessmetrics.sample.json)
*   **[snapshots/latest/](snapshots)**: Última fotografía del estado **real** de la base (validador, índices, muestras y conteos por colección), escrita por `db.sh inspect`. Se versiona a propósito: así un `git diff` tras un `inspect` muestra exactamente qué cambió en la base. No es fuente de verdad.
*   **[indexes.manifest.json](indexes.manifest.json)**: Estado **deseado** de los índices por colección, en forma declarativa. Entrada de `generate_validators.js`.
*   **[field-descriptions.json](field-descriptions.json)**: Semántica de cada campo, mantenida a mano. Los `$jsonSchema` solo llevan tipos; sin este archivo el diccionario sería una lista de `bsonType`.
*   **[DICCIONARIO_DE_DATOS.md](DICCIONARIO_DE_DATOS.md)**: Diccionario de datos generado y versionable. Complementa al `.xlsx`, que sigue siendo el artefacto editado a mano.
*   **[scripts/](scripts)**: Carpeta para scripts de automatización e inicialización.
    *   [db.sh](scripts/db.sh): **Punto de entrada único** del toolkit. Ver la sección Toolkit más abajo.
    *   [setup_collections.js](scripts/setup_collections.js): **Generado** por `generate_setup.js` desde `schemas/` + `indexes.manifest.json` + `seed_data.js`. Inicialización desde cero. **Destructivo** (`drop()`): solo greenfield.
    *   [inspect_collections.js](scripts/inspect_collections.js): (`mongosh`) Emite el estado real de la base como EJSON por stdout.
    *   [sync_snapshot.js](scripts/sync_snapshot.js): (`node`) Vuelca ese EJSON en `snapshots/latest/` y reporta el drift contra `schemas/`.
    *   [generate_validators.js](scripts/generate_validators.js): (`node`) Genera `apply_validators.js` desde `schemas/` + `indexes.manifest.json`.
    *   [apply_validators.js](scripts/apply_validators.js): **Generado.** (`mongosh`) Aplica validadores con `collMod` y asegura índices, sin borrar nada.
    *   `validator_schema.js`: deriva del schema el validador que se aplica (solo `_id` y la clave única como requeridos). Lo usan `generate_validators.js` y `generate_setup.js`.
    *   [generate_data_dictionary.js](scripts/generate_data_dictionary.js): (`node`) Genera `DICCIONARIO_DE_DATOS.md`.
    *   [generate_model.js](scripts/generate_model.js): Script generador que crea automáticamente el script `.model.js` para registrar la colección en `Model` a partir de su JSON Schema.
    *   Los generadores de blueprints y workflows viven en [`deploy/build/`](../deploy/build/) (`build_project.js` por carpeta de proceso; `generate_process_json.js` desde una planilla). Usan los schemas de esta carpeta para validar. Configuración del ambiente: [`docs/guides/environment-configuration.md`](../docs/guides/environment-configuration.md).

---

## 🗃️ Descripción de Colecciones

### 1. `Datafastprocess`
*   **Propósito:** Es la colección maestra que almacena los blueprints (planos lógicos) de cada proceso. Contiene la secuencia lógica de ejecución, dependencias y configuraciones de concurrencia.
*   **Validación Clave:** Requiere que cada sub-operación declare sus dependencias (array de strings), si está activa (`isActive`), sus reintentos máximos y su nivel de paralelismo.
*   **Índices:**
    *   `ux_processName` (Único en `{ processName: 1 }`): Clave funcional primaria.

### 2. `Datafastoperationlogs`
*   **Propósito:** Es la máquina de estados en tiempo de ejecución. Almacena el log detallado de cada hilo o sub-operación disparada en una corrida.
*   **Estados Posibles:** `PENDING`, `QUEUED`, `RUNNING`, `COMPLETED`, `FAILED`, `SKIPPED`.
*   **Trazabilidad:** Almacena los identificadores heredados: `processCustomId` (corrida), `n8nParentExecutionId` (Splitter) y `n8nExecutionId` (Ejecutor).
*   **Índices:**
    *   `ux_processCustomId_operationName_parallelizationValue` (Único compuesto): Evita duplicar el cómputo de la misma tarea en la misma corrida.
    *   `ix_n8nExecutionId`, `ix_n8nParentExecutionId` e `ix_n8nProcessExecutionId_status`: Aceleran la resolución de fallos del Gestor de Errores (niveles 1 a 3).

### 3. `Datafastprocessmetrics`
*   **Propósito:** Colección analítica independiente para almacenar estadísticas globales e históricos de rendimiento por proceso.
*   **Datos Clave:** Duración total sumada, contadores de éxitos y fallos, fecha de última ejecución exitosa e historial detallado de excepciones (`errorsHistory`).
*   **Índices:**
    *   `ux_metrics_processName` (Único en `{ processName: 1 }`): Un documento histórico consolidado por proceso de negocio.

---

## 🧰 Toolkit de Base de Datos (`db.sh`)

`collections/scripts/db.sh` es el punto de entrada único para operar contra la base. Cubre el día a día sin borrar nada.

### Configuración

La conexión se lee del `.env` de la raíz del repo. `.env` está en `.gitignore` y no se versiona.

- **Rama:** `DFA_BRANCH`, o `local` si no está. Cada variable se busca como variable de entorno, después `<RAMA>__VAR` y después `VAR`, la misma precedencia que el despliegue.
- **URI:** `MONGODB_URI` (`DATAFAST_MONGO_URI` se acepta con un aviso si falta).
- **Base:** siempre la de control (plan `N8N-MULTIPROYECTO`): `dataFAST`, y en `local` `<LOCAL__DATABASE_PREFIX>dataFAST`. Sin `LOCAL__DATABASE_PREFIX`, en `local` no conecta. `MONGODB_DATABASE` y `DATAFAST_MONGO_DB` ya no se usan: avisa si los encuentra.
- **Antes de conectar,** `db.sh` imprime el host y la base, nunca las credenciales.

Para crear el `.env`:

```bash
cp .env.example .env
# editar .env con la cadena real de Atlas
```

### Subcomandos

| Comando | Qué hace | ¿Destructivo? |
| :--- | :--- | :---: |
| `db.sh inspect` | Fotografía el estado real de la base (validadores, índices, conteos, muestras) en `snapshots/latest/` y **reporta el drift** contra `schemas/`. | No |
| `db.sh apply-validators` | Aplica los validadores `$jsonSchema` con `collMod` y asegura los índices. | No |
| `db.sh register-models` | Re-registra los modelos en la colección `Model` para que la UI de SIDIS refleje los campos actuales. | No |
| `db.sh setup --yes` | Regenera y ejecuta `setup_collections.js` (drop + crear + índices + semillas). Sin `--yes` se niega; con `--dry-run` solo genera. | **Sí** |
| `db.sh dict` | Regenera [DICCIONARIO_DE_DATOS.md](DICCIONARIO_DE_DATOS.md). | No |

```bash
./collections/scripts/db.sh inspect --limit 3
./collections/scripts/db.sh apply-validators --dry-run   # revisar antes de aplicar
./collections/scripts/db.sh apply-validators
./collections/scripts/db.sh register-models
./collections/scripts/db.sh dict
```

### Cómo se evita el drift

`apply_validators.js` **se genera** desde `schemas/*.schema.json` + `indexes.manifest.json` en cada ejecución de `apply-validators`, igual que los `.model.js` se generan desde los schemas. Lo que se aplica a la base siempre se deriva de la fuente de verdad, así que no puede quedar desactualizado a mano.

**Qué exige el validador (D17 y D20).** Los schemas documentan el contrato completo, y su `required` lo usan `generate_process_json.js` (validación de la planilla), `generate_model.js` (campos obligatorios en la UI) y el diccionario. El validador aplicado a la base es más laxo, porque no todos los workflows escriben todos los campos en cada escritura. `validator_schema.js` lo deriva así:

- **Campos exigidos:** solo `_id` y los campos de los índices únicos de `indexes.manifest.json`. En `Datafastoperationlogs` son `processCustomId`, `operationName` y `parallelizationValue`; en `Datafastprocess` y `Datafastprocessmetrics`, `processName`.
- **`required` anidados:** se quitan.
- **Tipos:** solo se validan los de la clave única. MongoDB es de esquema flexible: el resto de campos no se valida en la base (D20). Si un workflow escribe un valor con el tipo equivocado, se corrige en el workflow.
- **Reglas condicionales (`anyOf`):** se conservan, como la regla batch de `Datafastprocess`.

> [!IMPORTANT]
> `inspect` **nunca** sobrescribe `schemas/`. Esos archivos son la fuente de verdad y pueden contener campos que la base todavía no tiene; volcar el estado real encima revertiría trabajo ya hecho. El snapshot va a `snapshots/latest/` y la comparación solo informa.

Tras cambiar un schema, el orden es: editar `schemas/*.schema.json` → describir los campos nuevos en `field-descriptions.json` → `db.sh apply-validators` → `db.sh register-models` → `db.sh dict`.

---

## 🚀 Inicialización desde Cero (greenfield)

Para crear la base `sidis` desde cero con esquemas de validación y datos semilla:

```bash
mongosh "mongodb://<tu_conexion>/sidis" collections/scripts/setup_collections.js
```

> [!WARNING]
> El script hace `drop()` de las colecciones existentes antes de inicializar. **No ejecutar sobre bases de datos con datos activos.**
>
> Para actualizar validadores o índices sobre una base viva usa `db.sh apply-validators`, que es no destructivo.

> [!NOTE]
> `setup_collections.js` se genera desde `schemas/` e `indexes.manifest.json` (vía `db.sh setup`), así que ya no se desincroniza. Los datos semilla se editan en `scripts/seed_data.js`. Solo se usa en greenfield; el camino normal es `db.sh apply-validators`.
