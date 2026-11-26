/**
 * test_templates_marketing.js - Plantillas del modulo de marketing (plan TEMPLATES-MARKETING).
 *
 * Comprueba:
 *  A. las plantillas de workflows/templates_marketing/ estan al dia con sus padres (update --check);
 *  B. un cambio en un padre se detecta y llega a la plantilla de marketing sin tocar sus piezas propias;
 *  C. MKT_01: las 6 operaciones filtran por processCustomId y batchIndex (se evaluan las expresiones reales),
 *     MKT_01_05 copia batchIndex a Message, cadena del worker, lanzador, rutas y espera de workers (R-BATCH2);
 *  D. MKT_02: infraestructura identica a la del generador de ejecutores y 4 agregaciones en el switch;
 *  E. 03_gestion: sin workflow propio, usa el workflow de gestion de colecciones compartido de la instancia;
 *  F. sin datos de cliente; configureWorkflow aplica credencial, ErrorHandler y URL base.
 *
 * Uso: node tests/validacion_repo/test_templates_marketing.js
 */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..", "..");
const B = require(path.join(root, "collections/scripts/build_marketing_templates.js"));
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };
const load = (f) => JSON.parse(fs.readFileSync(path.join(B.DIR, f), "utf8"));
const node = (wf, n) => wf.nodes.find((x) => x.name === n);
const to = (wf, n, i = 0) => (((wf.connections[n] || {}).main || [])[i] || []).map((x) => x.node);
const specs = Object.fromEntries(B.loadSpec().map((s) => [s.name, s]));
const strip = (v) => JSON.stringify(v, (k, x) => (["id", "webhookId", "position"].includes(k) ? undefined : x));

// evalua una consulta "={{ JSON.stringify( ... ) }}" con valores simulados
const evalQuery = (q, { pcid = "pc-1", batchIndex = 2, json = {} } = {}) => {
  const js = String(q).replace(/^=\{\{/, "").replace(/\}\}\s*$/, "");
  const $ = (name) => ({ item: { json: { processCustomId: pcid, batchIndex } }, first: () => ({ json: { processCustomId: pcid, batchIndex } }) });
  return JSON.parse(new Function("$", "$workflow", "$execution", "$json", `return (${js});`)($, { id: "w1", name: "MKT_01_processwebhook" }, { id: "e1", resumeUrl: "r", resumeFormUrl: "f" }, json));
};

const mkt1 = load("MKT_01_processwebhook.json");
const mkt2 = load("MKT_02_updateEmailResult.json");

console.log("A. Al dia con sus plantillas padre");
const res = B.update({ check: true });
for (const r of res) check(`${r.spec.file} coincide con su padre actual + sus piezas`, !r.changed);

console.log("B. Un cambio en el padre se detecta y llega a marketing");
const marker = "// cambio de prueba en la plantilla padre";
const res2 = B.update({ check: true, parentOverride: (spec, parent) => {
  if (spec.name !== "MKT_01_processwebhook") return parent;
  parent.nodes.find((n) => n.name === "Code_PrepareFinishController").parameters.jsCode += "\n" + marker;
  return parent;
} });
const r1 = res2.find((r) => r.spec.name === "MKT_01_processwebhook");
check("MKT_01 queda desactualizada si cambia template_datafast_batch", r1.changed);
const next = JSON.parse(r1.next);
check("el cambio del padre aparece en la version rehecha", node(next, "Code_PrepareFinishController").parameters.jsCode.includes(marker));
check("las operaciones y el lanzador de marketing siguen intactos tras rehacerla",
  mkt1.nodes.filter((n) => n.name.startsWith("MKT_01_")).every((n) => strip(node(next, n.name)) === strip(n)) &&
  node(next, "MongoDB_AtomicServerSideLock").parameters.query === node(mkt1, "MongoDB_AtomicServerSideLock").parameters.query);
check("MKT_02 no cambia", res2.filter((r) => r.spec.name !== "MKT_01_processwebhook").every((r) => !r.changed));

console.log("C. MKT_01_processwebhook");
const ops = ["MKT_01_02_transfer_webhook_messages", "MKT_01_03_update_email_blacklist  v1.1.0", "MKT_01_04_update_email_graylist  v1.1.0",
  "MKT_01_05_process_webhook_messages  v1.1.0", "MKT_01_06_campaign_status_people  v1.2.0", "MKT_01_07_campaign_status_company  v1.2.0"];
check("tiene las 6 operaciones de marketing", ops.every((n) => node(mkt1, n)));
for (const n of ops) {
  let p = null; try { p = evalQuery(node(mkt1, n).parameters.query); } catch (e) { p = e.message; }
  check(`${n.trim()}: expresion valida y el primer $match filtra processCustomId y batchIndex`, Array.isArray(p) && p[0].$match.processCustomId === "pc-1" && p[0].$match.batchIndex === 2, typeof p === "string" ? p : JSON.stringify(p && p[0]));
}
const p5 = evalQuery(node(mkt1, ops[3]).parameters.query);
const g5 = p5.find((s) => s.$group), pr5 = p5.filter((s) => s.$project);
check("MKT_01_05 copia batchIndex a Message ($group y sus dos $project)", g5 && JSON.stringify(g5.$group.batchIndex) === JSON.stringify({ $first: "$batchIndex" }) && pr5.filter((s) => s.$project.batchIndex === 1).length === 2);
check("cadena del worker: Respond_WorkerAck -> 02 -> 03 -> 04 -> 05 -> 06 -> 07 -> MongoDB_ExecuteBatchBusinessPipeline",
  to(mkt1, "Respond_WorkerAck").join() === ops[0] && ops.every((n, i) => to(mkt1, n).join() === (ops[i + 1] || "MongoDB_ExecuteBatchBusinessPipeline")));
check("el worker inserta su log antes del ACK (R-BATCH2)", to(mkt1, "MongoDB_InsertWorkerRunningLog").join() === "Respond_WorkerAck");
check("sin Code_BusinessLogicPlaceholder ni su nota", !node(mkt1, "Code_BusinessLogicPlaceholder") && !node(mkt1, "Note_BusinessLogicExtensionPoint"));
const lock = evalQuery(node(mkt1, "MongoDB_AtomicServerSideLock").parameters.query, { json: { processCustomId: "pc-1", batchIndex: 0, batchSize: 500, collectionName: "Webhook" } });
const set = lock.find((s) => s.$addFields).$addFields;
check("lanzador de marketing: agrupa, limita por batchSize y marca processCustomId, batchIndex y CLAIMED",
  !!lock.find((s) => s.$group) && lock.find((s) => s.$limit).$limit === 500 && set.processCustomId === "pc-1" && set.batchIndex === 0 && set.batchStatus === "CLAIMED");
check("espera de workers de la plantilla (R-BATCH2)", ["MongoDB_CountWorkerLogs", "Code_EvalWorkers", "If_WorkersDone", "Wait_WorkersPolling", "MongoDB_CloseProcessMetrics"].every((n) => node(mkt1, n)));
check("rutas propias: MKT_01_processwebhook y MKT_01_processwebhook-worker",
  node(mkt1, "Webhook_BatchController").parameters.path === "MKT_01_processwebhook" && node(mkt1, "Webhook_BatchWorker").parameters.path === "MKT_01_processwebhook-worker");
check("despacho a <base>/webhook/MKT_01_processwebhook-worker", node(mkt1, "HTTP_DispatchBatchWorkerAsync").parameters.url === `${B.BASE_EXPR}/webhook/MKT_01_processwebhook-worker`);
check("processName por defecto 01_processwebhook", node(mkt1, "Code_InitControllerParams").parameters.jsCode.includes('body.processName || "01_processwebhook"'));
const tpl = JSON.parse(fs.readFileSync(path.join(root, "workflows/templates/template_datafast_batch.json"), "utf8"));
check("webhookIds propios (no los de la plantilla generica)", ["Webhook_BatchController", "Webhook_BatchWorker"].every((n) => node(mkt1, n).webhookId !== node(tpl, n).webhookId));

console.log("D. MKT_02_updateEmailResult");
const gen = B.loadParent(specs.MKT_02_updateEmailResult);
const infra = gen.nodes.filter((n) => !/^NoOp_/.test(n.name));
const eqNoIds = (a, b) => JSON.stringify(a, (k, x) => (["id", "webhookId", "position", "credentials"].includes(k) ? undefined : x)) === JSON.stringify(b, (k, x) => (["id", "webhookId", "position", "credentials"].includes(k) ? undefined : x));
check("los 9 nodos de infraestructura son los del generador de ejecutores", infra.length === 9 && infra.every((g) => node(mkt2, g.name) && eqNoIds(node(mkt2, g.name), g)));
const aggs = ["MongoDB_01_updated_graylist_people_aggregation", "MongoDB_02_updated_graylist_company_aggregation", "MongoDB_03_updated_email_blacklist_people_aggregation", "MongoDB_04_updated_email_blacklist_company_aggregation"];
check("switch: salidas 0-3 a las 4 agregaciones y la 4 a Code_UnroutedFailure", aggs.every((n, i) => to(mkt2, "Switch_RouteOperation", i).join() === n) && to(mkt2, "Switch_RouteOperation", 4).join() === "Code_UnroutedFailure");
check("cada agregacion termina en Code_CalculateDuration", aggs.every((n) => to(mkt2, n).join() === "Code_CalculateDuration"));
check("sin NoOp del generador", !mkt2.nodes.some((n) => /^NoOp_/.test(n.name)));
check("nombre MKT_02_updateEmailResult y ruta 02_updateEmailResult", mkt2.name === "MKT_02_updateEmailResult" && node(mkt2, "Webhook_ReceiveSingleOp").parameters.path === "02_updateEmailResult");

console.log("E. 03_gestion usa el workflow compartido de la instancia");
const s3 = B.loadSpec().find((s) => s.processName === "03_gestion");
check("03_gestion no tiene workflow propio en templates_marketing", !!s3 && !s3.file && !fs.existsSync(path.join(B.DIR, "MKT_03_gestion.json")));
check("03_gestion apunta al workflow compartido (template_datafast_collection_management, ruta datafast-collection-management)", s3 && s3.shared === "template_datafast_collection_management" && s3.blueprintWebhookPath === "datafast-collection-management");
check("update solo rehace los dos workflows propios", res.length === 2 && res.every((r) => r.spec.file));

console.log("F. Sin datos de cliente y configuracion por proyecto");
const all = [mkt1, mkt2];
const text = all.map((w) => JSON.stringify(w)).join("\n");
check("sin referencias a un cliente ni a la instancia de desarrollo", !/seniat|svc\.cluster|oFEujKOCdDKysnxb|AbgAI4dfkto9XyCU|MongoDB_example/i.test(text));
check("credencial y ErrorHandler como marcadores", all.every((w) => w.nodes.every((n) => !n.credentials || JSON.stringify(n.credentials.mongoDb) === JSON.stringify(B.MARK.cred)) && w.settings.errorWorkflow === B.MARK.errorWorkflow));
const cfg = B.configureWorkflow(mkt1, { credentials: { mongoDb: { id: "C1", name: "Cliente X" } }, settings: { n8nBaseUrl: "http://n8n.cliente:5678/", errorWorkflowId: "EH9" } });
check("configure: credencial del proyecto en todos los nodos Mongo", cfg.nodes.filter((n) => n.credentials).every((n) => n.credentials.mongoDb.id === "C1" && n.credentials.mongoDb.name === "Cliente X"));
check("configure: URL base del proyecto + ruta propia", node(cfg, "HTTP_DispatchBatchWorkerAsync").parameters.url === "http://n8n.cliente:5678/webhook/MKT_01_processwebhook-worker", node(cfg, "HTTP_DispatchBatchWorkerAsync").parameters.url);
check("configure: ErrorHandler del proyecto", cfg.settings.errorWorkflow === "EH9");
const cfg2 = B.configureWorkflow(mkt1, { credentials: { mongoDb: { id: "C1", name: "Cliente X" } } });
check("configure sin settings.json: URL interna de ejemplo y sin errorWorkflow", node(cfg2, "HTTP_DispatchBatchWorkerAsync").parameters.url.startsWith(B.BASE_EXPR) && !("errorWorkflow" in cfg2.settings));
check("configure no toca la plantilla original", node(mkt1, "HTTP_DispatchBatchWorkerAsync").parameters.url.startsWith(B.BASE_EXPR));

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
