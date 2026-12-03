/**
 * ARCHIVO GENERADO — no editar a mano.
 *
 * Generado por: collections/scripts/generate_setup.js
 * Fuentes:      collections/schemas/*.schema.json
 *               collections/indexes.manifest.json
 *               collections/scripts/seed_data.js
 *
 * DESTRUCTIVO: hace drop() de las colecciones y las recrea con validadores,
 * indices y datos semilla. El validador solo exige _id y la clave unica de
 * cada coleccion (ver validator_schema.js). Solo greenfield/dev. Para una base con datos usa
 * apply_validators.js (db.sh apply-validators).
 *
 * Ejecucion (normalmente via db.sh setup):
 *   mongosh "<uri>" --file collections/scripts/setup_collections.js
 */

print("Iniciando la configuracion de la base '" + db.getName() + "'...");

["Datafastoperationlogs", "Datafastprocess", "Datafastprocessmetrics"].forEach(function (colName) {
  if (db.getCollectionNames().indexOf(colName) !== -1) {
    print("Eliminando coleccion existente: " + colName);
    db.getCollection(colName).drop();
  }
});

print("Creando coleccion 'Datafastoperationlogs' con validador e indices...");
db.createCollection("Datafastoperationlogs", {
  validator: {
    "$jsonSchema": {
      "bsonType": "object",
      "required": [
        "_id",
        "processCustomId",
        "operationName",
        "parallelizationValue"
      ],
      "properties": {
        "processCustomId": {
          "bsonType": "string"
        },
        "operationName": {
          "bsonType": "string"
        },
        "parallelizationValue": {
          "bsonType": [
            "null",
            "number"
          ]
        }
      }
    }
  },
  validationLevel: "moderate",
  validationAction: "error"
});
// Clave funcional primaria: evita duplicados en la misma corrida. Su prefijo processCustomId sirve tambien al polling por proceso.
db.getCollection("Datafastoperationlogs").createIndex({"processCustomId":1,"operationName":1,"parallelizationValue":1}, {"unique":true,"name":"ux_processCustomId_operationName_parallelizationValue"});
// Safety net del gestor de errores.
db.getCollection("Datafastoperationlogs").createIndex({"n8nExecutionId":1}, {"name":"ix_n8nExecutionId"});
// Safety net del gestor de errores.
db.getCollection("Datafastoperationlogs").createIndex({"n8nParentExecutionId":1}, {"name":"ix_n8nParentExecutionId"});
// Safety net del gestor de errores (nivel 3): MongoDB_CheckOrchestrator busca los logs PENDING de la ejecucion de dataFAST que cayo.
db.getCollection("Datafastoperationlogs").createIndex({"n8nProcessExecutionId":1,"status":1}, {"name":"ix_n8nProcessExecutionId_status"});
// Latido del watchdog del controller de fechas: agrega los logs de un modulo.
db.getCollection("Datafastoperationlogs").createIndex({"moduleExecutionId":1}, {"name":"ix_moduleExecutionId"});
// Tableros por modulo y estado.
db.getCollection("Datafastoperationlogs").createIndex({"moduleName":1,"status":1}, {"name":"ix_moduleName_status"});
// Trazabilidad de secuencia: recupera todas las operaciones de todas las fechas de una corrida. sparse porque queda null en ejecuciones que no vienen del controller de fechas.
db.getCollection("Datafastoperationlogs").createIndex({"sequenceExecutionId":1}, {"name":"ix_sequenceExecutionId","sparse":true});

print("Creando coleccion 'Datafastprocess' con validador e indices...");
db.createCollection("Datafastprocess", {
  validator: {
    "$jsonSchema": {
      "bsonType": "object",
      "required": [
        "_id",
        "processName"
      ],
      "properties": {
        "processName": {
          "bsonType": "string"
        }
      },
      "anyOf": [
        {
          "properties": {
            "processType": {
              "not": {
                "pattern": "(?i)batch"
              }
            }
          }
        },
        {
          "required": [
            "collectionName",
            "batchSize"
          ]
        }
      ]
    }
  },
  validationLevel: "moderate",
  validationAction: "error"
});
// Clave funcional primaria del blueprint de proceso.
db.getCollection("Datafastprocess").createIndex({"processName":1}, {"unique":true,"name":"ux_processName"});

print("Creando coleccion 'Datafastprocessmetrics' con validador e indices...");
db.createCollection("Datafastprocessmetrics", {
  validator: {
    "$jsonSchema": {
      "bsonType": "object",
      "required": [
        "_id",
        "processName"
      ],
      "properties": {
        "processName": {
          "bsonType": "string"
        }
      }
    }
  },
  validationLevel: "moderate",
  validationAction: "error"
});
// La coleccion es un singleton por proceso: un documento por processName.
db.getCollection("Datafastprocessmetrics").createIndex({"processName":1}, {"unique":true,"name":"ux_metrics_processName"});
// Senal de completitud del polling por modulo.
db.getCollection("Datafastprocessmetrics").createIndex({"moduleExecutionId":1}, {"name":"ix_metrics_moduleExecutionId"});

/**
 * Datos semilla para entornos de desarrollo/testing. Mantenido a mano.
 * generate_setup.js lo incrusta al final de setup_collections.js.
 * Fragmento mongosh: no se ejecuta solo (depende de las colecciones ya creadas).
 */

// -------------------------------------------------------------
// 4. Inserción de Datos Iniciales (Seed Data)
// -------------------------------------------------------------

print("Insertando datos semilla en 'Datafastprocess'...");
db.Datafastprocess.insertMany([
    {
      "_id": ObjectId("6a39b8ce10169590885ddcb5"),
      "processName": "Demo_Ingesta_Ventas_Diarias",
      "projectCode": "DEMO",
      "database": "demo",
      "processType": "DailyExecution",
      "moduleName": "ModuloETL",
      "moduleStage": 1,
      "processDescription": "Proceso diario de extracción, limpieza y cálculo de KPIs de ventas de tiendas físicas y online con descargas paralelas.",
      "operations": [
        {
          "operationName": "op1_descarga_ventas_fisicas",
          "operationType": "code",
          "processStage": 1,
          "dependencies": [],
          "parallelBatchCount": 1,
          "retryAttempts": 3,
          "isActive": true
        },
        {
          "operationName": "op2_descarga_ventas_online",
          "operationType": "code",
          "processStage": 1,
          "dependencies": [],
          "parallelBatchCount": 1,
          "retryAttempts": 3,
          "isActive": true
        },
        {
          "operationName": "op3_transformacion_consolidada",
          "operationType": "aggregation",
          "processStage": 2,
          "dependencies": ["op1_descarga_ventas_fisicas", "op2_descarga_ventas_online"],
          "parallelBatchCount": 1,
          "retryAttempts": 1,
          "isActive": true
        },
        {
          "operationName": "op4_calculo_kpis",
          "operationType": "aggregation",
          "processStage": 3,
          "dependencies": ["op3_transformacion_consolidada"],
          "parallelBatchCount": 1,
          "retryAttempts": 1,
          "isActive": true
        }
      ],
      "createAt": ISODate("2026-06-25T00:00:00.000Z"),
      "createBy": "dataFAST",
      "updateAt": ISODate("2026-07-07T20:37:59.329Z"),
      "version": 1,
      "updateBy": "dataFAST"
    },
    {
      "_id": ObjectId("6a3d9837215d4a9c2966647b"),
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "database": "demo",
      "createAt": ISODate("2026-06-25T00:00:00.000Z"),
      "createBy": "admin_datos",
      "moduleName": "Analytics",
      "moduleStage": 1,
      "operations": [
        {
          "operationName": "op1_ingesta_crm",
          "operationType": "code",
          "processStage": 1,
          "dependencies": [],
          "parallelBatchCount": 1,
          "retryAttempts": 3,
          "isActive": true
        },
        {
          "operationName": "op2_ingesta_erp_ventas",
          "operationType": "code",
          "processStage": 1,
          "dependencies": [],
          "parallelBatchCount": 4,
          "retryAttempts": 5,
          "isActive": true
        },
        {
          "operationName": "op3_ingesta_erp_inventario",
          "operationType": "code",
          "processStage": 1,
          "dependencies": [],
          "parallelBatchCount": 4,
          "retryAttempts": 5,
          "isActive": true
        },
        {
          "operationName": "op4_limpieza_clientes",
          "operationType": "aggregation",
          "processStage": 2,
          "dependencies": ["op1_ingesta_crm"],
          "parallelBatchCount": 1,
          "retryAttempts": 2,
          "isActive": true
        },
        {
          "operationName": "op5_transformacion_ventas",
          "operationType": "aggregation",
          "processStage": 2,
          "dependencies": ["op2_ingesta_erp_ventas"],
          "parallelBatchCount": 4,
          "retryAttempts": 3,
          "isActive": true
        },
        {
          "operationName": "op6_cruce_inventario_ventas",
          "operationType": "code",
          "processStage": 3,
          "dependencies": ["op5_transformacion_ventas", "op3_ingesta_erp_inventario"],
          "parallelBatchCount": 1,
          "retryAttempts": 1,
          "isActive": true
        },
        {
          "operationName": "op7_calculo_kpis_globales",
          "operationType": "aggregation",
          "processStage": 4,
          "dependencies": ["op6_cruce_inventario_ventas", "op4_limpieza_clientes"],
          "parallelBatchCount": 1,
          "retryAttempts": 1,
          "isActive": true
        },
        {
          "operationName": "op8_modelo_predictivo_ml",
          "operationType": "code",
          "processStage": 5,
          "dependencies": ["op7_calculo_kpis_globales"],
          "parallelBatchCount": 1,
          "retryAttempts": 0,
          "isActive": true
        }
      ],
      "collectionName": "RawDataCollection",
      "batchSize": NumberInt(1000),
      "processType": "Batch",
      "updateAt": ISODate("2026-07-10T15:03:29.354Z"),
      "version": 1,
      "updateBy": "admin_datos"
    }
  ]);

print("Insertando datos semilla en 'Datafastoperationlogs'...");
db.Datafastoperationlogs.insertMany([
    {
      "_id": ObjectId("6a4be184bd7273f3958b3515"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "moduleName": "Modulo_ETL_Core",
      "moduleStage": 1,
      "moduleExecutionId": "a3f89e21-4d10-4b8c-9e12-881fa2c4e510",
      "n8nModuleExecutionId": "129845",
      "operationName": "op1_ingesta_crm",
      "parallelizationValue": null,
      "operationSpecificDate": "2026-06-26",
      "dependencies": [],
      "status": "COMPLETED",
      "isSubOperation": false,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39602",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b3515",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "moduleName": "Modulo_ETL_Core",
        "moduleStage": 1,
        "moduleExecutionId": "a3f89e21-4d10-4b8c-9e12-881fa2c4e510",
        "n8nModuleExecutionId": "129845",
        "operationName": "op1_ingesta_crm",
        "parallelizationValue": null,
        "operationSpecificDate": "2026-06-26",
        "dependencies": [],
        "status": "PENDING",
        "isSubOperation": false,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:10:56.714Z"),
      "startTimestamp": ISODate("2026-07-06T17:10:55.542Z"),
      "durationSeconds": Double(1.362),
      "endTimestamp": ISODate("2026-07-06T17:10:56.904Z"),
      "n8nExecutionId": "39603"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b3516"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op2_ingesta_erp_ventas",
      "parallelizationValue": 0,
      "operationSpecificDate": "2026-06-26",
      "dependencies": [],
      "status": "COMPLETED",
      "isSubOperation": true,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39602",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b3516",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op2_ingesta_erp_ventas",
        "parallelizationValue": 0,
        "operationSpecificDate": "2026-06-26",
        "dependencies": [],
        "status": "PENDING",
        "isSubOperation": true,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:11:09.844Z"),
      "startTimestamp": ISODate("2026-07-06T17:11:08.665Z"),
      "durationSeconds": Double(1.326),
      "endTimestamp": ISODate("2026-07-06T17:11:09.991Z"),
      "n8nExecutionId": "39605"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b3517"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op2_ingesta_erp_ventas",
      "parallelizationValue": 1,
      "operationSpecificDate": "2026-06-26",
      "dependencies": [],
      "status": "COMPLETED",
      "isSubOperation": true,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39602",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b3517",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op2_ingesta_erp_ventas",
        "parallelizationValue": 1,
        "operationSpecificDate": "2026-06-26",
        "dependencies": [],
        "status": "PENDING",
        "isSubOperation": true,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:11:23.158Z"),
      "startTimestamp": ISODate("2026-07-06T17:11:22.047Z"),
      "durationSeconds": Double(1.323),
      "endTimestamp": ISODate("2026-07-06T17:11:23.370Z"),
      "n8nExecutionId": "39606"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b3518"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op2_ingesta_erp_ventas",
      "parallelizationValue": 2,
      "operationSpecificDate": "2026-06-26",
      "dependencies": [],
      "status": "COMPLETED",
      "isSubOperation": true,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39602",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b3518",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op2_ingesta_erp_ventas",
        "parallelizationValue": 2,
        "operationSpecificDate": "2026-06-26",
        "dependencies": [],
        "status": "PENDING",
        "isSubOperation": true,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:11:36.329Z"),
      "startTimestamp": ISODate("2026-07-06T17:11:35.260Z"),
      "durationSeconds": Double(1.332),
      "endTimestamp": ISODate("2026-07-06T17:11:36.592Z"),
      "n8nExecutionId": "39608"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b3519"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op2_ingesta_erp_ventas",
      "parallelizationValue": 3,
      "operationSpecificDate": "2026-06-26",
      "dependencies": [],
      "status": "COMPLETED",
      "isSubOperation": true,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39602",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b3519",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op2_ingesta_erp_ventas",
        "parallelizationValue": 3,
        "operationSpecificDate": "2026-06-26",
        "dependencies": [],
        "status": "PENDING",
        "isSubOperation": true,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:11:49.484Z"),
      "startTimestamp": ISODate("2026-07-06T17:11:48.307Z"),
      "durationSeconds": Double(1.339),
      "endTimestamp": ISODate("2026-07-06T17:11:49.646Z"),
      "n8nExecutionId": "39609"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b351a"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op3_ingesta_erp_inventario",
      "parallelizationValue": 0,
      "operationSpecificDate": "2026-06-26",
      "dependencies": [],
      "status": "COMPLETED",
      "isSubOperation": true,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39602",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b351a",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op3_ingesta_erp_inventario",
        "parallelizationValue": 0,
        "operationSpecificDate": "2026-06-26",
        "dependencies": [],
        "status": "PENDING",
        "isSubOperation": true,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:12:02.576Z"),
      "startTimestamp": ISODate("2026-07-06T17:12:01.214Z"),
      "durationSeconds": Double(1.322),
      "endTimestamp": ISODate("2026-07-06T17:12:02.536Z"),
      "n8nExecutionId": "39611"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b351b"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op3_ingesta_erp_inventario",
      "parallelizationValue": 1,
      "operationSpecificDate": "2026-06-26",
      "dependencies": [],
      "status": "COMPLETED",
      "isSubOperation": true,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39602",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b351b",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op3_ingesta_erp_inventario",
        "parallelizationValue": 1,
        "operationSpecificDate": "2026-06-26",
        "dependencies": [],
        "status": "PENDING",
        "isSubOperation": true,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:12:17.111Z"),
      "startTimestamp": ISODate("2026-07-06T17:12:15.658Z"),
      "durationSeconds": Double(1.503),
      "endTimestamp": ISODate("2026-07-06T17:12:17.161Z"),
      "n8nExecutionId": "39613"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b351c"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op3_ingesta_erp_inventario",
      "parallelizationValue": 2,
      "operationSpecificDate": "2026-06-26",
      "dependencies": [],
      "status": "COMPLETED",
      "isSubOperation": true,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39602",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b351c",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op3_ingesta_erp_inventario",
        "parallelizationValue": 2,
        "operationSpecificDate": "2026-06-26",
        "dependencies": [],
        "status": "PENDING",
        "isSubOperation": true,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:12:30.361Z"),
      "startTimestamp": ISODate("2026-07-06T17:12:29.299Z"),
      "durationSeconds": Double(1.318),
      "endTimestamp": ISODate("2026-07-06T17:12:30.617Z"),
      "n8nExecutionId": "39615"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b351d"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op3_ingesta_erp_inventario",
      "parallelizationValue": 3,
      "operationSpecificDate": "2026-06-26",
      "dependencies": [],
      "status": "COMPLETED",
      "isSubOperation": true,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39602",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b351d",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op3_ingesta_erp_inventario",
        "parallelizationValue": 3,
        "operationSpecificDate": "2026-06-26",
        "dependencies": [],
        "status": "PENDING",
        "isSubOperation": true,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:12:45.002Z"),
      "startTimestamp": ISODate("2026-07-06T17:12:43.523Z"),
      "durationSeconds": Double(1.322),
      "endTimestamp": ISODate("2026-07-06T17:12:44.845Z"),
      "n8nExecutionId": "39617"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b351e"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op4_limpieza_clientes",
      "parallelizationValue": null,
      "operationSpecificDate": "2026-06-26",
      "dependencies": ["op1_ingesta_crm"],
      "status": "COMPLETED",
      "isSubOperation": false,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39604",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b351e",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op4_limpieza_clientes",
        "parallelizationValue": null,
        "operationSpecificDate": "2026-06-26",
        "dependencies": ["op1_ingesta_crm"],
        "status": "PENDING",
        "isSubOperation": false,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:11:25.425Z"),
      "startTimestamp": ISODate("2026-07-06T17:11:24.373Z"),
      "durationSeconds": Double(1.331),
      "endTimestamp": ISODate("2026-07-06T17:11:25.704Z"),
      "n8nExecutionId": "39607"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b351f"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op5_transformacion_ventas",
      "parallelizationValue": 0,
      "operationSpecificDate": "2026-06-26",
      "dependencies": ["op2_ingesta_erp_ventas"],
      "status": "COMPLETED",
      "isSubOperation": true,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39610",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b351f",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op5_transformacion_ventas",
        "parallelizationValue": 0,
        "operationSpecificDate": "2026-06-26",
        "dependencies": ["op2_ingesta_erp_ventas"],
        "status": "PENDING",
        "isSubOperation": true,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:12:14.913Z"),
      "startTimestamp": ISODate("2026-07-06T17:12:13.819Z"),
      "durationSeconds": Double(1.333),
      "endTimestamp": ISODate("2026-07-06T17:12:15.152Z"),
      "n8nExecutionId": "39612"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b3520"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op5_transformacion_ventas",
      "parallelizationValue": 1,
      "operationSpecificDate": "2026-06-26",
      "dependencies": ["op2_ingesta_erp_ventas"],
      "status": "COMPLETED",
      "isSubOperation": true,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39610",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b3520",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op5_transformacion_ventas",
        "parallelizationValue": 1,
        "operationSpecificDate": "2026-06-26",
        "dependencies": ["op2_ingesta_erp_ventas"],
        "status": "PENDING",
        "isSubOperation": true,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:12:28.132Z"),
      "startTimestamp": ISODate("2026-07-06T17:12:27.076Z"),
      "durationSeconds": Double(1.336),
      "endTimestamp": ISODate("2026-07-06T17:12:28.412Z"),
      "n8nExecutionId": "39614"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b3521"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op5_transformacion_ventas",
      "parallelizationValue": 2,
      "operationSpecificDate": "2026-06-26",
      "dependencies": ["op2_ingesta_erp_ventas"],
      "status": "COMPLETED",
      "isSubOperation": true,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39610",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b3521",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op5_transformacion_ventas",
        "parallelizationValue": 2,
        "operationSpecificDate": "2026-06-26",
        "dependencies": ["op2_ingesta_erp_ventas"],
        "status": "PENDING",
        "isSubOperation": true,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:12:41.926Z"),
      "startTimestamp": ISODate("2026-07-06T17:12:40.755Z"),
      "durationSeconds": Double(1.437),
      "endTimestamp": ISODate("2026-07-06T17:12:42.192Z"),
      "n8nExecutionId": "39616"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b3522"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op5_transformacion_ventas",
      "parallelizationValue": 3,
      "operationSpecificDate": "2026-06-26",
      "dependencies": ["op2_ingesta_erp_ventas"],
      "status": "COMPLETED",
      "isSubOperation": true,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39610",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b3522",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op5_transformacion_ventas",
        "parallelizationValue": 3,
        "operationSpecificDate": "2026-06-26",
        "dependencies": ["op2_ingesta_erp_ventas"],
        "status": "PENDING",
        "isSubOperation": true,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:12:56.645Z"),
      "startTimestamp": ISODate("2026-07-06T17:12:55.483Z"),
      "durationSeconds": Double(1.335),
      "endTimestamp": ISODate("2026-07-06T17:12:56.818Z"),
      "n8nExecutionId": "39618"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b3523"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op6_cruce_inventario_ventas",
      "parallelizationValue": null,
      "operationSpecificDate": "2026-06-26",
      "dependencies": ["op5_transformacion_ventas", "op3_ingesta_erp_inventario"],
      "status": "COMPLETED",
      "isSubOperation": false,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39619",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b3523",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op6_cruce_inventario_ventas",
        "parallelizationValue": null,
        "operationSpecificDate": "2026-06-26",
        "dependencies": ["op5_transformacion_ventas", "op3_ingesta_erp_inventario"],
        "status": "PENDING",
        "isSubOperation": false,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:13:24.917Z"),
      "startTimestamp": ISODate("2026-07-06T17:13:23.863Z"),
      "durationSeconds": Double(1.332),
      "endTimestamp": ISODate("2026-07-06T17:13:25.195Z"),
      "n8nExecutionId": "39620"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b3524"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op7_calculo_kpis_globales",
      "parallelizationValue": null,
      "operationSpecificDate": "2026-06-26",
      "dependencies": ["op6_cruce_inventario_ventas", "op4_limpieza_clientes"],
      "status": "COMPLETED",
      "isSubOperation": false,
      "createdAt": ISODate("2026-07-06T17:10:26.681Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39621",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b3524",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op7_calculo_kpis_globales",
        "parallelizationValue": null,
        "operationSpecificDate": "2026-06-26",
        "dependencies": ["op6_cruce_inventario_ventas", "op4_limpieza_clientes"],
        "status": "PENDING",
        "isSubOperation": false,
        "createdAt": "2026-07-06T17:10:26.681Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:13:53.413Z"),
      "startTimestamp": ISODate("2026-07-06T17:13:52.361Z"),
      "durationSeconds": Double(1.324),
      "endTimestamp": ISODate("2026-07-06T17:13:53.685Z"),
      "n8nExecutionId": "39622"
    },
    {
      "_id": ObjectId("6a4be184bd7273f3958b3525"),
      "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "operationName": "op8_modelo_predictivo_ml",
      "parallelizationValue": null,
      "operationSpecificDate": "2026-06-26",
      "dependencies": ["op7_calculo_kpis_globales"],
      "status": "COMPLETED",
      "isSubOperation": false,
      "createdAt": ISODate("2026-07-06T17:10:26.682Z"),
      "n8nProcessExecutionId": "39601",
      "triggeredBy": "manual_datafast",
      "n8nParentExecutionId": "39623",
      "operationConfig": {
        "_id": "6a4be184bd7273f3958b3525",
        "processCustomId": "5d7ec114-f408-4e75-8079-a12220ddfb0e",
        "processName": "Demo_ETL_DWH_Global",
        "operationName": "op8_modelo_predictivo_ml",
        "parallelizationValue": null,
        "operationSpecificDate": "2026-06-26",
        "dependencies": ["op7_calculo_kpis_globales"],
        "status": "PENDING",
        "isSubOperation": false,
        "createdAt": "2026-07-06T17:10:26.682Z",
        "n8nProcessExecutionId": "39601",
        "triggeredBy": "manual_datafast"
      },
      "updatedAt": ISODate("2026-07-06T17:14:21.693Z"),
      "startTimestamp": ISODate("2026-07-06T17:14:20.636Z"),
      "durationSeconds": Double(1.395),
      "endTimestamp": ISODate("2026-07-06T17:14:22.031Z"),
      "n8nExecutionId": "39624"
    }
  ]);

print("Insertando datos semilla en 'Datafastprocessmetrics'...");
db.Datafastprocessmetrics.insertMany([
    {
      "_id": ObjectId("6a4bdcb4bd7273f3958b34f2"),
      "processName": "Demo_ETL_DWH_Global",
      "projectCode": "DEMO",
      "moduleName": "Modulo_ETL_Core",
      "moduleStage": 1,
      "moduleExecutionId": "a3f89e21-4d10-4b8c-9e12-881fa2c4e510",
      "n8nModuleExecutionId": "129845",
      "currentStatus": "SUCCESS",
      "currentProcessCustomId": "d36ccf88-6d30-4a7a-ad1d-56a0380f1c68",
      "currentStartTimestamp": ISODate("2026-07-06T17:43:20.179Z"),
      "endTimestamp": ISODate("2026-07-06T17:43:26.592Z"),
      "totalExecutionsCount": 6,
      "totalSuccessCount": 2,
      "totalFailedCount": 0,
      "totalDurationSecondsSum": Double(257),
      "lastSuccessfulExecution": {
        "endTimestamp": ISODate("2026-07-06T17:43:26.592Z"),
        "operationDate": ISODate("2026-06-26T00:00:00.000Z")
      },
      "errorsHistory": [],
      "createdAt": ISODate("2026-07-06T16:49:53.944Z"),
      "createdAtDate": ISODate("2026-07-06T00:00:00.000Z"),
      "updatedAt": ISODate("2026-07-06T17:43:26.592Z"),
      "updatedAtDate": "2026-07-06",
      "updatedBy": "dataFAST"
    },
    {
      "_id": ObjectId("6a4d67741470a911c66717b1"),
      "processName": "Demo_Ingesta_Ventas_Diarias",
      "projectCode": "DEMO",
      "moduleName": "Modulo_Finanzas",
      "moduleStage": 2,
      "moduleExecutionId": "b8c19e34-5f21-4c9d-af23-992eb3d5f621",
      "n8nModuleExecutionId": "129850",
      "currentStatus": "RUNNING",
      "currentProcessCustomId": "7e3b80d4-8d9d-4cd1-b4fa-81f1ffd1f849",
      "currentStartTimestamp": ISODate("2026-07-07T22:58:46.335Z"),
      "endTimestamp": ISODate("2026-07-07T22:46:17.485Z"),
      "totalExecutionsCount": 13,
      "totalSuccessCount": 1,
      "totalFailedCount": 12,
      "totalDurationSecondsSum": Double(482),
      "lastSuccessfulExecution": {
        "endTimestamp": ISODate("2026-07-07T22:28:58.853Z"),
        "operationDate": ISODate("2026-07-07T00:00:00.000Z")
      },
      "errorsHistory": [
        {
          "processCustomId": "a1330b54-ecc0-43d0-8750-20e971f99855",
          "operationName": "Orchestrator_LogicalFailure",
          "nodeName": "Code_EvaluateDependencies",
          "message": "Dependencia rota: hay operaciones FAILED sin cómputo activo; las PENDING dependientes no se ejecutarán.",
          "timestamp": ISODate("2026-07-07T21:03:09.392Z")
        },
        {
          "processCustomId": "d2f08299-da3b-4ac1-8c63-a0cff6c92d43",
          "operationName": "dataFAST_operations_Demo_Ingesta_Ventas_Diarias",
          "nodeName": "Code",
          "message": "Unexpected token '}' [line 2]",
          "timestamp": ISODate("2026-07-07T21:48:54.984Z")
        },
        {
          "processCustomId": "d2f08299-da3b-4ac1-8c63-a0cff6c92d43",
          "operationName": "Orchestrator_LogicalFailure",
          "nodeName": "Code_EvaluateDependencies",
          "message": "Dependencia rota: hay operaciones FAILED sin cómputo activo; las PENDING dependientes no se ejecutarán.",
          "timestamp": ISODate("2026-07-07T21:49:02.578Z")
        },
        {
          "processCustomId": "60cb3cb8-b594-452e-89c9-be1db883bf05",
          "operationName": "dataFAST_operations_Demo_Ingesta_Ventas_Diarias",
          "nodeName": "Code",
          "message": "Unexpected token '}' [line 2]",
          "timestamp": ISODate("2026-07-07T21:54:51.838Z")
        },
        {
          "processCustomId": "60cb3cb8-b594-452e-89c9-be1db883bf05",
          "operationName": "Orchestrator_LogicalFailure",
          "nodeName": "Code_EvaluateDependencies",
          "message": "Dependencia rota: hay operaciones FAILED sin cómputo activo; las PENDING dependientes no se ejecutarán.",
          "timestamp": ISODate("2026-07-07T21:56:04.310Z")
        },
        {
          "processCustomId": "ed1f8f02-1db9-4514-a0fa-4612f89958d4",
          "operationName": "Orchestrator_LogicalFailure",
          "nodeName": "Code_EvaluateDependencies",
          "message": "Dependencia rota: hay operaciones FAILED sin cómputo activo; las PENDING dependientes no se ejecutarán.",
          "timestamp": ISODate("2026-07-07T22:33:13.223Z")
        },
        {
          "processCustomId": "f5b2426e-a3a9-4554-a3dd-e86643747cc8",
          "operationName": "dataFAST_splitter",
          "nodeName": "Code",
          "message": "Illegal newline after throw [line 1]",
          "timestamp": ISODate("2026-07-07T22:40:47.830Z")
        },
        {
          "processCustomId": "f5b2426e-a3a9-4554-a3dd-e86643747cc8",
          "operationName": "Orchestrator_LogicalFailure",
          "nodeName": "Code_EvaluateDependencies",
          "message": "Dependencia rota: hay operaciones FAILED sin cómputo activo; las PENDING dependientes no se ejecutarán.",
          "timestamp": ISODate("2026-07-07T22:40:55.664Z")
        },
        {
          "processCustomId": "e5ff44c0-1798-47a0-9152-eeb67b73b175",
          "operationName": "dataFAST",
          "nodeName": "Code_EvaluateDependencies",
          "message": "Unterminated regular expression [line 48]",
          "timestamp": ISODate("2026-07-07T22:46:17.156Z")
        },
        {
          "processCustomId": "e5ff44c0-1798-47a0-9152-eeb67b73b175",
          "operationName": "dataFAST",
          "nodeName": "Code_EvaluateDependencies",
          "message": "Unterminated regular expression [line 48]",
          "timestamp": ISODate("2026-07-07T22:46:17.266Z")
        },
        {
          "processCustomId": "e5ff44c0-1798-47a0-9152-eeb67b73b175",
          "operationName": "dataFAST",
          "nodeName": "Code_EvaluateDependencies",
          "message": "Unterminated regular expression [line 48]",
          "timestamp": ISODate("2026-07-07T22:46:17.376Z")
        },
        {
          "processCustomId": "e5ff44c0-1798-47a0-9152-eeb67b73b175",
          "operationName": "dataFAST",
          "nodeName": "Code_EvaluateDependencies",
          "message": "Unterminated regular expression [line 48]",
          "timestamp": ISODate("2026-07-07T22:46:17.485Z")
        }
      ],
      "createdAt": ISODate("2026-07-07T22:30:12.507Z"),
      "createdAtDate": ISODate("2026-07-07T00:00:00.000Z"),
      "updatedAt": ISODate("2026-07-07T22:58:46.335Z"),
      "updatedAtDate": ISODate("2026-07-07T00:00:00.000Z"),
      "updatedBy": "dataFAST"
    }
  ]);



print("Configuracion de la base '" + db.getName() + "' completada.");
