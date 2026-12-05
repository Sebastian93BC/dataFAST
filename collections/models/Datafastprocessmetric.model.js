/**
 * Script de Mongo Shell (mongosh) autogenerado para registrar el modelo
 * 'Datafastprocessmetric' en la colección 'Model' de MongoDB.
 *
 * Convención del modelo:
 *  - name: "Datafastprocessmetric" (Singular)
 *  - collectionName: "Datafastprocessmetrics" (Colección real Mongo)
 *  - path: "/datafastprocessmetrics" (Plural minúsculas)
 *
 * Generado desde: Datafastprocessmetrics.schema.json
 * Ejecución:
 *   mongosh "mongodb://<host>:<port>/sidis" collections/models/Datafastprocessmetric.model.js
 */

print("Registrando modelo 'Datafastprocessmetric' (/datafastprocessmetrics) en la colección 'Model'...");

db.getCollection("Model").updateOne(
  { path: "/datafastprocessmetrics" },
  {
    $set: {
      "name": "Datafastprocessmetric",
      "collectionName": "Datafastprocessmetrics",
      "path": "/datafastprocessmetrics",
      "product": "sidis",
      "config": {
        "title": "sidebar.datafastprocessmetrics.title",
        "name": "datafastprocessmetrics",
        "apiurl": "datafastprocessmetrics",
        "apiVersion": "v1",
        "actions": [
          { "title": "sidebar.datafastprocessmetrics.add", "name": "create" },
          { "title": "sidebar.datafastprocessmetrics.list", "name": "list" }
        ],
        "form": {
          "sections": [
  {
    "title": "datafastprocessmetrics.form.generalInfo",
    "name": "section_general",
    "fields": [
      {
        "title": "SIDIS Id",
        "name": "id",
        "type": "text",
        "visible": false,
        "disabled": true,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.moduleName",
        "name": "moduleName",
        "type": "text",
        "visible": true,
        "disabled": false,
        "filterable": true,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.moduleStage",
        "name": "moduleStage",
        "type": "number",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.currentStatus",
        "name": "currentStatus",
        "type": "text",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "filterable": true,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.processName",
        "name": "processName",
        "type": "text",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "filterable": true,
        "colspan": 6
      }
    ]
  },
  {
    "title": "datafastprocessmetrics.form.detailInfo",
    "name": "section_detail",
    "fields": [
      {
        "title": "datafastprocessmetrics.form.moduleExecutionId",
        "name": "moduleExecutionId",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.n8nModuleExecutionId",
        "name": "n8nModuleExecutionId",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.createdAtDate",
        "name": "createdAtDate",
        "type": "date",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.currentProcessCustomId",
        "name": "currentProcessCustomId",
        "type": "text",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.currentStartTimestamp",
        "name": "currentStartTimestamp",
        "type": "date",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.endTimestamp",
        "name": "endTimestamp",
        "type": "date",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.errorsHistory",
        "name": "errorsHistory",
        "type": "array",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 12,
        "schema": {
          "message": {
            "title": "datafastprocessmetrics.form.errorsHistory.message",
            "type": "textarea",
            "validator": [
              "required"
            ]
          },
          "nodeName": {
            "title": "datafastprocessmetrics.form.errorsHistory.nodeName",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "operationName": {
            "title": "datafastprocessmetrics.form.errorsHistory.operationName",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "processCustomId": {
            "title": "datafastprocessmetrics.form.errorsHistory.processCustomId",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "timestamp": {
            "title": "datafastprocessmetrics.form.errorsHistory.timestamp",
            "type": "date",
            "validator": [
              "required"
            ]
          }
        }
      },
      {
        "title": "datafastprocessmetrics.form.lastSuccessfulExecution",
        "name": "lastSuccessfulExecution",
        "type": "object",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 12,
        "schema": {
          "endTimestamp": {
            "title": "datafastprocessmetrics.form.lastSuccessfulExecution.endTimestamp",
            "type": "date",
            "validator": [
              "required"
            ]
          },
          "operationDate": {
            "title": "datafastprocessmetrics.form.lastSuccessfulExecution.operationDate",
            "type": "date",
            "validator": [
              "required"
            ]
          }
        }
      },
      {
        "title": "datafastprocessmetrics.form.projectCode",
        "name": "projectCode",
        "type": "text",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.database",
        "name": "database",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.totalDurationSecondsSum",
        "name": "totalDurationSecondsSum",
        "type": "number",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.lastExecutionDurationSeconds",
        "name": "lastExecutionDurationSeconds",
        "type": "number",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.averageDurationSeconds",
        "name": "averageDurationSeconds",
        "type": "number",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.totalExecutionsCount",
        "name": "totalExecutionsCount",
        "type": "number",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.totalFailedCount",
        "name": "totalFailedCount",
        "type": "number",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.totalSuccessCount",
        "name": "totalSuccessCount",
        "type": "number",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.updatedAtDate",
        "name": "updatedAtDate",
        "type": "date",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.totalRetriesCount",
        "name": "totalRetriesCount",
        "type": "number",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.retryHistory",
        "name": "retryHistory",
        "type": "array",
        "visible": true,
        "disabled": false,
        "colspan": 12,
        "schema": {
          "retryNumber": {
            "title": "datafastprocessmetrics.form.retryHistory.retryNumber",
            "type": "number",
            "validator": [
              "required"
            ]
          },
          "n8nProcessExecutionId": {
            "title": "datafastprocessmetrics.form.retryHistory.n8nProcessExecutionId",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "mode": {
            "title": "datafastprocessmetrics.form.retryHistory.mode",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "selectedOperations": {
            "title": "datafastprocessmetrics.form.retryHistory.selectedOperations",
            "type": "array",
            "items": {
              "type": "text"
            },
            "validator": [
              "required"
            ]
          },
          "startedAt": {
            "title": "datafastprocessmetrics.form.retryHistory.startedAt",
            "type": "date",
            "validator": [
              "required"
            ]
          }
        }
      }
    ]
  },
  {
    "title": "users.form.info",
    "name": "section_audit",
    "fields": [
      {
        "title": "datafastprocessmetrics.form.createdAt",
        "name": "createdAt",
        "type": "date",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": true,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.updatedAt",
        "name": "updatedAt",
        "type": "date",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": true,
        "colspan": 6
      },
      {
        "title": "datafastprocessmetrics.form.updatedBy",
        "name": "updatedBy",
        "type": "text",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": true,
        "colspan": 6
      }
    ]
  }
]
        },
        "list": {
          "title": "datafastprocessmetrics.list.title",
          "name": "datafastprocessmetrics",
          "aggregate": [{ "$sort": { "updatedAt": -1 } }, { "$limit": 1000 }],
          "fields": [
  {
    "label": "datafastprocessmetrics.form.moduleName",
    "name": "moduleName",
    "type": "text",
    "width": "160",
    "timeline": true
  },
  {
    "label": "datafastprocessmetrics.form.moduleStage",
    "name": "moduleStage",
    "type": "number",
    "width": "160"
  },
  {
    "label": "datafastprocessmetrics.form.moduleExecutionId",
    "name": "moduleExecutionId",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastprocessmetrics.form.n8nModuleExecutionId",
    "name": "n8nModuleExecutionId",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastprocessmetrics.form.createdAt",
    "name": "createdAt",
    "type": "date",
    "width": "160",
    "template": "date",
    "timeline": true
  },
  {
    "label": "datafastprocessmetrics.form.createdAtDate",
    "name": "createdAtDate",
    "type": "date",
    "width": "160",
    "template": "date"
  },
  {
    "label": "datafastprocessmetrics.form.currentProcessCustomId",
    "name": "currentProcessCustomId",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastprocessmetrics.form.currentStartTimestamp",
    "name": "currentStartTimestamp",
    "type": "date",
    "width": "160",
    "template": "date"
  },
  {
    "label": "datafastprocessmetrics.form.currentStatus",
    "name": "currentStatus",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastprocessmetrics.form.endTimestamp",
    "name": "endTimestamp",
    "type": "date",
    "width": "160",
    "template": "date"
  },
  {
    "label": "datafastprocessmetrics.form.lastSuccessfulExecution",
    "name": "lastSuccessfulExecution",
    "type": "object",
    "width": "160"
  },
  {
    "label": "datafastprocessmetrics.form.processName",
    "name": "processName",
    "type": "text",
    "width": "160",
    "timeline": true
  },
  {
    "label": "datafastprocessmetrics.form.projectCode",
    "name": "projectCode",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastprocessmetrics.form.database",
    "name": "database",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastprocessmetrics.form.totalDurationSecondsSum",
    "name": "totalDurationSecondsSum",
    "type": "number",
    "width": "160"
  },
  {
    "label": "datafastprocessmetrics.form.lastExecutionDurationSeconds",
    "name": "lastExecutionDurationSeconds",
    "type": "number",
    "width": "160"
  },
  {
    "label": "datafastprocessmetrics.form.averageDurationSeconds",
    "name": "averageDurationSeconds",
    "type": "number",
    "width": "160"
  },
  {
    "label": "datafastprocessmetrics.form.totalExecutionsCount",
    "name": "totalExecutionsCount",
    "type": "number",
    "width": "160"
  },
  {
    "label": "datafastprocessmetrics.form.totalFailedCount",
    "name": "totalFailedCount",
    "type": "number",
    "width": "160"
  },
  {
    "label": "datafastprocessmetrics.form.totalSuccessCount",
    "name": "totalSuccessCount",
    "type": "number",
    "width": "160"
  },
  {
    "label": "datafastprocessmetrics.form.updatedAt",
    "name": "updatedAt",
    "type": "date",
    "width": "160",
    "template": "date",
    "timeline": true
  },
  {
    "label": "datafastprocessmetrics.form.updatedAtDate",
    "name": "updatedAtDate",
    "type": "date",
    "width": "160",
    "template": "date"
  },
  {
    "label": "datafastprocessmetrics.form.updatedBy",
    "name": "updatedBy",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastprocessmetrics.form.totalRetriesCount",
    "name": "totalRetriesCount",
    "type": "number",
    "width": "160"
  }
]
        },
        "lookup": {
          "title": "moduleName",
          "name": "datafastprocessmetrics",
          "fields": [
  {
    "label": "datafastprocessmetrics.form.moduleName",
    "name": "moduleName"
  },
  {
    "label": "datafastprocessmetrics.form.currentStatus",
    "name": "currentStatus"
  },
  {
    "label": "datafastprocessmetrics.form.processName",
    "name": "processName"
  }
]
        },
        "relations": {}
      },
      "schema": {
  "moduleName": {
    "type": "String"
  },
  "moduleStage": {
    "type": "Number"
  },
  "moduleExecutionId": {
    "type": "String"
  },
  "n8nModuleExecutionId": {
    "type": "String"
  },
  "createdAt": {
    "type": "Date",
    "required": true
  },
  "createdAtDate": {
    "type": "Date",
    "required": true
  },
  "currentProcessCustomId": {
    "type": "String",
    "required": true
  },
  "currentStartTimestamp": {
    "type": "Date",
    "required": true
  },
  "currentStatus": {
    "type": "String",
    "required": true
  },
  "endTimestamp": {
    "type": "Date",
    "required": true
  },
  "errorsHistory": {
    "type": "Array",
    "required": true,
    "schema": {
      "message": {
        "type": "String",
        "required": true
      },
      "nodeName": {
        "type": "String",
        "required": true
      },
      "operationName": {
        "type": "String",
        "required": true
      },
      "processCustomId": {
        "type": "String",
        "required": true
      },
      "timestamp": {
        "type": "Date",
        "required": true
      }
    }
  },
  "lastSuccessfulExecution": {
    "type": "Object",
    "required": true,
    "schema": {
      "endTimestamp": {
        "type": "Date",
        "required": true
      },
      "operationDate": {
        "type": "Date",
        "required": true
      }
    }
  },
  "processName": {
    "type": "String",
    "required": true
  },
  "projectCode": {
    "type": "String",
    "required": true
  },
  "database": {
    "type": "String"
  },
  "totalDurationSecondsSum": {
    "type": "Number",
    "required": true
  },
  "lastExecutionDurationSeconds": {
    "type": "Number"
  },
  "averageDurationSeconds": {
    "type": "Number"
  },
  "totalExecutionsCount": {
    "type": "Number",
    "required": true
  },
  "totalFailedCount": {
    "type": "Number",
    "required": true
  },
  "totalSuccessCount": {
    "type": "Number",
    "required": true
  },
  "updatedAt": {
    "type": "Date",
    "required": true
  },
  "updatedAtDate": {
    "type": "Date",
    "required": true
  },
  "updatedBy": {
    "type": "String",
    "required": true
  },
  "totalRetriesCount": {
    "type": "Number"
  },
  "retryHistory": {
    "type": "Array",
    "schema": {
      "retryNumber": {
        "type": "Number",
        "required": true
      },
      "n8nProcessExecutionId": {
        "type": "String",
        "required": true
      },
      "mode": {
        "type": "String",
        "required": true
      },
      "selectedOperations": {
        "type": "Array",
        "required": true,
        "items": {
          "type": "String"
        }
      },
      "startedAt": {
        "type": "Date",
        "required": true
      }
    }
  }
},
      "updatedAt": new Date()
    }
  },
  { upsert: true }
);

print("✔ Modelo 'Datafastprocessmetric' registrado exitosamente en la colección 'Model'.");
