#!/usr/bin/env node
/**
 * Prueba local de la Fase G (paso 1, plan ROBUSTEZ-PENDIENTES): todo ACK de un workflow que arranca una corrida
 * devuelve el id de su ejecucion en n8n, para que quien lo lanzo (control, controlador de fechas, modulo) la pueda
 * identificar y consultar por la API. No toca n8n ni MongoDB.
 * Uso: node tests/validacion_repo/test_g_ack_executionid.js
 */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..", "..");
const load = (p) => JSON.parse(fs.readFileSync(path.join(root, "workflows", (p.includes("/") ? p : "core/" + p) + ".json"), "utf8"));
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };
const body = (wf, n) => String(wf.nodes.find((x) => x.name === n).parameters.responseBody);

console.log("ACK con el id de la ejecucion");
const expectIds = [
  ["dataFAST", "Respond_New", /n8nExecutionId: \$execution\.id/],
  ["dataFAST", "Respond_Retry", /"n8nExecutionId": "\{\{ \$execution\.id \}\}"/],
  ["dataFAST_ModuleOrchestrator", "Respond_ModuleAccepted", /n8nModuleExecutionId/],
  ["dataFAST_sequential_dates_controller", "Respond_SequenceAccepted", /n8nSequenceExecutionId/],
  ["templates/template_datafast_batch", "Respond_ControllerAck", /n8nExecutionId: \$execution\.id/],
  ["templates/template_datafast_batch", "Respond_WorkerAck", /n8nExecutionId: \$execution\.id/],
  ["core/dataFAST_collection_management", "Respond_ControllerAck", /n8nExecutionId: \$execution\.id/],
  ["core/dataFAST_collection_management", "Respond_WorkerAck", /n8nExecutionId: \$execution\.id/],
  ["templates/template_datafast_little", "Respond_LittleAck", /n8nExecutionId: \$execution\.id/],
];
for (const [f, n, re] of expectIds) check(`${f.split("/").pop()}.${n}`, re.test(body(load(f), n)));
check("Respond_New mantiene processCustomId y mode", /processCustomId: \$\('Code_PreExpandLogs'\)/.test(body(load("dataFAST"), "Respond_New")) && /mode: "NEW"/.test(body(load("dataFAST"), "Respond_New")));
check("Respond_Retry sigue siendo JSON valido tras interpolar", (() => {
  const s = body(load("dataFAST"), "Respond_Retry").replace(/^=/, "").replace(/\{\{[^}]*\}\}/g, "x");
  try { JSON.parse(s); return true; } catch (e) { return false; }
})());
console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
