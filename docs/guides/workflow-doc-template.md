# Ficha de workflow (plantilla)

Plantilla de la ficha de un workflow de n8n que despliega dataFAST. Sustituye a la antigua «Plantilla Documentación workflow» (`.docx`) y a la de la plantilla SIDIS: ya no hay marcadores `{{N8N_*}}` ni pasos de `sync-workflow`/`export-workflow`, porque los JSON versionados no llevan valores de ambiente y el despliegue los parchea en copias ([`environment-configuration.md`](environment-configuration.md), [`deploy/README.md`](../../deploy/README.md)).

## Dónde vive

| Workflow | Ficha |
| :--- | :--- |
| Ejecutor de un proceso (generado por `build_project.js`) | `src/<módulo>/<proceso>/dataFAST/workflow.md`, junto a su `blueprint.csv` |
| Workflow del proyecto entero (`dataFAST/workflows/<nombre>.json`) | `dataFAST/workflows/<nombre>.md` |
| Workflows de dataFAST (`workflows/core/`, `workflows/templates/`) | `docs/workflows/<nombre>_doc.md` de este repo (no se copian al proyecto) |

La ficha documenta lo que el blueprint y el JSON no dicen: el porqué, las reglas de negocio y qué esperar. No repitas la lista de operaciones ni sus dependencias: están en `blueprint.csv`.

## Enlaces por ambiente

No se escriben a mano. El despliegue mantiene en `dataFAST/.deploy/<rama>/workflow-ids.json` el `n8nApiUrl` del ambiente y, por workflow, su `id`, acumulados entre despliegues. El enlace es `<n8nApiUrl>/workflow/<id>`. Ese archivo no se versiona: `dfa deploy` lo lleva a `plans/`. Si la ficha necesita los enlaces, cópialos de ahí al publicarla, nunca al JSON.

---

## Plantilla

Copia desde aquí.

```markdown
# <processName> — <una línea con qué hace>

`Módulo: <moduleName>` · `Tipo: <processType>` · `Versión: <version del blueprint>` · `Responsable: <nombre>`

## 0. Pendientes y mejoras

- Defectos conocidos, deuda y tareas futuras (con su tarea o issue).

## 1. Control de cambios

| Versión | Fecha | Autor | Cambio | Tarea |
| :--- | :--- | :--- | :--- | :--- |
| 1 | AAAA-MM-DD | <nombre> | Versión inicial | <id> |

## 2. Qué hace

- **Objetivo:** el resultado de negocio.
- **Cómo se lanza:** módulo y etapa, panel de control (carril y horario), controlador de fechas o llamada directa. Parámetros que espera (`operationDate`, `customParameters`…).
- **Entradas y salidas:** colecciones que lee y que escribe.

## 3. Flujo

Las etapas en orden (ingesta, enriquecimiento, transformación, persistencia) y qué operación del blueprint cubre cada una. Para el detalle de cada operación, su ficha en `operations/`.

## 4. Reglas de negocio

- Condición → resultado (cambios de `stage`/`status`, filtros, redondeos).

## 5. Estándares aplicados

- Trazabilidad: `blame_<operación>` según el estándar de la plantilla y su extensión n8n (`n8n-traceability.md` de dataFAST).
- Fechas como BSON `date`; precisión de montos; campos temporales eliminados al final.
- Paralelismo: `parallelBatchCount` y el campo de partición que usa la operación.

## 6. Monitoreo y excepciones

- Qué pasa sin datos (salida vacía, `Always Output Data` en los `$merge`).
- Tiempos esperados por operación y qué hacer si una falla (reintentos, `RETRY_GROUP`).
- Dónde mirar: `Datafastoperationlogs` por `processCustomId`, `Datafastprocessmetrics` por `processName`.
```
