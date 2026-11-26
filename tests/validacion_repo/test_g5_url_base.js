/**
 * test_g5_url_base.js - URL de las llamadas entre workflows (G5, y R-URL1 desde el 2026-11-25).
 *
 * Desde R-URL1 (plan INTEGRACION-DFA, D0) los nodos que llaman a la propia instancia llevan la URL
 * INTERNA de ejemplo escrita literal (EJEMPLO = http://localhost:5678), y el despliegue la reemplaza
 * en la copia con el N8N_BASE_URL del ambiente (deploy/patch.py). `$execution.resumeUrl` queda solo
 * para los enlaces que leen personas (n8nDomain del ErrorHandler). Evalua las expresiones reales.
 *
 * Uso: node tests/validacion_repo/test_g5_url_base.js
 */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..", "..");
const load = (f) => JSON.parse(fs.readFileSync(path.join(root, "workflows", (f.includes("/") ? f : "core/" + f) + ".json"), "utf8"));
const node = (wf, n) => wf.nodes.find((x) => x.name === n);
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };

const BASE = "https://app.sidis.ai/sidis/workflow"; // URL publica: solo para los enlaces del ErrorHandler
const EJEMPLO = "http://localhost:5678"; // URL interna de ejemplo de los JSON versionados
const resumeUrl = (b, id = "62380") => `${b}/webhook-waiting/${id}`;
// evalua una expresion n8n "={{ ... }}<texto>" como la resuelve n8n (solo el formato usado aqui)
const evalExpr = (expr, ctx) => {
  const body = String(expr).replace(/^=/, "");
  return body.replace(/\{\{([\s\S]*?)\}\}/g, (_, js) => new Function("$execution", "$json", "$", `return (${js});`)(ctx.$execution, ctx.$json || {}, ctx.$));
};
const sim = (b) => ({ $execution: { id: "1", resumeUrl: resumeUrl(b) }, $json: { operationConfig: { processName: "mi_proceso" } }, $: () => ({ first: () => ({ json: { execution: { id: "9" }, dispatchedExecutionId: "77" } }) }) });

console.log("A. Nodos HTTP: URL interna de ejemplo, sin resumeUrl");
const targets = [
  ["dataFAST", "HTTP_SendToSplitter", "/webhook/webhook-splitter"],
  ["dataFAST_splitter", "HTTP_CallExecutor", "/webhook/mi_proceso"],
  ["dataFAST_ErrorHandler", "HTTP_GetFailedExecution", "/api/v1/executions/9?includeData=true"],
  ["dataFAST_ErrorHandler", "HTTP_GetCandidate", "/api/v1/executions/"],
  ["dataFAST_sequential_dates_controller", "HTTP_GetDispatchedExecution", "/api/v1/executions/77"],
  ["templates/template_datafast_batch", "HTTP_DispatchBatchWorkerAsync", "/webhook/batch-worker"],
  ["core/dataFAST_collection_management", "HTTP_DispatchWorkerAsync", "/webhook/datafast-collection-management-worker"],
];
for (const [f, n, suffix] of targets) {
  const url = node(load(f), n).parameters.url;
  check(`${n}: no contiene app.sidis.ai`, !String(url).includes("app.sidis.ai"), url);
  check(`${n}: no usa $execution.resumeUrl (R-URL1)`, !String(url).includes("resumeUrl"), url);
  check(`${n}: empieza por la URL interna de ejemplo`, /^=?http:\/\/localhost:5678\/(webhook|api\/v1)\//.test(String(url)), url);
  const r = evalExpr(url, { ...sim(BASE), $json: { executionId: "", ...sim(BASE).$json } });
  check(`${n}: resuelve a ${EJEMPLO}${suffix}`, r.startsWith(EJEMPLO + suffix), r);
}

console.log("B. Forma que reemplaza el despliegue (deploy/patch.py)");
const INTERNAL_URL_RE = /^(=?)https?:\/\/[^/\s{}"']+(?=\/(?:webhook|api\/v1)\/)/;
const r2 = node(load("dataFAST"), "HTTP_SendToSplitter").parameters.url.replace(INTERNAL_URL_RE, (m, eq) => eq + "http://n8n.svc:5678");
check("HTTP_SendToSplitter con otra URL interna", r2 === "http://n8n.svc:5678/webhook/webhook-splitter", r2);

console.log("C. Code: Code_PrepareDispatch (controlador de fechas)");
const prepCode = node(load("dataFAST_sequential_dates_controller"), "Code_PrepareDispatch").parameters.jsCode;
const prep = (b, item) => new Function("$input", "$execution", prepCode.replace(`const base = "${EJEMPLO}";`, `const base = "${b}";`))({ first: () => ({ json: item }) }, { id: "1", resumeUrl: resumeUrl(BASE) })[0].json;
check("Code_PrepareDispatch: linea `const base = \"...\"; // N8N_BASE_URL` que reemplaza el despliegue", /const base = "http:\/\/localhost:5678"; \/\/ N8N_BASE_URL/.test(prepCode) && !prepCode.includes("resumeUrl"));
const baseItem = { targetType: "PROCESS", processName: "p", moduleName: "", operationSpecificDate: "2026-03-01", blueprintWebhookUrl: null };
check("PROCESS sin blueprint -> <base>/webhook/datafast-entry", prep(EJEMPLO, baseItem).dispatchUrl === `${EJEMPLO}/webhook/datafast-entry`, prep(EJEMPLO, baseItem).dispatchUrl);
check("MODULE -> <base>/webhook/module-orchestrator", prep(EJEMPLO, { ...baseItem, targetType: "MODULE", moduleName: "M" }).dispatchUrl === `${EJEMPLO}/webhook/module-orchestrator`);
check("el webhookUrl del blueprint sigue mandando", prep(EJEMPLO, { ...baseItem, blueprintWebhookUrl: "https://otro/webhook/x" }).dispatchUrl === "https://otro/webhook/x");
const OTRA = "http://n8n.cliente.svc.cluster.local:5678";
check("con la URL interna de otro ambiente", prep(OTRA, baseItem).dispatchUrl === `${OTRA}/webhook/datafast-entry`, prep(OTRA, baseItem).dispatchUrl);

console.log("D. Code del ErrorHandler: enlaces de las alertas");
const eh = load("dataFAST_ErrorHandler");
const norm = new Function("$input", "$execution", node(eh, "Code_NormalizeExternalFailFast").parameters.jsCode)(
  { first: () => ({ json: { targetType: "MODULE", moduleName: "M", processName: "p", n8nSequenceExecutionId: "5", operationSpecificDate: "2026-11-13", errorMessage: "e" } }) },
  { id: "1", resumeUrl: resumeUrl(BASE) })[0].json;
check("alerta externa: enlace con el host de la instancia", JSON.stringify(norm).includes(`https://app.sidis.ai/sidis/workflow/workflow/sequential-dates-controller`));
const code = node(eh, "Code_AnalyzeExecution").parameters.jsCode;
check("Code_AnalyzeExecution: n8nDomain derivado de $execution.resumeUrl", /const n8nDomain = \$execution\.resumeUrl\.split\("\/webhook-waiting\/"\)\[0\]/.test(code) && !code.includes("'app.sidis.ai/sidis/workflow'"));
check("Code_NormalizeExternalFailFast: n8nDomain derivado", /const n8nDomain = \$execution\.resumeUrl/.test(node(eh, "Code_NormalizeExternalFailFast").parameters.jsCode));

console.log("E. Barrido: ningun nodo ejecutable conserva la URL fija (las notas y el Config de control se excluyen)");
const files = fs.readdirSync(path.join(root, "workflows", "core")).filter((x) => x.endsWith(".json")).map((x) => "core/" + x.replace(".json", ""))
  .concat(fs.readdirSync(path.join(root, "workflows", "templates")).filter((x) => x.endsWith(".json")).map((x) => "templates/" + x.replace(".json", "")));
const hits = [];
for (const f of files) {
  for (const n of load(f).nodes) {
    if (n.type === "n8n-nodes-base.stickyNote") continue;
    if (f === "templates/template_datafast_control" && n.name === "Config") continue; // valor editable de la plantilla
    if (JSON.stringify(n.parameters).includes("app.sidis.ai")) hits.push(`${f}:${n.name}`);
  }
}
check("sin 'app.sidis.ai' en nodos ejecutables", hits.length === 0, hits.join(", "));

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
