#!/usr/bin/env node
/**
 * Genera collections/scripts/apply_validators.js (script mongosh) a partir de
 * collections/schemas/*.schema.json y collections/indexes.manifest.json.
 *
 * Mismo patron que generate_model.js: el script que se ejecuta contra la base
 * siempre se deriva de los schemas, de modo que no puede desincronizarse.
 * Esto sustituye la unica via que existia para aplicar validadores
 * (setup_collections.js), que hace drop() de las colecciones.
 *
 * Ejecucion (normalmente via db.sh apply-validators):
 *   node collections/scripts/generate_validators.js [collectionsDir]
 */

const fs = require("fs");
const path = require("path");
const { buildValidatorSchema } = require("./validator_schema");

const collectionsDir = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(__dirname, "..");
const schemasDir = path.join(collectionsDir, "schemas");
const manifestPath = path.join(collectionsDir, "indexes.manifest.json");
const outputFile = path.join(collectionsDir, "scripts", "apply_validators.js");

if (!fs.existsSync(schemasDir)) {
  console.error("❌ No existe el directorio de schemas: " + schemasDir);
  process.exit(1);
}

let manifest = {};
if (fs.existsSync(manifestPath)) {
  manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
} else {
  console.error("⚠ No se encontro indexes.manifest.json; se generan solo validadores.");
}

const schemaFiles = fs
  .readdirSync(schemasDir)
  .filter((f) => f.endsWith(".schema.json"))
  .sort();

if (schemaFiles.length === 0) {
  console.error("❌ No se encontro ningun *.schema.json en " + schemasDir);
  process.exit(1);
}

const blocks = [];
let indexTotal = 0;

for (const file of schemaFiles) {
  const collectionName = file.replace(/\.schema\.json$/, "");
  const schemaJson = JSON.parse(
    fs.readFileSync(path.join(schemasDir, file), "utf8")
  );
  // Acepta tanto el envoltorio { "$jsonSchema": {...} } como el schema pelado.
  const jsonSchema = schemaJson.$jsonSchema || schemaJson;
  const indexes = (manifest[collectionName] || []).filter((ix) => ix && ix.key);
  // Solo se exigen _id y la clave unica; ver validator_schema.js.
  const { schema: validatorSchema, required } = buildValidatorSchema(jsonSchema, indexes);
  const validator = JSON.stringify({ $jsonSchema: validatorSchema }, null, 2)
    .split("\n")
    .map((line, i) => (i === 0 ? line : "    " + line))
    .join("\n");

  indexTotal += indexes.length;

  const indexLines = indexes
    .map((ix) => {
      const key = JSON.stringify(ix.key);
      const opts = JSON.stringify(ix.options || {});
      const purpose = ix.purpose ? `\n// ${ix.purpose}` : "";
      return `${purpose}\nensureIndex("${collectionName}", ${key}, ${opts});`;
    })
    .join("\n");

  blocks.push(
    `// ---------------------------------------------------------------\n` +
      `// ${collectionName}\n` +
      `// ---------------------------------------------------------------\n` +
      `applyValidator("${collectionName}", ${validator});\n` +
      indexLines
  );

  console.log(
    `ℹ ${collectionName}: ${Object.keys(jsonSchema.properties || {}).length} campos, ${indexes.length} indices, requeridos en el validador: ${required.join(", ") || "(ninguno)"}`
  );
}

const header = `/**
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

`;

const footer = `
print("");
print("✔ Proceso terminado. Ninguna coleccion fue borrada.");
`;

fs.writeFileSync(outputFile, header + blocks.join("\n\n") + "\n" + footer);
console.log(
  `✅ Script generado: ${path.relative(process.cwd(), outputFile)} ` +
    `(${schemaFiles.length} colecciones, ${indexTotal} indices)`
);
