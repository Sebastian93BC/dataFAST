#!/usr/bin/env node
/**
 * test_n8n_multiproyecto.js — prueba local de N8N-MULTIPROYECTO, paso M3: los workflows que crean logs y métricas en la
 * base de control les ponen projectCode, el proyecto dueño de esa base. §C2 (AJUSTES-PILOTO, P10): cada copia de
 * collection_management lleva su base en sus logs y métricas, y su processName por defecto.
 *
 * Ejecuta el código real de los nodos Code (como test_cabecera_generador.js §E) y revisa el texto de los pipelines que
 * reescriben las métricas enteras ($merge con whenMatched "replace" o $replaceWith): sin projectCode, la reescritura lo
 * perdería y el siguiente despliegue se detendría (decisión 5). No conecta a nada.
 *
 * Uso: node tests/offline/test_n8n_multiproyecto.js
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..", "..");
let total = 0, fails = 0;
function check(label, cond, detail) {
  total++;
  if (cond) console.log(`  ✔ ${label}`);
  else { fails++; console.log(`  ✘ ${label}${detail !== undefined ? " " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : ""}`); }
}
const load = (rel) => JSON.parse(fs.readFileSync(path.join(root, "workflows", rel), "utf8"));
const code = (wf, name) => wf.nodes.find((n) => n.name === name).parameters.jsCode;
// $('Nodo').first().json / .all() con los datos de cada nodo
const dollar = (byNode) => (n) => ({ first: () => ({ json: byNode[n] || {} }), all: () => [{ json: byNode[n] || {} }] });
const runCode = (src, { input = {}, nodes = {}, workflowName = "wf" } = {}) =>
  new Function("$input", "$", "$execution", "$workflow", src)(
    { first: () => ({ json: input }), all: () => [{ json: input }] }, dollar(nodes), { id: "EXE-9" }, { id: "WF-9", name: workflowName });

console.log("A. dataFAST: los logs PENDING llevan el projectCode del blueprint (Code_PreExpandLogs, código real)");
{
  const wf = load("core/dataFAST.json");
  const src = code(wf, "Code_PreExpandLogs");
  const ops = [{ operationName: "a" }, { operationName: "b", parallelBatchCount: 2, isActive: false }];
  const items = runCode(src, { input: { processName: "p", projectCode: "SB7", operations: ops }, nodes: { Code_InitParams: { operationDate: "2026-12-02" } } });
  check("todos los ítems llevan projectCode SB7", items.length === 3 && items.every((i) => i.json.projectCode === "SB7"), items.map((i) => i.json.projectCode));
  const old = runCode(src, { input: { processName: "p", operations: ops }, nodes: { Code_InitParams: { operationDate: "2026-12-02" } } });
  check("blueprint sin projectCode: null en todos (el insert toma los campos del primer ítem)", old.every((i) => "projectCode" in i.json && i.json.projectCode === null));
}

console.log("B. Las métricas reescritas enteras conservan projectCode");
{
  const files = ["core/dataFAST.json", "core/dataFAST_ErrorHandler.json", "core/dataFAST_collection_management.json",
    "templates/template_datafast_batch.json", "templates/marketing/MKT_01_processwebhook.json"];
  for (const f of files) {
    const wf = load(f);
    for (const n of wf.nodes.filter((x) => x.type === "n8n-nodes-base.mongoDb")) {
      const q = String(n.parameters.query || "");
      const intoMetrics = /into['"]?\s*:\s*['"]Datafastprocessmetrics/.test(q);
      const replaces = /whenMatched['"]?\s*:\s*['"]replace/.test(q) || /\$replaceWith/.test(q);
      // Un pipeline que parte de la propia métrica con $set la conserva sola; uno que la reconstruye con $project o
      // $replaceWith tiene que nombrarla
      const rebuilds = /\$project['"]?\s*:\s*\{\s*\n?\s*['"]?_id['"]?\s*:\s*0/.test(q) || /\$replaceWith/.test(q);
      if (intoMetrics && replaces && rebuilds) {
        check(`${f.split("/").pop()} · ${n.name}: reconstruye la métrica y nombra projectCode`, /projectCode/.test(q));
      }
    }
  }
  const success = load("core/dataFAST.json").nodes.find((n) => n.name === "MongoDB_UpdateMetricsSuccess").parameters.query;
  check("dataFAST · UpdateMetricsSuccess: del log de la corrida o, si no, de la métrica", /"projectCode": \{ "\$first": "\$projectCode" \}/.test(success)
    && /"projectCode": \{ "\$ifNull": \[ "\$projectCode", \{ "\$first": "\$metric.projectCode" \} \] \}/.test(success));
}

console.log("C. collection_management: el projectCode de la base de control antes del log del controlador");
{
  const wf = load("core/dataFAST_collection_management.json");
  const c = wf.connections;
  check("flujo: Respond_ControllerAck -> MongoDB_ReadProjectCode -> Code_PrepareControllerLog",
    c.Respond_ControllerAck.main[0][0].node === "MongoDB_ReadProjectCode" && c.MongoDB_ReadProjectCode.main[0][0].node === "Code_PrepareControllerLog");
  const read = wf.nodes.find((n) => n.name === "MongoDB_ReadProjectCode");
  check("lee Datafastprocess (colección de control) y siempre da salida", read.parameters.collection === "Datafastprocess" && read.alwaysOutputData === true);
  const expr = read.parameters.query.replace(/^=\{\{/, "").replace(/\}\}$/, "");
  const pipeline = JSON.parse(new Function("$", "return " + expr)(dollar({ Code_ValidateAndInit: { processName: "limpieza" } })));
  check("prefiere el blueprint del proceso y vale cualquiera de la base", pipeline[1].$addFields._same.$eq[1] === "limpieza"
    && JSON.stringify(pipeline[2]) === '{"$sort":{"_same":-1}}' && pipeline[3].$limit === 1, pipeline);
  const ctx = { processCustomId: "u", processName: "limpieza", startTimestamp: "2026-12-02T10:00:00.000Z", controllerExecutionId: "7" };
  const log = runCode(code(wf, "Code_PrepareControllerLog"), { nodes: { Code_ValidateAndInit: ctx, MongoDB_ReadProjectCode: { projectCode: "SB7" } } });
  check("el log del controlador lleva projectCode", log[0].json.projectCode === "SB7");
  const none = runCode(code(wf, "Code_PrepareControllerLog"), { nodes: { Code_ValidateAndInit: ctx, MongoDB_ReadProjectCode: {} } });
  check("base de control sin blueprints: null, no falla", "projectCode" in none[0].json && none[0].json.projectCode === null);
  check("los logs PENDING de cada borrado también (Code_BuildOperations)", /projectCode: \$\('MongoDB_ReadProjectCode'\)\.first\(\)\.json\.projectCode \|\| null/.test(code(wf, "Code_BuildOperations")));
  check("la métrica nace del log del controlador con su projectCode (MongoDB_InitMetrics)", /projectCode: '\$projectCode'/.test(wf.nodes.find((n) => n.name === "MongoDB_InitMetrics").parameters.query));
}

console.log("C2. collection_management: la base de cada copia en sus logs y métricas (AJUSTES-PILOTO, P10)");
{
  const { execFileSync } = require("child_process");
  const wf = load("core/dataFAST_collection_management.json");
  const init = (w, body) => runCode(code(w, "Code_ValidateAndInit"), { input: { body } })[0].json;
  let v = init(wf, {});
  check("JSON versionado: database null y processName collection_management", v.database === null && v.processName === "collection_management", v);
  const py = (base, src) => JSON.parse(execFileSync("python3", ["-I", "-c",
    "import sys, json; sys.path.insert(0, sys.argv[1]); import patch\n"
    + "try:\n  print(json.dumps(patch.collection_management_for(json.loads(sys.stdin.read()), sys.argv[2])))\n"
    + "except patch.PatchError as e:\n  print(json.dumps({'error': str(e)}))", path.join(root, "deploy"), base],
    { input: JSON.stringify(src), encoding: "utf8" }));
  const copy = py("comercios", wf);
  v = init(copy, {});
  check("la copia de comercios: database comercios y processName collection_management_comercios (su documento de métricas)",
    v.database === "comercios" && v.processName === "collection_management_comercios", v);
  check("un processName del payload (un blueprint CollectionManagement) sigue mandando", init(copy, { processName: "MER_limpieza" }).processName === "MER_limpieza");
  const ctx = { processCustomId: "u", processName: v.processName, database: v.database, startTimestamp: "2026-12-02T10:00:00.000Z", controllerExecutionId: "7" };
  const log = runCode(code(copy, "Code_PrepareControllerLog"), { nodes: { Code_ValidateAndInit: ctx, MongoDB_ReadProjectCode: { projectCode: "SB7" } } });
  check("el log del controlador lleva database", log[0].json.database === "comercios");
  const ops = runCode(code(copy, "Code_BuildOperations"), { input: { name: "transactions", retentionManagement: { managementStatus: true, days: 3650, field: "file_date" } },
    nodes: { Code_ValidateAndInit: { ...ctx, manualOperations: [] }, MongoDB_ReadProjectCode: { projectCode: "SB7" }, MongoDB_FetchDatafastprocess: {} } });
  check("los logs delete_* llevan database", ops.length === 1 && ops[0].json.operationName === "delete_transactions" && ops[0].json.database === "comercios", ops.map((i) => i.json));
  check("la métrica la toma del log del controlador (MongoDB_InitMetrics)", /database: '\$database'/.test(copy.nodes.find((n) => n.name === "MongoDB_InitMetrics").parameters.query));
  const broken = JSON.parse(JSON.stringify(wf));
  const bi = broken.nodes.find((n) => n.name === "Code_ValidateAndInit");
  bi.parameters.jsCode = bi.parameters.jsCode.replace("const DATABASE = null;", "const DATABASE = 'x';");
  const err = py("comercios", broken);
  check("sin la línea const DATABASE = null; el despliegue se detiene", /no lleva una vez «const DATABASE = null;»/.test(err.error || ""), err);
}

console.log("D. Plantilla batch (y MKT_01, que sale de ella)");
for (const f of ["templates/template_datafast_batch.json", "templates/marketing/MKT_01_processwebhook.json"]) {
  const wf = load(f);
  const short = f.split("/").pop();
  const v = runCode(code(wf, "Code_ValidateProcessBlueprint"), { input: { processName: "p", projectCode: "SB7", collectionName: "c", batchSize: 10 }, nodes: { Code_InitControllerParams: { processName: "p" } } });
  check(`${short}: el contexto del controlador toma projectCode del blueprint`, v[0].json.projectCode === "SB7");
  const ctl = runCode(code(wf, "Code_PrepareControllerLog"), { nodes: { Code_ValidateProcessBlueprint: v[0].json } });
  check(`${short}: log del controlador con projectCode`, ctl[0].json.projectCode === "SB7");
  const met = runCode(code(wf, "Code_PrepareProcessMetricsRunning"), { input: {}, nodes: { Code_ValidateProcessBlueprint: v[0].json } });
  check(`${short}: métrica RUNNING (upsert) con projectCode`, met[0].json.projectCode === "SB7");
  const body = wf.nodes.find((n) => n.name === "HTTP_DispatchBatchWorkerAsync").parameters.jsonBody;
  check(`${short}: el despacho al worker lo pasa`, /"projectCode": \{\{ JSON\.stringify\(\$\('Code_EvalClaimedCount'\)\.first\(\)\.json\.projectCode \|\| null\) \}\}/.test(body));
  const wl = runCode(code(wf, "Code_PrepareWorkerRunningLog"), { input: { body: { processCustomId: "u", processName: "p", projectCode: "SB7", batchIndex: 0 } } });
  check(`${short}: log del worker con projectCode`, wl[0].json.projectCode === "SB7");
}

console.log("E. Plantilla little");
{
  const wf = load("templates/template_datafast_little.json");
  const out = runCode(code(wf, "Code_AddProjectCode"), { nodes: { Code_PrepareLittleStartContext: { processName: "p", status: "RUNNING" }, MongoDB_ReadProjectCode: { projectCode: "SB7" } } });
  check("el log de arranque es el contexto más projectCode", out[0].json.projectCode === "SB7" && out[0].json.status === "RUNNING" && out[0].json.processName === "p");
  for (const n of ["Code_PrepareProcessMetricsRunning", "Code_PrepareProcessMetricsSuccess", "Code_PrepareProcessMetricsFailed", "Code_PrepareErrorLog"]) {
    check(`${n} nombra projectCode`, /projectCode:/.test(code(wf, n)));
  }
}

console.log("F. Ningún nodo Mongo mezcla colecciones de control y operativas (una credencial por nodo, §3.1)");
{
  const CONTROL = /^Datafast(process|operationlogs|processmetrics)$/;
  const refs = (q) => [...String(q).matchAll(/(?:from|into|coll|\$out|\$unionWith)['"]?\s*:\s*['"]([A-Za-z_]\w*)['"]/g)].map((m) => m[1]);
  const files = fs.readdirSync(path.join(root, "workflows", "core")).filter((f) => f.endsWith(".json")).map((f) => "core/" + f);
  for (const f of files) {
    const wf = load(f);
    const mixed = wf.nodes.filter((n) => n.type === "n8n-nodes-base.mongoDb").filter((n) => {
      const col = String(n.parameters.collection || "");
      const classes = new Set([!col.startsWith("=") && CONTROL.test(col), ...refs(n.parameters.query).map((r) => CONTROL.test(r))]);
      return classes.size > 1;
    }).map((n) => n.name);
    check(`${f.split("/").pop()}: sin nodos mixtos`, mixed.length === 0, mixed);
  }
}

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
