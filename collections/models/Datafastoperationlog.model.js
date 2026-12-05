/**
 * Script de Mongo Shell (mongosh) autogenerado para registrar el modelo
 * 'Datafastoperationlog' en la colección 'Model' de MongoDB.
 *
 * Convención del modelo:
 *  - name: "Datafastoperationlog" (Singular)
 *  - collectionName: "Datafastoperationlogs" (Colección real Mongo)
 *  - path: "/datafastoperationlogs" (Plural minúsculas)
 *
 * Generado desde: Datafastoperationlogs.schema.json
 * Ejecución:
 *   mongosh "mongodb://<host>:<port>/sidis" collections/models/Datafastoperationlog.model.js
 */

print("Registrando modelo 'Datafastoperationlog' (/datafastoperationlogs) en la colección 'Model'...");

db.getCollection("Model").updateOne(
  { path: "/datafastoperationlogs" },
  {
    $set: {
      "name": "Datafastoperationlog",
      "collectionName": "Datafastoperationlogs",
      "path": "/datafastoperationlogs",
      "product": "sidis",
      "config": {
        "title": "sidebar.datafastoperationlogs.title",
        "name": "datafastoperationlogs",
        "apiurl": "datafastoperationlogs",
        "apiVersion": "v1",
        "actions": [
          { "title": "sidebar.datafastoperationlogs.add", "name": "create" },
          { "title": "sidebar.datafastoperationlogs.list", "name": "list" }
        ],
        "form": {
          "sections": [
  {
    "title": "datafastoperationlogs.form.generalInfo",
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
        "title": "datafastoperationlogs.form.moduleName",
        "name": "moduleName",
        "type": "text",
        "visible": true,
        "disabled": false,
        "filterable": true,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.moduleStage",
        "name": "moduleStage",
        "type": "number",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.operationName",
        "name": "operationName",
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
        "title": "datafastoperationlogs.form.processCustomId",
        "name": "processCustomId",
        "type": "text",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": true,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.processName",
        "name": "processName",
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
        "title": "datafastoperationlogs.form.status",
        "name": "status",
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
    "title": "datafastoperationlogs.form.detailInfo",
    "name": "section_detail",
    "fields": [
      {
        "title": "datafastoperationlogs.form.moduleExecutionId",
        "name": "moduleExecutionId",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.n8nModuleExecutionId",
        "name": "n8nModuleExecutionId",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.sequenceExecutionId",
        "name": "sequenceExecutionId",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.n8nSequenceExecutionId",
        "name": "n8nSequenceExecutionId",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.dependencies",
        "name": "dependencies",
        "type": "array",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 12
      },
      {
        "title": "datafastoperationlogs.form.durationSeconds",
        "name": "durationSeconds",
        "type": "number",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.endTimestamp",
        "name": "endTimestamp",
        "type": "date",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.errorMessage",
        "name": "errorMessage",
        "type": "textarea",
        "visible": true,
        "disabled": false,
        "colspan": 12
      },
      {
        "title": "datafastoperationlogs.form.errorStacktrace",
        "name": "errorStacktrace",
        "type": "textarea",
        "visible": true,
        "disabled": false,
        "colspan": 12
      },
      {
        "title": "datafastoperationlogs.form.errorDetails",
        "name": "errorDetails",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.isSubOperation",
        "name": "isSubOperation",
        "type": "boolean",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.n8nExecutionId",
        "name": "n8nExecutionId",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.n8nNodeNameOnError",
        "name": "n8nNodeNameOnError",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.n8nParentExecutionId",
        "name": "n8nParentExecutionId",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.n8nProcessExecutionId",
        "name": "n8nProcessExecutionId",
        "type": "text",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.operationConfig",
        "name": "operationConfig",
        "type": "object",
        "visible": true,
        "disabled": false,
        "colspan": 12,
        "schema": {
          "_id": {
            "title": "datafastoperationlogs.form.operationConfig._id",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "moduleName": {
            "title": "datafastoperationlogs.form.operationConfig.moduleName",
            "type": "text"
          },
          "moduleStage": {
            "title": "datafastoperationlogs.form.operationConfig.moduleStage",
            "type": "number"
          },
          "moduleExecutionId": {
            "title": "datafastoperationlogs.form.operationConfig.moduleExecutionId",
            "type": "text"
          },
          "n8nModuleExecutionId": {
            "title": "datafastoperationlogs.form.operationConfig.n8nModuleExecutionId",
            "type": "text"
          },
          "createdAt": {
            "title": "datafastoperationlogs.form.operationConfig.createdAt",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "dependencies": {
            "title": "datafastoperationlogs.form.operationConfig.dependencies",
            "type": "array",
            "items": {
              "type": "text"
            },
            "validator": [
              "required"
            ]
          },
          "isSubOperation": {
            "title": "datafastoperationlogs.form.operationConfig.isSubOperation",
            "type": "boolean",
            "validator": [
              "required"
            ]
          },
          "n8nProcessExecutionId": {
            "title": "datafastoperationlogs.form.operationConfig.n8nProcessExecutionId",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "operationName": {
            "title": "datafastoperationlogs.form.operationConfig.operationName",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "operationSpecificDate": {
            "title": "datafastoperationlogs.form.operationConfig.operationSpecificDate",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "parallelizationValue": {
            "title": "datafastoperationlogs.form.operationConfig.parallelizationValue",
            "type": "number",
            "validator": [
              "required"
            ]
          },
          "processCustomId": {
            "title": "datafastoperationlogs.form.operationConfig.processCustomId",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "processName": {
            "title": "datafastoperationlogs.form.operationConfig.processName",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "status": {
            "title": "datafastoperationlogs.form.operationConfig.status",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "triggeredBy": {
            "title": "datafastoperationlogs.form.operationConfig.triggeredBy",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "updatedAt": {
            "title": "datafastoperationlogs.form.operationConfig.updatedAt",
            "type": "text"
          }
        }
      },
      {
        "title": "datafastoperationlogs.form.operationSpecificDate",
        "name": "operationSpecificDate",
        "type": "text",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.parallelizationValue",
        "name": "parallelizationValue",
        "type": "number",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.projectCode",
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
        "title": "datafastoperationlogs.form.database",
        "name": "database",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.startTimestamp",
        "name": "startTimestamp",
        "type": "date",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.skipReason",
        "name": "skipReason",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.triggeredBy",
        "name": "triggeredBy",
        "type": "text",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.retryAttempts",
        "name": "retryAttempts",
        "type": "number",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.retryCount",
        "name": "retryCount",
        "type": "number",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.isSelected",
        "name": "isSelected",
        "type": "boolean",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastoperationlogs.form.errorHistory",
        "name": "errorHistory",
        "type": "array",
        "visible": true,
        "disabled": false,
        "colspan": 12,
        "schema": {
          "retryCount": {
            "title": "datafastoperationlogs.form.errorHistory.retryCount",
            "type": "number",
            "validator": [
              "required"
            ]
          },
          "previousStatus": {
            "title": "datafastoperationlogs.form.errorHistory.previousStatus",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "errorMessage": {
            "title": "datafastoperationlogs.form.errorHistory.errorMessage",
            "type": "textarea"
          },
          "errorStacktrace": {
            "title": "datafastoperationlogs.form.errorHistory.errorStacktrace",
            "type": "textarea"
          },
          "errorDetails": {
            "title": "datafastoperationlogs.form.errorHistory.errorDetails",
            "type": "text"
          },
          "n8nNodeNameOnError": {
            "title": "datafastoperationlogs.form.errorHistory.n8nNodeNameOnError",
            "type": "text"
          },
          "n8nExecutionId": {
            "title": "datafastoperationlogs.form.errorHistory.n8nExecutionId",
            "type": "text"
          },
          "failedAt": {
            "title": "datafastoperationlogs.form.errorHistory.failedAt",
            "type": "date"
          }
        }
      },
      {
        "title": "datafastoperationlogs.form.executionHistory",
        "name": "executionHistory",
        "type": "array",
        "visible": true,
        "disabled": false,
        "colspan": 12
      }
    ]
  },
  {
    "title": "users.form.info",
    "name": "section_audit",
    "fields": [
      {
        "title": "datafastoperationlogs.form.createdAt",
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
        "title": "datafastoperationlogs.form.updatedAt",
        "name": "updatedAt",
        "type": "date",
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
          "title": "datafastoperationlogs.list.title",
          "name": "datafastoperationlogs",
          "aggregate": [{ "$sort": { "updatedAt": -1 } }, { "$limit": 1000 }],
          "fields": [
  {
    "label": "datafastoperationlogs.form.moduleName",
    "name": "moduleName",
    "type": "text",
    "width": "160",
    "timeline": true
  },
  {
    "label": "datafastoperationlogs.form.moduleStage",
    "name": "moduleStage",
    "type": "number",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.moduleExecutionId",
    "name": "moduleExecutionId",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.n8nModuleExecutionId",
    "name": "n8nModuleExecutionId",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.sequenceExecutionId",
    "name": "sequenceExecutionId",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.n8nSequenceExecutionId",
    "name": "n8nSequenceExecutionId",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.createdAt",
    "name": "createdAt",
    "type": "date",
    "width": "160",
    "template": "date",
    "timeline": true
  },
  {
    "label": "datafastoperationlogs.form.dependencies",
    "name": "dependencies",
    "type": "array",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.durationSeconds",
    "name": "durationSeconds",
    "type": "number",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.endTimestamp",
    "name": "endTimestamp",
    "type": "date",
    "width": "160",
    "template": "date"
  },
  {
    "label": "datafastoperationlogs.form.errorMessage",
    "name": "errorMessage",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.errorStacktrace",
    "name": "errorStacktrace",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.errorDetails",
    "name": "errorDetails",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.isSubOperation",
    "name": "isSubOperation",
    "type": "boolean",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.n8nExecutionId",
    "name": "n8nExecutionId",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.n8nNodeNameOnError",
    "name": "n8nNodeNameOnError",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.n8nParentExecutionId",
    "name": "n8nParentExecutionId",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.n8nProcessExecutionId",
    "name": "n8nProcessExecutionId",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.operationName",
    "name": "operationName",
    "type": "text",
    "width": "160",
    "timeline": true
  },
  {
    "label": "datafastoperationlogs.form.operationSpecificDate",
    "name": "operationSpecificDate",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.parallelizationValue",
    "name": "parallelizationValue",
    "type": "number",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.processCustomId",
    "name": "processCustomId",
    "type": "text",
    "width": "160",
    "timeline": true
  },
  {
    "label": "datafastoperationlogs.form.processName",
    "name": "processName",
    "type": "text",
    "width": "160",
    "timeline": true
  },
  {
    "label": "datafastoperationlogs.form.projectCode",
    "name": "projectCode",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.database",
    "name": "database",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.startTimestamp",
    "name": "startTimestamp",
    "type": "date",
    "width": "160",
    "template": "date"
  },
  {
    "label": "datafastoperationlogs.form.status",
    "name": "status",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.skipReason",
    "name": "skipReason",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.triggeredBy",
    "name": "triggeredBy",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.updatedAt",
    "name": "updatedAt",
    "type": "date",
    "width": "160",
    "template": "date",
    "timeline": true
  },
  {
    "label": "datafastoperationlogs.form.retryAttempts",
    "name": "retryAttempts",
    "type": "number",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.retryCount",
    "name": "retryCount",
    "type": "number",
    "width": "160"
  },
  {
    "label": "datafastoperationlogs.form.isSelected",
    "name": "isSelected",
    "type": "boolean",
    "width": "160"
  }
]
        },
        "lookup": {
          "title": "moduleName",
          "name": "datafastoperationlogs",
          "fields": [
  {
    "label": "datafastoperationlogs.form.moduleName",
    "name": "moduleName"
  },
  {
    "label": "datafastoperationlogs.form.operationName",
    "name": "operationName"
  },
  {
    "label": "datafastoperationlogs.form.processCustomId",
    "name": "processCustomId"
  },
  {
    "label": "datafastoperationlogs.form.processName",
    "name": "processName"
  },
  {
    "label": "datafastoperationlogs.form.status",
    "name": "status"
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
  "sequenceExecutionId": {
    "type": "String"
  },
  "n8nSequenceExecutionId": {
    "type": "String"
  },
  "createdAt": {
    "type": "Date",
    "required": true
  },
  "dependencies": {
    "type": "Array",
    "required": true
  },
  "durationSeconds": {
    "type": "Number"
  },
  "endTimestamp": {
    "type": "Date"
  },
  "errorMessage": {
    "type": "String"
  },
  "errorStacktrace": {
    "type": "String"
  },
  "errorDetails": {
    "type": "String"
  },
  "isSubOperation": {
    "type": "Boolean",
    "required": true
  },
  "n8nExecutionId": {
    "type": "String"
  },
  "n8nNodeNameOnError": {
    "type": "String"
  },
  "n8nParentExecutionId": {
    "type": "String"
  },
  "n8nProcessExecutionId": {
    "type": "String",
    "required": true
  },
  "operationConfig": {
    "type": "Object",
    "schema": {
      "_id": {
        "type": "String",
        "required": true
      },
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
        "type": "String",
        "required": true
      },
      "dependencies": {
        "type": "Array",
        "required": true,
        "items": {
          "type": "String"
        }
      },
      "isSubOperation": {
        "type": "Boolean",
        "required": true
      },
      "n8nProcessExecutionId": {
        "type": "String",
        "required": true
      },
      "operationName": {
        "type": "String",
        "required": true
      },
      "operationSpecificDate": {
        "type": "String",
        "required": true
      },
      "parallelizationValue": {
        "type": "Number",
        "required": true
      },
      "processCustomId": {
        "type": "String",
        "required": true
      },
      "processName": {
        "type": "String",
        "required": true
      },
      "status": {
        "type": "String",
        "required": true
      },
      "triggeredBy": {
        "type": "String",
        "required": true
      },
      "updatedAt": {
        "type": "String"
      }
    }
  },
  "operationName": {
    "type": "String",
    "required": true
  },
  "operationSpecificDate": {
    "type": "String",
    "required": true
  },
  "parallelizationValue": {
    "type": "Number",
    "required": true
  },
  "processCustomId": {
    "type": "String",
    "required": true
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
  "startTimestamp": {
    "type": "Date"
  },
  "status": {
    "type": "String",
    "required": true
  },
  "skipReason": {
    "type": "String"
  },
  "triggeredBy": {
    "type": "String",
    "required": true
  },
  "updatedAt": {
    "type": "Date",
    "required": true
  },
  "retryAttempts": {
    "type": "Number"
  },
  "retryCount": {
    "type": "Number"
  },
  "isSelected": {
    "type": "Boolean"
  },
  "errorHistory": {
    "type": "Array",
    "schema": {
      "retryCount": {
        "type": "Number",
        "required": true
      },
      "previousStatus": {
        "type": "String",
        "required": true
      },
      "errorMessage": {
        "type": "String"
      },
      "errorStacktrace": {
        "type": "String"
      },
      "errorDetails": {
        "type": "String"
      },
      "n8nNodeNameOnError": {
        "type": "String"
      },
      "n8nExecutionId": {
        "type": "String"
      },
      "failedAt": {
        "type": "Date"
      }
    }
  },
  "executionHistory": {
    "type": "Array"
  }
},
      "updatedAt": new Date()
    }
  },
  { upsert: true }
);

print("✔ Modelo 'Datafastoperationlog' registrado exitosamente en la colección 'Model'.");
