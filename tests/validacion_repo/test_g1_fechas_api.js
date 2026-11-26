#!/usr/bin/env node
/**
 * Prueba local de G1 (plan ROBUSTEZ-PENDIENTES): el controlador de fechas pregunta a la API de n8n si el target sigue vivo
 * en lugar de deducirlo del latido de los logs. Ejecuta el jsCode REAL de Code_ExtractCorrelationId y Code_EvaluatePollResult
 * con respuestas simuladas (metricas de Mongo y GET /executions/{id}) y revisa el cableado. No toca n8n ni MongoDB.
 * Uso: node tests/validacion_repo/test_g1_fechas_api.js
 */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..", "..");
const ctl = JSON.parse(fs.readFileSync(path.join(root, "workflows/core/dataFAST_sequential_dates_controller.json"), "utf8"));
const node = (n) => ctl.nodes.find((x) => x.name === n);
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };
const items = (arr) => arr.map((j) => ({ json: j }));
const run = (name, refs, input = {}) => new Function("$", "$input", "$workflow", node(name).parameters.jsCode)(
  (n) => ({ all: () => items(refs[n] || []), first: () => items(refs[n] || [])[0] }), { first: () => ({ json: input }), all: () => items([input]) }, { name: "x" })[0].json;

console.log("A. Code_ExtractCorrelationId");
{
  const disp = { targetType: "MODULE", moduleName: "M", customParameters: {}, dateIndex: 0 };
  const m = run("Code_ExtractCorrelationId", { Code_PrepareDispatch: [disp] }, { status: "accepted", moduleExecutionId: "mx", n8nModuleExecutionId: 4821 });
  check("MODULE: correlaciona por moduleExecutionId y toma n8nModuleExecutionId del ACK", m.correlationField === "moduleExecutionId" && m.correlationValue === "mx" && m.dispatchedExecutionId === "4821" && m.metricsQueryJson === '{"moduleExecutionId":"mx"}');
  const p = run("Code_ExtractCorrelationId", { Code_PrepareDispatch: [{ targetType: "PROCESS", processName: "p", customParameters: { maxWaitSeconds: 600 } }] }, { status: "accepted", processCustomId: "pc", n8nExecutionId: "77" });
  check("PROCESS: correlaciona por processCustomId, toma n8nExecutionId y respeta maxWaitSeconds", p.correlationField === "processCustomId" && p.dispatchedExecutionId === "77" && p.metricsQueryJson === '{"currentProcessCustomId":"pc"}' && p.maxWaitSeconds === 600);
  const old = run("Code_ExtractCorrelationId", { Code_PrepareDispatch: [{ targetType: "PROCESS", processName: "p" }] }, { status: "accepted", processCustomId: "pc" });
  check("ACK antiguo sin id: dispatchedExecutionId null y el sondeo sigue (techo 48 h)", old.dispatchedExecutionId === null && old.maxWaitSeconds === 172800);
  check("ya no calcula latido, presupuesto ni regimenes", !/heartbeat|idleLimit|runningLimit|moduleBudget|expectedProcessCount/i.test(node("Code_ExtractCorrelationId").parameters.jsCode));
}

console.log("B. Code_EvaluatePollResult");
const ctxBase = { targetType: "PROCESS", processName: "p", moduleName: null, correlationField: "processCustomId", correlationValue: "pc", dispatchedExecutionId: "77", maxWaitSeconds: 172800, pollStartedAt: new Date(Date.now() - 30000).toISOString(), pollingAttempts: 0 };
const ev = (ctx, live, metrics) => run("Code_EvaluatePollResult", { Wait_ProcessPolling: [{ ...ctxBase, ...ctx }], HTTP_GetDispatchedExecution: live === undefined ? [] : [live], MongoDB_PollProcessStatus: metrics }, {});
const M = (s, extra = {}) => ({ processName: "p", currentStatus: s, errorsHistory: [], ...extra });
{
  let r = ev({}, { status: "running" }, [M("RUNNING")]);
  check("PROCESS vivo con metrica RUNNING: sigue esperando", r.isStillRunning && !r.finalStatus && r.executionState === "ALIVE");
  r = ev({}, { status: "waiting" }, []);
  check("ejecucion en waiting (un Wait largo) cuenta como viva, aunque aun no haya metrica", r.isStillRunning && r.executionState === "ALIVE");
  r = ev({}, { status: "success" }, [M("SUCCESS")]);
  check("metrica SUCCESS: terminado SUCCESS", r.finalStatus === "SUCCESS" && r.isTerminal && !r.isStillRunning);
  r = ev({}, { status: "success" }, [M("FAILED", { errorsHistory: [{ message: "boom" }] })]);
  check("metrica FAILED: FAILED con el ultimo mensaje de errorsHistory", r.finalStatus === "FAILED" && r.errorMessage === "boom");
  r = ev({}, { status: "error" }, [M("RUNNING")]);
  check("PROCESS con la ejecucion en error y la metrica RUNNING: FAILED al instante, sin esperar", r.finalStatus === "FAILED" && /termino en estado 'error' sin cerrar su metrica/.test(r.errorMessage));
  r = ev({}, { error: { message: "The resource you are requesting could not be found", httpCode: "404" } }, []);
  check("la ejecucion ya no existe (404) y no hay metrica: FAILED", r.finalStatus === "FAILED" && r.executionState === "GONE" && /ya no existe en n8n/.test(r.errorMessage));
  r = ev({}, { status: "crashed" }, [M("SUCCESS")]);
  check("la metrica manda sobre el estado de la ejecucion: SUCCESS aunque la ejecucion figure caida", r.finalStatus === "SUCCESS");
  r = ev({}, { error: { message: "ECONNRESET" } }, [M("RUNNING")]);
  check("la consulta a la API falla (no 404): no se concluye nada, sigue esperando", r.isStillRunning && r.executionState === "UNKNOWN");
  r = ev({ dispatchedExecutionId: null }, { error: { message: "404 not found" } }, [M("RUNNING")]);
  check("ACK sin id: nunca se declara muerto por la API", r.isStillRunning && r.executionState === "UNKNOWN");
  r = ev({ dispatchedExecutionId: null, pollStartedAt: new Date(Date.now() - 200000 * 1000).toISOString() }, undefined, [M("RUNNING")]);
  check("sin respuesta de la API y pasado el techo: TIMEOUT (no FAILED)", r.finalStatus === "TIMEOUT" && /NO fue cancelado/.test(r.errorMessage));
  r = ev({ pollStartedAt: new Date(Date.now() - 200000 * 1000).toISOString() }, { status: "running" }, [M("RUNNING")]);
  check("ejecucion viva pero colgada: solo la corta el techo (TIMEOUT)", r.finalStatus === "TIMEOUT");
  const mod = { targetType: "MODULE", moduleName: "M", processName: null, correlationField: "moduleExecutionId", correlationValue: "mx", dispatchedExecutionId: "4821" };
  r = ev(mod, { status: "running" }, [M("SUCCESS"), M("RUNNING", { processName: "q" })]);
  check("MODULE vivo: espera aunque haya procesos SUCCESS", r.isStillRunning);
  r = ev(mod, { status: "success" }, [M("SUCCESS"), M("SUCCESS", { processName: "q" })]);
  check("MODULE con su orquestador en success: SUCCESS", r.finalStatus === "SUCCESS");
  r = ev(mod, { status: "error" }, [M("SUCCESS"), M("FAILED", { processName: "q", errorsHistory: [{ message: "q fallo" }] })]);
  check("MODULE con un proceso FAILED: FAILED con su mensaje", r.finalStatus === "FAILED" && r.errorMessage === "q fallo");
  r = ev(mod, { status: "crashed" }, [M("SUCCESS")]);
  check("MODULE cuyo orquestador murio sin metrica FAILED: FAILED con el estado de la ejecucion", r.finalStatus === "FAILED" && /orquestador del modulo M termino en estado 'crashed'/.test(r.errorMessage));
  r = ev(mod, { error: { message: "Not Found", httpCode: "404" } }, []);
  check("MODULE cuyo orquestador ya no existe: FAILED", r.finalStatus === "FAILED" && r.executionState === "GONE");
  r = ev({}, { status: "running" }, []);
  check("backoff del siguiente sondeo entre 10 y 300 s", r.pollIntervalSeconds >= 10 && r.pollIntervalSeconds <= 300 && r.pollingAttempts === 1);
  check("ya no emite STALLED, latido ni snapshot", !/STALLED|heartbeat|fingerprint|progressSnapshot|idleLimit/i.test(node("Code_EvaluatePollResult").parameters.jsCode));
}

console.log("C. Cableado y avisos");
{
  const c = ctl.connections, names = ctl.nodes.map((n) => n.name);
  check("los 4 nodos del latido y del presupuesto ya no existen", ["MongoDB_PollHeartbeat", "MongoDB_CountModuleProcesses", "Code_SetExpectedCount", "If_IsModuleTarget"].every((n) => !names.includes(n)));
  check("bucle: Extract -> Wait -> HTTP_GetDispatchedExecution -> Mongo -> Evaluate -> If_ProcessStillRunning", c.Code_ExtractCorrelationId.main[0][0].node === "Wait_ProcessPolling" && c.Wait_ProcessPolling.main[0][0].node === "HTTP_GetDispatchedExecution" && c.HTTP_GetDispatchedExecution.main[0][0].node === "MongoDB_PollProcessStatus" && c.MongoDB_PollProcessStatus.main[0][0].node === "Code_EvaluatePollResult" && c.Code_EvaluatePollResult.main[0][0].node === "If_ProcessStillRunning");
  check("If_ProcessStillRunning: sigue -> Wait; termino -> Code_EvaluateDateResult", c.If_ProcessStillRunning.main[0][0].node === "Wait_ProcessPolling" && c.If_ProcessStillRunning.main[1][0].node === "Code_EvaluateDateResult");
  const h = node("HTTP_GetDispatchedExecution");
  check("HTTP: GET sin datos, credencial n8nApi, reintenta (lectura) y continua ante error (para ver el 404)", h.parameters.method === "GET" && !/includeData/.test(h.parameters.url) && !!h.credentials.n8nApi && h.retryOnFail === true && h.onError === "continueRegularOutput");
  check("la ejecucion se lee ANTES que las metricas", c.Wait_ProcessPolling.main[0][0].node === "HTTP_GetDispatchedExecution" && c.HTTP_GetDispatchedExecution.main[0][0].node === "MongoDB_PollProcessStatus");
  check("el sub-loop solo referencia nodos de su propio bucle", [h.parameters.url, node("MongoDB_PollProcessStatus").parameters.query].every((s) => !/\$\('(?!Wait_ProcessPolling)/.test(s)) && /\$\('(Wait_ProcessPolling|HTTP_GetDispatchedExecution|MongoDB_PollProcessStatus)'\)/.test(node("Code_EvaluatePollResult").parameters.jsCode) && !/\$\('(?!Wait_ProcessPolling|HTTP_GetDispatchedExecution|MongoDB_PollProcessStatus)/.test(node("Code_EvaluatePollResult").parameters.jsCode));
  check("MongoDB_PollProcessStatus lee la query del item del Wait y declara alwaysOutputData", /Wait_ProcessPolling/.test(node("MongoDB_PollProcessStatus").parameters.query) && node("MongoDB_PollProcessStatus").alwaysOutputData === true);
  const ff = new Function("$input", node("Code_BuildFailFastPayload").parameters.jsCode)({ first: () => ({ json: { dateResult: "FAILED", targetType: "MODULE", moduleName: "M", correlationValue: "mx", dateErrorMessage: "x", dateIndex: 0, totalDates: 2, executionStatus: "crashed", elapsedSeconds: 5, pollingAttempts: 2 } }) })[0].json;
  check("aviso fail-fast: sin latido ni snapshot, con el estado de la ejecucion", ff.executionStatus === "crashed" && !("progressSnapshot" in ff) && !("stalledSeconds" in ff) && /\[FAILED\]/.test(ff.errorMessage) && ff.moduleExecutionId === "mx");
  check("Code_EvaluateDateResult conserva FAILED y TIMEOUT", /TIMEOUT/.test(node("Code_EvaluateDateResult").parameters.jsCode) && !/STALLED/.test(node("Code_EvaluateDateResult").parameters.jsCode));
  check("ids y nombres unicos; conexiones validas", new Set(ctl.nodes.map((n) => n.id)).size === ctl.nodes.length && new Set(names).size === names.length && Object.entries(c).every(([k, v]) => names.includes(k) && v.main.every((o) => o.every((t) => names.includes(t.node)))));
}
console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
