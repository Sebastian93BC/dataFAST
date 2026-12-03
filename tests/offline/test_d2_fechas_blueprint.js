#!/usr/bin/env node
/**
 * Prueba unitaria local de D2 (plan ROBUSTEZ-PENDIENTES): el controlador de fechas despacha al webhookUrl del blueprint.
 *
 * Carga el jsCode REAL de Code_InitParams, Code_ResolveProcessTarget y Code_PrepareDispatch desde
 * workflows/core/dataFAST_sequential_dates_controller.json, y revisa el ACK de la plantilla little. No toca n8n ni MongoDB.
 * Uso: node tests/offline/test_d2_fechas_blueprint.js
 */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..", "..");
const load = (p) => JSON.parse(fs.readFileSync(path.join(root, "workflows", (p.includes("/") ? p : "core/" + p) + ".json"), "utf8"));
const ctl = load("dataFAST_sequential_dates_controller");
const little = load("templates/template_datafast_little");
const node = (wf, n) => wf.nodes.find((x) => x.name === n);
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };
const code = (n, input, refs = {}) => new Function("$input", "$", "$execution", node(ctl, n).parameters.jsCode)(
  { first: () => ({ json: input }) }, (name) => ({ first: () => ({ json: refs[name] || {} }) }), { id: "55", resumeUrl: "https://app.sidis.ai/sidis/workflow/webhook-waiting/55" });

console.log("A. Code_InitParams: validacion de nombres y de fechas");
{
  const ok = code("Code_InitParams", { body: { targetType: "PROCESS", processName: "zz_sim_little", startDate: "2026-03-01", endDate: "2026-03-02" } })[0].json;
  check("payload valido PROCESS: 2 fechas y sin error", ok.valid === true && ok.totalDates === 2 && ok.processName === "zz_sim_little");
  for (const bad of ['x" }, { "$ne": "', "a b", "a$b", "x".repeat(101)]) {
    const r = code("Code_InitParams", { body: { targetType: "PROCESS", processName: bad, startDate: "2026-03-01", endDate: "2026-03-02" } })[0].json;
    check(`processName hostil rechazado: ${JSON.stringify(bad).slice(0, 30)}`, r.valid === false && /processName no es válido/.test(r.validationError), r.validationError);
  }
  const m = code("Code_InitParams", { body: { targetType: "MODULE", moduleName: 'm" }', startDate: "2026-03-01", endDate: "2026-03-02" } })[0].json;
  check("moduleName hostil rechazado", m.valid === false && /moduleName no es válido/.test(m.validationError));
  const mo = code("Code_InitParams", { body: { targetType: "MODULE", moduleName: "zz_sim_TRX_falla", startDate: "2026-03-01", endDate: "2026-03-03" } })[0].json;
  check("payload valido MODULE sigue valido", mo.valid === true && mo.totalDates === 3);
  const f = code("Code_InitParams", { body: { targetType: "PROCESS", processName: "p", startDate: "01/03/2026", endDate: "2026-03-02" } })[0].json;
  check("las validaciones de fecha siguen", f.valid === false && /formato ISO/.test(f.validationError));
}

console.log("B. Lectura del blueprint antes del ACK (solo targetType PROCESS)");
{
  const c = ctl.connections;
  check("cableado: If_ValidPayload -> If_IsProcessTarget", c.If_ValidPayload.main[0][0].node === "If_IsProcessTarget" && c.If_ValidPayload.main[1][0].node === "Respond_ErrorInvalidPayload_ValidPayload");
  check("PROCESS lee el blueprint y MODULE va directo al ACK", c.If_IsProcessTarget.main[0][0].node === "MongoDB_ReadProcessBlueprint" && c.If_IsProcessTarget.main[1][0].node === "Respond_SequenceAccepted");
  check("blueprint -> Code_ResolveProcessTarget -> If_BlueprintOk -> (ACK | 400/404)", c.MongoDB_ReadProcessBlueprint.main[0][0].node === "Code_ResolveProcessTarget" && c.Code_ResolveProcessTarget.main[0][0].node === "If_BlueprintOk" && c.If_BlueprintOk.main[0][0].node === "Respond_SequenceAccepted" && c.If_BlueprintOk.main[1][0].node === "Respond_ErrorInvalidPayload_BlueprintOk");
  const rd = node(ctl, "MongoDB_ReadProcessBlueprint");
  check("la lectura escapa el processName con JSON.stringify y sale un item aunque no exista", /JSON\.stringify\(\$json\.processName\)/.test(rd.parameters.query) && rd.alwaysOutputData === true);
  const inv = ctl.nodes.filter((n) => n.name.startsWith("Respond_ErrorInvalidPayload_"));
  check("Respond_ErrorInvalidPayload_*: una por origen, identicas, y responden 404 o 400 segun el caso", inv.length === 2 && inv.every((n) => JSON.stringify(n.parameters) === JSON.stringify(inv[0].parameters)) && /\$json\.statusCode \|\| 400/.test(String(inv[0].parameters.options.responseCode)));
  const init = { valid: true, targetType: "PROCESS", processName: "zz_sim_little", dateList: ["2026-03-01"], totalDates: 1 };
  const found = code("Code_ResolveProcessTarget", { processName: "zz_sim_little", processType: "Little", webhookUrl: " https://app.sidis.ai/sidis/workflow/webhook/datafast-little " }, { Code_InitParams: init })[0].json;
  check("blueprint existente: processType y webhookUrl (recortado)", found.valid === true && found.processType === "Little" && found.blueprintWebhookUrl === "https://app.sidis.ai/sidis/workflow/webhook/datafast-little", JSON.stringify(found));
  const miss = code("Code_ResolveProcessTarget", {}, { Code_InitParams: init })[0].json;
  check("blueprint inexistente: 404 con el motivo", miss.valid === false && miss.statusCode === 404 && /zz_sim_little/.test(miss.validationError), JSON.stringify(miss));
  const nourl = code("Code_ResolveProcessTarget", { processName: "p", processType: "DailyExecution" }, { Code_InitParams: init })[0].json;
  check("blueprint sin webhookUrl: valido, con blueprintWebhookUrl nulo (se usa la entrada de dataFAST)", nourl.valid === true && nourl.blueprintWebhookUrl === null);
  const blank = code("Code_ResolveProcessTarget", { processName: "p", webhookUrl: "   " }, { Code_InitParams: init })[0].json;
  check("webhookUrl en blanco equivale a no tenerlo", blank.blueprintWebhookUrl === null);
}

console.log("C. Code_PrepareDispatch: URL del blueprint");
{
  const base = { targetType: "PROCESS", processName: "zz_sim_little", operationSpecificDate: "2026-03-01", mode: "FULL", triggeredBy: "t", sequenceExecutionId: "seq-1", n8nSequenceExecutionId: "55", customParameters: {} };
  const d1 = code("Code_PrepareDispatch", { ...base, blueprintWebhookUrl: "https://app.sidis.ai/sidis/workflow/webhook/datafast-little" })[0].json;
  check("PROCESS despacha al webhookUrl del blueprint", d1.dispatchUrl === "https://app.sidis.ai/sidis/workflow/webhook/datafast-little", d1.dispatchUrl);
  const d2 = code("Code_PrepareDispatch", { ...base, blueprintWebhookUrl: null })[0].json;
  check("sin webhookUrl, PROCESS usa la entrada de dataFAST (comportamiento anterior)", d2.dispatchUrl === "http://localhost:5678/webhook/datafast-entry");
  const b = d1.dispatchBody;
  check("el body lleva proceso, fecha (operationDate y operationSpecificDate), secuencia y contexto STANDALONE", b.processName === "zz_sim_little" && b.operationDate === "2026-03-01" && b.operationSpecificDate === "2026-03-01" && b.sequenceExecutionId === "seq-1" && b.n8nSequenceExecutionId === "55" && b.moduleName === "STANDALONE" && b.moduleExecutionId === "STANDALONE", JSON.stringify(b));
  const d3 = code("Code_PrepareDispatch", { ...base, targetType: "MODULE", moduleName: "M", blueprintWebhookUrl: "https://otro/webhook/x" })[0].json;
  check("MODULE sigue yendo al orquestador de modulos (ignora el blueprint)", d3.dispatchUrl === "http://localhost:5678/webhook/module-orchestrator" && d3.dispatchBody.moduleName === "M");
}

console.log("D. Plantilla little: el ACK devuelve el processCustomId generado");
{
  const c = little.connections;
  // N8N-MULTIPROYECTO: entre el ACK y el log, el projectCode de la base de control (MongoDB_ReadProjectCode + Code_AddProjectCode)
  check("flujo: Webhook -> Code_PrepareLittleStartContext -> Respond_LittleAck -> ReadProjectCode -> AddProjectCode -> Insert", c.Webhook_LittleTrigger.main[0][0].node === "Code_PrepareLittleStartContext" && c.Code_PrepareLittleStartContext.main[0][0].node === "Respond_LittleAck" && c.Respond_LittleAck.main[0][0].node === "MongoDB_ReadProjectCode" && c.MongoDB_ReadProjectCode.main[0][0].node === "Code_AddProjectCode" && c.Code_AddProjectCode.main[0][0].node === "MongoDB_InsertOperationLogRunning");
  check("G3: el disparador manual de pruebas ya no existe (se prueba con POST al webhook)", !little.nodes.some((n) => /Manual/i.test(n.type + n.name)) && !c.Trigger_ManualTestLittle);
  const r = node(little, "Respond_LittleAck");
  check("Respond_LittleAck: continueRegularOutput (la ejecucion manual no tiene webhook)", r.onError === "continueRegularOutput");
  const body = new Function("$json", "$execution", "return (" + r.parameters.responseBody.replace(/^=\{\{/, "").replace(/\}\}$/, "") + ");")({ processCustomId: "pc-9", processName: "zz_sim_little" }, { id: "77" });
  const ack = JSON.parse(body);
  check("el ACK informa processCustomId, proceso y n8nExecutionId", ack.status === "accepted" && ack.processCustomId === "pc-9" && ack.processName === "zz_sim_little" && ack.n8nExecutionId === "77", body);
  const gen = new Function("$input", "$execution", "$workflow", node(little, "Code_PrepareLittleStartContext").parameters.jsCode)({ first: () => ({ json: { body: { processName: "zz_sim_little", sequenceExecutionId: "seq-1" } } }) }, { id: "1" }, { name: "w" })[0].json;
  check("Code_PrepareLittleStartContext genera el processCustomId si no viene y propaga la secuencia", /^[0-9a-f-]{36}$/.test(gen.processCustomId) && gen.sequenceExecutionId === "seq-1");
  const given = new Function("$input", "$execution", "$workflow", node(little, "Code_PrepareLittleStartContext").parameters.jsCode)({ first: () => ({ json: { body: { processName: "p", processCustomId: "dado" } } }) }, { id: "1" }, { name: "w" })[0].json;
  check("si el llamador envia processCustomId lo respeta", given.processCustomId === "dado");
}

console.log("E. D1: el aviso fail-fast llega completo al ErrorHandler");
{
  const wi = node(ctl, "ExecuteWorkflow_TriggerAlert").parameters.workflowInputs;
  check("ExecuteWorkflow_TriggerAlert pasa todos los campos (autoMapInputData; antes value {} con todo 'removed')", wi.mappingMode === "autoMapInputData" && wi.schema.every((s) => s.removed === false));
  check("el valor del mapeo es un objeto (n8n valida Object.keys(value): con null el aviso no llega, ejecucion 61318)", wi.value !== null && typeof wi.value === "object");
  const eh = load("dataFAST_ErrorHandler");
  const norm = new Function("$input", "$execution", node(eh, "Code_NormalizeExternalFailFast").parameters.jsCode)({ first: () => ({ json: { targetType: "MODULE", moduleName: "M", moduleExecutionId: "mod-1", operationSpecificDate: "2026-04-01", errorMessage: "e", failedDateIndex: "0", totalDates: "3", n8nSequenceExecutionId: "5" } }) }, { id: "1", resumeUrl: "https://app.sidis.ai/sidis/workflow/webhook-waiting/1" })[0].json;
  check("con los indices como texto (convertFieldsToString) el aviso dice 1/3, no 01/3", /Fecha 2026-04-01 \(1\/3\)/.test(norm.errorMessage), norm.errorMessage);
}

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
