#!/usr/bin/env node
/**
 * build_marketing_templates.js - Plantillas del modulo de marketing (workflows/templates/marketing/).
 *
 * Cada plantilla de marketing es su plantilla padre mas unas piezas propias declaradas en
 * workflows/templates/marketing/marketing.spec.json. Los nodos que no existen en el padre (las
 * operaciones de marketing) se toman del propio archivo de la plantilla de marketing.
 *
 *   update            rehace cada plantilla de marketing sobre su padre actual y le devuelve sus piezas
 *   update --check    no escribe: falla (exit 1) si alguna plantilla quedo detras de su padre o se edito a mano
 *
 * Para usarlas en un proyecto: copiar el JSON a <proyecto>/dataFAST/workflows/ y desplegar con
 * deploy/deploy.py, que sustituye los marcadores (credencial, ErrorHandler, URL interna) por los del
 * ambiente, resueltos con las variables de docs/guides/environment-configuration.md.
 *
 * Uso: node deploy/build/build_marketing_templates.js update [--check]
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..", "..");
const DIR = path.join(root, "workflows", "templates", "marketing");
const SPEC_FILE = path.join(DIR, "marketing.spec.json");

// Marcadores que sustituye el despliegue (deploy/patch.py) en cada ambiente
const MARK = {
  cred: { id: "CONFIGURAR_ID_CREDENCIAL_MONGODB", name: "CONFIGURAR_CREDENCIAL_MONGODB" },
  errorWorkflow: "CONFIGURAR_ID_ERRORHANDLER",
};
// URL interna de ejemplo de las plantillas (R-URL1); el despliegue la cambia por la del ambiente
const BASE_EXPR = "http://localhost:5678";

const clone = (v) => JSON.parse(JSON.stringify(v));
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const fail = (msg) => { throw new Error(msg); };
const stripIds = (v) => JSON.stringify(v, (k, x) => (k === "id" ? undefined : x));

function loadSpec() {
  return readJson(SPEC_FILE).processes;
}

/** Procesos con workflow propio en templates/marketing (los demas usan un workflow compartido de la instancia). */
const ownWorkflows = () => loadSpec().filter((s) => s.file);

/** Plantilla padre actual del proceso (copia). */
function loadParent(spec) {
  if (spec.parent.type === "template") return clone(readJson(path.join(root, spec.parent.path)));
  if (spec.parent.type === "executor") {
    const { buildExecutorWorkflow } = require("./build_executor");
    return clone(buildExecutorWorkflow(spec.parent.blueprint, { mongoDb: MARK.cred }));
  }
  return fail(`${spec.name}: tipo de padre desconocido ${spec.parent.type}`);
}

/**
 * Rehace la plantilla de marketing `current` sobre `parent` con las piezas de `spec`.
 * - Nodos del padre (salvo dropParentNodes) con sus parametros actuales; conservan id, posicion y webhookId
 *   de `current`, y sus parametros si solo difieren en ids internos (el generador de ejecutores los sortea).
 * - Nodos propios (los de `current` que no estan en el padre) tal cual, con sus conexiones de salida.
 * - Conexiones del padre, salvo las salidas que en `current` llevan a un nodo propio: esas se toman de `current`.
 */
function rebase(spec, current, parent) {
  const parentNames = new Set(parent.nodes.map((n) => n.name));
  const dropRes = (spec.dropParentNodes || []).map((p) => new RegExp(p));
  const isDropped = (name) => dropRes.some((re) => re.test(name));
  const cur = new Map(current.nodes.map((n) => [n.name, n]));
  const own = current.nodes.filter((n) => !parentNames.has(n.name));
  const ownNames = new Set(own.map((n) => n.name));

  const nodes = [];
  for (const p of parent.nodes) {
    if (isDropped(p.name)) continue;
    const n = clone(p);
    const c = cur.get(p.name);
    if (c) {
      n.id = c.id;
      n.position = c.position;
      if (p.webhookId !== undefined && c.webhookId !== undefined) n.webhookId = c.webhookId;
      if (stripIds(c.parameters) === stripIds(p.parameters)) n.parameters = clone(c.parameters);
    }
    for (const key of (spec.keepParameters || {})[p.name] || []) {
      if (!c || !(key in c.parameters)) fail(`${spec.name}: falta ${p.name}.${key} en la plantilla de marketing`);
      n.parameters[key] = clone(c.parameters[key]);
    }
    nodes.push(n);
  }
  nodes.push(...own.map(clone));
  const byName = (name) => nodes.find((n) => n.name === name) || fail(`${spec.name}: no existe el nodo ${name}`);

  for (const [name, p] of Object.entries(spec.webhookPaths || {})) {
    const n = byName(name);
    n.parameters.path = p;
    if (spec.webhookIdFromPath) n.webhookId = p;
  }
  for (const d of spec.dispatch || []) {
    const n = byName(d.node);
    const next = String(n.parameters.url).replace(/\/webhook\/[^/"'\s}]+$/, `/webhook/${d.path}`);
    if (!/\/webhook\//.test(String(n.parameters.url))) fail(`${spec.name}: ${d.node} no tiene una URL /webhook/...`);
    n.parameters.url = next;
  }
  for (const r of spec.replaceInCode || []) {
    const n = byName(r.node);
    if (!String(n.parameters.jsCode).includes(r.from)) fail(`${spec.name}: ${r.node} ya no contiene ${r.from}`);
    n.parameters.jsCode = n.parameters.jsCode.split(r.from).join(r.to);
  }
  for (const r of spec.replaceInNotes || []) {
    const notes = r.node === "*" ? nodes.filter((n) => n.type === "n8n-nodes-base.stickyNote") : [byName(r.node)];
    const hit = notes.filter((n) => String(n.parameters.content).includes(r.from));
    if (!hit.length) fail(`${spec.name}: ninguna nota contiene ${r.from}`);
    for (const n of hit) n.parameters.content = n.parameters.content.split(r.from).join(r.to);
  }
  for (const n of nodes) if (n.credentials && n.credentials.mongoDb) n.credentials.mongoDb = clone(MARK.cred);

  const names = new Set(nodes.map((n) => n.name));
  const connections = {};
  for (const [src, c] of Object.entries(parent.connections)) if (names.has(src)) connections[src] = clone(c);
  for (const [src, c] of Object.entries(current.connections)) {
    if (ownNames.has(src)) { connections[src] = clone(c); continue; }
    if (!connections[src]) continue;
    (c.main || []).forEach((out, i) => {
      if ((out || []).some((x) => ownNames.has(x.node))) connections[src].main[i] = clone(out);
    });
  }
  for (const c of Object.values(connections)) c.main = (c.main || []).map((out) => (out || []).filter((x) => names.has(x.node)));

  const incoming = new Set(Object.values(connections).flatMap((c) => c.main.flat().map((x) => x.node)));
  const orphan = own.filter((n) => !incoming.has(n.name)).map((n) => n.name);
  if (orphan.length) fail(`${spec.name}: nodos propios sin entrada tras actualizar: ${orphan.join(", ")}`);

  return {
    name: spec.name,
    nodes,
    connections,
    settings: { ...(parent.settings || {}), errorWorkflow: MARK.errorWorkflow },
    meta: { templateCredsSetupCompleted: true },
  };
}

const serialize = (wf) => JSON.stringify(wf, null, 2) + "\n";

function update({ check = false, parentOverride = null } = {}) {
  const out = [];
  for (const spec of ownWorkflows()) {
    const file = path.join(DIR, spec.file);
    if (!fs.existsSync(file)) fail(`Falta ${path.relative(root, file)}`);
    const before = fs.readFileSync(file, "utf8");
    const parent = parentOverride ? parentOverride(spec, loadParent(spec)) : loadParent(spec);
    const next = serialize(rebase(spec, JSON.parse(before), parent));
    out.push({ spec, file, changed: next !== before, next });
    if (!check && next !== before) fs.writeFileSync(file, next);
  }
  return out;
}

function main() {
  const [cmd, arg] = process.argv.slice(2);
  try {
    if (cmd === "update") {
      const check = process.argv.includes("--check");
      const res = update({ check });
      for (const r of res) console.log(`${r.changed ? (check ? "✘ desactualizada" : "↻ actualizada") : "✔ al dia"}: ${path.relative(root, r.file)}`);
      if (check && res.some((r) => r.changed)) {
        console.log("Ejecuta: node deploy/build/build_marketing_templates.js update");
        process.exit(1);
      }
      return;
    }
    console.log("Uso: node deploy/build/build_marketing_templates.js update [--check]");
    process.exit(2);
  } catch (e) {
    console.error(`❌ ${e.message}`);
    process.exit(1);
  }
}

if (require.main === module) main();

module.exports = { MARK, BASE_EXPR, loadSpec, ownWorkflows, loadParent, rebase, update, serialize, DIR };
