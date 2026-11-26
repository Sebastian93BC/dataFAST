#!/usr/bin/env node
/**
 * Genera collections/scripts/setup_collections.js (script mongosh) a partir de
 * collections/schemas/*.schema.json, collections/indexes.manifest.json y
 * collections/scripts/seed_data.js.
 *
 * Mismo patron que generate_validators.js: el script que se ejecuta contra la
 * base se deriva de las fuentes, de modo que no puede desincronizarse.
 * El resultado es DESTRUCTIVO (drop de colecciones): solo greenfield/dev.
 *
 * Ejecucion (normalmente via db.sh setup):
 *   node collections/scripts/generate_setup.js [collectionsDir]
 */

const fs = require("fs");
const path = require("path");
const { buildValidatorSchema } = require("./validator_schema");

const collectionsDir = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(__dirname, "..");
const schemasDir = path.join(collectionsDir, "schemas");
const manifestPath = path.join(collectionsDir, "indexes.manifest.json");
const seedPath = path.join(collectionsDir, "scripts", "seed_data.js");
const outputFile = path.join(collectionsDir, "scripts", "setup_collections.js");

if (!fs.existsSync(schemasDir)) {
  console.error("❌ No existe el directorio de schemas: " + schemasDir);
  process.exit(1);
}

const manifest = fs.existsSync(manifestPath)
  ? JSON.parse(fs.readFileSync(manifestPath, "utf8"))
  : {};
const seed = fs.existsSync(seedPath) ? fs.readFileSync(seedPath, "utf8") : "";

const schemaFiles = fs
  .readdirSync(schemasDir)
  .filter((f) => f.endsWith(".schema.json"))
  .sort();

if (schemaFiles.length === 0) {
  console.error("❌ No se encontro ningun *.schema.json en " + schemasDir);
  process.exit(1);
}

const names = schemaFiles.map((f) => f.replace(/\.schema\.json$/, ""));
const blocks = [];
let indexTotal = 0;

for (const file of schemaFiles) {
  const collectionName = file.replace(/\.schema\.json$/, "");
  const schemaJson = JSON.parse(
    fs.readFileSync(path.join(schemasDir, file), "utf8")
  );
  const jsonSchema = schemaJson.$jsonSchema || schemaJson;
  const indexes = (manifest[collectionName] || []).filter((ix) => ix && ix.key);
  // Solo se exigen _id y la clave unica; ver validator_schema.js.
  const { schema: validatorSchema } = buildValidatorSchema(jsonSchema, indexes);
  const validator = JSON.stringify({ $jsonSchema: validatorSchema }, null, 2)
    .split("\n")
    .map((line, i) => (i === 0 ? line : "  " + line))
    .join("\n");

  indexTotal += indexes.length;
  const indexLines = indexes
    .map((ix) => {
      const purpose = ix.purpose ? `// ${ix.purpose}\n` : "";
      return `${purpose}db.getCollection("${collectionName}").createIndex(${JSON.stringify(ix.key)}, ${JSON.stringify(ix.options || {})});`;
    })
    .join("\n");

  blocks.push(
    `print("Creando coleccion '${collectionName}' con validador e indices...");\n` +
      `db.createCollection("${collectionName}", {\n` +
      `  validator: ${validator},\n` +
      `  validationLevel: "moderate",\n` +
      `  validationAction: "error"\n` +
      `});\n` +
      indexLines
  );
}

const header = `/**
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

["${names.join('", "')}"].forEach(function (colName) {
  if (db.getCollectionNames().indexOf(colName) !== -1) {
    print("Eliminando coleccion existente: " + colName);
    db.getCollection(colName).drop();
  }
});

`;

const footer = `
print("Configuracion de la base '" + db.getName() + "' completada.");
`;

fs.writeFileSync(
  outputFile,
  header + blocks.join("\n\n") + "\n\n" + seed + "\n" + footer
);
console.log(
  `✅ Script generado: ${path.relative(process.cwd(), outputFile)} ` +
    `(${schemaFiles.length} colecciones, ${indexTotal} indices)`
);
