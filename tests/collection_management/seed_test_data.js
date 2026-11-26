/**
 * seed_test_data.js — Datos de prueba para template_datafast_collection_management (v2).
 *
 * Solo para ambiente de DESARROLLO.
 *
 * USO EN MONGOSH DE COMPASS (consola _MONGOSH, abajo en Compass):
 *   1. Conectate y selecciona la base de datos correcta (la consola usa `db` = base
 *      seleccionada en Compass; el script imprime su nombre al iniciar).
 *   2. Cambia MODE en la linea marcada (seed | reset | cleanup).
 *   3. Copia y pega TODO el archivo en la consola y presiona Enter.
 *
 * USO EN TERMINAL (alternativo):
 *   mongosh "$DATAFAST_MONGO_URI" --quiet --file tests/collection_management/seed_test_data.js
 *   (edita MODE en el archivo; ya no se usa --eval).
 *
 * Usa var y function (redeclarables) y no contiene lineas en blanco: se puede
 * pegar varias veces en la misma sesion de Compass sin errores.
 *
 * Aislamiento: todo lo que crea usa el prefijo test_cm_ y/o isTestData:true.
 * cleanup solo elimina eso. IMPORTANTE: al invocar el webhook usar
 * "processName": "test_cm_run" para que los logs generados por el workflow
 * tambien se limpien (cleanup borra Datafastoperationlogs con processName /^test_cm/).
 */
var MODE = "reset"; // <-- CAMBIAR AQUI: "seed" | "reset" | "cleanup"
print("[info] Base de datos activa: " + db.getName() + "  |  MODE=" + MODE);
var DAY = 86400000, HOUR = 3600000;
var now = Date.now();
var ymd = (ms) => new Date(ms).toISOString().split("T")[0];
var ago = (ms) => new Date(now - ms);
// -------------------------------------------------------------
// Definicion de escenarios
// -------------------------------------------------------------
// N docs por coleccion: mitad "old" (debe borrarse con la politica) y mitad "new".
// Todas las colecciones usan file_date como BSON date.
var SCENARIOS = [
  { name: "test_cm_date",  total: 200, dateField: "file_date", policy: { unit: "days",  value: 30 }, oldAgeMs: [45 * DAY, 90 * DAY],  newAgeMs: [0, 10 * DAY] },
  { name: "test_cm_parallel",  total: 200, dateField: "file_date", policy: { unit: "days",  value: 30 }, oldAgeMs: [45 * DAY, 90 * DAY],  newAgeMs: [0, 10 * DAY], parallelCount: 4 },
  { name: "test_cm_hours",     total: 200, dateField: "file_date", policy: { unit: "hours", value: 24 }, oldAgeMs: [48 * HOUR, 72 * HOUR], newAgeMs: [0, 2 * HOUR] },
  { name: "test_cm_weeks",     total: 200, dateField: "file_date", policy: { unit: "weeks", value: 2 },  oldAgeMs: [30 * DAY, 60 * DAY],  newAgeMs: [0, 5 * DAY] },
  { name: "test_cm_months",    total: 200, dateField: "file_date", policy: { unit: "months", value: 1 }, oldAgeMs: [60 * DAY, 120 * DAY], newAgeMs: [0, 10 * DAY] },
  { name: "test_cm_badunit",   total: 200, dateField: "file_date", policy: { unit: "fortnights", value: 30 }, oldAgeMs: [45 * DAY, 90 * DAY], newAgeMs: [0, 10 * DAY], note: "unit invalida -> debe caer a days" },
  // Sin politica en Databasecollection: el modo ALL debe ignorarla.
  { name: "test_cm_nopolicy",  total: 100, dateField: "file_date", policy: null, oldAgeMs: [45 * DAY, 90 * DAY], newAgeMs: [0, 10 * DAY] },
  // Politica valida pero managementStatus:false: el modo ALL debe ignorarla; seleccionada por nombre si procesa.
  { name: "test_cm_disabled",  total: 100, dateField: "file_date", policy: { unit: "days", value: 30 }, managementStatus: false, oldAgeMs: [45 * DAY, 90 * DAY], newAgeMs: [0, 10 * DAY] },
  // Filtro manual por payload (precedencia sobre la politica).
  { name: "test_cm_manual",    total: 200, dateField: "file_date", policy: { unit: "days", value: 30 }, oldAgeMs: [45 * DAY, 90 * DAY], newAgeMs: [0, 10 * DAY], parallelCount: 4, manualDocs: true },
  // Volumen para concurrencia real.
  { name: "test_cm_big",       total: 20000, dateField: "file_date", policy: { unit: "days", value: 30 }, oldAgeMs: [45 * DAY, 90 * DAY], newAgeMs: [0, 10 * DAY], parallelCount: 8 },
  // Vacia.
  { name: "test_cm_empty",     total: 0, dateField: "file_date", policy: { unit: "days", value: 30 }, oldAgeMs: [0, 0], newAgeMs: [0, 0] }
];
var rnd = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
function dateValue(s, ageMs) {
  return ago(ageMs);
}
function buildDocs(s) {
  const docs = [];
  const half = Math.floor(s.total / 2);
  for (let i = 0; i < s.total; i++) {
    const isOld = i < half;
    const [lo, hi] = isOld ? s.oldAgeMs : s.newAgeMs;
    const doc = {
      _seedId: i,
      isTestData: true,
      bucket: isOld ? "old" : "new",
      payload: "dato ficticio " + i,
      amount: rnd(1, 1000)
    };
    doc[s.dateField] = dateValue(s, rnd(lo, hi));
    if (s.parallelCount) doc.parallelizationValue = i % s.parallelCount;
    docs.push(doc);
  }
  return docs;
}
// -------------------------------------------------------------
// cleanup
// -------------------------------------------------------------
function cleanup() {
  print("[cleanup] Eliminando colecciones test_cm_* ...");
  db.getCollectionNames().filter((n) => /^test_cm_/.test(n)).forEach((n) => {
    db.getCollection(n).drop();
    print("  drop " + n);
  });
  const r1 = db.Databasecollection.deleteMany({ isTestData: true, name: /^test_cm_/ });
  print("[cleanup] Databasecollection: " + r1.deletedCount);
  const r2 = db.Datafastprocess.deleteMany({ isTestData: true, processName: /^test_cm/ });
  print("[cleanup] Datafastprocess: " + r2.deletedCount);
  const r3 = db.Datafastoperationlogs.deleteMany({ processName: /^test_cm/ });
  print("[cleanup] Datafastoperationlogs: " + r3.deletedCount);
  print("[cleanup] OK");
}
// -------------------------------------------------------------
// seed
// -------------------------------------------------------------
function seed() {
  // Aviso de forma: Databasecollection no tiene schema local.
  const sample = db.Databasecollection.findOne({ isTestData: { $ne: true } });
  if (sample) {
    print("[info] Forma de un doc real en Databasecollection (claves): " + Object.keys(sample).join(", "));
  } else {
    print("[info] Databasecollection no tiene docs reales; se crearan solo los de prueba.");
  }
  // 1) Colecciones ficticias + docs en Databasecollection
  SCENARIOS.forEach((s) => {
    db.getCollection(s.name).drop();
    db.createCollection(s.name);
    if (s.total > 0) {
      const docs = buildDocs(s);
      for (let i = 0; i < docs.length; i += 5000) db.getCollection(s.name).insertMany(docs.slice(i, i + 5000));
    }
    if (s.parallelCount) db.getCollection(s.name).createIndex({ parallelizationValue: 1 });
    db.getCollection(s.name).createIndex({ [s.dateField]: 1 });
    const c = db.getCollection(s.name);
    let st = {};
    try { st = db.runCommand({ collStats: s.name }) || {}; } catch (e) { st = {}; }
    const midnight = new Date(ymd(now) + "T00:00:00.000Z");
    const nowDate = new Date(now);
    const entry = {
      name: s.name,
      active: true,
      count: NumberInt(c.countDocuments({})),
      numberOfIndexes: NumberInt(c.getIndexes().length),
      totalSize: (st.storageSize || 0) + (st.totalIndexSize || 0),
      avgObjSize: st.avgObjSize || 0,
      storageSize: st.storageSize || 0,
      totalIndexSize: st.totalIndexSize || 0,
      createdAt: nowDate,
      createdAtDate: midnight,
      createdBy: "seed_test_data",
      updatedAt: nowDate,
      updatedAtDate: midnight,
      updatedBy: "seed_test_data",
      history: [],
      isTestData: true,
      retentionManagement: {
        managementStatus: s.managementStatus === false ? false : true,
        field: s.dateField,
        days: (s.policy && s.policy.unit === "days") ? s.policy.value : (s.policy ? s.policy.value : 731)
      },
      dateField: s.dateField
    };
    if (s.policy) entry.retentionPolicy = s.policy;
    if (s.parallelCount) { entry.parallelizationField = "parallelizationValue"; entry.parallelCount = s.parallelCount; }
    db.Databasecollection.replaceOne({ name: s.name }, entry, { upsert: true });
  });
  // 2) Blueprint en Datafastprocess (requeridos segun collections/schemas/Datafastprocess.schema.json)
  const ops = SCENARIOS.map((s) => ({
    operationName: "delete_" + s.name,
    operationType: "code",
    processStage: NumberInt(1),
    dependencies: [],
    parallelBatchCount: NumberInt(s.parallelCount || 1),
    retryAttempts: NumberInt(0),
    isActive: true
  }));
  db.Datafastprocess.replaceOne(
    { processName: "test_cm_collection_management" },
    {
      processName: "test_cm_collection_management",
      processType: "CollectionManagement",
      moduleName: "test_cm",
      moduleStage: NumberInt(1),
      processDescription: "Blueprint de prueba para validar template_datafast_collection_management.",
      operations: ops,
      version: NumberInt(1),
      isTestData: true,
      createAt: new Date(),
      createBy: "seed_test_data",
      updateAt: new Date(),
      updateBy: "seed_test_data"
    },
    { upsert: true }
  );
  // 3) Logs previos (corrida anterior ficticia) en Datafastoperationlogs
  db.Datafastoperationlogs.deleteMany({ processCustomId: "test_cm_prev_run" });
  const prevStart = ago(2 * DAY), prevEnd = new Date(prevStart.getTime() + 5000);
  const logs = [
    { op: "collection_management_controller", par: null, sub: false },
    { op: "delete_test_cm_date", par: null, sub: false },
    { op: "delete_test_cm_parallel", par: 0, sub: true },
    { op: "delete_test_cm_parallel", par: 1, sub: true }
  ].map((l) => ({
    processCustomId: "test_cm_prev_run",
    processName: "test_cm_run",
    operationName: l.op,
    parallelizationValue: l.par === null ? null : NumberInt(l.par),
    isSubOperation: l.sub,
    dependencies: [],
    status: "COMPLETED",
    n8nProcessExecutionId: "0",
    n8nExecutionId: "0",
    operationSpecificDate: ymd(prevStart.getTime()),
    triggeredBy: "seed_test_data",
    moduleName: "test_cm",
    moduleStage: NumberInt(1),
    moduleExecutionId: "STANDALONE",
    retryAttempts: NumberInt(0),
    retryCount: NumberInt(0),
    isSelected: true,
    errorHistory: [],
    executionHistory: [],
    deletedCount: NumberInt(0),
    startTimestamp: prevStart,
    endTimestamp: prevEnd,
    durationSeconds: Double(5), // el schema exige double (un 5 de mongosh se guarda como int y el validador lo rechaza)
    createdAt: prevStart,
    updatedAt: prevEnd
  }));
  db.Datafastoperationlogs.insertMany(logs);
  // 4) Resumen de conteos esperados
  print("\n=== CONTEOS INICIALES (guardar para comparar tras cada prueba) ===");
  print("coleccion | total | old (se borra) | new (se conserva)");
  SCENARIOS.forEach((s) => {
    const c = db.getCollection(s.name);
    print(s.name + " | " + c.countDocuments({}) + " | " + c.countDocuments({ bucket: "old" }) + " | " + c.countDocuments({ bucket: "new" }));
  });
  print("\nParalelizacion esperada de test_cm_parallel (old por parallelizationValue):");
  printjson(db.test_cm_parallel.aggregate([{ $match: { bucket: "old" } }, { $group: { _id: "$parallelizationValue", n: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray());
  print("\nSiguiente paso: abrir el workflow en n8n y ejecutar los tests desde el nodo Code_TestPayload (ver PLAN_DE_PRUEBAS.md).");
  print("\n[seed] OK");
}
if (MODE === "cleanup") { cleanup(); }
if (MODE === "reset") { cleanup(); seed(); }
if (MODE === "seed") { seed(); }
if (["seed", "reset", "cleanup"].indexOf(MODE) === -1) { print("[error] MODE invalido: " + MODE + " (usar seed | reset | cleanup)"); }
