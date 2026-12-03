#!/usr/bin/env node
/**
 * Prueba local de G3 (plan ROBUSTEZ-PENDIENTES): limpieza de nodos sin función (NoOp) y de las ramas de prueba manual de los
 * workflows de producción y las plantillas. Comprueba que los nodos ya no existen, que el cableado que los rodeaba sigue
 * entero y que no queda ninguna referencia colgante. No toca n8n ni MongoDB.
 * Uso: node tests/offline/test_g3_limpieza.js
 */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..", "..");
const load = (p) => JSON.parse(fs.readFileSync(path.join(root, "workflows", (p.includes("/") ? p : "core/" + p) + ".json"), "utf8"));
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };
const names = (w) => w.nodes.map((n) => n.name);

const GONE = {
  "dataFAST": ["pass", "No Operation, do nothing", "Trigger_Manual_Test", "Set_TestMode", "Switch_TestMode", "Code_TestPayload_New", "Code_RETRY_FULL", "Code_RETRY_GROUP", "Doc_BancoPruebas"],
  "dataFAST_ModuleOrchestrator": ["NoOp_ModuleSuccessEnd", "Trigger_Manual_Test", "Code_TestWebhookFixture"],
  "dataFAST_sequential_dates_controller": ["NoOp_SequenceFailedEnd", "NoOp_SequenceSuccessEnd", "Trigger_Manual_Test", "Set_TestPayload"],
  "dataFAST_splitter": ["NoOp_EndLoop"],
  "templates/template_datafast_batch": ["Trigger_ManualTestController"],
  "core/dataFAST_collection_management": ["Trigger_ManualTest", "Code_TestPayload"],
  "templates/template_datafast_little": ["Trigger_ManualTestLittle"],
};
const COUNT = { "dataFAST": 42 /* 37 tras G3; +5: una respuesta por origen (2026-11-26) */, "dataFAST_ModuleOrchestrator": 22, "dataFAST_sequential_dates_controller": 34 /* 33; +1: una respuesta por origen */, "dataFAST_splitter": 17,
  "templates/template_datafast_batch": 42 /* 40 tras G3; +2 netos en R-BATCH2 */, "core/dataFAST_collection_management": 40 /* 39; +1 MongoDB_ReadProjectCode (N8N-MULTIPROYECTO) */, "templates/template_datafast_little": 26 /* 24; +2 MongoDB_ReadProjectCode y Code_AddProjectCode (N8N-MULTIPROYECTO) */ };

console.log("A. Nodos eliminados y conteo");
for (const [f, gone] of Object.entries(GONE)) {
  const w = load(f), n = names(w);
  check(`${f.split("/").pop()}: sin ${gone.length} nodo(s) eliminado(s) y ${COUNT[f]} nodos`, gone.every((g) => !n.includes(g)) && n.length === COUNT[f], `${n.length} nodos; quedan: ${gone.filter((g) => n.includes(g)).join()}`);
}

console.log("B. Integridad del grafo");
for (const f of Object.keys(GONE)) {
  const w = load(f), n = new Set(names(w));
  const dangling = [];
  for (const [a, v] of Object.entries(w.connections)) {
    if (!n.has(a)) dangling.push("origen " + a);
    for (const o of v.main || []) for (const t of o) if (!n.has(t.node)) dangling.push(a + "->" + t.node);
  }
  const text = JSON.stringify(w.nodes.map((x) => x.parameters));
  const refs = GONE[f].filter((g) => text.includes("$('" + g + "')") || text.includes('$("' + g + '")') || text.includes("$node[\"" + g + "\"]"));
  check(`${f.split("/").pop()}: sin conexiones ni expresiones colgantes`, dangling.length === 0 && refs.length === 0, dangling.concat(refs).join());
  check(`${f.split("/").pop()}: sigue habiendo un disparador de entrada y todo nodo no inicial recibe entrada`, (() => {
    const incoming = new Set(); for (const v of Object.values(w.connections)) for (const o of v.main || []) for (const t of o) incoming.add(t.node);
    const entries = w.nodes.filter((x) => /webhook$|Trigger$|executeWorkflowTrigger|errorTrigger/i.test(x.type) && !/respond/i.test(x.type));
    const orphans = w.nodes.filter((x) => !incoming.has(x.name) && !entries.includes(x) && !/stickyNote/.test(x.type)).map((x) => x.name);
    return entries.length >= 1 && orphans.length === 0;
  })(), "");
}

console.log("C. Cableado que rodeaba a los NoOp");
{
  const d = load("dataFAST").connections;
  check("Switch_ActionRouter: la salida WAIT (1) va directa a Wait_PollingDelay; EXEC, DONE y FAIL intactas", d.Switch_ActionRouter.main[0][0].node === "HTTP_SendToSplitter" && d.Switch_ActionRouter.main[1][0].node === "Wait_PollingDelay" && d.Switch_ActionRouter.main[2][0].node === "MongoDB_UpdateMetricsSuccess" && d.Switch_ActionRouter.main[3][0].node === "MongoDB_UpdateMetricsFailed_Logical");
  check("Wait_PollingDelay vuelve directo a MongoDB_FetchOpLogs (el bucle de 15 s)", d.Wait_PollingDelay.main[0][0].node === "MongoDB_FetchOpLogs" && d.Code_CheckDispatchFailures.main[0][0].node === "Wait_PollingDelay");
  check("la unica entrada de Code_RouteEntryMode es el webhook", Object.entries(d).filter(([, v]) => JSON.stringify(v).includes("Code_RouteEntryMode")).map(([k]) => k).join() === "Webhook_dataFAST_Entry");
  const s = load("dataFAST_splitter").connections.Loop_SplitInBatches.main;
  check("splitter: la salida done del bucle sigue siendo la 0 (vacia) y la salida loop (1) despacha", s.length === 2 && s[0].length === 0 && s[1][0].node === "Wait");
  const m = load("dataFAST_ModuleOrchestrator").connections.Loop_SplitStages.main;
  check("modulo: Loop_SplitStages mantiene sus dos salidas (done vacia, loop -> Code_PrepareStageDispatch)", m.length === 2 && m[0].length === 0 && m[1][0].node === "Code_PrepareStageDispatch");
  check("modulo y controlador de fechas: la entrada sigue siendo solo el webhook", load("dataFAST_ModuleOrchestrator").connections.Webhook_ModuleOrchestrator.main[0][0].node === "Code_InitParams" && load("dataFAST_sequential_dates_controller").connections.Webhook_SequentialDatesController.main[0][0].node === "Code_InitParams");
  const c = load("core/dataFAST_collection_management").connections;
  check("collection_management: el webhook del controlador sigue entrando en Code_ValidateAndInit", c.Webhook_CollectionMgmtController.main[0][0].node === "Code_ValidateAndInit");
  check("batch: el webhook del controlador sigue entrando en Code_InitControllerParams", load("templates/template_datafast_batch").connections.Webhook_BatchController.main[0][0].node === "Code_InitControllerParams");
  check("little: el webhook sigue entrando en Code_PrepareLittleStartContext", load("templates/template_datafast_little").connections.Webhook_LittleTrigger.main[0][0].node === "Code_PrepareLittleStartContext");
}

console.log("D. Notas del lienzo");
{
  // una nota puede nombrar un nodo eliminado solo para decir que se quito en G3
  const stale = Object.keys(GONE).filter((f) => load(f).nodes.filter((n) => n.type === "n8n-nodes-base.stickyNote").some((n) => GONE[f].some((g) => n.parameters.content.includes(g)) && !/G3/.test(n.parameters.content)));
  check("ninguna nota del lienzo manda a usar un nodo eliminado", stale.length === 0, stale.join());
}
console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
