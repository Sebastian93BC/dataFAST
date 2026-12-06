#!/usr/bin/env node
// check_docs_sync.js — Compara los nodos de cada workflow con su doc en docs/workflows/.
// Uso (desde la raíz del repo):  node tests/offline/check_docs_sync.js
// Solo LEE archivos. Siempre termina con código 0: es un informe, no un gate.
//
// Reporta por workflow:
//   - nodos del JSON que el doc no menciona (se ignoran stickyNote),
//   - identificadores `Nodo_Con_Guion` del doc que no existen en el JSON,
//   - ausencia de la marca "lastUpdated" / "Última actualización",
//   - fecha de la última entrada del changelog frente a la del último commit del JSON (si hay git).

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const PAIRS = [
  ["core/dataFAST.json", "dataFAST_doc.md"],
  ["core/dataFAST_splitter.json", "dataFAST_splitter_doc.md"],
  ["core/dataFAST_ErrorHandler.json", "dataFAST_ErrorHandler_doc.md"],
  ["core/dataFAST_ModuleOrchestrator.json", "dataFAST_ModuleOrchestrator_doc.md"],
  ["core/dataFAST_sequential_dates_controller.json", "dataFAST_sequential_dates_controller_doc.md"],
  ["core/dataFAST_collection_management.json", "dataFAST_collection_management_doc.md"],
  ["core/dataFAST_check.json", "dataFAST_check_doc.md"],
  ["templates/template_datafast_operations.json", "template_datafast_operations_doc.md"],
  ["templates/template_datafast_batch.json", "template_datafast_batch_doc.md"],
  ["templates/template_datafast_control.json", "template_datafast_control_doc.md"],
];

function gitDate(rel) {
  try { return execSync(`git log -1 --format=%ad --date=short -- "${rel}"`, { cwd: ROOT, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); }
  catch { return ""; }
}

for (const [wfFile, docFile] of PAIRS) {
  const wfPath = path.join(ROOT, "workflows", wfFile);
  const docPath = path.join(ROOT, "docs", "workflows", docFile);
  console.log(`\n== ${wfFile}  <->  docs/${docFile}`);
  if (!fs.existsSync(wfPath)) { console.log("  [AVISO] workflow no existe"); continue; }
  if (!fs.existsSync(docPath)) { console.log("  [DEFECTO] doc no existe"); continue; }

  const wf = JSON.parse(fs.readFileSync(wfPath, "utf8"));
  const doc = fs.readFileSync(docPath, "utf8");
  const names = (wf.nodes || []).filter((n) => n.type !== "n8n-nodes-base.stickyNote").map((n) => n.name);
  const nameSet = new Set(names);

  const undocumented = names.filter((n) => !doc.includes(n));
  console.log(`  Nodos: ${names.length}. Sin mencionar en el doc: ${undocumented.length}`);
  for (const n of undocumented) console.log(`    - ${n}`);

  // Identificadores tipo nodo en backticks: Mayúscula inicial, con "_", sin prefijo de workflow/coleccion (dataFAST*, Datafast*).
  const ticks = [...doc.matchAll(/`([A-Z][A-Za-z0-9]*_[A-Za-z0-9_]+)`/g)].map((m) => m[1]);
  const ghost = [...new Set(ticks)].filter((t) => !/^(Sidis|Datafast|dataFAST)/.test(t) && !t.startsWith("RETRY_") && !nameSet.has(t));
  console.log(`  Identificadores del doc que NO son nodos del JSON: ${ghost.length}`);
  for (const g of ghost) console.log(`    - ${g}`);

  const hasLU = /lastUpdated|[uú]ltima actualizaci[oó]n/i.test(doc);
  console.log(`  Marca lastUpdated: ${hasLU ? "sí" : "NO"}`);

  const dates = [...doc.matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g)].map((m) => m[1]).sort();
  const docLast = dates[dates.length - 1] || "(sin fechas)";
  const wfGit = gitDate(path.join("workflows", wfFile));
  const flag = wfGit && docLast !== "(sin fechas)" && docLast < wfGit ? "  <-- el doc es MÁS VIEJO que el último commit del JSON" : "";
  console.log(`  Última fecha en el doc: ${docLast} | último commit del JSON: ${wfGit || "(sin git)"}${flag}`);
}
