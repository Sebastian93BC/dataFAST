#!/usr/bin/env node
/**
 * Prueba unitaria local del ErrorHandler simplificado (plan ROBUSTEZ-PENDIENTES, C1): la API de n8n es la fuente de verdad.
 *
 * Carga el jsCode REAL de Code_AnalyzeExecution y Code_BuildSeal desde workflows/core/dataFAST_ErrorHandler.json y lo ejecuta con
 * respuestas simuladas de GET /api/v1/executions/{id}?includeData=true (misma forma que la API real:
 * data.resultData.runData[nodo][corrida].data.main[0][item].json). No toca n8n ni MongoDB.
 * Uso: node tests/offline/test_c1_errorhandler_api.js
 */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..", "..");
const eh = JSON.parse(fs.readFileSync(path.join(root, "workflows", "core", "dataFAST_ErrorHandler.json"), "utf8"));
const node = (n) => eh.nodes.find((x) => x.name === n);
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };

const trigger = (over = {}) => ({ execution: { id: "60667", url: "https://app.sidis.ai/sidis/workflow/workflow/W1/executions/60667", error: { message: "boom", stack: "stack" }, lastNodeExecuted: "Code_Crash_07_banking_people", mode: "webhook" }, workflow: { id: "W1", name: "dataFAST_operations_zz_sim_mkt_profile360" }, ...over });
const runData = (nodes) => Object.fromEntries(Object.entries(nodes).map(([n, json]) => [n, [{ data: { main: [[{ json }]] } }]]));
const api = (nodes, lastNodeExecuted = "X", status = "error") => ({ id: "1", status, data: { resultData: { lastNodeExecuted, runData: runData(nodes) } } });
const analyze = (resp, trig = trigger()) => new Function("$input", "$", "$execution", node("Code_AnalyzeExecution").parameters.jsCode)({ first: () => ({ json: resp }) }, (n) => ({ first: () => ({ json: n === "Error_Trigger_Global" ? trig : {} }) }), EXEC)[0].json;
const EXEC = { id: "1", resumeUrl: "https://app.sidis.ai/sidis/workflow/webhook-waiting/1" };
const ACTIVE = "PENDING,QUEUED,RUNNING";

console.log("A. Estructura: una sola funcion lee la API, clasifica y decide; sin deduccion por niveles");
{
  const names = eh.nodes.map((n) => n.name);
  check("21 nodos: 12 del manejador de errores (antes 23) + 7 del reconciliador G2 + 2 puntos de aviso por flujo (2026-11-26)", eh.nodes.length === 21, String(eh.nodes.length));
  const gone = ["Code_SanitizePayload", "Code_EnrichPayload", "MongoDB_CheckExecutor", "MongoDB_CheckSplitter", "MongoDB_CheckOrchestrator", "IF_Is_Executor", "IF_Is_Splitter", "IF_Is_Orchestrator", "Code_Early_Fail_Context", "Switch_EarlyFailure_Workflow", "ItemLists_Split_IDs", "Set_Executor_Error_Data", "Set_Early_Operations", "End_Unknown_Early_Failure"];
  check("sin la cadena de niveles, regex ni nodos Set", gone.every((g) => !names.includes(g)), gone.filter((g) => names.includes(g)).join(", "));
  const c = eh.connections;
  check("flujo: Trigger -> Wait -> HTTP -> Analyze -> (NoOp_Notify_AnalyzeExecution, If_HasSealQuery) -> Find -> BuildSeal -> Update -> Metricas", c.Error_Trigger_Global.main[0][0].node === "Wait_Buffer" && c.Wait_Buffer.main[0][0].node === "HTTP_GetFailedExecution" && c.HTTP_GetFailedExecution.main[0][0].node === "Code_AnalyzeExecution" && c.Code_AnalyzeExecution.main[0].map((x) => x.node).sort().join() === "If_HasSealQuery,NoOp_Notify_AnalyzeExecution" && c.If_HasSealQuery.main[0][0].node === "MongoDB_FindSealable" && c.MongoDB_FindSealable.main[0][0].node === "Code_BuildSeal" && c.Code_BuildSeal.main[0][0].node === "MongoDB_Unified_Update" && c.MongoDB_Unified_Update.main[0][0].node === "MongoDB_UpdateMetricsFailed");
  check("el aviso sale en paralelo al sellado (no depende de Mongo)", c.Code_AnalyzeExecution.main[0].some((x) => x.node === "NoOp_Notify_AnalyzeExecution"));
  check("entrada alterna del controlador de fechas intacta (Trigger_ExternalFailFast -> Normalize -> NoOp_Notify_NormalizeExternalFailFast)", c.Trigger_ExternalFailFast.main[0][0].node === "Code_NormalizeExternalFailFast" && c.Code_NormalizeExternalFailFast.main[0][0].node === "NoOp_Notify_NormalizeExternalFailFast");
  const h = node("HTTP_GetFailedExecution");
  check("HTTP_GetFailedExecution: GET con includeData, credencial n8nApi, 3 intentos, continueRegularOutput", h.parameters.method === "GET" && /executions\/\{\{ \$\('Error_Trigger_Global'\)\.first\(\)\.json\.execution\.id \}\}\?includeData=true$/.test(h.parameters.url) && h.parameters.nodeCredentialType === "n8nApi" && h.retryOnFail === true && h.maxTries === 3 && h.onError === "continueRegularOutput" && h.parameters.options.timeout <= 20000, h.parameters.url);
  check("la clave de la API no esta en el JSON", !/N8N_API_KEY|X-N8N-API-KEY|eyJ/.test(JSON.stringify(eh)));
}

console.log("B. Clasificacion por nodo de entrada y filtro de sellado por rol");
{
  // Ejecutor: la clave unica de su propia operacion (el body del webhook es el log)
  const cfg = { _id: "6b010530bd7273f3958b3f60", processCustomId: "pc-1", processName: "zz_sim_mkt_profile360", operationName: "07_banking_people", parallelizationValue: null, operationSpecificDate: "2026-11-13", triggeredBy: "sim_S05", moduleName: "STANDALONE", moduleExecutionId: "STANDALONE" };
  const ex = analyze(api({ Webhook_ReceiveSingleOp: { headers: {}, body: cfg }, Code_PrepareRunning: { _id: cfg._id, operationConfig: cfg } }));
  check("ejecutor: rol y contexto", ex.role === "EXECUTOR" && ex.apiContext === true && ex.processCustomId === "pc-1" && ex.processName === "zz_sim_mkt_profile360" && ex.operationName === "07_banking_people" && ex.operationDate === "2026-11-13" && ex.triggeredBy === "sim_S05", JSON.stringify(ex));
  check("ejecutor: sella su clave unica y solo PENDING/QUEUED/RUNNING", ex.sealMode === "OPERATION_KEY" && ex.sealQuery.processCustomId === "pc-1" && ex.sealQuery.operationName === "07_banking_people" && ex.sealQuery.parallelizationValue === null && ex.sealQuery.status.$in.join() === ACTIVE, JSON.stringify(ex.sealQuery));
  check("campos del error: id, workflow, urls, mensaje, ultimo nodo", ex.failedId === "60667" && ex.failedWorkflowName === "dataFAST_operations_zz_sim_mkt_profile360" && /workflow\/W1$/.test(ex.workflowUrl) && ex.errorMessage === "boom" && ex.errorStack === "stack" && ex.lastNodeExecuted === "Code_Crash_07_banking_people");

  // Splitter: lo que reclamo y sigue QUEUED, por su execution id (sin ids de operaciones)
  const sp = analyze(api({ Webhook_ReceiveBatch: { body: { processCustomId: "pc-2", operationsToExecute: [{ _id: "a" }] } } }), trigger({ execution: { id: "777", error: { message: "x" } }, workflow: { id: "S", name: "dataFAST_splitter" } }));
  check("splitter: sella lo reclamado por su ejecucion y aun QUEUED", sp.role === "SPLITTER" && sp.sealMode === "CLAIMED_BY_EXECUTION" && sp.sealQuery.n8nParentExecutionId === "777" && sp.sealQuery.status === "QUEUED", JSON.stringify(sp.sealQuery));

  // Orquestador de proceso: lo PENDING de su processCustomId (NEW y RETRY)
  const po = analyze(api({ Webhook_dataFAST_Entry: { body: { processName: "p" } }, Code_PreExpandLogs: { processCustomId: "pc-3", processName: "p" } }));
  check("orquestador de proceso (NEW): sella lo PENDING de su processCustomId", po.role === "PROCESS_ORCHESTRATOR" && po.sealQuery.processCustomId === "pc-3" && po.sealQuery.status === "PENDING", JSON.stringify(po.sealQuery));
  const pr = analyze(api({ Webhook_dataFAST_Entry: { body: { mode: "RETRY_FULL", processCustomId: "pc-4" } } }));
  check("orquestador de proceso (RETRY): el processCustomId viene del body", pr.sealQuery && pr.sealQuery.processCustomId === "pc-4");
  const pn = analyze(api({ Webhook_dataFAST_Entry: { body: { processName: "p" } } }));
  check("orquestador de proceso sin processCustomId (cayo antes de crearlo): no hay nada que sellar", pn.role === "PROCESS_ORCHESTRATOR" && pn.sealQuery === null);

  // Modulo y controlador de fechas: solo avisan, y no atribuyen el fallo al primer proceso despachado
  const mo = analyze(api({ Webhook_ModuleOrchestrator: { body: { moduleName: "M" } }, Code_InitParams: { moduleName: "M", moduleExecutionId: "mod-1", triggeredBy: "t" }, HTTP_CallProcessExecutor: { status: "accepted", processCustomId: "del-primer-proceso", processName: "proceso_1" } }, "Error_ModuleFailed"));
  check("modulo: solo avisa (sin sellado) y con modulo y moduleExecutionId", mo.role === "MODULE_ORCHESTRATOR" && mo.sealQuery === null && mo.moduleName === "M" && mo.moduleExecutionId === "mod-1" && mo.triggeredBy === "t");
  check("modulo: no atribuye el fallo al primer proceso despachado", mo.processCustomId === null && mo.processName === null && mo.operationName === null, JSON.stringify(mo));
  const dc = analyze(api({ Webhook_SequentialDatesController: { body: { targetType: "MODULE", moduleName: "M" } } }));
  check("controlador de fechas: solo avisa", dc.role === "DATES_CONTROLLER" && dc.sealQuery === null);

  // Batch y gestion de colecciones: su log por clave unica
  const bc = analyze(api({ Webhook_BatchController: { body: { processName: "b" } }, Code_InitControllerParams: { processCustomId: "pc-5", processName: "b" } }));
  check("controlador batch: sella batch_controller del proceso", bc.role === "BATCH_CONTROLLER" && bc.sealQuery.operationName === "batch_controller" && bc.sealQuery.parallelizationValue === null && bc.sealQuery.processCustomId === "pc-5", JSON.stringify(bc.sealQuery));
  const bw = analyze(api({ Webhook_BatchWorker: { body: { processCustomId: "pc-5", operationName: "batch_worker", batchIndex: "3" } } }));
  check("worker batch: sella batch_worker con su batchIndex", bw.role === "BATCH_WORKER" && bw.sealQuery.operationName === "batch_worker" && bw.sealQuery.parallelizationValue === 3, JSON.stringify(bw.sealQuery));
  const cc = analyze(api({ Webhook_CollectionMgmtController: { body: {} }, Code_ValidateAndInit: { processCustomId: "pc-6" } }));
  check("controlador de gestion de colecciones: sella su log", cc.role === "CM_CONTROLLER" && cc.sealQuery.operationName === "collection_management_controller" && cc.sealQuery.processCustomId === "pc-6");
  const cw = analyze(api({ Webhook_CollectionMgmtWorker: { body: { processCustomId: "pc-6", operationName: "delete_x", parallelizationValue: 2 } } }));
  check("worker de gestion de colecciones: sella su operacion", cw.role === "CM_WORKER" && cw.sealQuery.operationName === "delete_x" && cw.sealQuery.parallelizationValue === 2);

  // Sin nodo de entrada reconocible (ejecucion manual): solo avisa
  const un = analyze(api({ Trigger_Manual_Test: { x: 1 } }));
  check("ejecucion sin nodo de entrada reconocible: rol UNKNOWN, solo avisa", un.role === "UNKNOWN" && un.sealQuery === null && un.apiContext === true);
}

console.log("C. Modo degradado: la API no responde");
{
  const d = analyze({ error: { message: "The service refused the connection" } });
  check("un unico filtro por el id de la ejecucion (ejecutor, splitter y orquestador)", d.apiContext === false && d.sealMode === "DEGRADED_BY_EXECUTION_ID" && d.sealQuery.$or.length === 3 && d.sealQuery.$or[0].n8nExecutionId === "60667" && d.sealQuery.$or[1].n8nParentExecutionId === "60667" && d.sealQuery.$or[2].n8nProcessExecutionId === "60667", JSON.stringify(d.sealQuery));
  check("el motivo queda en apiNote y el aviso conserva los datos del error", /refused/.test(d.apiNote) && d.errorMessage === "boom" && d.failedWorkflowName.includes("operations"));
  const e = analyze({});
  check("respuesta vacia: modo degradado sin lanzar", e.apiContext === false && !!e.apiNote && !!e.sealQuery);
  const f = analyze({ id: "1", status: "error", data: { resultData: {} } });
  check("ejecucion sin runData: modo degradado", f.apiContext === false && f.sealMode === "DEGRADED_BY_EXECUTION_ID");
  const n = analyze({}, trigger({ execution: { error: { message: "x" } } }));
  check("sin id de ejecucion no hay nada que sellar", n.failedId === "N/A" && n.sealQuery === null);
}

console.log("D. Sellado, metricas y aviso");
{
  const q = node("MongoDB_FindSealable").parameters;
  const a = analyze(api({ Webhook_ReceiveSingleOp: { body: { _id: "x", processCustomId: "pc-1", operationName: "op", parallelizationValue: null } } }));
  const filtro = JSON.parse(new Function("$json", "return (" + String(q.query).replace(/^=\{\{/, "").replace(/\}\}$/, "") + ");")(a));
  check("MongoDB_FindSealable serializa el filtro con JSON.stringify (JSON valido)", filtro.processCustomId === "pc-1" && filtro.status.$in.length === 3);
  check("MongoDB_FindSealable: executeOnce y alwaysOutputData", node("MongoDB_FindSealable").executeOnce === true && node("MongoDB_FindSealable").alwaysOutputData === true);
  check("If_HasSealQuery decide por la existencia del filtro", /!!\$json\.sealQuery/.test(JSON.stringify(node("If_HasSealQuery").parameters)));
  const seal = (docs, an) => new Function("$input", "$", "$workflow", node("Code_BuildSeal").parameters.jsCode)({ all: () => docs.map((j) => ({ json: j })) }, () => ({ first: () => ({ json: an }) }), { name: "dataFAST_ErrorHandler" });
  const a2 = { ...a, roleLabel: "Operacion caida en su ejecutor", timestamp: "2026-11-21T03:00:00.000Z", errorMessage: "boom", errorStack: "s", lastNodeExecuted: "N" };
  const items = seal([{ _id: "a1", processCustomId: "pc-1" }, { _id: "a2", processCustomId: "pc-1" }], a2);
  check("BuildSeal: una actualizacion FAILED por log, con trazabilidad", items.length === 2 && items[0].json.status === "FAILED" && /Operacion caida en su ejecutor: boom/.test(items[0].json.errorMessage) && items[0].json.updatedBy === "dataFAST_ErrorHandler" && items[0].json.updatedAtDate === "2026-11-21" && items[0].json.n8nNodeNameOnError === "N", JSON.stringify(items[0]));
  check("BuildSeal: sin logs sin terminar (item vacio del find) no sigue nada", seal([{}], a2).length === 0);
  const u = node("MongoDB_Unified_Update").parameters;
  check("MongoDB_Unified_Update escribe las claves de la actualizacion y las fechas como BSON date", ["status", "errorMessage", "errorStacktrace", "n8nNodeNameOnError", "updatedAt", "updatedAtDate", "updatedBy", "processCustomId"].every((k) => u.fields.split(",").includes(k)) && u.options.dateFields.includes("updatedAtDate"));
  const m = node("MongoDB_UpdateMetricsFailed");
  check("metricas: una sola vez por fallo y solo si hubo sellado", m.executeOnce === true && /Code_BuildSeal/.test(m.parameters.query));
  check("metricas: solo sobre corridas RUNNING o FAILED (no reabre un SUCCESS)", /"currentStatus": \{ "\$in": \["RUNNING", "FAILED"\] \}/.test(m.parameters.query));
  check("metricas: lee el contexto de Code_AnalyzeExecution", /Code_AnalyzeExecution/.test(m.parameters.query) && !/Code_EnrichPayload|Code_SanitizePayload/.test(m.parameters.query));
  const nts = eh.nodes.filter((n) => n.name.startsWith("NoOp_Notify_"));
  check("sin nodo de correo: un punto de aviso NoOp_Notify_* por flujo (3), sin credencial, hasta elegir canal", nts.length === 3 && nts.every((n) => n.type === "n8n-nodes-base.noOp" && !n.credentials) && !eh.nodes.some((n) => /gmail/i.test(n.type)));
  const nf = new Function("$input", "$execution", node("Code_NormalizeExternalFailFast").parameters.jsCode)({ first: () => ({ json: { targetType: "MODULE", moduleName: "M", processName: "p", moduleExecutionId: "mod-1", operationSpecificDate: "2026-11-13", errorMessage: "e", failedDateIndex: 1, totalDates: 3, n8nSequenceExecutionId: "5" } }) }, EXEC)[0].json;
  check("fail-fast del controlador de fechas: rol y contexto para el aviso", nf.role === "DATES_CONTROLLER" && nf.moduleName === "M" && nf.moduleExecutionId === "mod-1" && nf.operationDate === "2026-11-13", JSON.stringify(nf));
}

console.log("F. El detalle de MongoDB (errInfo) en el log (AJUSTES-PILOTO, P11)");
{
  // Lo que guardó n8n 1.89.0 en resultData.error con un $merge que viola un validador (corrida desechable, 2026-12-04)
  const errInfo = { failingDocumentId: "m1", details: { operatorName: "$jsonSchema", schemaRulesNotSatisfied: [
    { operatorName: "required", specifiedAs: { required: ["zz_obligatorio"] }, missingProperties: ["zz_obligatorio"] }] } };
  const mongoErr = { errorResponse: { ok: 0, errmsg: "PlanExecutor error during aggregation :: caused by :: Document failed validation", code: 121, codeName: "DocumentValidationFailure", errInfo },
    ok: 0, code: 121, codeName: "DocumentValidationFailure", errInfo, message: "PlanExecutor error during aggregation :: caused by :: Document failed validation", stack: "MongoServerError: ..." };
  const ctx = { Webhook_ReceiveSingleOp: { body: { processCustomId: "pc-1", operationName: "op", parallelizationValue: null } } };
  const resp = api(ctx, "MongoDB_op");
  resp.data.resultData.error = mongoErr;
  const trig = trigger({ execution: { id: "60667", error: { message: mongoErr.message, stack: "s" }, lastNodeExecuted: "MongoDB_op" } });
  const a = analyze(resp, trig);
  check("errorMessage: el de MongoDB, el _id del documento y la regla, en una línea", a.errorMessage === 'PlanExecutor error during aggregation :: caused by :: Document failed validation · documento _id "m1": faltan zz_obligatorio', a.errorMessage);
  const det = JSON.parse(a.errorDetails);
  check("errorDetails: code, codeName y errInfo enteros, como texto JSON (sin valores: aquí no hay)", det.code === 121 && det.codeName === "DocumentValidationFailure" && JSON.stringify(det.errInfo) === JSON.stringify(errInfo), a.errorDetails);
  check("y sigue sellando por la clave de la operación", a.sealMode === "OPERATION_KEY" && a.sealQuery.processCustomId === "pc-1");
  // Una regla de tipo dentro de propiedades (forma de MongoDB 7 para bsonType)
  const typed = { failingDocumentId: { $oid: "65a" }, details: { operatorName: "$jsonSchema", schemaRulesNotSatisfied: [{ operatorName: "properties", propertiesNotSatisfied: [
    { propertyName: "amount", details: [{ operatorName: "bsonType", specifiedAs: { bsonType: "double" }, reason: "type did not match", consideredValue: "12", consideredType: "string" }] }] }] } };
  const r2 = api(ctx, "MongoDB_op"); r2.data.resultData.error = { message: "Document failed validation", code: 121, errInfo: typed };
  const b = analyze(r2, trig);
  check("regla de tipo: campo, regla, motivo y tipo, sin el valor (FILAS-Y-HUERFANOS P2)", b.errorMessage.endsWith(' · documento _id {"$oid":"65a"}: amount: bsonType {"bsonType":"double"} (type did not match, tipo string)'), b.errorMessage);
  const bd = JSON.parse(b.errorDetails);
  const rule = bd.errInfo.details.schemaRulesNotSatisfied[0].propertiesNotSatisfied[0].details[0];
  check("errorDetails: el valor rechazado sale como <omitido>, con la regla, el motivo y el tipo", rule.consideredValue === "<omitido>" && rule.consideredType === "string"
        && rule.reason === "type did not match" && JSON.stringify(rule.specifiedAs) === '{"bsonType":"double"}', JSON.stringify(rule));
  // Un valor con forma de dato personal no aparece en ningún texto que llega a la base de control
  const pii = { failingDocumentId: { $oid: "65b" }, details: { operatorName: "$jsonSchema", schemaRulesNotSatisfied: [
    { operatorName: "properties", propertiesNotSatisfied: [{ propertyName: "rif", details: [{ operatorName: "pattern", specifiedAs: { pattern: "^J" }, reason: "regular expression did not match", consideredValue: "V-12345678-PERSONA" }] }] },
    { operatorName: "enum", specifiedAs: { enum: ["A"] }, reason: "value was not found in enum", consideredValues: ["correo@persona.example"] }] } };
  const r3 = api(ctx, "MongoDB_op"); r3.data.resultData.error = { message: "Document failed validation", code: 121, errInfo: pii };
  const c3 = analyze(r3, trig);
  const seal3 = new Function("$input", "$", "$workflow", node("Code_BuildSeal").parameters.jsCode)({ all: () => [{ json: { _id: "a1" } }] }, () => ({ first: () => ({ json: { ...c3, timestamp: "2026-12-07T00:00:00.000Z" } }) }), { name: "dataFAST_ErrorHandler" });
  const metricMsg = node("MongoDB_UpdateMetricsFailed").parameters.query.includes("$('Code_AnalyzeExecution').all()[0].json.errorMessage");
  const all3 = c3.errorMessage + c3.errorDetails + JSON.stringify(seal3);
  check("ni el errorMessage ni el errorDetails ni lo que sella llevan los valores (consideredValue y consideredValues)", !/12345678|PERSONA|correo@persona/.test(all3)
        && /rif: pattern/.test(c3.errorMessage) && JSON.parse(c3.errorDetails).errInfo.details.schemaRulesNotSatisfied[1].consideredValues === "<omitido>", all3);
  check("errorsHistory de la métrica copia ese mismo errorMessage, así que tampoco lleva el valor", metricMsg);
  // FILAS-Y-HUERFANOS P1: la orden de --find-rejected, ya rellenada, al final del errorMessage
  const full = { Webhook_ReceiveSingleOp: { body: { processCustomId: "pc-1", processName: "02_merchants", operationName: "01_agrega",
    operationSpecificDate: "2026-12-06", parallelizationValue: null } } };
  const r4 = api(full, "MongoDB_01_agrega"); r4.data.resultData.error = { message: "Document failed validation", code: 121, errInfo: typed };
  const h4 = analyze(r4, trig);
  check("fallo por validador en un ejecutor: termina con la orden de --find-rejected", h4.errorMessage.endsWith(
    " · filas: python3 .modules/dataFAST/deploy/deploy.py --find-rejected --process 02_merchants --operation 01_agrega --date 2026-12-06") && /tipo string\) · filas:/.test(h4.errorMessage), h4.errorMessage);
  const r5 = api(full, "MongoDB_01_agrega"); r5.data.resultData.error = { message: "E11000 duplicate key", code: 11000, errInfo: { x: 1 } };
  check("otro error de MongoDB con errInfo: sin la orden", !/find-rejected/.test(analyze(r5, trig).errorMessage));
  const r6 = api({ Webhook_ReceiveBatch: { body: { processName: "02_merchants" } } }, "MongoDB_x"); r6.data.resultData.error = { message: "Document failed validation", code: 121, errInfo: typed };
  check("fuera de un ejecutor (el splitter): sin la orden", !/find-rejected/.test(analyze(r6, trig).errorMessage));
  const plain = analyze(api(ctx, "X"));
  check("un error sin errInfo: errorMessage igual y errorDetails null", plain.errorMessage === "boom" && plain.errorDetails === null);
  const deg = analyze({ error: { message: "refused" } }, trigger({ execution: { id: "60667", error: { message: "Document failed validation", errInfo } } }));
  check("API caída: lo toma del Error Trigger si lo trae", /documento _id "m1": faltan zz_obligatorio/.test(deg.errorMessage) && deg.sealMode === "DEGRADED_BY_EXECUTION_ID", deg.errorMessage);
  const seal = new Function("$input", "$", "$workflow", node("Code_BuildSeal").parameters.jsCode)({ all: () => [{ json: { _id: "a1", processCustomId: "pc-1" } }] }, () => ({ first: () => ({ json: { ...a, timestamp: "2026-12-04T00:00:00.000Z" } }) }), { name: "dataFAST_ErrorHandler" });
  check("BuildSeal lleva errorDetails y el resumen en errorMessage", seal[0].json.errorDetails === a.errorDetails && /Operacion caida en su ejecutor: .*documento _id "m1"/.test(seal[0].json.errorMessage), JSON.stringify(seal[0].json));
  check("MongoDB_Unified_Update escribe errorDetails", node("MongoDB_Unified_Update").parameters.fields.split(",").includes("errorDetails"));
  const df = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "workflows", "core", "dataFAST.json"), "utf8"));
  const reset = df.nodes.find((n) => n.name === "Code_ValidateAndPrepareReset").parameters.jsCode;
  check("un reintento lo limpia y lo guarda en errorHistory (dataFAST)", /errorDetails: null,/.test(reset) && /errorDetails: l\.errorDetails \|\| null,\n      n8nNodeNameOnError/.test(reset)
    && df.nodes.find((n) => n.name === "MongoDB_ApplyReset").parameters.fields.split(",").includes("errorDetails"));
}

console.log("G. El motivo del modo degradado en el log (AVISOS-DESPLIEGUE, P2)");
{
  // Lo que dejó HTTP_GetFailedExecution en n8n 1.89.0 con una API key revocada (corrida desechable, 2026-12-05)
  const r401 = { error: { message: "Authorization failed - please check your credentials", name: "NodeApiError", description: "unauthorized", context: {},
    cause: { message: '401 - "{\\"message\\":\\"unauthorized\\"}"', name: "AxiosError", stack: "AxiosError: Request failed with status code 401\n    at settle" } } };
  const a = analyze(r401);
  check("401: el log dice el código y que se revise la credencial", a.roleLabel === "Fallo (modo degradado: la API de n8n respondio 401; revisa la credencial n8n API)" && a.apiStatus === 401, a.roleLabel);
  check("y sigue sellando por el id de la ejecución", a.sealMode === "DEGRADED_BY_EXECUTION_ID");
  const b = analyze({ error: { message: "Bad gateway", cause: { message: "502 - bad gateway" } } });
  check("otro código: lo dice, sin culpar a la credencial", b.roleLabel === "Fallo (modo degradado: la API de n8n respondio 502)", b.roleLabel);
  const c = analyze({ error: { message: "connect ECONNREFUSED ::1:5678" } });
  check("sin respuesta: dice el motivo", c.roleLabel === "Fallo (modo degradado: sin respuesta de la API de n8n, connect ECONNREFUSED ::1:5678)" && c.apiStatus === null, c.roleLabel);
  check("sin error ni datos: el texto de siempre", analyze({}).roleLabel === "Fallo (modo degradado: sin contexto de la API)");
  const seal = new Function("$input", "$", "$workflow", node("Code_BuildSeal").parameters.jsCode)({ all: () => [{ json: { _id: "a1" } }] }, () => ({ first: () => ({ json: { ...a, timestamp: "2026-12-05T00:00:00.000Z" } }) }), { name: "dataFAST_ErrorHandler" });
  check("el errorMessage del log empieza por ese motivo", seal[0].json.errorMessage.startsWith("Fallo (modo degradado: la API de n8n respondio 401; revisa la credencial n8n API): boom"), seal[0].json.errorMessage);
}

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
