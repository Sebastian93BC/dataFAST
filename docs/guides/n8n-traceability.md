# Trazabilidad en n8n: la extensión de dataFAST

El estándar de trazabilidad de los datos es de la plantilla de proyecto, no de dataFAST: **`docs/standards/traceability-metadata.md`** de `template-data-flow-automation` (agnóstico de herramienta). Allí están las fechas (`createdAt`, `updatedAt`, `createdAtDate`, `updatedAtDate`), `createdBy`/`updatedBy` con el identificador de trazabilidad de la operación (por ejemplo `ABC-DMS-01-01`, no el nombre del workflow), `userId`/`userName`/`lastUserId`/`lastUserName`, `stage`/`status` con `stageHist`/`statusHist`, y el objeto `blame_<operación>` con `operation`, `version`, `tool`, `runId`, `updatedAt` y, si cambia el estado, `lastStage`/`stage` y `lastStatus`/`status`, más un subobjeto con el nombre de la herramienta como punto de extensión.

Esta guía define solo **ese subobjeto para n8n** y cómo se rellenan en n8n los campos comunes. Cómo pasa una operación de su forma de desarrollo (Compass) a la de n8n está en [`n8n-adaptation.md`](n8n-adaptation.md).

## 1. Campos comunes, en n8n

| Campo del estándar | Valor en n8n |
| :--- | :--- |
| `blame_<operación>.tool` | `"dataFAST"` |
| `blame_<operación>.runId` | `$execution.id` |
| `blame_<operación>.updatedAt` | `"$$NOW"` (la hora del servidor de MongoDB) |
| `userName`, `lastUserName` (y sus `Id`) en operaciones automáticas | `"dataFAST"` |

`operation`, `version`, `createdBy` y `updatedBy` son literales de la operación: no dependen de n8n. `version` es **texto**, la versión de la cabecera de la operación sin la `v` (`"1.0.0"`), como en el estándar.

## 2. El subobjeto `n8n` del blame

| Campo | Expresión n8n | Obligatorio |
| :--- | :--- | :---: |
| `workflow` | `$workflow.id` | sí |
| `workflowName` | `$workflow.name` | sí |
| `executionId` | `$execution.id` | sí |
| `resumeUrl` | `$execution.resumeUrl` | no |
| `resumeFormUrl` | `$execution.resumeFormUrl` | no |
| `sourceNode` | `$prevNode.name` | no |
| `sourceNodeOutput` | `$prevNode.outputIndex` | no |

`resumeUrl` y `resumeFormUrl` son enlaces para personas: nunca se usan para llamar entre workflows (R-URL1).

## 3. Ejemplo en un nodo MongoDB de n8n

Con el envoltorio `{{ JSON.stringify([...]) }}` las expresiones de n8n se evalúan al construir el pipeline:

```javascript
={{ JSON.stringify([
  // ... etapas de la operación ...
  { $set: {
      updatedBy: "ABC-DMS-01-01",
      lastUserId: "dataFAST",
      lastUserName: "dataFAST",
      blame_01_normaliza: {
        operation: "01_normaliza",
        version: "1.0.0",
        tool: "dataFAST",
        runId: $execution.id,
        updatedAt: "$$NOW",
        n8n: {
          workflow: $workflow.id,
          workflowName: $workflow.name,
          executionId: $execution.id,
          sourceNode: $prevNode.name
        }
      }
  } }
]) }}
```

## 4. Historial de `stage` / `status`

Cada elemento de `stageHist` y `statusHist` lleva el **mismo blame**, con su subobjeto `n8n`:

```javascript
{ stage: "procesado", time: "$$NOW",
  blame: { operation: "01_normaliza", version: "1.0.0", tool: "dataFAST", runId: $execution.id, updatedAt: "$$NOW",
           n8n: { workflow: $workflow.id, workflowName: $workflow.name, executionId: $execution.id } } }
```

## 5. Las colecciones propias de dataFAST

`Datafastprocess`, `Datafastoperationlogs` y `Datafastprocessmetrics` no son datos de negocio y no llevan blame. Siguen sus esquemas (`collections/schemas/`): en cada escritura, `updatedAt`, `updatedAtDate` y `updatedBy` = el nombre del workflow que escribe; al crear, además `createdAt` y `createdAtDate`. Fechas como BSON `date`. Es lo que revisa la regla S10 de `tests/offline/check_workflows_static.js`.
