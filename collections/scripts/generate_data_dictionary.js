#!/usr/bin/env node
/**
 * Genera collections/DICCIONARIO_DE_DATOS.md cruzando:
 *   - collections/schemas/*.schema.json      estructura, tipos y obligatoriedad
 *   - collections/field-descriptions.json    semantica de cada campo
 *   - collections/indexes.manifest.json      indices declarados
 *   - collections/snapshots/latest/          valores de ejemplo reales (opcional)
 *
 * El .xlsx queda como artefacto humano aparte: este .md es la version
 * versionable y diffeable.
 *
 * Ejecucion (normalmente via db.sh dict):
 *   node collections/scripts/generate_data_dictionary.js [collectionsDir]
 */

const fs = require("fs");
const path = require("path");

const collectionsDir = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(__dirname, "..");
const schemasDir = path.join(collectionsDir, "schemas");
const snapshotDir = path.join(collectionsDir, "snapshots", "latest");
const outputFile = path.join(collectionsDir, "DICCIONARIO_DE_DATOS.md");

function readJson(p, fallback) {
  if (!fs.existsSync(p)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch (err) {
    console.error(`⚠ No se pudo leer ${path.basename(p)}: ${err.message}`);
    return fallback;
  }
}

const descriptions = readJson(path.join(collectionsDir, "field-descriptions.json"), {});
const manifest = readJson(path.join(collectionsDir, "indexes.manifest.json"), {});
const shared = descriptions._shared || {};

/** Descripcion de un campo: override por coleccion > compartida > vacio. */
function describe(collection, field) {
  const perCollection = descriptions[collection] || {};
  return perCollection[field] || shared[field] || "";
}

/** bsonType puede ser string o array (uniones tipo ["string","null"]). */
function typeLabel(prop) {
  if (!prop) return "—";
  const t = prop.bsonType;
  if (!t) return "—";
  return Array.isArray(t) ? t.join(" \\| ") : String(t);
}

/** Indices del manifest que incluyen este campo, con marca de unicidad. */
function indexesFor(collection, field) {
  const list = manifest[collection] || [];
  const hits = [];
  for (const ix of list) {
    if (!ix || !ix.key) continue;
    const keys = Object.keys(ix.key);
    if (keys.indexOf(field) === -1) continue;
    const name = (ix.options && ix.options.name) || keys.join("+");
    const unique = ix.options && ix.options.unique ? " (u)" : "";
    // Marca los compuestos donde el campo NO es prefijo: esos no sirven para
    // buscar por el campo aislado.
    const noPrefix = keys.length > 1 && keys[0] !== field ? "*" : "";
    hits.push("`" + name + "`" + unique + noPrefix);
  }
  return hits.join("<br>") || "—";
}

/** Valor de ejemplo del snapshot, recortado y seguro para una celda markdown. */
function exampleFor(collection, field) {
  const samples = readJson(path.join(snapshotDir, `${collection}.sample.json`), null);
  if (!Array.isArray(samples)) return "";
  for (const doc of samples) {
    if (!doc || !(field in doc)) continue;
    const v = doc[field];
    if (v === null || v === undefined) continue;
    let out;
    if (typeof v === "object") {
      // Extended JSON: {"$date": ...} / {"$oid": ...} se muestran desenvueltos.
      const keys = Object.keys(v);
      if (keys.length === 1 && keys[0].charAt(0) === "$") out = String(v[keys[0]]);
      else if (Array.isArray(v)) out = `[${v.length} elem]`;
      else out = "{objeto}";
    } else {
      out = String(v);
    }
    out = out.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
    if (out.length > 40) out = out.slice(0, 37) + "…";
    return out ? "`" + out + "`" : "";
  }
  return "";
}

/** Sub-esquema de un objeto o de los items de un array, si lo hay. */
function nestedPropsOf(prop) {
  if (!prop) return null;
  if (prop.properties) return prop.properties;
  if (prop.items && prop.items.properties) return prop.items.properties;
  return null;
}

// --- generacion ------------------------------------------------------------
if (!fs.existsSync(schemasDir)) {
  console.error("❌ No existe el directorio de schemas: " + schemasDir);
  process.exit(1);
}

const schemaFiles = fs
  .readdirSync(schemasDir)
  .filter((f) => f.endsWith(".schema.json"))
  .sort();

if (schemaFiles.length === 0) {
  console.error("❌ No se encontro ningun *.schema.json en " + schemasDir);
  process.exit(1);
}

const hasSnapshot = fs.existsSync(snapshotDir);
const snapMeta = readJson(path.join(snapshotDir, "_meta.json"), null);

const out = [];
out.push("# Diccionario de Datos — dataFAST");
out.push("");
out.push(
  "> [!NOTE]",
  "> **Archivo generado.** No editar a mano: los cambios se pierden en la siguiente",
  "> regeneracion. Para cambiar una descripcion, editar `collections/field-descriptions.json`",
  "> y correr `./collections/scripts/db.sh dict`."
);
out.push("");
out.push(
  `Generado el ${new Date().toISOString().slice(0, 10)} desde \`collections/schemas/\`` +
    (hasSnapshot ? ", con ejemplos tomados del ultimo snapshot de la base." : ".")
);
if (!hasSnapshot) {
  out.push("");
  out.push(
    "Sin snapshot disponible: no hay columna de ejemplos. Correr `db.sh inspect` para poblarla."
  );
}
out.push("");
out.push("**Leyenda:** `(u)` indice unico · `*` el campo no es prefijo del indice compuesto, " +
  "asi que ese indice no sirve para buscar por el campo aislado.");
out.push("");
out.push("---");
out.push("");

// Indice de contenidos
out.push("## Colecciones");
out.push("");
out.push("| Coleccion | Campos | Proposito |");
out.push("| :--- | ---: | :--- |");
const purposes = {
  Datafastprocess: "Blueprints: la definicion logica de cada proceso y sus operaciones.",
  Datafastoperationlogs: "Maquina de estados en tiempo de ejecucion, una fila por operacion y lote.",
  Datafastprocessmetrics: "Estadisticas acumuladas y estado actual, un unico documento por proceso.",
};
for (const file of schemaFiles) {
  const name = file.replace(/\.schema\.json$/, "");
  const js = readJson(path.join(schemasDir, file), {}).$jsonSchema || {};
  const n = Object.keys(js.properties || {}).length;
  out.push(`| [${name}](#${name.toLowerCase()}) | ${n} | ${purposes[name] || ""} |`);
}
out.push("");

for (const file of schemaFiles) {
  const collection = file.replace(/\.schema\.json$/, "");
  const schema = readJson(path.join(schemasDir, file), {});
  const js = schema.$jsonSchema || schema;
  const props = js.properties || {};
  const required = js.required || [];

  out.push("---");
  out.push("");
  out.push(`## ${collection}`);
  out.push("");
  if (purposes[collection]) {
    out.push(purposes[collection]);
    out.push("");
  }

  if (snapMeta) {
    const m = (snapMeta.collections || []).find((c) => c.name === collection);
    if (m && m.exists) {
      out.push(
        `\`${m.documentCount}\` documentos · \`${m.indexCount}\` indices en la base · ` +
          `validador ${m.hasValidator ? "aplicado" : "**no aplicado**"}`
      );
      out.push("");
    }
  }

  out.push("| Campo | Tipo BSON | Req | Indice | Ejemplo | Descripcion |");
  out.push("| :--- | :--- | :---: | :--- | :--- | :--- |");

  const nested = [];
  for (const field of Object.keys(props)) {
    const prop = props[field];
    const req = required.indexOf(field) !== -1 ? "**si**" : "";
    out.push(
      `| \`${field}\` | ${typeLabel(prop)} | ${req} | ${indexesFor(collection, field)} | ` +
        `${exampleFor(collection, field)} | ${describe(collection, field)} |`
    );
    const sub = nestedPropsOf(prop);
    if (sub) nested.push([field, prop, sub]);
  }
  out.push("");

  for (const [field, prop, sub] of nested) {
    const kind = prop.items ? "elementos de" : "objeto";
    out.push(`### \`${collection}.${field}\` — ${kind}`);
    out.push("");
    const subRequired =
      (prop.items && prop.items.required) || prop.required || [];
    out.push("| Campo | Tipo BSON | Req | Descripcion |");
    out.push("| :--- | :--- | :---: | :--- |");
    for (const k of Object.keys(sub)) {
      const req = subRequired.indexOf(k) !== -1 ? "**si**" : "";
      out.push(
        `| \`${k}\` | ${typeLabel(sub[k])} | ${req} | ${describe(collection, field + "." + k)} |`
      );
    }
    out.push("");
  }

  const ixList = manifest[collection] || [];
  if (ixList.length) {
    out.push(`### Indices de \`${collection}\``);
    out.push("");
    out.push("| Nombre | Claves | Unico | Proposito |");
    out.push("| :--- | :--- | :---: | :--- |");
    for (const ix of ixList) {
      if (!ix || !ix.key) continue;
      const name = (ix.options && ix.options.name) || "";
      const keys = Object.keys(ix.key)
        .map((k) => "`" + k + "`")
        .join(", ");
      const uniq = ix.options && ix.options.unique ? "si" : "";
      out.push(`| \`${name}\` | ${keys} | ${uniq} | ${ix.purpose || ""} |`);
    }
    out.push("");
  }
}

fs.writeFileSync(outputFile, out.join("\n"));

// Aviso de campos sin describir: el diccionario pierde valor en silencio si no.
let sinDescribir = 0;
for (const file of schemaFiles) {
  const collection = file.replace(/\.schema\.json$/, "");
  const js = readJson(path.join(schemasDir, file), {}).$jsonSchema || {};
  for (const field of Object.keys(js.properties || {})) {
    if (!describe(collection, field)) {
      console.error(`⚠ Sin descripcion: ${collection}.${field}`);
      sinDescribir++;
    }
  }
}

console.log(
  `✅ Diccionario generado: ${path.relative(process.cwd(), outputFile)}` +
    (sinDescribir ? ` (${sinDescribir} campo(s) sin descripcion)` : "")
);
