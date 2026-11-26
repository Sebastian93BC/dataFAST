#!/usr/bin/env node
/**
 * check_workflows_layout.js — el lienzo de los workflows de workflows/core/ está ordenado: ninguna conexión pasa
 * por encima de un nodo o de su etiqueta y no hay nodos montados (geometría del lienzo de n8n, ver
 * deploy/build/layout_workflows.js). Si falla: node deploy/build/layout_workflows.js <archivo.json>
 *
 * Uso: node tests/offline/check_workflows_layout.js
 */
const fs = require("fs");
const path = require("path");
const { measure } = require("../../deploy/build/layout_workflows.js");

const dir = path.join(__dirname, "..", "..", "workflows", "core");
let total = 0, fails = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
  const m = measure(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
  total++;
  const ok = m.hits === 0 && m.labels === 0 && m.overlaps === 0;
  if (!ok) fails++;
  console.log(`${ok ? "✔" : "✘"} ${f}: conexiones sobre nodos=${m.hits} sobre etiquetas=${m.labels} montados=${m.overlaps} cruces=${m.crossings}`);
  if (!ok) m.hitList.slice(0, 5).forEach((h) => console.log("    " + h));
}
console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
