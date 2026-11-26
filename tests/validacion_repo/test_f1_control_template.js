#!/usr/bin/env node
/**
 * Prueba local de F1 (plan ROBUSTEZ-PENDIENTES): plantilla workflows/templates/template_datafast_control.json.
 * Ejecuta el jsCode REAL de Code_BuildDispatch, Code_ResolveRoute, Code_RecordResult y Code_BuildAlertPayload,
 * y revisa el cableado, las notas de uso y los carriles de ejemplo. No toca n8n ni MongoDB.
 * Uso: node tests/validacion_repo/test_f1_control_template.js
 */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..", "..");
const wf = JSON.parse(fs.readFileSync(path.join(root, "workflows/templates/template_datafast_control.json"), "utf8"));
const eh = JSON.parse(fs.readFileSync(path.join(root, "workflows/core/dataFAST_ErrorHandler.json"), "utf8"));
const node = (w, n) => w.nodes.find((x) => x.name === n);
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };

const run = (name, input, refs = {}, now = null) => {
  const RealDate = Date;
  if (now) { global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return new RealDate(now).getTime(); } }; }
  try {
    return new Function("$input", "$", "$execution", node(wf, name).parameters.jsCode)(
      { first: () => ({ json: input }) }, (n) => ({ first: () => (refs[n] === undefined ? undefined : { json: refs[n] }) }), { id: "999" })[0].json;
  } finally { global.Date = RealDate; }
};
const cfg = { baseUrl: "https://x.test/webhook/", timezone: "America/Bogota", defaultOverlap: "SKIP", maxRunningHours: 12 };
const def = (o) => ({ lane: "L1", channel: "CRON", targetType: "MODULE", moduleName: "MKT", dateMode: "TODAY", ...cfg, ...o });
// 2026-11-21 03:00 UTC = 2026-11-20 22:00 en Bogota (UTC-5)
const NOW = "2026-11-21T03:00:00.000Z";
const build = (o, now = NOW) => run("Code_BuildDispatch", def(o), {}, now);

console.log("A. Code_BuildDispatch: fechas y zona horaria");
check("TODAY usa la zona del Config (Bogota: 20 de nov, no 21)", build({}).date === "2026-11-20");
check("TODAY en UTC da el 21", build({ timezone: "UTC" }).date === "2026-11-21");
check("YESTERDAY", build({ dateMode: "YESTERDAY" }).date === "2026-11-19");
check("FIXED", build({ dateMode: "FIXED", fixedDate: "2026-02-28" }).date === "2026-02-28");
check("RANGE -7..-1", (() => { const r = build({ dateMode: "RANGE", startOffsetDays: -7, endOffsetDays: -1 }); return r.startDate === "2026-11-13" && r.endDate === "2026-11-19" && r.date === null; })());
check("RANGE cruza fin de ano", (() => { const r = build({ dateMode: "RANGE", startOffsetDays: -3, endOffsetDays: 0 }, "2027-01-02T12:00:00.000Z"); return r.startDate === "2026-12-30" && r.endDate === "2027-01-02"; })());
check("triggeredBy lleva el carril", build({ lane: "MKT_6h" }).triggeredBy === "control:MKT_6h");
check("fecha del webhook sustituye al modo", build({ channel: "WEBHOOK", requestDate: "2026-03-01" }).date === "2026-03-01");

console.log("B. Code_BuildDispatch: validacion");
for (const [label, o] of [
  ["targetType invalido", { targetType: "X" }], ["moduleName hostil", { moduleName: 'a" }, {"$ne":"' }], ["moduleName ausente", { moduleName: undefined }],
  ["processName hostil", { targetType: "PROCESS", processName: "a b" }], ["dateMode invalido", { dateMode: "HOY" }],
  ["FIXED sin fixedDate", { dateMode: "FIXED" }], ["FIXED con fecha irreal", { dateMode: "FIXED", fixedDate: "2026-02-30" }],
  ["RANGE sin offsets", { dateMode: "RANGE" }], ["RANGE invertido", { dateMode: "RANGE", startOffsetDays: 0, endOffsetDays: -1 }],
  ["RANGE con date de webhook", { dateMode: "RANGE", startOffsetDays: -1, endOffsetDays: 0, requestDate: "2026-03-01" }],
  ["date de webhook invalida", { requestDate: "01/03/2026" }], ["overlap invalido", { overlap: "NUNCA" }],
  ["customParameters no objeto", { customParameters: [1] }], ["lane hostil", { lane: "a b" }],
  ["baseUrl vacia", { baseUrl: "" }], ["timezone invalida", { timezone: "Marte/Olimpo" }],
]) { const r = build(o); check(`${label} -> invalid`, r.invalid === true && r.errors.length >= 1 && /__invalid__/.test(r.blueprintQuery), JSON.stringify(r.errors)); }
check("definicion valida: sin errores y consultas por modulo", (() => { const r = build({}); return !r.invalid && r.blueprintQuery === '{"moduleName":"MKT"}' && r.overlapQuery === '{"moduleName":"MKT","currentStatus":"RUNNING"}'; })());
check("consultas por proceso", (() => { const r = build({ targetType: "PROCESS", processName: "p1", moduleName: undefined }); return r.blueprintQuery === '{"processName":"p1"}' && r.overlapQuery === '{"processName":"p1","currentStatus":"RUNNING"}'; })());
check("overlap toma el defecto de Config", build({ overlap: undefined, defaultOverlap: "ALLOW" }).overlap === "ALLOW");

console.log("C. Code_ResolveRoute: destino, solapamiento y errores");
const resolve = (b, bp, runDoc, now = NOW) => run("Code_ResolveRoute", runDoc || {}, { Code_BuildDispatch: b, MongoDB_ReadBlueprint: bp || {} }, now);
const mod = build({}), prc = build({ targetType: "PROCESS", processName: "p1", moduleName: undefined });
{
  const r = resolve(mod, { moduleName: "MKT" });
  check("MODULE -> module-orchestrator con operationDate", r.action === "DISPATCH" && r.dispatchUrl === "https://x.test/webhook/module-orchestrator" && r.dispatchBody.operationDate === "2026-11-20" && r.dispatchBody.triggeredBy === "control:L1");
  const p = resolve(prc, { processName: "p1", webhookUrl: "https://x.test/webhook/sidis-batch" });
  check("PROCESS usa el webhookUrl del blueprint", p.dispatchUrl === "https://x.test/webhook/sidis-batch" && p.dispatchBody.processName === "p1" && p.dispatchBody.operationSpecificDate === "2026-11-20");
  const p2 = resolve(prc, { processName: "p1" });
  check("PROCESS sin webhookUrl -> datafast-entry", p2.dispatchUrl === "https://x.test/webhook/datafast-entry");
  const rg = resolve(build({ dateMode: "RANGE", startOffsetDays: -2, endOffsetDays: -1 }), { moduleName: "MKT" });
  check("RANGE -> sequential-dates-controller", rg.dispatchUrl === "https://x.test/webhook/sequential-dates-controller" && rg.dispatchBody.startDate === "2026-11-18" && rg.dispatchBody.endDate === "2026-11-19" && rg.dispatchBody.targetType === "MODULE" && rg.dispatchBody.moduleName === "MKT");
  const rp = resolve(build({ dateMode: "RANGE", targetType: "PROCESS", processName: "p1", moduleName: undefined, startOffsetDays: -1, endOffsetDays: -1 }), { processName: "p1" });
  check("RANGE de proceso lleva processName", rp.dispatchBody.processName === "p1" && rp.dispatchBody.moduleName === undefined);
  check("destino inexistente -> NOT_FOUND 404", (() => { const x = resolve(mod, {}); return x.action === "REJECT" && x.status === "NOT_FOUND" && x.httpStatus === 404 && /MKT/.test(x.error); })());
  check("definicion invalida -> INVALID 400", (() => { const x = resolve(build({ dateMode: "HOY" }), {}); return x.status === "INVALID" && x.httpStatus === 400; })());
  const running = { currentProcessCustomId: "abc", currentStartTimestamp: "2026-11-21T01:00:00.000Z" };
  check("SKIP con corrida RUNNING reciente -> SKIPPED_OVERLAP", (() => { const x = resolve(mod, { moduleName: "MKT" }, running); return x.action === "SKIP" && x.status === "SKIPPED_OVERLAP" && x.runningProcessCustomId === "abc"; })());
  check("ALLOW lanza aunque haya RUNNING", resolve(build({ overlap: "ALLOW" }), { moduleName: "MKT" }, running).action === "DISPATCH");
  check("RUNNING colgada (>12 h) no bloquea y se marca", (() => { const x = resolve(mod, { moduleName: "MKT" }, { ...running, currentStartTimestamp: "2026-11-20T01:00:00.000Z" }); return x.action === "DISPATCH" && x.staleRunning === true; })());
  check("sin RUNNING lanza", resolve(mod, { moduleName: "MKT" }, {}).staleRunning === false);
}

console.log("D. Code_RecordResult y Code_BuildAlertPayload");
const record = (r, out) => run("Code_RecordResult", out || r, { Code_ResolveRoute: r });
{
  const ok = resolve(mod, { moduleName: "MKT" });
  const d = record(ok, { status: "accepted", moduleExecutionId: "m1" });
  check("despacho correcto -> DISPATCHED, ok, sin aviso, con respuesta", d.status === "DISPATCHED" && d.ok && !d.needsAlert && d.httpStatus === 200 && d.httpResponse.moduleExecutionId === "m1" && d.controlExecutionId === "999");
  const f = record(ok, { error: "The connection to the server was closed unexpectedly" });
  check("error HTTP -> DISPATCH_FAILED 502 con aviso", f.status === "DISPATCH_FAILED" && f.httpStatus === 502 && f.needsAlert && /closed unexpectedly/.test(f.error));
  check("error HTTP como objeto", record(ok, { error: { message: "boom" } }).error.includes("boom"));
  const sk = resolve(mod, { moduleName: "MKT" }, { currentProcessCustomId: "a", currentStartTimestamp: "2026-11-21T01:00:00.000Z" });
  const s = record(sk, sk);
  check("saltado: ok y sin aviso", s.status === "SKIPPED_OVERLAP" && s.ok && !s.needsAlert);
  const nf = record(resolve(mod, {}), resolve(mod, {}));
  check("NOT_FOUND avisa", nf.status === "NOT_FOUND" && nf.needsAlert);
  const invCron = resolve(build({ dateMode: "HOY" }), {}), invWeb = resolve(build({ dateMode: "HOY", channel: "WEBHOOK" }), {});
  check("INVALID de un cron avisa; de un webhook solo responde 400", record(invCron, invCron).needsAlert && !record(invWeb, invWeb).needsAlert && record(invWeb, invWeb).httpStatus === 400);
  const a = run("Code_BuildAlertPayload", f);
  check("aviso: source control, mensaje con carril y causa, lleva el id de la ejecucion", a.source === "control" && /carril 'L1'/.test(a.errorMessage) && /closed unexpectedly/.test(a.errorMessage) && a.n8nSequenceExecutionId === "999" && a.moduleName === "MKT" && a.totalDates === 1);
  const norm = new Function("$input", "$execution", node(eh, "Code_NormalizeExternalFailFast").parameters.jsCode)({ first: () => ({ json: a }) }, { id: "1", resumeUrl: "https://app.sidis.ai/sidis/workflow/webhook-waiting/1" })[0].json;
  check("ErrorHandler: rol CONTROL, solo notifica y conserva el mensaje", norm.role === "CONTROL" && norm.errorMessage === a.errorMessage && norm.processCustomId === null && /control/.test(norm.failedWorkflowName));
}

console.log("E. Cableado y documentacion de la plantilla");
{
  const c = wf.connections, names = wf.nodes.map((n) => n.name);
  const defs = names.filter((n) => n.startsWith("Def_"));
  check("hay carriles de ejemplo: 3 cron, 1 webhook y 1 manual", defs.length === 5 && names.filter((n) => n.startsWith("Cron_")).length === 3 && names.some((n) => n.startsWith("Webhook_")) && names.includes("Manual_prueba"));
  check("cada Def_ desemboca en Config", defs.every((d) => c[d].main[0][0].node === "Config"));
  check("cada Def_ tiene un disparador conectado", defs.every((d) => Object.entries(c).some(([k, v]) => /^(Cron_|Webhook_|Manual_)/.test(k) && v.main[0].some((t) => t.node === d))));
  check("el lane de cada Def_ coincide con su nombre", defs.every((d) => JSON.parse(node(wf, d).parameters.jsonOutput.replace(/^=/, "").replace(/\{\{[^}]*\}\}/g, "null")).lane === d.slice(4)));
  check("Def_ de webhook declara channel WEBHOOK y requestDate", /"channel": "WEBHOOK"/.test(node(wf, "Def_ejemplo_modulo_webhook").parameters.jsonOutput) && /requestDate/.test(node(wf, "Def_ejemplo_modulo_webhook").parameters.jsonOutput));
  check("cadena: Config -> BuildDispatch -> ReadBlueprint -> CheckRunning -> ResolveRoute -> If_ShouldDispatch", ["Config", "Code_BuildDispatch", "MongoDB_ReadBlueprint", "MongoDB_CheckRunning", "Code_ResolveRoute"].every((n, i, a) => i === a.length - 1 || c[n].main[0][0].node === a[i + 1]) && c.Code_ResolveRoute.main[0][0].node === "If_ShouldDispatch");
  check("If_ShouldDispatch: true -> HTTP_Dispatch, false -> RecordResult", c.If_ShouldDispatch.main[0][0].node === "HTTP_Dispatch" && c.If_ShouldDispatch.main[1][0].node === "Code_RecordResult" && c.HTTP_Dispatch.main[0][0].node === "Code_RecordResult");
  check("aviso: If_NeedsAlert true -> payload -> ErrorHandler -> If_IsWebhookLane; false -> If_IsWebhookLane", c.If_NeedsAlert.main[0][0].node === "Code_BuildAlertPayload" && c.ExecuteWorkflow_TriggerAlert.main[0][0].node === "If_IsWebhookLane" && c.If_NeedsAlert.main[1][0].node === "If_IsWebhookLane");
  check("Respond_Result solo por If_IsWebhookLane (true)", c.If_IsWebhookLane.main[0][0].node === "Respond_Result" && !(c.If_IsWebhookLane.main[1] || []).length);
  const http = node(wf, "HTTP_Dispatch");
  check("HTTP_Dispatch sin reintento y con continueRegularOutput (R-NET1)", !http.retryOnFail && http.onError === "continueRegularOutput");
  check("ExecuteWorkflow_TriggerAlert: autoMap con value {} y onError continuo", node(wf, "ExecuteWorkflow_TriggerAlert").parameters.workflowInputs.value && typeof node(wf, "ExecuteWorkflow_TriggerAlert").parameters.workflowInputs.value === "object" && node(wf, "ExecuteWorkflow_TriggerAlert").onError === "continueRegularOutput");
  check("Mongo con alwaysOutputData y credencial", ["MongoDB_ReadBlueprint", "MongoDB_CheckRunning"].every((n) => node(wf, n).alwaysOutputData === true && node(wf, n).credentials.mongoDb));
  const urls = wf.nodes.filter((n) => /https?:\/\//.test(JSON.stringify(n.parameters.jsCode || n.parameters.url || "")) && n.type !== "n8n-nodes-base.stickyNote");
  check("ningun nodo de codigo ni HTTP lleva URL fija (solo Config)", urls.length === 0, urls.map((n) => n.name).join());
  check("Config: baseUrl, timezone, defaultOverlap, maxRunningHours", ["baseUrl", "timezone", "defaultOverlap", "maxRunningHours"].every((k) => node(wf, "Config").parameters.assignments.assignments.some((a) => a.name === k)));
  check("zona del workflow = Config.timezone", wf.settings.timezone === node(wf, "Config").parameters.assignments.assignments.find((a) => a.name === "timezone").value);
  const notes = wf.nodes.filter((n) => n.type === "n8n-nodes-base.stickyNote").map((n) => n.parameters.content).join("\n");
  check("notas de uso: pasos para anadir, esquema, resultados y webhook", /Anadir una ejecucion/.test(notes) && /Esquema de la definicion/.test(notes) && /DISPATCH_FAILED/.test(notes) && /control-<carril>/.test(notes));
  check("errorWorkflow del ErrorHandler configurado", wf.settings.errorWorkflow === "AbgAI4dfkto9XyCU");
  const ids = wf.nodes.map((n) => n.id);
  check("ids de nodo unicos y nombres unicos", new Set(ids).size === ids.length && new Set(names).size === names.length);
  check("todas las conexiones apuntan a nodos existentes", Object.entries(c).every(([k, v]) => names.includes(k) && v.main.every((o) => o.every((t) => names.includes(t.node)))));
}
console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
