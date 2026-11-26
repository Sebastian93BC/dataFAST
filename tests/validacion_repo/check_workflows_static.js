#!/usr/bin/env node
// check_workflows_static.js — Revisión estática de los JSON de workflows (sin BD, sin n8n).
// Uso (desde la raíz del repo):  node tests/validacion_repo/check_workflows_static.js [archivo.json ...]
// Sin argumentos revisa workflows/core/*.json y workflows/templates/*.json.
// --solo-hallazgos oculta INFO y OK. En workflows fuera del núcleo, S01/S05 salen como AVISO.
// S10 (trazabilidad, docs/guides/trazabilidad_metadatos.md) siempre sale como AVISO: es un informe.
// Solo LEE archivos. Siempre termina con código 0: es un informe, no un gate.

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const WF_DIR = path.join(ROOT, "workflows");
// core/: se despliegan tal cual. templates/: se copian y adaptan (S01/S05 salen como AVISO).
const CORE = fs.readdirSync(path.join(WF_DIR, "core")).filter((f) => f.endsWith(".json")).sort().map((f) => "core/" + f);
const TEMPLATES = fs.readdirSync(path.join(WF_DIR, "templates")).filter((f) => f.endsWith(".json")).sort().map((f) => "templates/" + f);
// El ErrorHandler es el propio error workflow: no se le exige errorWorkflow.
const NO_ERROR_WORKFLOW_NEEDED = new Set(["dataFAST_ErrorHandler.json"]);

const args = process.argv.slice(2);
const QUIET = args.includes("--solo-hallazgos"); // oculta INFO y OK
const fileArgs = args.filter((a) => !a.startsWith("--"));
const files = fileArgs.length
  ? fileArgs.map((f) => path.resolve(f))
  : [...CORE, ...TEMPLATES].map((f) => path.join(WF_DIR, f));

const results = []; // { file, id, level, node, msg }
const add = (file, id, level, node, msg) => results.push({ file: path.basename(file), id, level, node, msg });

// Recorre todos los strings de un objeto de parámetros.
function* strings(obj, pathKey = "") {
  if (typeof obj === "string") yield [pathKey, obj];
  else if (Array.isArray(obj)) for (let i = 0; i < obj.length; i++) yield* strings(obj[i], `${pathKey}[${i}]`);
  else if (obj && typeof obj === "object") for (const k of Object.keys(obj)) yield* strings(obj[k], pathKey ? `${pathKey}.${k}` : k);
}

// Nodo(s) que alimentan a cada nodo (primera entrada), para S10.
function incomingMap(wf) {
  const map = {};
  for (const [src, v] of Object.entries(wf.connections || {})) {
    for (const outs of Object.values(v)) for (const branch of outs || []) for (const c of branch || []) (map[c.node] = map[c.node] || []).push(src);
  }
  return map;
}

// S10: campos del estandar de trazabilidad (docs/guides/trazabilidad_metadatos.md).
const TRZ_UPDATE = ["updatedAt", "updatedAtDate", "updatedBy"];
const TRZ_CREATE = ["createdAt", "createdAtDate"];

function connectedNodes(wf) {
  const set = new Set();
  for (const [src, v] of Object.entries(wf.connections || {})) {
    for (const outs of Object.values(v)) for (const branch of outs || []) for (const c of branch || []) { set.add(src); set.add(c.node); }
  }
  return set;
}

for (const file of files) {
  let wf;
  try { wf = JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (e) { add(file, "S00", "ERROR", "-", `JSON inválido: ${e.message}`); continue; }
  const base = path.basename(file);
  const nodes = wf.nodes || [];
  const linked = connectedNodes(wf);
  const incoming = incomingMap(wf);
  const byName = Object.fromEntries(nodes.map((n) => [n.name, n]));

  // S01 errorWorkflow
  if (!NO_ERROR_WORKFLOW_NEEDED.has(base)) {
    const ew = wf.settings && wf.settings.errorWorkflow;
    if (!ew) add(file, "S01", CORE.includes(base) ? "DEFECTO" : "AVISO", "settings", "Sin errorWorkflow: un fallo del workflow no llega al ErrorHandler (verifica también en la UI de n8n, el JSON puede estar desactualizado).");
    else add(file, "S01", "OK", "settings", `errorWorkflow = ${ew}`);
  }

  // S02 pinData
  if (wf.pinData && Object.keys(wf.pinData).length) add(file, "S02", "AVISO", "pinData", `pinData con ${Object.keys(wf.pinData).length} nodo(s).`);

  for (const n of nodes) {
    const p = n.parameters || {};

    // S03 "$NOW" (campo inexistente) en vez de "$$NOW" dentro de pipelines
    if (n.type === "n8n-nodes-base.mongoDb") {
      for (const [k, s] of strings(p)) {
        const hits = s.match(/(^|[^$])"\$NOW"/g);
        if (hits) add(file, "S03", "DEFECTO", n.name, `${hits.length} uso(s) de "$NOW" (field path inexistente). Debe ser "$$NOW". Parámetro: ${k}`);
      }
    }

    // S04 Wait: typeVersion y unit
    if (n.type === "n8n-nodes-base.wait") {
      const v = n.typeVersion;
      const unit = p.unit;
      const amount = p.amount;
      const def = v >= 1.1 ? "seconds" : "hours";
      add(file, "S04", unit ? "OK" : "INFO", n.name,
        `Wait v${v}, amount=${amount === undefined ? "(default)" : amount}, unit=${unit || `(omitido → default de v${v}: ${def})`}`);
    }

    // S05 nodo deshabilitado
    if (n.disabled) add(file, "S05", linked.has(n.name) ? (CORE.includes(base) ? "DEFECTO" : "AVISO") : "AVISO", n.name,
      linked.has(n.name) ? "Nodo deshabilitado pero CONECTADO: los datos lo atraviesan sin ejecutarlo." : "Nodo deshabilitado y suelto.");

    // S06 Code con sintaxis inválida
    if (n.type === "n8n-nodes-base.code" && typeof p.jsCode === "string") {
      try { new Function(`return (async () => {\n${p.jsCode}\n})`); }
      catch (e) { add(file, "S06", "DEFECTO", n.name, `jsCode no compila: ${e.message}${n.disabled ? " (nodo deshabilitado)" : ""}`); }
    }

    // S07 credenciales placeholder
    for (const [type, c] of Object.entries(n.credentials || {})) {
      if (c && c.id === "1") add(file, "S07", "INFO", n.name, `Credencial ${type} "${c.name}" con id "1" (placeholder): reasignar al importar.`);
    }

    // S08 Mongo update por _id sin guarda de estado (informativo: endurecimiento)
    if (n.type === "n8n-nodes-base.mongoDb" && p.operation === "update" && /^=?_id$/.test(p.updateKey || "")
        && /Datafastoperationlogs/.test(p.collection || "") && /status/.test(p.fields || "")) {
      add(file, "S08", "INFO", n.name, "update por _id escribiendo status sin filtrar estado previo (ENDURECIMIENTO, no bug: el nodo update de n8n solo filtra por _id).");
    }

    // S10 Trazabilidad: escrituras en colecciones Datafast* sin los campos del estandar.
    // Informe (AVISO), no un gate. Con el idiom de campos dinamicos se mira el Code que alimenta al nodo.
    if (n.type === "n8n-nodes-base.mongoDb" && !n.disabled) {
      const op = p.operation || "find";
      const query = typeof p.query === "string" ? p.query : "";
      const sidisTarget = /Datafast/.test(p.collection || "") || /(into|\$merge)[^\]]*Datafast/.test(query);
      const writes = op === "insert" || op === "update" || (op === "aggregate" && /\$merge|merge:/.test(query));
      if (sidisTarget && writes) {
        let text = op === "aggregate" ? query : String(p.fields || "");
        if (op !== "aggregate" && /keys\(\)/.test(text)) {
          text = (incoming[n.name] || []).map((src) => (byName[src] && byName[src].parameters && byName[src].parameters.jsCode) || "").join("\n");
        }
        const need = op === "insert" ? [...TRZ_CREATE, ...TRZ_UPDATE] : TRZ_UPDATE;
        const missing = need.filter((f) => !new RegExp(`\\b${f}\\b`).test(text));
        if (missing.length) add(file, "S10", "AVISO", n.name, `Trazabilidad (${op} en ${p.collection || "pipeline"}): no se ven ${missing.join(", ")} (docs/guides/trazabilidad_metadatos.md).`);
        else add(file, "S10", "OK", n.name, `Trazabilidad (${op}): ${need.join(", ")}`);
      }
    }

    // S09 URLs absolutas hardcodeadas
    for (const [k, s] of strings(p)) {
      if (/https?:\/\/(?!\{\{)[^\s"']*sidis\.ai/i.test(s) && n.type !== "n8n-nodes-base.stickyNote" && n.type !== "n8n-nodes-base.code")
        add(file, "S09", "INFO", n.name, `URL con host fijo en ${k}: ${(s.match(/https?:\/\/[^\s"']+/) || [""])[0]}`);
    }
  }
}

// ---- Salida ----
const order = { DEFECTO: 0, ERROR: 0, AVISO: 1, INFO: 2, OK: 3 };
results.sort((a, b) => a.file.localeCompare(b.file) || order[a.level] - order[b.level] || a.id.localeCompare(b.id));
let cur = "";
for (const r of results) {
  if (QUIET && (r.level === "INFO" || r.level === "OK")) continue;
  if (r.file !== cur) { cur = r.file; console.log(`\n== ${cur}`); }
  console.log(`  [${r.level.padEnd(7)}] ${r.id}  ${r.node}: ${r.msg}`);
}
const count = (l) => results.filter((r) => r.level === l).length;
console.log(`\nResumen: DEFECTO/ERROR=${count("DEFECTO") + count("ERROR")}  AVISO=${count("AVISO")}  INFO=${count("INFO")}  OK=${count("OK")}`);
