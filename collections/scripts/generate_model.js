#!/usr/bin/env node
/**
 * Generator Script: Genera el script de registro en MongoDB (collections/models/<Name>.model.js)
 * a partir del nombre de la colección y su esquema JSON Schema (collections/schemas/<Name>.schema.json).
 *
 * Convención del modelo:
 *  - name: Singular, solo 1ª letra mayúscula (ej: Datafastprocess, Datafastoperationlog, Datafastprocessmetric)
 *  - collectionName: Nombre real de la colección Mongo (ej: Datafastprocess, Datafastoperationlogs, Datafastprocessmetrics)
 *  - path / config.name / apiurl: Plural todo minúsculas (ej: /datafastprocesses, /datafastoperationlogs, /datafastprocessmetrics)
 *
 * Uso:
 *   node collections/scripts/generate_model.js <collectionName> <schemaPath> [outputDir]
 */

const fs = require('fs');
const path = require('path');

// 1. Obtener parámetros CLI
const args = process.argv.slice(2);
if (args.length < 2) {
  console.error("❌ Uso incorrecto.");
  console.error("Uso: node collections/scripts/generate_model.js <collectionName> <schemaPath> [outputDir]");
  process.exit(1);
}

const inputCollectionName = args[0];
const schemaPath = path.resolve(args[1]);
const outputDir = args[2] ? path.resolve(args[2]) : path.resolve(__dirname, '../models');

if (!fs.existsSync(schemaPath)) {
  console.error(`❌ El archivo de esquema no existe: ${schemaPath}`);
  process.exit(1);
}

// 2. Reglas de Derivación de Nombres (Convención del modelo)
function deriveNames(colName) {
  const nameMap = {
    'Datafastprocess': { name: 'Datafastprocess', collectionName: 'Datafastprocess', pathName: 'datafastprocesses' },
    'Datafastoperationlogs': { name: 'Datafastoperationlog', collectionName: 'Datafastoperationlogs', pathName: 'datafastoperationlogs' },
    'Datafastprocessmetrics': { name: 'Datafastprocessmetric', collectionName: 'Datafastprocessmetrics', pathName: 'datafastprocessmetrics' }
  };

  if (nameMap[colName]) {
    return nameMap[colName];
  }

  let singularName = colName;
  if (colName.endsWith('logs')) {
    singularName = colName.slice(0, -1);
  } else if (colName.endsWith('metrics')) {
    singularName = colName.slice(0, -1);
  } else if (colName.endsWith('s') && !colName.endsWith('ss')) {
    singularName = colName.slice(0, -1);
  }

  singularName = singularName.charAt(0).toUpperCase() + singularName.slice(1);

  let pathName = colName.toLowerCase();
  if (!pathName.endsWith('s')) {
    pathName += 's';
  } else if (pathName.endsWith('process')) {
    pathName += 'es';
  }

  return {
    name: singularName,
    collectionName: colName,
    pathName: pathName
  };
}

const derived = deriveNames(inputCollectionName);
const name = derived.name;
const collectionName = derived.collectionName;
const pathName = derived.pathName;
const pathUrl = `/${pathName}`;

console.log(`ℹ Procesando colección: '${collectionName}'`);

// 3. Leer y parsear el archivo JSON Schema
const schemaRaw = fs.readFileSync(schemaPath, 'utf8');
const schemaJson = JSON.parse(schemaRaw);
const jsonSchema = schemaJson.$jsonSchema || schemaJson;

const properties = jsonSchema.properties || {};
const requiredFields = Array.isArray(jsonSchema.required) ? jsonSchema.required : [];

function bsonToFieldType(propName, bsonType) {
  const typeStr = Array.isArray(bsonType) ? bsonType.find(t => t !== 'null') || 'string' : bsonType;
  switch (typeStr) {
    case 'int':
    case 'long':
    case 'double':
    case 'decimal':
    case 'number':
      return 'number';
    case 'bool':
    case 'boolean':
      return 'boolean';
    case 'date':
      return 'date';
    case 'array':
      return 'array';
    case 'object':
      return 'object';
    case 'string':
    default:
      if (propName.toLowerCase().includes('description') || propName.toLowerCase().includes('message') || propName.toLowerCase().includes('stacktrace')) {
        return 'textarea';
      }
      return 'text';
  }
}

function bsonToSchemaType(bsonType) {
  const typeStr = Array.isArray(bsonType) ? bsonType.find(t => t !== 'null') || 'string' : bsonType;
  switch (typeStr) {
    case 'objectId':
      return 'Schema.Types.ObjectId';
    case 'int':
    case 'long':
    case 'double':
    case 'decimal':
    case 'number':
      return 'Number';
    case 'bool':
    case 'boolean':
      return 'Boolean';
    case 'date':
      return 'Date';
    case 'array':
      return 'Array';
    case 'object':
      return 'Object';
    case 'string':
    default:
      return 'String';
  }
}

// Generador recursivo de sub-esquemas de formulario
function parseSubFormSchema(parentPath, propDef) {
  const itemProps = propDef.items ? propDef.items.properties : propDef.properties;
  const itemRequired = propDef.items ? (propDef.items.required || []) : (propDef.required || []);

  if (!itemProps) return null;

  const subSchema = {};
  Object.keys(itemProps).forEach(subKey => {
    const subDef = itemProps[subKey];
    const subType = bsonToFieldType(subKey, subDef.bsonType);
    const isSubReq = itemRequired.includes(subKey);

    const subField = {
      title: `${parentPath}.${subKey}`,
      type: subType
    };

    if (subType === 'array' && subDef.items && subDef.items.bsonType === 'string') {
      subField.items = { type: 'text' };
    } else if (subDef.options) {
      subField.options = subDef.options;
    }

    if (isSubReq) {
      subField.validator = ["required"];
    }

    subSchema[subKey] = subField;
  });

  return subSchema;
}

// Generador recursivo de sub-esquemas de modelo
function parseSubModelSchema(propDef) {
  const itemProps = propDef.items ? propDef.items.properties : propDef.properties;
  const itemRequired = propDef.items ? (propDef.items.required || []) : (propDef.required || []);

  if (!itemProps) return null;

  const subSchema = {};
  Object.keys(itemProps).forEach(subKey => {
    const subDef = itemProps[subKey];
    const sType = bsonToSchemaType(subDef.bsonType);
    const isSubReq = itemRequired.includes(subKey);

    subSchema[subKey] = { type: sType };
    if (isSubReq) {
      subSchema[subKey].required = true;
    }
    if (sType === 'Array' && subDef.items) {
      subSchema[subKey].items = { type: bsonToSchemaType(subDef.items.bsonType) };
    }
  });

  return subSchema;
}

// 4. Construir Secciones del Formulario
const generalFields = [
  { title: "SIDIS Id", name: "id", type: "text", visible: false, disabled: true, colspan: 6 }
];
const auditFields = [];
const detailFields = [];

Object.keys(properties).forEach(propKey => {
  if (propKey === '_id') return;

  const propDef = properties[propKey];
  const fieldType = bsonToFieldType(propKey, propDef.bsonType);
  const isRequired = requiredFields.includes(propKey);

  const fieldObj = {
    title: `${pathName}.form.${propKey}`,
    name: propKey,
    type: fieldType
  };

  if (isRequired) {
    fieldObj.validator = ["required"];
  }

  fieldObj.visible = true;
  fieldObj.disabled = ['createAt', 'createdAt', 'updateAt', 'updatedAt', 'createBy', 'updateBy', 'updatedBy', 'processCustomId'].includes(propKey);
  if (['processName', 'operationName', 'moduleName', 'status', 'currentStatus'].includes(propKey)) {
    fieldObj.filterable = true;
  }
  fieldObj.colspan = (fieldType === 'textarea' || fieldType === 'array' || fieldType === 'object') ? 12 : 6;

  // Si tiene sub-propiedades internas (ej: operations)
  const subFormSchema = parseSubFormSchema(`${pathName}.form.${propKey}`, propDef);
  if (subFormSchema) {
    fieldObj.schema = subFormSchema;
  }

  if (['createAt', 'createdAt', 'updateAt', 'updatedAt', 'createBy', 'updateBy', 'updatedBy'].includes(propKey)) {
    auditFields.push(fieldObj);
  } else if (['processName', 'processType', 'moduleName', 'moduleStage', 'version', 'status', 'currentStatus', 'processCustomId', 'operationName'].includes(propKey)) {
    generalFields.push(fieldObj);
  } else {
    detailFields.push(fieldObj);
  }
});

const sections = [
  {
    title: `${pathName}.form.generalInfo`,
    name: "section_general",
    fields: generalFields
  }
];

if (detailFields.length > 0) {
  sections.push({
    title: `${pathName}.form.detailInfo`,
    name: "section_detail",
    fields: detailFields
  });
}

if (auditFields.length > 0) {
  sections.push({
    title: "users.form.info",
    name: "section_audit",
    fields: auditFields
  });
}

// 5. Construir los Campos de Lista
const listFields = [];
Object.keys(properties).forEach(propKey => {
  if (propKey === '_id') return;
  const propDef = properties[propKey];
  const fieldType = bsonToFieldType(propKey, propDef.bsonType);

  if (['object', 'array', 'errorHistory', 'executionHistory', 'errorsHistory', 'retryHistory', 'operationConfig'].includes(propKey)) {
    return;
  }

  const listField = {
    label: `${pathName}.form.${propKey}`,
    name: propKey,
    type: fieldType === 'textarea' ? 'text' : fieldType,
    width: "160"
  };

  if (fieldType === 'date') {
    listField.template = "date";
  }

  if (['processName', 'moduleName', 'operationName', 'processCustomId', 'createAt', 'createdAt', 'updateAt', 'updatedAt'].includes(propKey)) {
    listField.timeline = true;
  }

  listFields.push(listField);
});

// 6. Construir Lookups
const lookupFields = Object.keys(properties)
  .filter(p => ['processName', 'moduleName', 'operationName', 'processCustomId', 'status', 'currentStatus'].includes(p))
  .map(p => ({
    label: `${pathName}.form.${p}`,
    name: p
  }));

// 7. Construir Esquema Interno del Modelo
const modelSchema = {};
Object.keys(properties).forEach(propKey => {
  if (propKey === '_id') return;
  const propDef = properties[propKey];
  const sType = bsonToSchemaType(propDef.bsonType);
  const isRequired = requiredFields.includes(propKey);

  modelSchema[propKey] = {
    type: sType
  };
  if (isRequired) {
    modelSchema[propKey].required = true;
  }

  const subModelSchema = parseSubModelSchema(propDef);
  if (subModelSchema) {
    modelSchema[propKey].schema = subModelSchema;
  }
});

// 8. Ensamblar script
const scriptContent = `/**
 * Script de Mongo Shell (mongosh) autogenerado para registrar el modelo
 * '${name}' en la colección 'Model' de MongoDB.
 *
 * Convención del modelo:
 *  - name: "${name}" (Singular)
 *  - collectionName: "${collectionName}" (Colección real Mongo)
 *  - path: "${pathUrl}" (Plural minúsculas)
 *
 * Generado desde: ${path.basename(schemaPath)}
 * Ejecución:
 *   mongosh "mongodb://<host>:<port>/sidis" collections/models/${name}.model.js
 */

print("Registrando modelo '${name}' (${pathUrl}) en la colección 'Model'...");

db.getCollection("Model").updateOne(
  { path: "${pathUrl}" },
  {
    $set: {
      "name": ${JSON.stringify(name)},
      "collectionName": ${JSON.stringify(collectionName)},
      "path": ${JSON.stringify(pathUrl)},
      "product": "sidis",
      "config": {
        "title": "sidebar.${pathName}.title",
        "name": ${JSON.stringify(pathName)},
        "apiurl": ${JSON.stringify(pathName)},
        "apiVersion": "v1",
        "actions": [
          { "title": "sidebar.${pathName}.add", "name": "create" },
          { "title": "sidebar.${pathName}.list", "name": "list" }
        ],
        "form": {
          "sections": ${JSON.stringify(sections, null, 2)}
        },
        "list": {
          "title": "${pathName}.list.title",
          "name": ${JSON.stringify(pathName)},
          "aggregate": [{ "$sort": { "updatedAt": -1 } }, { "$limit": 1000 }],
          "fields": ${JSON.stringify(listFields, null, 2)}
        },
        "lookup": {
          "title": "${lookupFields[0] ? lookupFields[0].name : 'name'}",
          "name": ${JSON.stringify(pathName)},
          "fields": ${JSON.stringify(lookupFields, null, 2)}
        },
        "relations": {}
      },
      "schema": ${JSON.stringify(modelSchema, null, 2)},
      "updatedAt": new Date()
    }
  },
  { upsert: true }
);

print("✔ Modelo '${name}' registrado exitosamente en la colección 'Model'.");
`;

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

const outputFile = path.join(outputDir, `${name}.model.js`);
fs.writeFileSync(outputFile, scriptContent, 'utf8');

console.log(`✅ Script de modelo generado exitosamente: ${outputFile}`);
