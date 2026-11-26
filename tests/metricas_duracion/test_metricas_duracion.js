/**
 * test_metricas_duracion.js — Prueba de las métricas de duración de Datafastprocessmetrics
 * (plan METRICAS-DURACION, 2026-10-23).
 *
 * Ejecuta los pipelines REALES de los workflows (leídos de los JSON del repo, con las
 * expresiones de n8n resueltas con valores de prueba) contra colecciones TEMPORALES:
 *   zz_test_dur_process  (en lugar de Datafastprocess)
 *   zz_test_dur_logs     (en lugar de Datafastoperationlogs)
 *   zz_test_dur_metrics  (en lugar de Datafastprocessmetrics; tras cada paso se valida el documento
 *                         con $jsonSchema de collections/schemas/Datafastprocessmetrics.schema.json)
 * También ejecuta el código JS de Code_SetExpectedCount (sequential_dates_controller) y de los
 * nodos de métricas de las plantillas batch y little con entradas simuladas.
 * Al terminar borra las colecciones temporales. No toca colecciones reales.
 *
 * USO (desde la raíz del repo, contra la base de DESARROLLO):
 *   mongosh "<uri>" --quiet --file tests/metricas_duracion/test_metricas_duracion.js
 * Si la URI no incluye la base, defina TEST_DB_NAME=<base> en el entorno.
 */
const fs = require("fs");
const target = process.env.TEST_DB_NAME ? db.getSiblingDB(process.env.TEST_DB_NAME) : db;
print("[info] Base de datos activa: " + target.getName());

const COLL = { process: "zz_test_dur_process", logs: "zz_test_dur_logs", metrics: "zz_test_dur_metrics" };
const results = [];
function check(id, desc, ok, detail) {
  results.push({ id: id, ok: !!ok });
  print((ok ? "[OK   ] " : "[FALLA] ") + id + "  " + desc + (detail !== undefined ? "  -> " + detail : ""));
}
const near = (a, b, tol) => typeof a === "number" && Math.abs(a - b) <= (tol || 1.5);

// ---------------------------------------------------------------- utilidades n8n
function loadNodes(path) {
  const wf = JSON.parse(fs.readFileSync(path, "utf8"));
  const m = {};
  wf.nodes.forEach(n => { m[n.name] = n; });
  return m;
}
function mkDollar(ctx) {
  return function (name) {
    const json = ctx[name];
    if (json === undefined) { throw new Error("Nodo no simulado: " + name); }
    return { all: () => [{ json: json }], first: () => ({ json: json }) };
  };
}
const WF = { name: "zz_test_metricas_duracion" };
const EXEC = { id: "999999" };
function evalExpr(expr, ctx, json) {
  return new Function("$", "$json", "$workflow", "$execution", "return (" + expr + ");")(mkDollar(ctx), json || {}, WF, EXEC);
}
function renameCollections(text) {
  return text
    .replace(/\bDatafastprocessmetrics\b/g, COLL.metrics)
    .replace(/\bDatafastoperationlogs\b/g, COLL.logs)
    .replace(/\bDatafastprocess\b/g, COLL.process);
}
// Resuelve el parámetro query de un nodo Mongo (dos estilos: "=[ ... {{ expr }} ... ]" y "={{ JSON.stringify([...]) }}").
function renderQuery(node, ctx, json) {
  let q = node.parameters.query;
  if (q.startsWith("=")) { q = q.slice(1); }
  const trimmed = q.trim();
  let text;
  if (trimmed.startsWith("{{") && trimmed.endsWith("}}") && trimmed.indexOf("{{", 2) === -1) {
    text = String(evalExpr(trimmed.slice(2, -2), ctx, json));
  } else {
    text = q.replace(/\{\{([\s\S]*?)\}\}/g, (_, e) => String(evalExpr(e, ctx, json)));
  }
  return JSON.parse(renameCollections(text));
}
function runNode(node, ctx, json) {
  const coll = renameCollections(node.parameters.collection);
  return target.getCollection(coll).aggregate(renderQuery(node, ctx, json)).toArray();
}
function runCode(node, ctx, inputItems) {
  const $input = { first: () => inputItems[0], all: () => inputItems };
  return new Function("$", "$input", node.parameters.jsCode)(mkDollar(ctx), $input);
}
function metric(name) { return target.getCollection(COLL.metrics).findOne({ processName: name }); }
function types(name) {
  return target.getCollection(COLL.metrics).aggregate([
    { $match: { processName: name } },
    { $project: { _id: 0, sum: { $type: "$totalDurationSecondsSum" }, last: { $type: "$lastExecutionDurationSeconds" }, avg: { $type: "$averageDurationSeconds" }, upd: { $type: "$updatedAt" }, cre: { $type: "$createdAt" } } }
  ]).toArray()[0];
}
function shiftStart(name, seconds) {
  target.getCollection(COLL.metrics).updateOne({ processName: name }, [{ $set: { currentStartTimestamp: { $dateSubtract: { startDate: "$$NOW", unit: "millisecond", amount: seconds * 1000 } } } }]);
}

// ---------------------------------------------------------------- preparación
const schema = JSON.parse(fs.readFileSync("collections/schemas/Datafastprocessmetrics.schema.json", "utf8"));
Object.values(COLL).forEach(c => target.getCollection(c).drop());
target.createCollection(COLL.process);
target.createCollection(COLL.logs);
// Sin validator: el documento completo puede violar el schema por defectos ajenos a este plan
// (R-C2c: endTimestamp null en InitMetrics de la 1a corrida y en RetryMetrics). La conformidad se
// comprueba tras cada paso con $jsonSchema: los campos de este plan cuentan como OK/FALLA y el
// schema completo se informa como INFO.
target.createCollection(COLL.metrics);
target.getCollection(COLL.metrics).createIndex({ processName: 1 }, { unique: true });
const FULL = schema.$jsonSchema;
const PROPS = FULL.properties;
const PLAN_SCHEMA = {
  bsonType: "object",
  required: ["totalDurationSecondsSum", "updatedAt", "createdAt", "createdAtDate"],
  properties: {
    totalDurationSecondsSum: PROPS.totalDurationSecondsSum,
    lastExecutionDurationSeconds: PROPS.lastExecutionDurationSeconds,
    averageDurationSeconds: PROPS.averageDurationSeconds,
    updatedAt: PROPS.updatedAt,
    createdAt: PROPS.createdAt,
    createdAtDate: PROPS.createdAtDate
  }
};
function conforms(name, js) { return target.getCollection(COLL.metrics).countDocuments({ processName: name, $jsonSchema: js }) === 1; }
function stepSchema(id, step, name) {
  check(id, step + ": cumple el schema en los campos de este plan", conforms(name, PLAN_SCHEMA));
  print("[INFO ] " + id + "  " + step + ": schema completo " + (conforms(name, FULL) ? "OK" : "NO cumple (defecto ajeno a este plan, p. ej. R-C2c)"));
}

const dataFAST = loadNodes("workflows/core/dataFAST.json");
const errorHandler = loadNodes("workflows/core/dataFAST_ErrorHandler.json");
const seqCtrl = loadNodes("workflows/core/dataFAST_sequential_dates_controller.json");
const tBatch = loadNodes("workflows/templates/template_datafast_batch.json");
const tLittle = loadNodes("workflows/templates/template_datafast_little.json");
const tCM = loadNodes("workflows/core/dataFAST_collection_management.json");

function runScenario() {
  // ============================================================ dataFAST + ErrorHandler
  const P = "zz_proc_dur";
  target.getCollection(COLL.process).insertOne({ processName: P, moduleName: "zz_mod" });
  const resolveCtx = pcid => ({ Code_ResolveContext: { processName: P, processCustomId: pcid, operationDate: "2026-11-13", moduleName: "zz_mod", moduleStage: 1, moduleExecutionId: "zz_mexec", n8nModuleExecutionId: null } });
  function init(pcid) {
    target.getCollection(COLL.logs).insertOne({ processCustomId: pcid, processName: P, operationName: "op1" });
    runNode(dataFAST.MongoDB_InitMetrics, resolveCtx(pcid));
  }

  // Corrida 1: Init (sin histórico) -> SUCCESS de 10 s
  init("pcid-1");
  let m = metric(P), t = types(P);
  check("D01", "Init sin histórico: totalDurationSecondsSum es double 0", t && t.sum === "double" && m.totalDurationSecondsSum === 0, JSON.stringify(t));
  check("D02", "Init sin histórico: lastExecutionDurationSeconds y averageDurationSeconds en null", t.last === "null" && t.avg === "null", t.last + "/" + t.avg);
  check("D03", "R-C2: updatedAt es date en InitMetrics", t.upd === "date", t.upd);
  stepSchema("V01", "InitMetrics (1a corrida)", P);
  const createdAt1 = m.createdAt;
  shiftStart(P, 10);
  runNode(dataFAST.MongoDB_UpdateMetricsSuccess, resolveCtx("pcid-1"), { processCustomId: "pcid-1" });
  m = metric(P); t = types(P);
  check("D04", "SUCCESS: lastExecutionDurationSeconds ~10 s", near(m.lastExecutionDurationSeconds, 10), m.lastExecutionDurationSeconds);
  check("D05", "SUCCESS: totalDurationSecondsSum ~10 y averageDurationSeconds = suma/éxitos", near(m.totalDurationSecondsSum, 10) && near(m.averageDurationSeconds, m.totalDurationSecondsSum / m.totalSuccessCount, 0.01), m.totalDurationSecondsSum + " / " + m.totalSuccessCount + " = " + m.averageDurationSeconds);
  check("D06", "SUCCESS: tipos double en suma, última y promedio", t.sum === "double" && t.last === "double" && t.avg === "double", JSON.stringify(t));
  check("D07", "R-C2b: createdAt se conserva tras UpdateMetricsSuccess", t.cre === "date" && m.createdAt && m.createdAt.getTime() === createdAt1.getTime(), String(m.createdAt));
  check("D08", "R-C2: updatedAt es date en UpdateMetricsSuccess", t.upd === "date", t.upd);
  stepSchema("V02", "UpdateMetricsSuccess", P);
  const sumAfter1 = m.totalDurationSecondsSum, avgAfter1 = m.averageDurationSeconds;

  // Corrida 2: Init -> FAILED lógico de 20 s
  init("pcid-2");
  shiftStart(P, 20);
  runNode(dataFAST.MongoDB_UpdateMetricsFailed_Logical, resolveCtx("pcid-2"), { processCustomId: "pcid-2" });
  m = metric(P); t = types(P);
  check("D09", "FAILED lógico: lastExecutionDurationSeconds ~20 s", near(m.lastExecutionDurationSeconds, 20), m.lastExecutionDurationSeconds);
  check("D10", "FAILED lógico: no suma a totalDurationSecondsSum ni cambia el promedio", m.totalDurationSecondsSum === sumAfter1 && m.averageDurationSeconds === avgAfter1, m.totalDurationSecondsSum + " / " + m.averageDurationSeconds);
  check("D11", "R-C2: updatedAt es date en UpdateMetricsFailed_Logical", t.upd === "date", t.upd);
  stepSchema("V03", "UpdateMetricsFailed_Logical", P);

  // Corrida 3: Retry (conserva campos) -> SUCCESS de 30 s
  runNode(dataFAST.MongoDB_RetryMetrics, {}, { processName: P, processCustomId: "pcid-2", mode: "RETRY_FULL", selectedOperationsJson: "[]", moduleName: "zz_mod", moduleStage: 1, moduleExecutionId: "zz_mexec", n8nModuleExecutionId: null });
  m = metric(P); t = types(P);
  check("D12", "Retry: conserva lastExecutionDurationSeconds, averageDurationSeconds y la suma", near(m.lastExecutionDurationSeconds, 20) && m.averageDurationSeconds === avgAfter1 && m.totalDurationSecondsSum === sumAfter1, JSON.stringify(t));
  check("D13", "R-C2: updatedAt es date en RetryMetrics", t.upd === "date", t.upd);
  stepSchema("V04", "RetryMetrics", P);
  shiftStart(P, 30);
  runNode(dataFAST.MongoDB_UpdateMetricsSuccess, resolveCtx("pcid-2"), { processCustomId: "pcid-2" });
  m = metric(P);
  check("D14", "2º SUCCESS: suma ~40, 2 éxitos, promedio ~20", near(m.totalDurationSecondsSum, 40, 3) && m.totalSuccessCount === 2 && near(m.averageDurationSeconds, m.totalDurationSecondsSum / 2, 0.01), m.totalDurationSecondsSum + " / " + m.totalSuccessCount + " = " + m.averageDurationSeconds);
  stepSchema("V05", "2º UpdateMetricsSuccess", P);
  const sumAfter3 = m.totalDurationSecondsSum, avgAfter3 = m.averageDurationSeconds;

  // Corrida 4: Init -> ErrorHandler (crash) de 5 s
  init("pcid-4");
  shiftStart(P, 5);
  runNode(errorHandler.MongoDB_UpdateMetricsFailed, { Code_SanitizePayload: { processCustomId: "pcid-4", failedWorkflowName: "zz_wf", lastNodeExecuted: "zz_node", errorMessage: "zz error" } }, { processCustomId: "pcid-4" });
  m = metric(P); t = types(P);
  check("D15", "ErrorHandler: lastExecutionDurationSeconds ~5 s, suma y promedio intactos", near(m.lastExecutionDurationSeconds, 5) && m.totalDurationSecondsSum === sumAfter3 && m.averageDurationSeconds === avgAfter3, m.lastExecutionDurationSeconds + " | " + m.totalDurationSecondsSum + " | " + m.averageDurationSeconds);
  stepSchema("V06", "ErrorHandler UpdateMetricsFailed", P);

  // Migración: documento previo al plan (sin campos nuevos) -> Init -> SUCCESS de 8 s
  const PM = "zz_proc_dur_legacy";
  target.getCollection(COLL.process).insertOne({ processName: PM, moduleName: "zz_mod" });
  const old = new Date(Date.now() - 86400000);
  target.getCollection(COLL.metrics).insertOne({ processName: PM, currentStatus: "SUCCESS", currentProcessCustomId: "legacy-0", currentStartTimestamp: old, endTimestamp: old, totalExecutionsCount: NumberInt(3), totalSuccessCount: NumberInt(2), totalFailedCount: NumberInt(1), totalDurationSecondsSum: Double(50), lastSuccessfulExecution: { endTimestamp: old, operationDate: old }, errorsHistory: [], createdAt: old, createdAtDate: old, updatedAt: old, updatedAtDate: old, updatedBy: "legacy" });
  const legacyCtx = { Code_ResolveContext: { processName: PM, processCustomId: "legacy-1", operationDate: "2026-11-13", moduleName: "zz_mod", moduleStage: 1, moduleExecutionId: "zz_mexec", n8nModuleExecutionId: null } };
  target.getCollection(COLL.logs).insertOne({ processCustomId: "legacy-1", processName: PM, operationName: "op1" });
  runNode(dataFAST.MongoDB_InitMetrics, legacyCtx);
  m = metric(PM); t = types(PM);
  check("D16", "Migración: Init sobre documento previo deja los campos nuevos en null y conserva la suma", t.last === "null" && t.avg === "null" && m.totalDurationSecondsSum === 50, JSON.stringify(t));
  stepSchema("V07", "InitMetrics sobre documento previo", PM);
  shiftStart(PM, 8);
  runNode(dataFAST.MongoDB_UpdateMetricsSuccess, legacyCtx, { processCustomId: "legacy-1" });
  m = metric(PM);
  check("D17", "Migración: SUCCESS calcula promedio con el histórico (~58/3)", near(m.totalDurationSecondsSum, 58) && m.totalSuccessCount === 3 && near(m.averageDurationSeconds, m.totalDurationSecondsSum / 3, 0.01) && m.createdAt.getTime() === old.getTime(), m.totalDurationSecondsSum + " / " + m.totalSuccessCount + " = " + m.averageDurationSeconds);
  stepSchema("V08", "UpdateMetricsSuccess sobre documento previo", PM);

  // ============================================================ collection_management
  const CM = "zz_cm_dur";
  target.getCollection(COLL.logs).insertOne({ processCustomId: "cm-1", processName: CM, operationName: "collection_management_controller", parallelizationValue: null, moduleName: "zz_mod", moduleStage: 1, moduleExecutionId: "zz_mexec", n8nModuleExecutionId: null, startTimestamp: new Date() });
  const cmInit = { Code_ValidateAndInit: { processCustomId: "cm-1" } };
  runNode(tCM.MongoDB_InitMetrics, cmInit);
  m = metric(CM); t = types(CM);
  check("C01", "collection_management Init: campos nuevos en null, suma double", t && t.sum === "double" && t.last === "null" && t.avg === "null", JSON.stringify(t));
  stepSchema("V09", "collection_management InitMetrics", CM);
  const finish = (status, d) => ({ Code_PrepareFinishController: { processCustomId: "cm-1", status: status, durationSeconds: d, operationSpecificDate: "2026-11-13", failedCount: 1, operationsExpected: 2, dispatchFailed: 0 } });
  runNode(tCM.MongoDB_UpdateMetricsClose, finish("COMPLETED", 12.345));
  m = metric(CM);
  check("C02", "collection_management COMPLETED: suma 12.345, última y promedio ~12.35", near(m.totalDurationSecondsSum, 12.345, 0.001) && near(m.lastExecutionDurationSeconds, 12.35, 0.011) && near(m.averageDurationSeconds, 12.35, 0.011), m.totalDurationSecondsSum + " | " + m.lastExecutionDurationSeconds + " | " + m.averageDurationSeconds);
  runNode(tCM.MongoDB_UpdateMetricsClose, finish("FAILED", 7));
  m = metric(CM); t = types(CM);
  check("C03", "collection_management FAILED: no suma; última = 7 (double); promedio intacto", near(m.totalDurationSecondsSum, 12.345, 0.001) && m.lastExecutionDurationSeconds === 7 && t.last === "double" && near(m.averageDurationSeconds, 12.35, 0.011), m.totalDurationSecondsSum + " | " + m.lastExecutionDurationSeconds + " (" + t.last + ") | " + m.averageDurationSeconds);
  stepSchema("V10", "collection_management UpdateMetricsClose", CM);

  // ============================================================ sequential_dates_controller (JS)
  const setExp = rows => runCode(seqCtrl.Code_SetExpectedCount, { Code_ExtractCorrelationId: { customParameters: {} } }, rows.map(r => ({ json: r })))[0].json.expectedModuleSeconds;
  check("S01", "Presupuesto usa averageDurationSeconds", setExp([{ processName: "a", averageDurationSeconds: 100, totalDurationSecondsSum: 999, totalSuccessCount: 1, operationsCount: 3 }]) === 100);
  check("S02", "Fallback suma/éxitos si no hay promedio", setExp([{ processName: "a", averageDurationSeconds: null, totalDurationSecondsSum: 300, totalSuccessCount: 3, operationsCount: 3 }]) === 100);
  check("S03", "Sin éxitos: 60 s por operación", setExp([{ processName: "a", averageDurationSeconds: null, totalDurationSecondsSum: 0, totalSuccessCount: 0, operationsCount: 3 }]) === 180);
  const pipeSrc = seqCtrl.Code_ExtractCorrelationId.parameters.jsCode;
  check("S04", "moduleBudgetPipeline trae averageDurationSeconds y totalSuccessCount", pipeSrc.indexOf("$metric.averageDurationSeconds") > -1 && pipeSrc.indexOf("$metric.totalSuccessCount") > -1);

  // ============================================================ plantillas batch / little (JS)
  const nowIso = new Date().toISOString();
  const bOut = runCode(tBatch.Code_PrepareProcessMetricsCompleted, { Code_PrepareFinishController: { processName: "b", processCustomId: "b1", moduleExecutionId: "m", endTimestamp: nowIso, durationSeconds: 30.456 } }, [{ json: { totalDurationSecondsSum: 10, totalSuccessCount: 1 } }])[0].json;
  check("T01", "batch Completed: suma 40.46, última 30.46, promedio 20.23", near(bOut.totalDurationSecondsSum, 40.46, 0.001) && bOut.lastExecutionDurationSeconds === 30.46 && bOut.averageDurationSeconds === 20.23 && bOut.totalSuccessCount === 2, JSON.stringify([bOut.totalDurationSecondsSum, bOut.lastExecutionDurationSeconds, bOut.averageDurationSeconds]));
  const bRun = runCode(tBatch.Code_PrepareProcessMetricsRunning, { Code_ValidateProcessBlueprint: { processName: "b", processCustomId: "b1" } }, [{ json: { lastExecutionDurationSeconds: 5, averageDurationSeconds: 7 } }])[0].json;
  const bRunNew = runCode(tBatch.Code_PrepareProcessMetricsRunning, { Code_ValidateProcessBlueprint: { processName: "b", processCustomId: "b1" } }, [{ json: {} }])[0].json;
  check("T02", "batch Running: conserva campos previos y usa null sin histórico", bRun.lastExecutionDurationSeconds === 5 && bRun.averageDurationSeconds === 7 && bRunNew.lastExecutionDurationSeconds === null && bRunNew.averageDurationSeconds === null);
  const lOk = runCode(tLittle.Code_PrepareProcessMetricsSuccess, { Code_PrepareEndLogSuccess: { processName: "l", processCustomId: "l1", endTimestamp: nowIso, durationSeconds: 4 } }, [{ json: { totalDurationSecondsSum: 6, totalSuccessCount: 1 } }])[0].json;
  check("T03", "little Success: suma 10, última 4, promedio 5", lOk.totalDurationSecondsSum === 10 && lOk.lastExecutionDurationSeconds === 4 && lOk.averageDurationSeconds === 5, JSON.stringify([lOk.totalDurationSecondsSum, lOk.lastExecutionDurationSeconds, lOk.averageDurationSeconds]));
  const startIso = new Date(Date.now() - 5000).toISOString();
  const lFail = runCode(tLittle.Code_PrepareProcessMetricsFailed, { Code_PrepareErrorLog: { processName: "l", processCustomId: "l1", errorMessage: "x", n8nNodeNameOnError: "n", operationName: "o", timestamp: nowIso } }, [{ json: { totalDurationSecondsSum: 10, averageDurationSeconds: 5, currentStartTimestamp: startIso } }])[0].json;
  check("T04", "little Failed: suma y promedio intactos, última ~5 s", lFail.totalDurationSecondsSum === 10 && lFail.averageDurationSeconds === 5 && near(lFail.lastExecutionDurationSeconds, 5, 0.5), lFail.lastExecutionDurationSeconds);
  const lRun = runCode(tLittle.Code_PrepareProcessMetricsRunning, { Code_PrepareLittleStartContext: { processName: "l", processCustomId: "l1", startTimestamp: nowIso } }, [{ json: {} }])[0].json;
  check("T05", "little Running: campos nuevos en null sin histórico", lRun.lastExecutionDurationSeconds === null && lRun.averageDurationSeconds === null);
}

try {
  runScenario();
} catch (e) {
  check("ERR", "Excepción durante la prueba", false, e.message);
} finally {
  Object.values(COLL).forEach(c => target.getCollection(c).drop());
  print("[info] Colecciones temporales eliminadas.");
}

const failed = results.filter(r => !r.ok).length;
print("");
print("Resumen: " + (results.length - failed) + " OK, " + failed + " FALLA");
