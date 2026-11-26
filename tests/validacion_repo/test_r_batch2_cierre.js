/**
 * test_r_batch2_cierre.js - R-BATCH2: el controlador de la plantilla batch espera a sus workers antes de cerrar.
 *
 * Carga template_datafast_batch.json y comprueba:
 *  A. el cableado del bucle de espera (las dos salidas "no quedan documentos" van al conteo, no al cierre);
 *  B. Code_EvalWorkers con los casos: todos bien, alguno fallo, cero lotes, logs aun sin crear;
 *  C. Code_PrepareFinishController: estado del log, de la metrica y pipeline de cierre;
 *  D. las consultas Mongo renderizadas son JSON valido;
 *  E. el worker inserta su log RUNNING antes de responder el ACK.
 *
 * Uso: node tests/validacion_repo/test_r_batch2_cierre.js [workflow.json]
 *   Sin argumento prueba la plantilla; con una ruta, un workflow construido sobre la plantilla.
 */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..", "..");
const target = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, "workflows/templates/template_datafast_batch.json");
const isTemplate = !process.argv[2];
const wf = JSON.parse(fs.readFileSync(target, "utf8"));
console.log(`Archivo: ${path.relative(root, target)}`);
const node = (n) => wf.nodes.find((x) => x.name === n);
const out = (n, i = 0) => ((wf.connections[n] || {}).main || [])[i] || [];
const to = (n, i = 0) => out(n, i).map((x) => x.node);
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };

const CTX = { processCustomId: "pc-1", processName: "zz_sim_batch", moduleExecutionId: "mod-1", startTimestamp: new Date(Date.now() - 42000).toISOString() };
const runCode = (n, input, refs = {}) => new Function("$input", "$", "$execution", "$workflow", node(n).parameters.jsCode)(
  { first: () => ({ json: input }) },
  (name) => ({ first: () => ({ json: refs[name] || {} }), item: { json: refs[name] || {} } }),
  { id: "7", resumeUrl: "https://app.sidis.ai/sidis/workflow/webhook-waiting/7" },
  { name: "template_datafast_batch" })[0].json;
// expresion n8n "=...{{ js }}..." con $ y $workflow simulados
const render = (expr, refs) => String(expr).replace(/^=/, "").replace(/\{\{([\s\S]*?)\}\}/g, (_, js) =>
  String(new Function("$", "$workflow", "$json", `return (${js});`)(
    (name) => ({ first: () => ({ json: refs[name] || {} }), item: { json: refs[name] || {} } }), { name: "template_datafast_batch" }, {})));

console.log("A. Cableado del bucle de espera");
check("If_HasClaimedDocs (no reclamo nada) -> MongoDB_CountWorkerLogs", to("If_HasClaimedDocs", 1).join() === "MongoDB_CountWorkerLogs", to("If_HasClaimedDocs", 1).join());
check("If_HasMorePending (no quedan) -> MongoDB_CountWorkerLogs", to("If_HasMorePending", 1).join() === "MongoDB_CountWorkerLogs", to("If_HasMorePending", 1).join());
check("If_HasClaimedDocs y If_HasMorePending ya no cierran directo", ![...to("If_HasClaimedDocs", 1), ...to("If_HasMorePending", 1)].includes("Code_PrepareFinishController"));
check("MongoDB_CountWorkerLogs -> Code_EvalWorkers -> If_WorkersDone", to("MongoDB_CountWorkerLogs").join() === "Code_EvalWorkers" && to("Code_EvalWorkers").join() === "If_WorkersDone");
check("If_WorkersDone true -> Code_PrepareFinishController; false -> Wait_WorkersPolling", to("If_WorkersDone", 0).join() === "Code_PrepareFinishController" && to("If_WorkersDone", 1).join() === "Wait_WorkersPolling");
check("Wait_WorkersPolling (15 s) -> MongoDB_CountWorkerLogs", to("Wait_WorkersPolling").join() === "MongoDB_CountWorkerLogs" && node("Wait_WorkersPolling").parameters.amount === 15);
check("cierre: Code_PrepareFinishController -> MongoDB_FinishControllerLog -> MongoDB_CloseProcessMetrics", to("Code_PrepareFinishController").join() === "MongoDB_FinishControllerLog" && to("MongoDB_FinishControllerLog").join() === "MongoDB_CloseProcessMetrics");
check("se quitan MongoDB_FetchProcessMetricsEnd, Code_PrepareProcessMetricsCompleted y MongoDB_UpsertProcessMetricsCompleted",
  !["MongoDB_FetchProcessMetricsEnd", "Code_PrepareProcessMetricsCompleted", "MongoDB_UpsertProcessMetricsCompleted"].some((n) => node(n) || wf.connections[n]));
check("MongoDB_CountWorkerLogs y MongoDB_CloseProcessMetrics con alwaysOutputData", node("MongoDB_CountWorkerLogs").alwaysOutputData === true && node("MongoDB_CloseProcessMetrics").alwaysOutputData === true);
check("If_WorkersDone evalua $json.allDone", JSON.stringify(node("If_WorkersDone").parameters).includes("$json.allDone"));
check("sin timeout ni tope de tiempo en el bucle", !/maxWait|timeout|elapsed/i.test(node("Code_EvalWorkers").parameters.jsCode) && !(wf.settings || {}).executionTimeout);
const names = wf.nodes.map((n) => n.name), ids = wf.nodes.map((n) => n.id);
const dangling = Object.entries(wf.connections).flatMap(([from, c]) => [from, ...c.main.flat().filter(Boolean).map((x) => x.node)]).filter((n) => !names.includes(n));
check("ids y nombres unicos; conexiones validas", new Set(names).size === names.length && new Set(ids).size === ids.length && dangling.length === 0, dangling.join());
if (isTemplate) check("42 nodos (40 + 4 del bucle - 2 del cierre de metrica)", wf.nodes.length === 42, String(wf.nodes.length));

console.log("B. Code_EvalWorkers");
const ev = (s) => runCode("Code_EvalWorkers", s, { Code_ValidateProcessBlueprint: CTX });
let e = ev({ controllerFound: 1, launched: 3, completed: 3, failed: 0, active: 0, failedBatches: [null, null, null] });
check("3 de 3 COMPLETED -> allDone, sin fallos", e.allDone === true && e.failed === 0 && e.failedBatches.length === 0, JSON.stringify(e));
e = ev({ controllerFound: 1, launched: 3, completed: 2, failed: 1, active: 0, failedBatches: [null, 2, null] });
check("2 COMPLETED + 1 FAILED -> allDone con el lote 2 fallido", e.allDone === true && e.failed === 1 && e.failedBatches.join() === "2", JSON.stringify(e));
e = ev({ controllerFound: 1, launched: 3, completed: 1, failed: 0, active: 2, failedBatches: [null, null, null] });
check("1 de 3 terminado (2 RUNNING) -> sigue esperando", e.allDone === false, JSON.stringify(e));
e = ev({ controllerFound: 1, launched: 4, completed: 2, failed: 0, active: 0, failedBatches: [null, null] });
check("logs de workers aun sin crear (2 de 4) -> sigue esperando", e.allDone === false);
e = ev({ controllerFound: 1, launched: 0, completed: 0, failed: 0, active: 0, failedBatches: [] });
check("cero lotes lanzados -> cierra en la primera vuelta", e.allDone === true);
e = ev({ controllerFound: 1, launched: 5, completed: 2, failed: 3, failedBatches: [4, null, 0, 2, null] });
check("failedBatches ordenados y sin null", e.failedBatches.join() === "0,2,4", e.failedBatches.join());

console.log("C. Code_PrepareFinishController");
const fin = (evOut) => runCode("Code_PrepareFinishController", evOut, { Code_ValidateProcessBlueprint: CTX });
const ok = fin({ launched: 3, completed: 3, failed: 0, failedBatches: [] });
check("sin fallos -> log COMPLETED, metrica SUCCESS, sin errorMessage", ok.status === "COMPLETED" && ok.metricStatus === "SUCCESS" && ok.errorMessage === null && ok.batchesFailed === 0);
const pOk = JSON.parse(ok.metricsPipelineJson);
check("SUCCESS: solo cierra la metrica de esta corrida en RUNNING", JSON.stringify(pOk[0]) === JSON.stringify({ $match: { processName: CTX.processName, currentProcessCustomId: CTX.processCustomId, currentStatus: "RUNNING" } }), JSON.stringify(pOk[0]));
check("SUCCESS: suma totalSuccessCount y duracion, fija lastSuccessfulExecution y recalcula la media",
  pOk[1].$set.currentStatus === "SUCCESS" && !!pOk[1].$set.totalSuccessCount.$add && !!pOk[1].$set.totalDurationSecondsSum.$add && !!pOk[1].$set.lastSuccessfulExecution.endTimestamp.$dateFromString && !!pOk[2].$set.averageDurationSeconds.$round);
check("SUCCESS: fechas como BSON date ($dateFromString / $$NOW)", !!pOk[1].$set.endTimestamp.$dateFromString && pOk[1].$set.updatedAt === "$$NOW");
const last = pOk[pOk.length - 1].$merge;
check("$merge en Datafastprocessmetrics por processName, sin insertar", last.into === "Datafastprocessmetrics" && last.on === "processName" && last.whenMatched === "replace" && last.whenNotMatched === "discard");
const ko = fin({ launched: 3, completed: 2, failed: 1, failedBatches: [2] });
check("con fallos -> log FAILED, metrica FAILED, batchesFailed 1", ko.status === "FAILED" && ko.metricStatus === "FAILED" && ko.batchesFailed === 1);
check("errorMessage dice cuantos y cuales, sin ': '", ko.errorMessage === "1 de 3 lotes fallaron (batchIndex 2)" && !ko.errorMessage.includes(": "), ko.errorMessage);
const pKo = JSON.parse(ko.metricsPipelineJson);
check("FAILED: acepta la metrica en RUNNING o ya FAILED por el ErrorHandler", JSON.stringify(pKo[0].$match.currentStatus) === JSON.stringify({ $in: ["RUNNING", "FAILED"] }));
check("FAILED: solo suma totalFailedCount y errorsHistory si estaba RUNNING", JSON.stringify(pKo[2].$set.totalFailedCount).includes("$__wasRunning") && JSON.stringify(pKo[2].$set.errorsHistory).includes("$__wasRunning"));
const entry = pKo[2].$set.errorsHistory.$cond[1].$concatArrays[1][0];
check("FAILED: entrada de errorsHistory con los campos del esquema y timestamp date", ["processCustomId", "operationName", "nodeName", "message", "timestamp"].every((k) => k in entry) && entry.timestamp === "$$NOW" && entry.message.$literal === ko.errorMessage);
check("FAILED: el campo temporal __wasRunning no se guarda", JSON.stringify(pKo[3]) === JSON.stringify({ $unset: ["_id", "__wasRunning"] }));

console.log("D. Consultas Mongo renderizadas");
const count = render(node("MongoDB_CountWorkerLogs").parameters.query, { Code_ValidateProcessBlueprint: CTX });
let parsed = null; try { parsed = JSON.parse(count); } catch (err) { parsed = err.message; }
check("MongoDB_CountWorkerLogs es JSON valido y filtra por processCustomId", Array.isArray(parsed) && parsed[0].$match.processCustomId === "pc-1", typeof parsed === "string" ? parsed : "");
check("cuenta COMPLETED, FAILED y activos de los workers y lee batchesLaunched", Array.isArray(parsed) && ["launched", "completed", "failed", "active", "failedBatches", "controllerFound"].every((k) => k in parsed[1].$group));
for (const [label, v] of [["COMPLETED", ok], ["FAILED", ko]]) {
  let q = null; try { q = JSON.parse(render(node("MongoDB_FinishControllerLog").parameters.query, { Code_PrepareFinishController: v })); } catch (err) { q = err.message; }
  check(`MongoDB_FinishControllerLog (${label}) es JSON valido con status, batchesFailed y errorMessage`, Array.isArray(q) && q[1].$set.status === label && q[1].$set.batchesFailed === v.batchesFailed && q[1].$set.errorMessage === v.errorMessage, typeof q === "string" ? q : "");
}
check("MongoDB_CloseProcessMetrics usa el pipeline de Code_PrepareFinishController", node("MongoDB_CloseProcessMetrics").parameters.query === "={{ $('Code_PrepareFinishController').first().json.metricsPipelineJson }}" && node("MongoDB_CloseProcessMetrics").parameters.collection === "Datafastprocessmetrics");

console.log("E. Worker: log RUNNING antes del ACK");
check("Webhook_BatchWorker -> Code_PrepareWorkerRunningLog -> MongoDB_InsertWorkerRunningLog -> Respond_WorkerAck -> Code_BusinessLogicPlaceholder",
  to("Webhook_BatchWorker").join() === "Code_PrepareWorkerRunningLog" && to("Code_PrepareWorkerRunningLog").join() === "MongoDB_InsertWorkerRunningLog" &&
  to("MongoDB_InsertWorkerRunningLog").join() === "Respond_WorkerAck" && to("Respond_WorkerAck").join() === "Code_BusinessLogicPlaceholder");
const ackBody = node("Respond_WorkerAck").parameters.responseBody;
check("el ACK ya no lee $json.body (tras el insert $json es la salida de Mongo)", !ackBody.includes("$json.body"));
const ack = JSON.parse(new Function("$", "$execution", "return " + ackBody.replace(/^=\{\{/, "").replace(/\}\}$/, ""))(
  () => ({ first: () => ({ json: { processCustomId: "pc-1", batchIndex: 3 } }) }), { id: "88" }));
check("el ACK lleva n8nExecutionId, processCustomId y batchIndex", ack.n8nExecutionId === "88" && ack.processCustomId === "pc-1" && ack.batchIndex === 3, JSON.stringify(ack));

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
