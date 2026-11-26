/**
 * validator_probe.js — ¿Qué documentos rechaza el validator REAL de la base?
 *
 * Desde el plan VALIDACION-SIMULACION (2026-11-13) tambien lo ejecuta el agente contra la base de desarrollo.
 * Esperados ajustados a D17 (solo _id y la clave unica son obligatorios), D18 (null en endTimestamp y
 * lastSuccessfulExecution de metricas), D19 (tipos numericos flexibles y null en los campos que limpia el reset)
 * y D20 (validador minimo: solo _id y la clave unica; el resto de campos no se valida en la base). Cierra los hallazgos CONDICIONAL del
 * reporte (C2, C3, durationSeconds) sin tocar datos reales:
 *   1. Lee los validators reales de Datafastoperationlogs y Datafastprocessmetrics (solo lectura).
 *   2. Crea dos colecciones TEMPORALES zz_probe_logs y zz_probe_metrics con esos mismos
 *      validators (validationAction forzado a "error" para ver qué violaría cada documento).
 *   3. Intenta insertar documentos candidatos (cada uno con UN defecto) y reporta si se
 *      aceptan o se rechazan.
 *   4. Borra los documentos y elimina las colecciones temporales.
 *
 * USO EN MONGOSH DE COMPASS: selecciona la base de desarrollo, copia TODO y pégalo en _MONGOSH.
 * Alternativa: mongosh "$DATAFAST_MONGO_URI" --quiet --file tests/validacion_repo/validator_probe.js
 * Requiere permiso para crear/eliminar colecciones. Si no lo tienes, avisa y se aborta sin cambios.
 * Sin líneas en blanco: se puede pegar varias veces.
 */
print("[info] Base de datos activa: " + db.getName());
var REAL = { logs: "Datafastoperationlogs", metrics: "Datafastprocessmetrics" };
var TMP = { logs: "zz_probe_logs", metrics: "zz_probe_metrics" };
function realValidatorInfo(name) {
  const info = db.getCollectionInfos({ name: name })[0];
  if (!info) { return { exists: false }; }
  const o = info.options || {};
  return { exists: true, validator: o.validator, action: o.validationAction || "(default: error)", level: o.validationLevel || "(default: strict)" };
}
function baseMetrics() {
  return { processName: "zz_probe", createdAt: new Date(), createdAtDate: new Date(), currentProcessCustomId: "p1", currentStartTimestamp: new Date(), currentStatus: "SUCCESS", endTimestamp: new Date(), errorsHistory: [], lastSuccessfulExecution: { endTimestamp: new Date(), operationDate: new Date() }, totalDurationSecondsSum: Double(1.5), totalExecutionsCount: NumberInt(1), totalFailedCount: NumberInt(0), totalSuccessCount: NumberInt(1), updatedAt: new Date(), updatedAtDate: new Date(), updatedBy: "probe" };
}
function baseLog() {
  return { processCustomId: "p1", processName: "zz_probe", operationName: "opX", parallelizationValue: null, isSubOperation: false, dependencies: [], status: "FAILED", n8nProcessExecutionId: "1", operationSpecificDate: "2026-10-13", triggeredBy: "probe", createdAt: new Date(), updatedAt: new Date(), errorMessage: "x", errorStacktrace: "y", n8nNodeNameOnError: "n", n8nExecutionId: "2", startTimestamp: new Date(), endTimestamp: new Date(), durationSeconds: Double(1.5), retryCount: NumberInt(0), retryAttempts: NumberInt(2), isSelected: true, errorHistory: [], executionHistory: [] };
}
// [id, hallazgo, descripcion, coleccion, mutador, esperado segun schemas/ del repo ("ok" | "rechaza")]
var CASES = [
  ["M00", "sanidad", "metrica valida (base)", "metrics", function (d) {}, "ok"],
  ["M01", "C2 $NOW / D17", "sin updatedAt (desde D17 el validador solo exige _id y la clave unica)", "metrics", function (d) { delete d.updatedAt; }, "ok"],
  ["M02", "C2b / D17", "sin createdAt ni createdAtDate (desde D17 no son obligatorios en el validador)", "metrics", function (d) { delete d.createdAt; delete d.createdAtDate; }, "ok"],
  ["M08", "D17", "sin processName (clave unica): debe rechazarse", "metrics", function (d) { delete d.processName; }, "rechaza"],
  ["L15", "D17", "sin parallelizationValue (clave unica): debe rechazarse", "logs", function (d) { delete d.parallelizationValue; }, "rechaza"],
  ["M03", "C2c / D18", "endTimestamp: null (InitMetrics 1a corrida / RetryMetrics); permitido desde D18", "metrics", function (d) { d.endTimestamp = null; }, "ok"],
  ["M04", "C2c / D18", "lastSuccessfulExecution: null (InitMetrics 1a corrida); permitido desde D18", "metrics", function (d) { d.lastSuccessfulExecution = null; }, "ok"],
  ["M05", "C2 / D19", "totalDurationSecondsSum como int 0 (literal 0 en el pipeline)", "metrics", function (d) { d.totalDurationSecondsSum = NumberInt(0); }, "ok"],
  ["M06", "EH3", "sin campos de modulo ni retry (UpdateMetricsFailed del ErrorHandler)", "metrics", function (d) { delete d.moduleName; delete d.moduleStage; delete d.moduleExecutionId; delete d.totalRetriesCount; delete d.retryHistory; }, "ok"],
  ["M07", "D09", "updatedAtDate como string", "metrics", function (d) { d.updatedAtDate = "2026-10-13"; }, "ok"],
  ["L00", "sanidad", "log valido (base)", "logs", function (d) {}, "ok"],
  ["L01", "C3 / D19", "errorMessage: null (ApplyReset)", "logs", function (d) { d.errorMessage = null; }, "ok"],
  ["L02", "C3 / D19", "errorStacktrace: null", "logs", function (d) { d.errorStacktrace = null; }, "ok"],
  ["L03", "C3 / D19", "n8nNodeNameOnError: null", "logs", function (d) { d.n8nNodeNameOnError = null; }, "ok"],
  ["L04", "C3 / D19", "n8nExecutionId: null", "logs", function (d) { d.n8nExecutionId = null; }, "ok"],
  ["L05", "C3 / D19", "startTimestamp: null", "logs", function (d) { d.startTimestamp = null; }, "ok"],
  ["L06", "C3 / D19", "endTimestamp: null", "logs", function (d) { d.endTimestamp = null; }, "ok"],
  ["L07", "C3 / D19", "durationSeconds: null", "logs", function (d) { d.durationSeconds = null; }, "ok"],
  ["L08", "C3 / D19", "errorHistory[].failedAt como string ISO", "logs", function (d) { d.errorHistory = [{ retryCount: NumberInt(0), previousStatus: "FAILED", failedAt: "2026-10-13T10:00:00.000Z" }]; }, "ok"],
  ["L09", "C3", "errorHistory[].failedAt null y demas nulls (permitido dentro de errorHistory)", "logs", function (d) { d.errorHistory = [{ retryCount: NumberInt(0), previousStatus: "FAILED", errorMessage: null, errorStacktrace: null, n8nNodeNameOnError: null, n8nExecutionId: null, failedAt: null }]; }, "ok"],
  ["L10", "OP-A4 / D19", "durationSeconds como int (15 exacto)", "logs", function (d) { d.durationSeconds = NumberInt(15); }, "ok"],
  ["L11", "ok", "durationSeconds como double (15.0)", "logs", function (d) { d.durationSeconds = Double(15); }, "ok"],
  ["L12", "EH2", "processCustomId: null (ErrorHandler nivel 4 con regex sin coincidencia)", "logs", function (d) { d.processCustomId = null; }, "rechaza"],
  ["L13", "D09", "campos extra updatedAtDate / lastUserId / lastUserName", "logs", function (d) { d.updatedAtDate = new Date(); d.lastUserId = "u"; d.lastUserName = "n"; }, "ok"],
  ["L14", "C3 / D20", "startTimestamp como string ISO (dateFields no aplicado)", "logs", function (d) { d.startTimestamp = "2026-10-13T10:00:00.000Z"; }, "ok"]
];
var created = [];
var rows = [];
try {
  Object.keys(REAL).forEach(function (k) {
    const info = realValidatorInfo(REAL[k]);
    if (!info.exists) { print("[aviso] No existe la coleccion " + REAL[k]); return; }
    print("[real] " + REAL[k] + ": validator " + (info.validator ? "PRESENTE" : "AUSENTE") + " | validationAction=" + info.action + " | validationLevel=" + info.level);
    const opts = { validationLevel: "strict", validationAction: "error" };
    if (info.validator) { opts.validator = info.validator; }
    db.getCollection(TMP[k]).drop();
    db.createCollection(TMP[k], opts);
    created.push(TMP[k]);
  });
  CASES.forEach(function (c) {
    const id = c[0], finding = c[1], desc = c[2], kind = c[3], mut = c[4], expected = c[5];
    if (created.indexOf(TMP[kind]) === -1) { rows.push([id, finding, desc, "sin coleccion", "-", ""]); return; }
    const d = kind === "logs" ? baseLog() : baseMetrics();
    mut(d);
    let result, detail = "";
    try { const r = db.getCollection(TMP[kind]).insertOne(d); result = "acepta"; db.getCollection(TMP[kind]).deleteOne({ _id: r.insertedId }); }
    catch (e) { result = "rechaza"; detail = (e.codeName || e.code || "") + ""; }
    const same = (expected === "ok" && result === "acepta") || (expected === "rechaza" && result === "rechaza");
    rows.push([id, finding, desc, result, expected, same ? "" : "<-- distinto del schema del repo"]);
  });
} catch (e) {
  print("[error] " + e.message + " (puede faltar permiso para crear colecciones). No se modifico nada mas.");
} finally {
  created.forEach(function (n) { try { db.getCollection(n).drop(); } catch (e) {} });
  print("[cleanup] colecciones temporales eliminadas: " + created.join(", "));
}
print("\nID | hallazgo | caso | resultado real | esperado (schema repo) | nota");
rows.forEach(function (r) { print(r.join(" | ")); });
print("\nLectura: 'rechaza' en M01-M05 / L01-L08 / L10 / L12 / L14 confirma que el workflow que escribe ese valor FALLA con DocumentValidationFailure si la validationAction REAL es 'error'.");
print("Si el validator real esta AUSENTE o es 'warn', esos hallazgos pasan a ENDURECIMIENTO (datos sucios sin fallo). M00/L00 deben ser 'acepta'; si no, la base tiene un validator distinto al esperado.");
