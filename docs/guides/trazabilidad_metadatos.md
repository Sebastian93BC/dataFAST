# Estándar de Metadatos: Trazabilidad y Fechas para Registros de Base de Datos

## 1. Reglas para la Ejecución de Operaciones de Creación y Actualización de Registros en Base de Datos

El objetivo de estas reglas es estandarizar la forma en que se gestionan los metadatos de las operaciones de creación y actualización de registros en la base de datos, asegurando la trazabilidad y la integridad de la información.

### 1.1 Campos de Fecha y Hora

| Campo | Descripción | Regla de Uso |
| ----- | ----- | ----- |
| **`createdAt`** | Timestamp de la creación del registro. | **Solo se establece en la creación inicial del registro.** Nunca debe modificarse en operaciones de actualización. |
| **`updatedAt`** | Timestamp de la última modificación del registro. | **Se actualiza en cada operación de creación o actualización** del registro para reflejar el momento exacto del cambio. |
| **`createdAtDate`** | Fecha (sin hora) de la creación del registro. Se obtiene truncando `createdAt` al día. | **Solo se establece en la creación inicial del registro.** Su valor deriva de `createdAt`. |
| **`updatedAtDate`** | Fecha (sin hora) de la última modificación del registro. Se obtiene truncando `updatedAt` al día. | **Se actualiza en cada operación de creación o actualización** del registro. Su valor deriva de `updatedAt`. |

---

## 2. Campos de Autoría y Trazabilidad

| Campo | Descripción | Regla de Uso |
| ----- | ----- | ----- |
| **`updatedBy`** | Identificador de la entidad o proceso que realizó la última modificación. | **En el contexto de n8n, se emplea el nombre del *workflow*** que ejecuta la operación (ej: `'$workflow.name'`). |
| **`createdBy`** | Identificador de la entidad o proceso que creó el documento. | **En el contexto de n8n, se emplea el nombre del *workflow*** que ejecuta la creación (ej: `'$workflow.name'`). Solo se asigna al crear. |
| **`blame_<operationName>`** | Objeto dinámico de trazabilidad específico por operación (ej: `blame_1_format_company`, `blame_02_ingesta_rif`). | **Se registra/actualiza en cada operación** utilizando un nombre de campo plano único a nivel raíz del documento. Esto evita sobreescribir el historial de blame de otras operaciones sin requerir `$lookup`. |
| **`userId` / `userName`** | Identificador y nombre del usuario que creó/asoció el documento. | Se asigna en la creación del documento. Por defecto para operaciones de sistema/automatizadas se usa `'dataFAST'`. |
| **`lastUserId` / `lastUserName`** | Identificador y nombre del último usuario que modificó el documento. | Se actualiza en cada modificación. Por defecto para operaciones de sistema/automatizadas se usa `'dataFAST'`. |

### Estructura de `blame_<operationName>`

```json
{
  "blame_<operacionName>": {
    "workflow": "$workflow.id",
    "workflowName": "$workflow.name",
    "executionId": "$execution.id",
    "resumeUrl": "$execution.resumeUrl",
    "resumeFormUrl": "$execution.resumeFormUrl",
    "updatedAt": "$$NOW",
    "sourceNode": "$prevNode.name",          // Nodo que disparó la operación (opcional)
    "sourceNodeOutput": "$prevNode.outputIndex", // Índice del conector de salida (opcional)
    
    // Si la operación modifica stage / status, se incluyen los valores anteriores y nuevos:
    "lastStage": "$Existing.stage",
    "stage": "nuevo_stage",
    "lastStatus": "$Existing.status",
    "status": "nuevo_status"
  }
}
```

---

## 3. Manejo de Historial para Cambios de `stage` o `status`

Cuando una operación implica la modificación de los campos **`stage`** o **`status`** del registro, es obligatorio registrar este cambio en un historial para mantener la secuencia de estados.

| Campo | Descripción | Regla de Uso |
| ----- | ----- | ----- |
| **`stage` y `status`** | Campos que representan el estado actual y/o la etapa del registro dentro de un flujo de trabajo. | Se modifican directamente cuando corresponde un cambio de estado/etapa. |
| **`stageHist` / `statusHist`** | Array que almacena el historial de cambios de `stage` o `status`. | **Se añade un nuevo objeto** a este array cada vez que se modifica el `stage` o el `status`. |
| **`lastStatus` / `lastStage`** | Campos que almacenan el estado/etapa inmediatamente anterior a la operación actual. | Se derivan del valor actual de `$Existing.stage` / `$Existing.status`. |

### Estructura de un Registro en `stageHist` / `statusHist`

Cada elemento del array de historial captura la etapa/estado alcanzado, el momento del cambio y los metadatos de la operación:

```json
{
  "stageHist": [
    {
      "stage": "nuevo_stage",
      "time": "$$NOW",
      "blame": {
        "workflow": "$workflow.id",
        "workflowName": "$workflow.name",
        "executionId": "$execution.id",
        "operation": "<operacionName>"
      }
    }
  ]
}
```

---



Tips para el flujo de desarrollo entre MongoDB Compass y los nodos en n8n:
- Los marcadores `// DEVELOPMENT` / `// PRODUCTION` deben escribirse exactamente así (respetar mayúsculas y ortografía) (las herramientas de conversión Compass ↔ n8n de la plantilla de proyecto, antes `sidis_tool.py compass`/`from-compass`, los buscan por coincidencia exacta de texto para alternar entre ambas formas).
- Si una operación construye fechas literales, escríbelas siempre como `new Date(...)` (forma válida en el nodo de n8n). La conversión a Compass las pasa a `ISODate(...)` (antes `sidis_tool.py compass`; ver las directrices de adaptación, D5 de `INTEGRACION-DFA`).
- Con `Existing` validamos si el registro ya había sido creado y se encontraba en la base de datos antes de la operación actual.

```javascript
createdAt: {
  $ifNull: [
    { $first: "$Existing.createdAt" },
    "$$NOW"
  ]
},
createdAtDate: {
  $dateTrunc: {
    date: {
      $ifNull: [
        { $first: "$Existing.createdAt" },
        "$$NOW"
      ]
    },
    unit: "day"
  }
},
createdBy: {
  $ifNull: [
    { $first: "$Existing.createdBy" },
    // DEVELOPMENT
    "workflow.name"
    // PRODUCTION
    // $workflow.name
  ]
},
updatedAt: "$$NOW",
updatedAtDate: {
  $dateTrunc: {
    date: "$$NOW",
    unit: "day"
  }
},

/* Atribución de Usuarios (por defecto dataFAST) */
userId: {
  $ifNull: [
    { $first: "$Existing.userId" },
    "dataFAST"
  ]
},
userName: {
  $ifNull: [
    { $first: "$Existing.userName" },
    "dataFAST"
  ]
},
lastUserId: "dataFAST",
lastUserName: "dataFAST",

/* Metadatos de Autoría del Workflow */
updatedBy:
  // DEVELOPMENT < para ejecutar el código en mongocompass
  // "workflow.name",
  // PRODUCTION
  $workflow.name,

/* Trazabilidad por Operación (campo plano blame_<operationName>) */
blame_1_format_company: {
  // DEVELOPMENT < para ejecutar el código en mongocompass
  // workflow: "workflow.id",
  // workflowName: "workflow.name",
  // executionId: "execution.id",
  // resumeUrl: "execution.resumeUrl",
  // resumeFormUrl: "execution.resumeFormUrl",
  // updatedAt: "$$NOW",
  // lastStage: { $first: "$Existing.stage" },
  // stage: "procesado"
  // PRODUCTION
  workflow: $workflow.id,
  workflowName: $workflow.name,
  executionId: $execution.id,
  resumeUrl: $execution.resumeUrl,
  resumeFormUrl: $execution.resumeFormUrl,
  updatedAt: "$$NOW",
  lastStage: { $first: "$Existing.stage" },
  stage: "$stage"
},

/* Registro del Estado Anterior */
lastStage: {
  $first: "$Existing.stage"
},

/* Historial de Cambios de Etapa (stageHist) */
stageHist: {   
  $let: {
    vars: {
      currentStage: {
        $first: "$Existing.stage"
      },
      newCalculatedStage: "$stage",
      newEntry: {
        stage: "$stage",
        time: "$$NOW",
        blame: {
          // DEVELOPMENT
          // workflow: "workflow.id",
          // workflowName: "workflow.name",
          // executionId: "execution.id",
          // operation: "1_format_company"
          // PRODUCTION
          workflow: $workflow.id,
          workflowName: $workflow.name,
          executionId: $execution.id,
          operation: "1_format_company"
        }
      }
    },
    in: {
      $cond: [
        {
          $eq: [
            "$$newCalculatedStage",
            "$$currentStage"
          ]
        },
        {
          $ifNull: [
            { $first: "$Existing.stageHist" },
            []
          ]
        },
        {
          $concatArrays: [
            {
              $ifNull: [
                { $first: "$Existing.stageHist" },
                []
              ]
            },
            ["$$newEntry"]
          ]
        }
      ]
    }
  }
}
```