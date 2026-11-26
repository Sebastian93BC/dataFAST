#!/usr/bin/env node
/**
 * Prueba local de G2 (plan ROBUSTEZ-PENDIENTES): reconciliador de ejecuciones muertas dentro del ErrorHandler.
 * Ejecuta el jsCode REAL de Code_FindDead y Code_BuildReconcile con respuestas simuladas de la API de n8n (GET /executions/{id})
 * y revisa el cableado y las pipelines de sellado. No toca n8n ni MongoDB.
 * Uso: node tests/offline/test_g2_reconciler.js
 */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..", "..");
const eh = JSON.parse(fs.readFileSync(path.join(root, "workflows/core/dataFAST_ErrorHandler.json"), "utf8"));
const node = (n) => eh.nodes.find((x) => x.name === n);
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };
const items = (arr) => arr.map((j) => ({ json: j }));
const run = (name, refs, input = []) => new Function("$", "$input", "$workflow", node(name).parameters.jsCode)(
  (n) => ({ all: () => items(refs[n] || []), first: () => items(refs[n] || [])[0] }), { all: () => items(input), first: () => items(input)[0] }, { name: "dataFAST_ErrorHandler" });

const log = (o) => ({ processCustomId: "P1", processName: "proc", operationName: "op", status: "RUNNING", n8nExecutionId: "E10", n8nParentExecutionId: "S5", n8nProcessExecutionId: "O1", ...o });

console.log("A. Code_FindDead (candidatas)");
{
  const ids = (r) => r.map((x) => x.json.executionId).sort().join();
  const r = run("Code_FindDead", { MongoDB_FindStaleLogs: [log({})] });
  check("log RUNNING: candidatas su ejecutor (E10) y el orquestador del proceso (O1)", ids(r) === "E10,O1" && r.find((x) => x.json.executionId === "O1").json.logs[0].isProcessExecution === true && r.find((x) => x.json.executionId === "E10").json.logs[0].isProcessExecution === false);
  check("log QUEUED: el responsable es el splitter (n8nParentExecutionId)", ids(run("Code_FindDead", { MongoDB_FindStaleLogs: [log({ status: "QUEUED", n8nExecutionId: null })] })) === "O1,S5");
  check("log PENDING: solo el orquestador del proceso", ids(run("Code_FindDead", { MongoDB_FindStaleLogs: [log({ status: "PENDING", n8nExecutionId: null })] })) === "O1");
  check("RUNNING sin n8nExecutionId todavia (ACK pendiente): solo el orquestador", ids(run("Code_FindDead", { MongoDB_FindStaleLogs: [log({ n8nExecutionId: null })] })) === "O1");
  const g = run("Code_FindDead", { MongoDB_FindStaleLogs: [log({}), log({ operationName: "op2" }), log({ n8nExecutionId: "E11", operationName: "op3" })] });
  check("los logs de la misma ejecucion se agrupan", ids(g) === "E10,E11,O1" && g.find((x) => x.json.executionId === "E10").json.logs.length === 2 && g.find((x) => x.json.executionId === "O1").json.logs.length === 3);
  check("sin logs sin actividad no hay candidatas", run("Code_FindDead", { MongoDB_FindStaleLogs: [] }).length === 0);
  const many = Array.from({ length: 300 }, (_, i) => log({ n8nExecutionId: "X" + i, n8nProcessExecutionId: "O1" }));
  check("tope de 200 candidatas por pasada", run("Code_FindDead", { MongoDB_FindStaleLogs: many }).length === 200);
  check("no depende de listas de la API (la API publica no admite status=running)", !/HTTP_List/.test(node("Code_FindDead").parameters.jsCode) && !eh.nodes.some((n) => /^HTTP_List/.test(n.name)));
}

console.log("B. Code_BuildReconcile");
{
  const cands = [{ executionId: "E10", logs: [{ processCustomId: "P1", processName: "proc", operationName: "op", status: "RUNNING", isProcessExecution: false }] },
    { executionId: "O2", logs: [{ processCustomId: "P2", processName: "proc2", operationName: "op", status: "PENDING", isProcessExecution: true }] }];
  const b = (resp) => run("Code_BuildReconcile", { Code_FindDead: cands }, resp);
  check("viva (running/waiting/new) -> no se sella", b([{ status: "running" }, { status: "waiting" }]).length === 0 && b([{ status: "new" }, { status: "running" }]).length === 0);
  check("la API falla (no 404) -> no se sella", b([{ error: { message: "ECONNRESET" } }, { error: "timeout" }]).length === 0);
  const one = b([{ status: "crashed" }, { status: "running" }]);
  check("una crashed y otra viva -> sella solo la caida", one.length === 1 && one[0].json.deadExecutions.length === 1 && one[0].json.deadExecutions[0].executionId === "E10");
  const sp = JSON.parse(one[0].json.sealPipelineJson);
  check("pipeline de logs: solo logs activos de la ejecucion caida, con guarda de 15 min", JSON.stringify(sp[0].$match.$or).includes('"n8nExecutionId":{"$in":["E10"]}') && !JSON.stringify(sp).includes("O2") && /"\$dateSubtract"/.test(JSON.stringify(sp[0].$match.$expr)));
  check("pipeline de logs: FAILED, merge por _id sin insertar", sp[1].$set.status === "FAILED" && sp[2].$merge.on === "_id" && sp[2].$merge.whenNotMatched === "discard" && sp[1].$set.updatedBy === "dataFAST_ErrorHandler");
  check("ejecutor caido: la metrica NO se cierra (el orquestador sigue vivo)", JSON.parse(one[0].json.metricsPipelineJson)[0].$match.currentProcessCustomId.$in.length === 0 && one[0].json.processesClosed.length === 0);
  const two = b([{ status: "error" }, { error: { message: "The resource you are requesting could not be found", httpCode: "404" } }]);
  check("404 = ejecucion inexistente: se considera muerta", two[0].json.deadExecutions.map((d) => d.status).join() === "error,inexistente");
  check("orquestador muerto: se cierra la metrica de su proceso", JSON.stringify(JSON.parse(two[0].json.metricsPipelineJson)[0].$match.currentProcessCustomId.$in) === '["P2"]' && two[0].json.processesClosed[0] === "P2");
  check("la metrica solo se toca en RUNNING/FAILED y se une por processName", JSON.parse(two[0].json.metricsPipelineJson)[0].$match.currentStatus.$in.join() === "RUNNING,FAILED" && JSON.parse(two[0].json.metricsPipelineJson).slice(-1)[0].$merge.on === "processName");
  check("success con log aun activo tambien es una anomalia que se sella", b([{ status: "success" }, { status: "running" }])[0].json.deadExecutions[0].status === "success");
  const m = two[0].json;
  check("aviso con los campos del formato comun y sin ': ' en el mensaje", m.failedWorkflowName && m.roleLabel && m.errorMessage.includes("E10 (error), O2 (inexistente)") && !m.errorMessage.includes(": "));
}

console.log("C. Cableado y ajustes");
{
  const c = eh.connections, names = eh.nodes.map((n) => n.name);
  const chain = ["Schedule_Reconcile", "MongoDB_FindStaleLogs", "Code_FindDead", "HTTP_GetCandidate", "Code_BuildReconcile", "MongoDB_Reconcile_Seal", "MongoDB_Reconcile_Metrics"];
  check("cadena del reconciliador completa", chain.every((n, i) => i === chain.length - 1 || c[n].main[0].some((t) => t.node === chain[i + 1])));
  check("aviso en paralelo: Code_BuildReconcile -> NoOp_Notify_BuildReconcile", c.Code_BuildReconcile.main[0].some((t) => t.node === "NoOp_Notify_BuildReconcile"));
  check("las entradas anteriores siguen igual", c.Error_Trigger_Global.main[0][0].node === "Wait_Buffer" && c.Trigger_ExternalFailFast.main[0][0].node === "Code_NormalizeExternalFailFast" && c.Code_AnalyzeExecution.main[0].map((x) => x.node).sort().join() === "If_HasSealQuery,NoOp_Notify_AnalyzeExecution");
  check("la cadena de sellado existente no cambia (Unified_Update -> metricas)", c.MongoDB_Unified_Update.main[0][0].node === "MongoDB_UpdateMetricsFailed");
  check("HTTP_GetCandidate lee sin datos, con credencial n8nApi, y continua ante error (para ver el 404)", node("HTTP_GetCandidate").onError === "continueRegularOutput" && !/includeData/.test(node("HTTP_GetCandidate").parameters.url) && !!node("HTTP_GetCandidate").credentials.n8nApi);
  check("los aggregate con $merge declaran alwaysOutputData", node("MongoDB_Reconcile_Seal").alwaysOutputData === true && node("MongoDB_Reconcile_Metrics").alwaysOutputData === true);
  check("cron cada 10 minutos", node("Schedule_Reconcile").parameters.rule.interval[0].minutesInterval === 10);
  check("ids y nombres unicos; conexiones validas", new Set(eh.nodes.map((n) => n.id)).size === eh.nodes.length && new Set(names).size === names.length && Object.entries(c).every(([k, v]) => names.includes(k) && v.main.every((o) => o.every((t) => names.includes(t.node)))));
}
console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
