#!/usr/bin/env node
/**
 * Prueba unitaria local de N2, A2, A3, A4, A6, A7 y A8 (plan ROBUSTEZ-PENDIENTES, A1 a A4, A6 a A8 y B1 pasos 1 a 4).
 *
 * 1. Carga el jsCode REAL de Code_RouteEntryMode (dataFAST) y comprueba que
 *    los valores peligrosos del webhook se rechazan y los normales pasan.
 * 2. Comprueba que las consultas simples de Mongo (dataFAST y orquestador de
 *    modulos) escapan el valor con JSON.stringify: tras sustituir un valor hostil
 *    el JSON sigue siendo valido y el valor queda como un unico string.
 *
 * No toca n8n ni MongoDB. Uso: node tests/offline/test_a1_a4_robustez.js
 */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..", "..");
const load = (n) => JSON.parse(fs.readFileSync(path.join(root, "workflows", (n.includes("/") ? n : "core/" + n) + ".json"), "utf8"));
const dfast = load("dataFAST");
const orch = load("dataFAST_ModuleOrchestrator");
const node = (wf, n) => wf.nodes.find((x) => x.name === n);

let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };

const ROUTE = node(dfast, "Code_RouteEntryMode").parameters.jsCode;
const route = (body) => new Function("$input", ROUTE)({ first: () => ({ json: { body } }) });
const rejects = (body) => { try { route(body); return false; } catch (e) { return String(e.message); } };

console.log("A. Code_RouteEntryMode acepta entradas normales");
for (const body of [
  { processName: "01_enrichment_profile360" },
  { processName: "Demo_ETL", operationDate: "2026-11-17", moduleName: "MKT_metrics", moduleStage: 2, moduleExecutionId: "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", n8nModuleExecutionId: 60297 },
  { mode: "RETRY_FULL", processCustomId: "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed" },
  { processName: "STANDALONE", moduleName: "STANDALONE", sequenceExecutionId: null, n8nSequenceExecutionId: null },
  {},
]) check(JSON.stringify(body).slice(0, 70), rejects(body) === false, String(rejects(body)));

console.log("B. Code_RouteEntryMode rechaza valores hostiles");
const evil = ['x" }, { "$ne": "', '{"$ne":null}', "a b", "a$b", 'a"b', "a\\b", "x".repeat(101), "a\nb"];
for (const f of ["processName", "processCustomId", "moduleName", "moduleExecutionId", "n8nModuleExecutionId", "sequenceExecutionId", "n8nSequenceExecutionId"]) {
  for (const v of evil) {
    const body = { [f]: v };
    if (f !== "processCustomId") body.mode = "NEW";
    check(`${f} = ${JSON.stringify(v).slice(0, 34)}`, !!rejects(body));
  }
}
check("objeto en processName", !!rejects({ processName: { $ne: null } }));
check("array en processCustomId", !!rejects({ processCustomId: ["a"] }));
check("moduleStage no numerico", !!rejects({ moduleStage: "1; drop" }));
check("operationDate no fecha", !!rejects({ operationDate: 'x"}' }));
check("el motivo menciona el campo", /processName/.test(rejects({ processName: "a b" }) || ""));
check("el motivo no se confunde con 404/409", !/No existen operaciones|No existe blueprint|agotados|no se relanza/.test(rejects({ processName: "a b" }) || ""));

console.log("C. Consultas simples escapan el valor (JSON valido y un solo string)");
const simple = [
  [dfast, "MongoDB_ReadDatafastprocess", "processName"],
  [dfast, "MongoDB_FetchOpLogs", "processCustomId"],
  [dfast, "MongoDB_FetchForRetry", "processCustomId"],
  [orch, "MongoDB_ReadModuleProcesses", "moduleName"],
  [orch, "MongoDB_VerifyStageStatus", "moduleExecutionId"],
];
const hostile = 'x" }, { "$ne": "';
for (const [wf, name, field] of simple) {
  let q = node(wf, name).parameters.query.replace(/^=/, "");
  check(`${name}: usa JSON.stringify`, /\{\{\s*JSON\.stringify\(/.test(q));
  const filled = q.replace(/\{\{\s*JSON\.stringify\((.*?)\)\s*\}\}/s, () => JSON.stringify(hostile));
  let parsed; try { parsed = JSON.parse(filled); } catch (e) { parsed = null; }
  check(`${name}: JSON valido con valor hostil`, parsed !== null, filled);
  check(`${name}: ${field} queda como un unico string`, parsed && Object.keys(parsed).length === 1 && parsed[field] === hostile);
}

console.log("D. A2 (R-API1): MongoDB_FetchForRetry y MongoDB_ApplyReset tienen salida de error hacia Respond_Error (500)");
{
  // Una respuesta por origen (lienzo sin abanicos): Respond_Error_<origen>, todas con los mismos parametros
  const copies = (base) => dfast.nodes.filter((n) => n.name.startsWith(base + "_"));
  const errs = copies("Respond_Error");
  check("Respond_Error_*: tres copias, todas con responseCode 500", errs.length === 3 && errs.every((n) => n.parameters.options.responseCode === 500));
  for (const base of ["Respond_Error", "Respond_Rejected"]) {
    const cs = copies(base);
    check(`${base}_*: las copias tienen parametros identicos`, cs.length > 1 && cs.every((n) => JSON.stringify(n.parameters) === JSON.stringify(cs[0].parameters) && n.type === cs[0].type && n.typeVersion === cs[0].typeVersion));
    check(`${base}_*: cada copia recibe una sola salida`, cs.every((n) => Object.values(dfast.connections).flatMap((v) => v.main.flat()).filter((c) => c && c.node === n.name).length === 1));
  }
  for (const n of ["MongoDB_FetchForRetry", "MongoDB_ApplyReset"]) {
    check(`${n}: onError = continueErrorOutput`, node(dfast, n).onError === "continueErrorOutput");
    const out = dfast.connections[n].main[1] || [];
    check(`${n}: salida de error -> su Respond_Error`, out.length === 1 && out[0].node === "Respond_Error_" + n.replace(/^MongoDB_/, ""));
  }
}

console.log("E. A4 (R-C2d / N5): los pipelines de metricas conservan totalRetriesCount y retryHistory");
for (const n of ["MongoDB_InitMetrics", "MongoDB_UpdateMetricsSuccess", "MongoDB_UpdateMetricsFailed_Logical"]) {
  const q = node(dfast, n).parameters.query;
  check(`${n}: totalRetriesCount`, /"totalRetriesCount": \{ "\$ifNull"/.test(q));
  check(`${n}: retryHistory`, /"retryHistory": \{ "\$ifNull"/.test(q));
}

console.log("F. A3 (R-SPL1): Code_FormatForQueued del splitter valida la entrada");
{
  const spl = load("dataFAST_splitter");
  const code = node(spl, "Code_FormatForQueued").parameters.jsCode;
  const run = (body) => { try { return new Function("$input", "$execution", code)({ first: () => ({ json: { body } }) }, { id: "1" }); } catch (e) { return e; } };
  check("payload {} se rechaza", run({}) instanceof Error);
  check("sin body se rechaza", run(undefined) instanceof Error);
  check("lote vacio se rechaza", run({ operationsToExecute: [] }) instanceof Error);
  check("operationsToExecute no array se rechaza", run({ operationsToExecute: "x" }) instanceof Error);
  check("operacion sin _id se rechaza", run({ operationsToExecute: [{ a: 1 }] }) instanceof Error);
  check("null en la lista se rechaza", run({ operationsToExecute: [null] }) instanceof Error);
  const ok = run({ operationsToExecute: [{ _id: "a" }, { _id: "b" }] });
  check("lote valido: un item por operacion en QUEUED", Array.isArray(ok) && ok.length === 2 && ok[0].json.status === "QUEUED" && ok[1].json._id === "b");
  check("Code_FormatForQueued: continueErrorOutput", node(spl, "Code_FormatForQueued").onError === "continueErrorOutput");
  const out = spl.connections.Code_FormatForQueued.main[1] || [];
  check("salida de error -> Respond_Rejected (400)", out.length === 1 && out[0].node === "Respond_Rejected" && node(spl, "Respond_Rejected").parameters.options.responseCode === 400);
}

console.log("G. A7 (R-TRZ1): trazabilidad en los logs");
{
  const FakeDate = class extends Date { constructor(...a) { if (a.length) super(...a); else super("2026-11-20T15:30:00.000Z"); } };
  const run = (wf, name, input, extra = {}) => {
    const src = node(wf, name).parameters.jsCode;
    const $ = (n) => ({ first: () => ({ json: (extra.refs || {})[n] || {} }), all: () => [{ json: (extra.refs || {})[n] || {} }] });
    return new Function("$input", "$", "$execution", "$workflow", "Date", src)(
      { first: () => ({ json: input[0] || {} }), all: () => input.map((j) => ({ json: j })) }, $, { id: "99" }, { name: "wf_test" }, FakeDate);
  };
  const TRZ = ["updatedAt", "updatedAtDate", "updatedBy"];
  // dataFAST: insert de logs PENDING
  const items = run(dfast, "Code_PreExpandLogs", [{ processName: "p", operations: [{ operationName: "a" }, { operationName: "b", parallelBatchCount: 2 }] }], { refs: { Code_InitParams: { operationDate: "2026-11-20", triggeredBy: "t" } } });
  check("PreExpandLogs: 3 logs con createdAtDate, updatedAtDate y updatedBy", items.length === 3 && items.every((i) => i.json.createdAtDate === "2026-11-20" && i.json.updatedAtDate === "2026-11-20" && i.json.updatedBy === "dataFAST"));
  check("PreExpandLogs: createdAt y updatedAt iguales", items.every((i) => i.json.createdAt === i.json.updatedAt));
  check("InsertPending: dateFields incluye las dos fechas", /createdAtDate/.test(node(dfast, "MongoDB_InsertPending").parameters.options.dateFields) && /updatedAtDate/.test(node(dfast, "MongoDB_InsertPending").parameters.options.dateFields));
  // dataFAST: reset de reintento, mismos campos en todos los items y presentes en fields
  const logs = [
    { _id: "1", processCustomId: "c", operationName: "a", status: "FAILED", retryCount: 0, retryAttempts: 3 },
    { _id: "2", processCustomId: "c", operationName: "b", status: "COMPLETED", retryCount: 0, retryAttempts: 3 },
  ];
  // Desde A8 los logs vienen de MongoDB_FetchForRetry y la entrada directa es la metrica.
  const rs = new Function("$input", "$", "$execution", "Date", node(dfast, "Code_ValidateAndPrepareReset").parameters.jsCode)(
    { first: () => ({ json: {} }) },
    (n) => n === "Code_ParseRetryRequest" ? { first: () => ({ json: { mode: "RETRY_FULL", selectedOperations: [], processCustomId: "c" } }) } : { all: () => logs.map((j) => ({ json: j })) },
    { id: "99" }, FakeDate);
  const keysets = new Set(rs.map((i) => Object.keys(i.json).sort().join(",")));
  check("ValidateAndPrepareReset: todos los items con las mismas claves", keysets.size === 1);
  const fieldsApply = node(dfast, "MongoDB_ApplyReset").parameters.fields.split(",");
  check("ValidateAndPrepareReset: items incluyen updatedAtDate y updatedBy", rs.every((i) => i.json.updatedAtDate === "2026-11-20" && i.json.updatedBy === "dataFAST"));
  check("ApplyReset.fields cubre todas las claves de los items (menos _id)", Object.keys(rs[0].json).filter((k) => k !== "_id").every((k) => fieldsApply.includes(k)));
  // Splitter
  const spl2 = load("dataFAST_splitter");
  const q = run(spl2, "Code_FormatForQueued", [{ body: { operationsToExecute: [{ _id: "x" }] } }]);
  check("Splitter: Code_FormatForQueued trae updatedAtDate y updatedBy", q[0].json.updatedAtDate === "2026-11-20" && q[0].json.updatedBy === "dataFAST_splitter");
  { // MongoDB_UpdateToQueued es un aggregate desde B1 paso 4: la trazabilidad va dentro del pipeline
    const qs = node(spl2, "MongoDB_UpdateToQueued").parameters.query;
    check("MongoDB_UpdateToQueued: el pipeline escribe updatedAt, updatedAtDate y updatedBy", TRZ.every((k) => qs.includes(k)));
    const pm = node(spl2, "MongoDB_UpdateChildId").parameters;
    check("MongoDB_UpdateChildId: fields y dateFields incluyen la trazabilidad", TRZ.every((k) => pm.fields.includes(k)) && pm.options.dateFields.includes("updatedAtDate"));
  }
  // ErrorHandler
  const eh = load("dataFAST_ErrorHandler");
  const fu = node(eh, "MongoDB_Unified_Update").parameters;
  check("ErrorHandler Unified_Update: fields y dateFields con la trazabilidad", fu.fields.includes("updatedAtDate") && fu.fields.includes("updatedBy") && fu.options.dateFields.includes("updatedAtDate"));
  // Desde el ErrorHandler simplificado (C1) la trazabilidad la arma Code_BuildSeal (cubierto por test_c1_errorhandler_api.js).
  // Auditoria general: todo nodo Mongo que escribe en Datafastoperationlogs menciona la trazabilidad
  const files = fs.readdirSync(path.join(root, "workflows", "core")).filter((f) => f.endsWith(".json")).map((f) => "core/" + f.replace(".json", ""))
    .concat(fs.readdirSync(path.join(root, "workflows", "templates")).filter((f) => f.endsWith(".json")).map((f) => "templates/" + f.replace(".json", "")));
  const sinTrz = [];
  for (const f of files) {
    const wf = load(f);
    for (const n of wf.nodes) {
      if (!/mongo/i.test(n.type)) continue;
      const s = JSON.stringify(n.parameters);
      if (!/Datafastoperationlogs/.test(s) || !/"operation":"(insert|update)"|\$merge/i.test(s)) continue;
      const need = n.parameters.operation === "insert" ? ["updatedAtDate", "updatedBy", "createdAtDate"] : ["updatedAtDate", "updatedBy"];
      // Los inserts reciben los campos del Code previo: se aceptan si el nodo declara las fechas en dateFields
      const ok = n.parameters.operation === "insert" ? /createdAtDate/.test(s) && /updatedAtDate/.test(s) : need.every((k) => s.includes(k));
      if (!ok && !/Metrics/.test(n.name)) sinTrz.push(f + ":" + n.name);
    }
  }
  check("Ningun nodo que escribe logs queda sin trazabilidad", sinTrz.length === 0, sinTrz.join(", "));
}

console.log("H. A6 (R-BATCH1): plantilla batch");
{
  const b = load("templates/template_datafast_batch");
  check("errorWorkflow declarado", b.settings.errorWorkflow === load("dataFAST").settings.errorWorkflow, String(b.settings.errorWorkflow));
  const c = b.connections;
  check("batchesLaunched se incrementa antes del despacho", c.If_HasClaimedDocs.main[0][0].node === "MongoDB_IncrBatchesLaunched" && c.MongoDB_IncrBatchesLaunched.main[0][0].node === "HTTP_DispatchBatchWorkerAsync" && c.HTTP_DispatchBatchWorkerAsync.main[0][0].node === "MongoDB_CheckRemainingPending");
  const jb = node(b, "HTTP_DispatchBatchWorkerAsync").parameters.jsonBody;
  check("el despacho no usa \$json (el item previo es vacio)", !/\$json\./.test(jb), "");
  check("el despacho lee de Code_EvalClaimedCount", /Code_EvalClaimedCount/.test(jb));
  // Guardia contra el reemplazo \$\$ -> \$ (R-C2): ninguna consulta usa \$NOW con un solo \$
  const malos = [];
  const all = fs.readdirSync(path.join(root, "workflows", "core")).filter((f) => f.endsWith(".json")).map((f) => "core/" + f.replace(".json", ""))
    .concat(fs.readdirSync(path.join(root, "workflows", "templates")).filter((f) => f.endsWith(".json")).map((f) => "templates/" + f.replace(".json", "")));
  for (const f of all) for (const n of load(f).nodes) if (/[^$]\$NOW/.test(JSON.stringify(n.parameters))) malos.push(f + ":" + n.name);
  check("ninguna consulta usa \$NOW (debe ser \$\$NOW)", malos.length === 0, malos.join(", "));
}

console.log("I. A10 (N6): los nodos Limit declaran maxItems");
{
  for (const [wf, n] of [[dfast, "Limit_Bypass"], [dfast, "Limit_Bypass1"], [load("dataFAST_splitter"), "Limit_SingleResponse"]]) {
    check(n + ": maxItems = 1 explicito", node(wf, n).parameters.maxItems === 1);
  }
}

console.log("J. A8 (N10): RETRY_FULL rechazado con 409 si el proceso sigue en RUNNING");
{
  const src = node(dfast, "Code_ValidateAndPrepareReset").parameters.jsCode;
  const PC = "11111111-2222-4333-8444-555555555555";
  const mk = (mode, metric, logs, ops = []) => {
    const $ = (n) => n === "Code_ParseRetryRequest" ? { first: () => ({ json: { mode, selectedOperations: ops, processCustomId: PC } }) } : { all: () => logs.map((j) => ({ json: j })) };
    try { return new Function("$input", "$", "$execution", "Date", src)({ first: () => ({ json: metric }) }, $, { id: "7" }, Date); } catch (e) { return e; }
  };
  const logs = [{ _id: "1", processCustomId: PC, operationName: "a", status: "FAILED", retryCount: 0, retryAttempts: 3 }, { _id: "2", processCustomId: PC, operationName: "b", status: "RUNNING", retryCount: 0, retryAttempts: 3 }];
  const running = { currentStatus: "RUNNING", currentProcessCustomId: PC };
  const e1 = mk("RETRY_FULL", running, logs);
  check("RETRY_FULL con la metrica RUNNING de este proceso se rechaza", e1 instanceof Error && /no se relanza/i.test(e1.message), String(e1 && e1.message));
  check("el motivo da 409 en Respond_Rejected_* y no contiene \": \"", /agotados|no se relanza/i.test(e1.message) && !/: /.test(e1.message));
  check("RETRY_FULL con la metrica FAILED se acepta", Array.isArray(mk("RETRY_FULL", { currentStatus: "FAILED", currentProcessCustomId: PC }, logs)));
  check("RETRY_FULL con la metrica SUCCESS se acepta", Array.isArray(mk("RETRY_FULL", { currentStatus: "SUCCESS", currentProcessCustomId: PC }, logs)));
  check("RETRY_FULL sin metrica (item vacio) se acepta", Array.isArray(mk("RETRY_FULL", {}, logs)));
  check("RETRY_FULL con RUNNING de OTRA corrida se acepta", Array.isArray(mk("RETRY_FULL", { currentStatus: "RUNNING", currentProcessCustomId: "otro" }, logs)));
  check("RETRY_GROUP con la metrica RUNNING no se bloquea", Array.isArray(mk("RETRY_GROUP", running, logs, ["a"])));
  const e2 = mk("RETRY_FULL", running, []);
  check("sin logs sigue dando 404 («No existen operaciones»), antes que el 409", e2 instanceof Error && /No existen operaciones/.test(e2.message), String(e2 && e2.message));
  const c = dfast.connections;
  check("cableado: FetchForRetry -> FetchMetricForRetry -> ValidateAndPrepareReset", c.MongoDB_FetchForRetry.main[0][0].node === "MongoDB_FetchMetricForRetry" && c.MongoDB_FetchMetricForRetry.main[0][0].node === "Code_ValidateAndPrepareReset");
  check("FetchMetricForRetry: salida de error -> Respond_Error y alwaysOutputData", c.MongoDB_FetchMetricForRetry.main[1][0].node === "Respond_Error_FetchMetricForRetry" && node(dfast, "MongoDB_FetchMetricForRetry").alwaysOutputData === true);
}

console.log("K. B1 (R-NET1): reintentos segun la tabla de plans/reports/2026-11-21-r-net1-reintentos_report.md");
{
  const b = node(load("templates/template_datafast_batch"), "HTTP_DispatchBatchWorkerAsync");
  check("batch HTTP_DispatchBatchWorkerAsync: retryOnFail con 3 intentos y 5 s", b.retryOnFail === true && b.maxTries === 3 && b.waitBetweenTries === 5000);
  check("batch HTTP_DispatchBatchWorkerAsync: timeout de 30 s", b.parameters.options.timeout === 30000, String(b.parameters.options.timeout));
  const c = node(load("core/dataFAST_collection_management"), "HTTP_DispatchWorkerAsync");
  check("collection_management HTTP_DispatchWorkerAsync: retryOnFail con 3 intentos y 5 s", c.retryOnFail === true && c.maxTries === 3 && c.waitBetweenTries === 5000);
  check("collection_management HTTP_DispatchWorkerAsync: conserva continueRegularOutput y timeout de 60 s", c.onError === "continueRegularOutput" && c.parameters.options.timeout === 60000);
  const m = node(load("dataFAST_ModuleOrchestrator"), "HTTP_CallProcessExecutor");
  check("orquestador de modulos HTTP_CallProcessExecutor: continueRegularOutput y SIN reintento", m.onError === "continueRegularOutput" && !m.retryOnFail);
  // Las llamadas que duplican trabajo no deben reintentar
  const sinRetry = [["dataFAST", "HTTP_SendToSplitter"], ["dataFAST_splitter", "HTTP_CallExecutor"], ["dataFAST_sequential_dates_controller", "HTTP_DispatchTarget"]];
  for (const [f, n] of sinRetry) check(f + ":" + n + " no reintenta (duplicaria trabajo)", !node(load(f), n).retryOnFail);
}

console.log("L. B1 pasos 3 y 4 (R-NET1): splitter con reclamo guardado y fallo por operacion; dataFAST sin reintento");
{
  const spl = load("dataFAST_splitter");
  const ev = (src, vars) => { // evalua una expresion de n8n `={{ ... }}` con variables simuladas
    const body = src.replace(/^=\{\{/, "").replace(/\}\}$/, "");
    return new Function(...Object.keys(vars), "return (" + body + ");")(...Object.values(vars));
  };
  const op = { _id: "abc", processCustomId: "pc-1", operationName: "op1", parallelizationValue: null, processName: "p", status: "PENDING" };
  const item = { _id: "abc", operationConfig: op, status: "QUEUED", n8nParentExecutionId: "777" };
  const vars = { $json: item, $workflow: { name: "dataFAST_splitter" }, $execution: { id: "777" } };
  // --- reclamo guardado
  const claim = JSON.parse(ev(node(spl, "MongoDB_UpdateToQueued").parameters.query, vars));
  check("reclamo: $match por clave unica y status PENDING", claim[0].$match.processCustomId === "pc-1" && claim[0].$match.operationName === "op1" && claim[0].$match.parallelizationValue === null && claim[0].$match.status === "PENDING", JSON.stringify(claim[0]));
  check("reclamo: pasa a QUEUED con n8nParentExecutionId del splitter y $$NOW", claim[1].$set.status === "QUEUED" && claim[1].$set.n8nParentExecutionId === "777" && claim[1].$set.updatedAt === "$$NOW");
  check("reclamo: guarda operationConfig con $literal", JSON.stringify(claim[1].$set.operationConfig) === JSON.stringify({ $literal: op }));
  check("reclamo: $merge descarta lo que no encuentra (no inserta)", claim[2].$merge.whenNotMatched === "discard" && claim[2].$merge.on === "_id");
  check("reclamo: alwaysOutputData (siempre sale un item y el flujo responde)", node(spl, "MongoDB_UpdateToQueued").alwaysOutputData === true);
  const fc = node(spl, "MongoDB_FetchClaimed");
  check("FetchClaimed: executeOnce y alwaysOutputData", fc.executeOnce === true && fc.alwaysOutputData === true);
  const tpl = (src, v) => src.replace(/^=/, "").replace(/\{\{(.*?)\}\}/gs, (m, e) => String(new Function(...Object.keys(v), "return (" + e + ");")(...Object.values(v))));
  const fq = JSON.parse(tpl(fc.parameters.query, vars));
  check("FetchClaimed: busca por n8nParentExecutionId de este splitter y QUEUED", fq.n8nParentExecutionId === "777" && fq.status === "QUEUED", JSON.stringify(fq));
  const keep = node(spl, "Code_KeepClaimed").parameters.jsCode;
  const runKeep = (items) => new Function("$input", keep)({ all: () => items });
  check("KeepClaimed: descarta el item vacio (lote reenviado: no se despacha nada)", runKeep([{ json: {} }]).length === 0);
  check("KeepClaimed: conserva los reclamados", runKeep([{ json: { operationConfig: op } }, { json: {} }]).length === 1);
  const resp = ev(node(spl, "Respond_ReleaseOrchestrator").parameters.responseBody, { ...vars, $: (n) => ({ all: () => n === "Code_FormatForQueued" ? [1, 2, 3] : [{ json: { operationConfig: op } }, { json: {} }] }) });
  check("Respond: informa received y claimed", JSON.parse(resp).received === 3 && JSON.parse(resp).claimed === 1, resp);
  const c = spl.connections;
  check("cableado del reclamo: UpdateToQueued -> FetchClaimed -> (Limit_SingleResponse, Code_KeepClaimed) -> Merge", c.MongoDB_UpdateToQueued.main[0][0].node === "MongoDB_FetchClaimed" && c.MongoDB_FetchClaimed.main[0].map((x) => x.node).sort().join() === "Code_KeepClaimed,Limit_SingleResponse" && c.Code_KeepClaimed.main[0][0].node === "Merge_LoopEntry" && c.Code_KeepClaimed.main[0][0].index === 1);
  // --- fallo por operacion
  const hx = node(spl, "HTTP_CallExecutor");
  check("HTTP_CallExecutor: continueErrorOutput y SIN reintento", hx.onError === "continueErrorOutput" && !hx.retryOnFail);
  check("cableado del fallo: HTTP_CallExecutor[1] -> PrepareDispatchFailure -> MarkDispatchFailed -> Loop", c.HTTP_CallExecutor.main[1][0].node === "Code_PrepareDispatchFailure" && c.Code_PrepareDispatchFailure.main[0][0].node === "MongoDB_MarkDispatchFailed" && c.MongoDB_MarkDispatchFailed.main[0][0].node === "Loop_SplitInBatches");
  const pf = node(spl, "Code_PrepareDispatchFailure");
  check("PrepareDispatchFailure: modo runOnceForEachItem", pf.parameters.mode === "runOnceForEachItem");
  const runPF = (err) => new Function("$", "$json", pf.parameters.jsCode)((n) => ({ item: { json: { operationConfig: op } } }), { error: err }).json;
  const f1 = runPF({ message: "The requested webhook \"POST p\" is not registered." });
  check("PrepareDispatchFailure: clave de la operacion y mensaje", f1.processCustomId === "pc-1" && f1.operationName === "op1" && f1.parallelizationValue === null && /not registered/.test(f1.errorMessage), JSON.stringify(f1));
  check("PrepareDispatchFailure: acepta un error en texto", /boom/.test(runPF("boom").errorMessage));
  const mk = JSON.parse(ev(node(spl, "MongoDB_MarkDispatchFailed").parameters.query, { $json: { ...f1, errorMessage: "$raro \" con comillas" }, $workflow: { name: "wf" }, $execution: { id: "777" } }));
  check("MarkDispatchFailed: solo si sigue QUEUED", mk[0].$match.status === "QUEUED" && mk[0].$match.processCustomId === "pc-1");
  check("MarkDispatchFailed: FAILED con el texto como $literal (un texto con $ o comillas no rompe el pipeline)", mk[1].$set.status === "FAILED" && mk[1].$set.errorMessage.$literal === "$raro \" con comillas");
  check("MarkDispatchFailed: alwaysOutputData para que el bucle continue", node(spl, "MongoDB_MarkDispatchFailed").alwaysOutputData === true);
  // --- dataFAST: sin reintento + corte tras 3 fallos seguidos
  const hs = node(dfast, "HTTP_SendToSplitter");
  check("HTTP_SendToSplitter: continueRegularOutput y SIN reintento", hs.onError === "continueRegularOutput" && !hs.retryOnFail);
  check("cableado: HTTP_SendToSplitter -> Code_CheckDispatchFailures -> Wait_PollingDelay", dfast.connections.HTTP_SendToSplitter.main[0][0].node === "Code_CheckDispatchFailures" && dfast.connections.Code_CheckDispatchFailures.main[0][0].node === "Wait_PollingDelay");
  const cs = node(dfast, "Code_CheckDispatchFailures").parameters.jsCode;
  const runCS = (runs) => { // runs: lista de resultados por iteracion del HTTP ("ok" o un error); el Code corre tras la ultima
    const $ = () => ({ all: (b, r) => { if (r >= runs.length) throw new Error("sin run"); return [{ json: runs[r] === "ok" ? { data: 1 } : { error: runs[r] } }]; } });
    try { return new Function("$input", "$", "$runIndex", cs)({ all: () => [{ json: { x: 1 } }] }, $, runs.length - 1); } catch (e) { return e; }
  };
  check("CheckDispatchFailures: sin fallos deja pasar los items", Array.isArray(runCS(["ok"])));
  check("CheckDispatchFailures: 1 y 2 fallos seguidos siguen", Array.isArray(runCS(["ok", "fallo"])) && Array.isArray(runCS(["fallo", "fallo"])));
  const e3 = runCS(["fallo uno", "fallo dos", "fallo tres"]);
  check("CheckDispatchFailures: 3 fallos seguidos abortan con el motivo", e3 instanceof Error && /3 despachos seguidos/.test(e3.message) && /fallo tres/.test(e3.message), String(e3 && e3.message));
  check("CheckDispatchFailures: un acierto reinicia la cuenta", Array.isArray(runCS(["fallo", "fallo", "ok", "fallo", "fallo"])));
  check("CheckDispatchFailures: el mensaje no usa dos puntos con espacio", !/: /.test(e3.message));
}

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
