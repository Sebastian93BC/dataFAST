/**
 * Script de Mongo Shell (mongosh) autogenerado para registrar el modelo
 * 'Datafastprocess' en la colección 'Model' de MongoDB.
 *
 * Convención del modelo:
 *  - name: "Datafastprocess" (Singular)
 *  - collectionName: "Datafastprocess" (Colección real Mongo)
 *  - path: "/datafastprocesses" (Plural minúsculas)
 *
 * Generado desde: Datafastprocess.schema.json
 * Ejecución:
 *   mongosh "mongodb://<host>:<port>/sidis" collections/models/Datafastprocess.model.js
 */

print("Registrando modelo 'Datafastprocess' (/datafastprocesses) en la colección 'Model'...");

db.getCollection("Model").updateOne(
  { path: "/datafastprocesses" },
  {
    $set: {
      "name": "Datafastprocess",
      "collectionName": "Datafastprocess",
      "path": "/datafastprocesses",
      "product": "sidis",
      "config": {
        "title": "sidebar.datafastprocesses.title",
        "name": "datafastprocesses",
        "apiurl": "datafastprocesses",
        "apiVersion": "v1",
        "actions": [
          { "title": "sidebar.datafastprocesses.add", "name": "create" },
          { "title": "sidebar.datafastprocesses.list", "name": "list" }
        ],
        "form": {
          "sections": [
  {
    "title": "datafastprocesses.form.generalInfo",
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
        "title": "datafastprocesses.form.moduleName",
        "name": "moduleName",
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
        "title": "datafastprocesses.form.moduleStage",
        "name": "moduleStage",
        "type": "number",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocesses.form.processName",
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
        "title": "datafastprocesses.form.processType",
        "name": "processType",
        "type": "text",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocesses.form.version",
        "name": "version",
        "type": "number",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 6
      }
    ]
  },
  {
    "title": "datafastprocesses.form.detailInfo",
    "name": "section_detail",
    "fields": [
      {
        "title": "datafastprocesses.form.collectionName",
        "name": "collectionName",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocesses.form.batchSize",
        "name": "batchSize",
        "type": "number",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocesses.form.operations",
        "name": "operations",
        "type": "array",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": false,
        "colspan": 12,
        "schema": {
          "dependencies": {
            "title": "datafastprocesses.form.operations.dependencies",
            "type": "array",
            "items": {
              "type": "text"
            },
            "validator": [
              "required"
            ]
          },
          "isActive": {
            "title": "datafastprocesses.form.operations.isActive",
            "type": "boolean",
            "validator": [
              "required"
            ]
          },
          "operationName": {
            "title": "datafastprocesses.form.operations.operationName",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "operationType": {
            "title": "datafastprocesses.form.operations.operationType",
            "type": "text",
            "validator": [
              "required"
            ]
          },
          "parallelBatchCount": {
            "title": "datafastprocesses.form.operations.parallelBatchCount",
            "type": "number",
            "validator": [
              "required"
            ]
          },
          "processStage": {
            "title": "datafastprocesses.form.operations.processStage",
            "type": "number",
            "validator": [
              "required"
            ]
          },
          "retryAttempts": {
            "title": "datafastprocesses.form.operations.retryAttempts",
            "type": "number",
            "validator": [
              "required"
            ]
          },
          "cadence": {
            "title": "datafastprocesses.form.operations.cadence",
            "type": "text"
          }
        }
      },
      {
        "title": "datafastprocesses.form.processDescription",
        "name": "processDescription",
        "type": "textarea",
        "visible": true,
        "disabled": false,
        "colspan": 12
      },
      {
        "title": "datafastprocesses.form.projectCode",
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
        "title": "datafastprocesses.form.database",
        "name": "database",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      },
      {
        "title": "datafastprocesses.form.webhookUrl",
        "name": "webhookUrl",
        "type": "text",
        "visible": true,
        "disabled": false,
        "colspan": 6
      }
    ]
  },
  {
    "title": "users.form.info",
    "name": "section_audit",
    "fields": [
      {
        "title": "datafastprocesses.form.createAt",
        "name": "createAt",
        "type": "date",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": true,
        "colspan": 6
      },
      {
        "title": "datafastprocesses.form.createBy",
        "name": "createBy",
        "type": "text",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": true,
        "colspan": 6
      },
      {
        "title": "datafastprocesses.form.updateAt",
        "name": "updateAt",
        "type": "date",
        "validator": [
          "required"
        ],
        "visible": true,
        "disabled": true,
        "colspan": 6
      },
      {
        "title": "datafastprocesses.form.updateBy",
        "name": "updateBy",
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
          "title": "datafastprocesses.list.title",
          "name": "datafastprocesses",
          "aggregate": [{ "$sort": { "updatedAt": -1 } }, { "$limit": 1000 }],
          "fields": [
  {
    "label": "datafastprocesses.form.createAt",
    "name": "createAt",
    "type": "date",
    "width": "160",
    "template": "date",
    "timeline": true
  },
  {
    "label": "datafastprocesses.form.createBy",
    "name": "createBy",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastprocesses.form.collectionName",
    "name": "collectionName",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastprocesses.form.batchSize",
    "name": "batchSize",
    "type": "number",
    "width": "160"
  },
  {
    "label": "datafastprocesses.form.moduleName",
    "name": "moduleName",
    "type": "text",
    "width": "160",
    "timeline": true
  },
  {
    "label": "datafastprocesses.form.moduleStage",
    "name": "moduleStage",
    "type": "number",
    "width": "160"
  },
  {
    "label": "datafastprocesses.form.operations",
    "name": "operations",
    "type": "array",
    "width": "160"
  },
  {
    "label": "datafastprocesses.form.processDescription",
    "name": "processDescription",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastprocesses.form.processName",
    "name": "processName",
    "type": "text",
    "width": "160",
    "timeline": true
  },
  {
    "label": "datafastprocesses.form.projectCode",
    "name": "projectCode",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastprocesses.form.database",
    "name": "database",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastprocesses.form.processType",
    "name": "processType",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastprocesses.form.updateAt",
    "name": "updateAt",
    "type": "date",
    "width": "160",
    "template": "date",
    "timeline": true
  },
  {
    "label": "datafastprocesses.form.updateBy",
    "name": "updateBy",
    "type": "text",
    "width": "160"
  },
  {
    "label": "datafastprocesses.form.version",
    "name": "version",
    "type": "number",
    "width": "160"
  },
  {
    "label": "datafastprocesses.form.webhookUrl",
    "name": "webhookUrl",
    "type": "text",
    "width": "160"
  }
]
        },
        "lookup": {
          "title": "moduleName",
          "name": "datafastprocesses",
          "fields": [
  {
    "label": "datafastprocesses.form.moduleName",
    "name": "moduleName"
  },
  {
    "label": "datafastprocesses.form.processName",
    "name": "processName"
  }
]
        },
        "relations": {}
      },
      "schema": {
  "createAt": {
    "type": "Date",
    "required": true
  },
  "createBy": {
    "type": "String",
    "required": true
  },
  "collectionName": {
    "type": "String"
  },
  "batchSize": {
    "type": "Number"
  },
  "moduleName": {
    "type": "String",
    "required": true
  },
  "moduleStage": {
    "type": "Number",
    "required": true
  },
  "operations": {
    "type": "Array",
    "required": true,
    "schema": {
      "dependencies": {
        "type": "Array",
        "required": true,
        "items": {
          "type": "String"
        }
      },
      "isActive": {
        "type": "Boolean",
        "required": true
      },
      "operationName": {
        "type": "String",
        "required": true
      },
      "operationType": {
        "type": "String",
        "required": true
      },
      "parallelBatchCount": {
        "type": "Number",
        "required": true
      },
      "processStage": {
        "type": "Number",
        "required": true
      },
      "retryAttempts": {
        "type": "Number",
        "required": true
      },
      "cadence": {
        "type": "String"
      }
    }
  },
  "processDescription": {
    "type": "String"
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
  "processType": {
    "type": "String",
    "required": true
  },
  "updateAt": {
    "type": "Date",
    "required": true
  },
  "updateBy": {
    "type": "String",
    "required": true
  },
  "version": {
    "type": "Number",
    "required": true
  },
  "webhookUrl": {
    "type": "String"
  }
},
      "updatedAt": new Date()
    }
  },
  { upsert: true }
);

print("✔ Modelo 'Datafastprocess' registrado exitosamente en la colección 'Model'.");
