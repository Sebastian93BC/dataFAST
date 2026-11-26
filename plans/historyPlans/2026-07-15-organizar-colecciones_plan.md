# Plan de Organización de la carpeta collections

El objetivo de este plan es reestructurar la carpeta `collections/` del proyecto para clasificar de forma limpia los esquemas, muestras, scripts y documentación de la base de datos MongoDB Atlas. Actualmente, todos los archivos se encuentran en la raíz de `collections/` de manera plana, lo que dificulta la legibilidad y el mantenimiento.

---

## User Review Required

> [!IMPORTANT]
> **Cambios de Rutas Físicas:** Esta reorganización implica mover los esquemas y las muestras JSON a subcarpetas específicas. El script de inicialización `setup_collections.js` se moverá a `collections/scripts/setup_collections.js`. Si existen scripts externos de automatización o pipelines CI/CD que apunten a estas rutas exactas, deberán ser actualizados.

---

## Open Questions

> [!NOTE]
> *   **¿Conservar el Diccionario de datos en la raíz?:** Se propone mantener `Diccionario de datos.xlsx` en la raíz de `collections/` para que sea inmediatamente visible para los analistas de datos, o moverlo a una subcarpeta `collections/docs/`. En esta propuesta lo mantenemos en la raíz para facilitar el acceso rápido.

---

## Proposed Changes

### [MongoDB Collections]

#### [NEW] [README.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/README.md)
Documentación que describe la estructura de las colecciones, tipos de datos, índices definidos y cómo inicializar la base de datos usando el script.

#### [NEW] [Datafastprocess.schema.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/schemas/Datafastprocess.schema.json)
Esquema de validación JSON para `Datafastprocess` (renombrado de `schema-sidis-Datafastprocess-mongoDBJSON.json`).

#### [NEW] [Datafastoperationlogs.schema.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/schemas/Datafastoperationlogs.schema.json)
Esquema de validación JSON para `Datafastoperationlogs` (renombrado de `schema-sidis-Datafastoperationlogs-mongoDBJSON.json`).

#### [NEW] [Datafastprocessmetrics.schema.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/schemas/Datafastprocessmetrics.schema.json)
Esquema de validación JSON para `Datafastprocessmetrics` (renombrado de `schema-sidis-Datafastprocessmetrics-mongoDBJSON.json`).

#### [NEW] [Datafastprocess.sample.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/samples/Datafastprocess.sample.json)
Muestra representativa de datos para `Datafastprocess` (renombrado de `sidis.Datafastprocess.json`).

#### [NEW] [Datafastoperationlogs.sample.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/samples/Datafastoperationlogs.sample.json)
Muestra representativa de datos para `Datafastoperationlogs` (renombrado de `sidis.Datafastoperationlogs.json`).

#### [NEW] [Datafastprocessmetrics.sample.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/samples/Datafastprocessmetrics.sample.json)
Muestra de datos para `Datafastprocessmetrics` (renombrado de `sidis.Datafastprocessmetrics.json`).

#### [NEW] [setup_collections.js](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/scripts/setup_collections.js)
Script de Mongo Shell para inicializar la base de datos (movido desde `collections/setup_collections.js`).

#### [DELETE] [schema-sidis-Datafastprocess-mongoDBJSON.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/schema-sidis-Datafastprocess-mongoDBJSON.json)
#### [DELETE] [schema-sidis-Datafastoperationlogs-mongoDBJSON.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/schema-sidis-Datafastoperationlogs-mongoDBJSON.json)
#### [DELETE] [schema-sidis-Datafastprocessmetrics-mongoDBJSON.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/schema-sidis-Datafastprocessmetrics-mongoDBJSON.json)
#### [DELETE] [sidis.Datafastprocess.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/sidis.Datafastprocess.json)
#### [DELETE] [sidis.Datafastoperationlogs.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/sidis.Datafastoperationlogs.json)
#### [DELETE] [sidis.Datafastprocessmetrics.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/sidis.Datafastprocessmetrics.json)
#### [DELETE] [setup_collections.js](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/setup_collections.js)

---

## Verification Plan

### Manual Verification
1.  Verificar que la nueva estructura de carpetas se cree correctamente:
    *   `collections/schemas/`
    *   `collections/samples/`
    *   `collections/scripts/`
2.  Validar que el script `setup_collections.js` se ejecute sin problemas desde su nueva ubicación:
    ```bash
    mongosh "mongodb://localhost:27017/sidis" collections/scripts/setup_collections.js
    ```
3.  Verificar la legibilidad de la nueva documentación en [collections/README.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/README.md).
