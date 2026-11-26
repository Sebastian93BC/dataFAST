#!/usr/bin/env node
/**
 * Recibe por stdin el EJSON que emite inspect_collections.js, lo vuelca en
 * collections/snapshots/latest/ y reporta el drift contra collections/schemas/.
 *
 * IMPORTANTE: nunca escribe en collections/schemas/. Esos archivos son la fuente
 * de verdad y pueden contener campos que la base viva aun no tiene; volcar el
 * estado real encima revertiria trabajo ya hecho. Por eso el snapshot va a un
 * directorio aparte y la comparacion se limita a informar.
 *
 * Ejecucion (normalmente via db.sh inspect):
 *   mongosh ... --file inspect_collections.js | node sync_snapshot.js <collectionsDir>
 */

const fs = require("fs");
const path = require("path");

const collectionsDir = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(__dirname, "..");
const snapshotDir = path.join(collectionsDir, "snapshots", "latest");
const schemasDir = path.join(collectionsDir, "schemas");

function readStdin() {
  try {
    return fs.readFileSync(0, "utf8");
  } catch (err) {
    console.error("❌ No se pudo leer stdin: " + err.message);
    process.exit(1);
  }
}

/** Nombre del archivo de schema en el repo para una coleccion dada. */
function schemaPathFor(collectionName) {
  return path.join(schemasDir, collectionName + ".schema.json");
}

/** Propiedades de primer nivel de un $jsonSchema, o null si no hay validador. */
function propsOf(validator) {
  if (!validator) return null;
  const js = validator.$jsonSchema || validator;
  return js && js.properties ? js.properties : null;
}

function requiredOf(validator) {
  if (!validator) return [];
  const js = validator.$jsonSchema || validator;
  return Array.isArray(js.required) ? js.required : [];
}

function diff(a, b) {
  return a.filter((x) => b.indexOf(x) === -1);
}

// --- carga -----------------------------------------------------------------
const raw = readStdin();
if (!raw.trim()) {
  console.error("❌ stdin vacio. ¿Fallo la conexion a Mongo?");
  process.exit(1);
}

let snapshot;
try {
  snapshot = JSON.parse(raw);
} catch (err) {
  console.error("❌ La salida de mongosh no es JSON valido: " + err.message);
  console.error("--- primeras lineas recibidas ---");
  console.error(raw.split("\n").slice(0, 10).join("\n"));
  process.exit(1);
}

fs.mkdirSync(snapshotDir, { recursive: true });

// --- volcado ---------------------------------------------------------------
const meta = {
  generatedAt: snapshot.generatedAt,
  database: snapshot.database,
  collections: [],
};

for (const col of snapshot.collections || []) {
  if (!col.exists) {
    console.log(`⚠ ${col.name}: no existe en la base`);
    meta.collections.push({ name: col.name, exists: false });
    continue;
  }

  const write = (suffix, data) =>
    fs.writeFileSync(
      path.join(snapshotDir, `${col.name}.${suffix}.json`),
      JSON.stringify(data, null, 2) + "\n"
    );

  write("validator", col.validator);
  write("indexes", col.indexes);
  write("sample", col.samples);

  meta.collections.push({
    name: col.name,
    exists: true,
    documentCount: col.documentCount,
    indexCount: (col.indexes || []).length,
    hasValidator: col.validator !== null,
    validationLevel: col.validationLevel,
    validationAction: col.validationAction,
  });
}

fs.writeFileSync(
  path.join(snapshotDir, "_meta.json"),
  JSON.stringify(meta, null, 2) + "\n"
);

console.log(`✅ Snapshot escrito en ${path.relative(process.cwd(), snapshotDir)}`);

// --- reporte de drift ------------------------------------------------------
console.log("\n── Drift: collections/schemas/ (repo) vs base viva ──");

let anyDrift = false;

for (const col of snapshot.collections || []) {
  if (!col.exists) continue;

  const schemaFile = schemaPathFor(col.name);
  if (!fs.existsSync(schemaFile)) {
    console.log(`\n${col.name}: sin schema en el repo (${path.basename(schemaFile)})`);
    anyDrift = true;
    continue;
  }

  const repoSchema = JSON.parse(fs.readFileSync(schemaFile, "utf8"));
  const repoProps = propsOf(repoSchema) || {};
  const liveProps = propsOf(col.validator);

  console.log(`\n${col.name}  ·  ${col.documentCount} docs  ·  ${(col.indexes || []).length} indices`);

  if (liveProps === null) {
    console.log("  ⚠ La coleccion NO tiene validador aplicado en la base.");
    console.log("     El repo define " + Object.keys(repoProps).length + " campos.");
    console.log("     → correr: db.sh apply-validators");
    anyDrift = true;
    continue;
  }

  const repoKeys = Object.keys(repoProps);
  const liveKeys = Object.keys(liveProps);
  const faltanEnBase = diff(repoKeys, liveKeys);
  const sobranEnBase = diff(liveKeys, repoKeys);
  const reqRepo = requiredOf(repoSchema);
  const reqLive = requiredOf(col.validator);
  const reqDiff = diff(reqRepo, reqLive).concat(diff(reqLive, reqRepo));

  if (faltanEnBase.length) {
    anyDrift = true;
    console.log("  ⚠ En el repo pero NO en el validador de la base:");
    console.log("     " + faltanEnBase.join(", "));
    console.log("     → los inserts con estos campos pueden ser rechazados si");
    console.log("       validationAction es 'error'. Correr: db.sh apply-validators");
  }
  if (sobranEnBase.length) {
    anyDrift = true;
    console.log("  ⚠ En el validador de la base pero NO en el repo:");
    console.log("     " + sobranEnBase.join(", "));
    console.log("     → alguien modifico el validador fuera de este repo.");
  }
  if (reqDiff.length) {
    anyDrift = true;
    console.log("  ⚠ Difiere la lista de campos requeridos: " + reqDiff.join(", "));
  }
  if (!faltanEnBase.length && !sobranEnBase.length && !reqDiff.length) {
    console.log("  ✅ Validador sincronizado con el repo.");
  }

  console.log(
    `  validationLevel=${col.validationLevel || "(default)"} · ` +
      `validationAction=${col.validationAction || "(default)"}`
  );
}

console.log(
  anyDrift
    ? "\n⚠ Hay drift. Revisar arriba antes de dar por buena la base."
    : "\n✅ Sin drift entre el repo y la base."
);
