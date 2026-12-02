#!/usr/bin/env node
/**
 * test_n8n_node_versions.js — cada nodo de los workflows usa un tipo y una versión que trae n8n 1.89.0
 * (plan RESPOND-1.1).
 *
 * n8n 1.89.0 es la versión del n8n local (deploy/local) y de development de SUICHE7B. Si un nodo declara una
 * versión que esa instancia no trae (p. ej. respondToWebhook 1.2), el editor lo pinta con "?" y
 * "Install this node to use it", aunque en ejecución funcione. La lista de tipos y versiones está en
 * fixtures/n8n-1.89.0-node-versions.json (de GET /types/nodes.json de la imagen n8nio/n8n:1.89.0).
 *
 * Revisa: workflows/ (núcleo y plantillas) y lo que generan build_project.js (ejecutores) y
 * adapt_operation.js (workflows de prueba) sobre una copia de tests/proyecto_dfa. No toca n8n ni MongoDB.
 * Uso: node tests/offline/test_n8n_node_versions.js
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.resolve(__dirname, "..", "..");
const KNOWN = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "n8n-1.89.0-node-versions.json"), "utf8")).nodes;
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };

function jsonFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== ".deploy" && e.name !== "node_modules") out.push(...jsonFiles(p)); }
    else if (e.name.endsWith(".json")) out.push(p);
  }
  return out;
}

// Nodos con tipo o versión que n8n 1.89.0 no trae: ["archivo: nodo (tipo vX)"]
function unknownNodes(files, base) {
  const bad = [];
  let nodes = 0;
  for (const f of files) {
    let wf;
    try { wf = JSON.parse(fs.readFileSync(f, "utf8")); } catch { continue; }
    if (!wf || !Array.isArray(wf.nodes)) continue;
    for (const n of wf.nodes) {
      nodes++;
      const versions = KNOWN[n.type];
      const v = n.typeVersion ?? 1;
      if (!versions || !versions.includes(v)) bad.push(`${path.relative(base, f)}: ${n.name} (${n.type} v${v}${versions ? `; 1.89 trae ${versions.join(", ")}` : "; tipo que 1.89 no trae"})`);
    }
  }
  return { bad, nodes };
}

console.log("A. La lista de n8n 1.89.0");
check("trae respondToWebhook 1 y 1.1, sin 1.2", JSON.stringify(KNOWN["n8n-nodes-base.respondToWebhook"]) === "[1,1.1]");
check("trae los tipos de los workflows (webhook 2, code 2, mongoDb 1.1)",
  KNOWN["n8n-nodes-base.webhook"]?.includes(2) && KNOWN["n8n-nodes-base.code"]?.includes(2) && KNOWN["n8n-nodes-base.mongoDb"]?.includes(1.1));

console.log("B. workflows/ (núcleo y plantillas)");
{
  const { bad, nodes } = unknownNodes(jsonFiles(path.join(root, "workflows")), root);
  check(`todos los nodos (${nodes}) existen en n8n 1.89.0`, nodes > 0 && bad.length === 0, "\n      " + bad.slice(0, 15).join("\n      "));
}

console.log("C. Lo que genera build_project.js sobre tests/proyecto_dfa");
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dfa-versions-"));
  fs.cpSync(path.join(root, "tests", "proyecto_dfa"), dir, { recursive: true, filter: (src) => !src.includes(`${path.sep}.deploy`) });
  const env = { ...process.env, PROJECT_CODE: "DEMO" };
  let ok = true, out = "";
  try { out = execFileSync("node", [path.join(root, "deploy", "build", "build_project.js"), "--project", dir], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env }); }
  catch (e) { ok = false; out = (e.stdout || "") + (e.stderr || ""); }
  check("build_project.js termina sin error", ok, out.slice(-500));
  const generated = jsonFiles(path.join(dir, "src")).filter((f) => f.includes(`${path.sep}dataFAST${path.sep}`));
  const executors = generated.filter((f) => f.includes(`${path.sep}dataFAST${path.sep}workflows${path.sep}`));
  const tests = generated.filter((f) => f.includes(`${path.sep}dataFAST${path.sep}test${path.sep}`));
  const { bad, nodes } = unknownNodes(generated, dir);
  check(`ejecutores (${executors.length}) y workflows de prueba (${tests.length}) generados`, executors.length > 0 && tests.length > 0);
  check(`todos los nodos generados (${nodes}) existen en n8n 1.89.0`, nodes > 0 && bad.length === 0, "\n      " + bad.slice(0, 15).join("\n      "));
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
