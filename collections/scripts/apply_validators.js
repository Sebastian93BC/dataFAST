/**
 * ARCHIVO GENERADO — no editar a mano.
 *
 * Generado por: collections/scripts/generate_validators.js
 * Fuentes:      collections/schemas/*.schema.json
 *               collections/indexes.manifest.json
 *
 * Aplica los validadores $jsonSchema con collMod y asegura los indices.
 * NO destructivo: no hace drop(), no borra datos, no inserta semillas.
 *
 * validationLevel "moderate" es deliberado: valida inserts y updates de
 * documentos que ya cumplen el schema, pero no rompe los documentos
 * historicos que no tengan los campos nuevos.
 *
 * El validador solo exige _id y los campos de la clave unica de cada
 * coleccion (indices unicos del manifest); los required anidados se quitan.
 * Los tipos se validan para los campos presentes. Ver validator_schema.js.
 *
 * Ejecucion (normalmente via db.sh apply-validators):
 *   mongosh "<uri>" --file collections/scripts/apply_validators.js
 */

function applyValidator(collectionName, validator) {
  const exists = db.getCollectionNames().indexOf(collectionName) !== -1;
  if (!exists) {
    print("⚠ " + collectionName + ": la coleccion no existe. Creandola.");
    db.createCollection(collectionName, {
      validator: validator,
      validationLevel: "moderate",
      validationAction: "error"
    });
    print("✔ " + collectionName + ": creada con validador.");
    return;
  }

  const res = db.runCommand({
    collMod: collectionName,
    validator: validator,
    validationLevel: "moderate",
    validationAction: "error"
  });

  if (res.ok === 1) {
    print("✔ " + collectionName + ": validador aplicado (collMod).");
  } else {
    print("❌ " + collectionName + ": fallo collMod -> " + JSON.stringify(res));
  }
}

function ensureIndex(collectionName, key, options) {
  if (db.getCollectionNames().indexOf(collectionName) === -1) {
    print("⚠ " + collectionName + ": no existe, se omite el indice " + options.name);
    return;
  }
  try {
    db.getCollection(collectionName).createIndex(key, options);
    print("  · indice " + options.name + " ok");
  } catch (err) {
    // Un indice ya existente con las mismas claves y distinto nombre, o con
    // opciones incompatibles, hace que createIndex lance. Se informa y se sigue:
    // recrearlo requiere decision humana.
    print("  ⚠ indice " + options.name + ": " + err.message);
  }
}

print("Aplicando validadores e indices sobre la base '" + db.getName() + "'...");
print("");

// ---------------------------------------------------------------
// Datafastoperationlogs
// ---------------------------------------------------------------
applyValidator("Datafastoperationlogs", {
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
    });

// Clave funcional primaria: evita duplicados en la misma corrida. Su prefijo processCustomId sirve tambien al polling por proceso.
ensureIndex("Datafastoperationlogs", {"processCustomId":1,"operationName":1,"parallelizationValue":1}, {"unique":true,"name":"ux_processCustomId_operationName_parallelizationValue"});

// Safety net del gestor de errores.
ensureIndex("Datafastoperationlogs", {"n8nExecutionId":1}, {"name":"ix_n8nExecutionId"});

// Safety net del gestor de errores.
ensureIndex("Datafastoperationlogs", {"n8nParentExecutionId":1}, {"name":"ix_n8nParentExecutionId"});

// Safety net del gestor de errores (nivel 3): MongoDB_CheckOrchestrator busca los logs PENDING de la ejecucion de dataFAST que cayo.
ensureIndex("Datafastoperationlogs", {"n8nProcessExecutionId":1,"status":1}, {"name":"ix_n8nProcessExecutionId_status"});

// Latido del watchdog del controller de fechas: agrega los logs de un modulo.
ensureIndex("Datafastoperationlogs", {"moduleExecutionId":1}, {"name":"ix_moduleExecutionId"});

// Tableros por modulo y estado.
ensureIndex("Datafastoperationlogs", {"moduleName":1,"status":1}, {"name":"ix_moduleName_status"});

// Trazabilidad de secuencia: recupera todas las operaciones de todas las fechas de una corrida. sparse porque queda null en ejecuciones que no vienen del controller de fechas.
ensureIndex("Datafastoperationlogs", {"sequenceExecutionId":1}, {"name":"ix_sequenceExecutionId","sparse":true});

// ---------------------------------------------------------------
// Datafastprocess
// ---------------------------------------------------------------
applyValidator("Datafastprocess", {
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
    });

// Clave funcional primaria del blueprint de proceso.
ensureIndex("Datafastprocess", {"processName":1}, {"unique":true,"name":"ux_processName"});

// ---------------------------------------------------------------
// Datafastprocessmetrics
// ---------------------------------------------------------------
applyValidator("Datafastprocessmetrics", {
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
    });

// La coleccion es un singleton por proceso: un documento por processName.
ensureIndex("Datafastprocessmetrics", {"processName":1}, {"unique":true,"name":"ux_metrics_processName"});

// Senal de completitud del polling por modulo.
ensureIndex("Datafastprocessmetrics", {"moduleExecutionId":1}, {"name":"ix_metrics_moduleExecutionId"});

print("");
print("✔ Proceso terminado. Ninguna coleccion fue borrada.");
