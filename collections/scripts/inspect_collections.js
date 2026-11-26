/**
 * Script de Mongo Shell (mongosh) que fotografia el estado REAL de la base:
 * validador aplicado, indices, conteo y documentos de muestra por coleccion.
 *
 * Emite un unico documento EJSON por stdout. No escribe en la base ni en disco:
 * de volcarlo a archivos se encarga sync_snapshot.js.
 *
 * Ejecucion (normalmente via db.sh inspect):
 *   mongosh "<uri>" --quiet \
 *     --eval "var SAMPLE_LIMIT=5; var ONLY_COLLECTION='';" \
 *     --file collections/scripts/inspect_collections.js
 */

/* global SAMPLE_LIMIT, ONLY_COLLECTION */

const sampleLimit = typeof SAMPLE_LIMIT === "number" ? SAMPLE_LIMIT : 5;
const onlyCollection =
  typeof ONLY_COLLECTION === "string" && ONLY_COLLECTION.length > 0
    ? ONLY_COLLECTION
    : null;

// Colecciones de dominio. Se excluye 'Model', que es registro de la plataforma
// low-code y no forma parte del esquema de datos de dataFAST.
const TARGET_COLLECTIONS = [
  "Datafastprocess",
  "Datafastoperationlogs",
  "Datafastprocessmetrics",
];

const snapshot = {
  generatedAt: new Date(),
  database: db.getName(),
  collections: [],
};

const infos = db.getCollectionInfos();
const infoByName = {};
for (const info of infos) {
  infoByName[info.name] = info;
}

for (const name of TARGET_COLLECTIONS) {
  if (onlyCollection && name !== onlyCollection) continue;

  const info = infoByName[name];
  if (!info) {
    snapshot.collections.push({ name: name, exists: false });
    continue;
  }

  const options = info.options || {};
  snapshot.collections.push({
    name: name,
    exists: true,
    // null significa "la coleccion existe pero no tiene validador aplicado",
    // que es distinto de "el validador esta vacio".
    validator: options.validator || null,
    validationLevel: options.validationLevel || null,
    validationAction: options.validationAction || null,
    indexes: db.getCollection(name).getIndexes(),
    documentCount: db.getCollection(name).countDocuments({}),
    samples:
      sampleLimit > 0
        ? db.getCollection(name).find({}).limit(sampleLimit).toArray()
        : [],
  });
}

print(EJSON.stringify(snapshot, null, 2));
