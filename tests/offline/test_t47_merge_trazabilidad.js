#!/usr/bin/env node
/**
 * Prueba local de MERGE-T47: los $merge que escriben documentos con trazabilidad siguen la forma de la decisión T47
 * de la plantilla (docs/standards/traceability-metadata.md): whenMatched como pipeline [{ $set: { campo: "$$new.campo" } }]
 * que nombra solo los campos de la operación y los de la modificación; nunca whenMatched: "merge" (copia también
 * createdAt, createdBy, userId, userName) ni "replace" (borra lo que el documento nuevo no trae).
 *
 * A. Ningún nodo de workflows/ ni operación de tests/proyecto_dfa que escriba trazabilidad de negocio (lastUserId o
 *    blame_) usa whenMatched "merge" o "replace".
 * B. Ningún bloque de código de docs/guides/ lo enseña, ni pone blame_<operación>.version como número: es texto
 *    ("1.0.0"), como en el estándar (BLAME-VERSION-TEXTO).
 * C. Los 6 nodos de marketing que actualizan People/Company: evaluados como en n8n, su whenMatched es un $set con
 *    "$$new.<campo>" en cada campo, no nombra campos de creación y conserva whenNotMatched "discard".
 * No toca n8n ni MongoDB.  Uso: node tests/offline/test_t47_merge_trazabilidad.js
 */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..", "..");
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };

const walk = (dir, ext) => fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) return e.name === ".deploy" ? [] : walk(p, ext);
  return p.endsWith(ext) ? [p] : [];
}) : [];
const stripComments = (s) => s.replace(/\/\/[^\n]*/g, "");
const TRACE = /\b(lastUserId|blame_\w+)\b/;
const BAD = /whenMatched["']?\s*:\s*["'](merge|replace)["']/;
const CREATION = ["createdAt", "createdAtDate", "createdBy", "userId", "userName"];
const rel = (p) => path.relative(root, p);

console.log("A. Escrituras con trazabilidad sin whenMatched \"merge\" ni \"replace\"");
let writers = 0;
const offenders = [];
for (const f of walk(path.join(root, "workflows"), ".json")) {
  for (const n of JSON.parse(fs.readFileSync(f, "utf8")).nodes || []) {
    for (const v of Object.values(n.parameters || {})) {
      if (typeof v !== "string" || !v.includes("$merge")) continue;
      const q = stripComments(v);
      if (!TRACE.test(q)) continue;
      writers++;
      if (BAD.test(q)) offenders.push(`${rel(f)} :: ${n.name}`);
    }
  }
}
for (const f of walk(path.join(root, "tests", "proyecto_dfa"), ".mongodb")) {
  const q = stripComments(fs.readFileSync(f, "utf8"));
  if (!q.includes("$merge") || !TRACE.test(q)) continue;
  writers++;
  if (BAD.test(q)) offenders.push(rel(f));
}
check(`hay escrituras con trazabilidad que revisar (${writers})`, writers >= 6);
check("ninguna usa whenMatched \"merge\" o \"replace\"", offenders.length === 0, offenders.join("; "));

console.log("B. Las guías no lo enseñan en sus ejemplos");
const guideHits = [];
for (const f of walk(path.join(root, "docs", "guides"), ".md")) {
  const blocks = fs.readFileSync(f, "utf8").match(/```[\s\S]*?```/g) || [];
  blocks.forEach((b, i) => { if (BAD.test(stripComments(b))) guideHits.push(`${rel(f)} (bloque ${i + 1})`); });
}
check("ningún bloque de código de docs/guides/ usa whenMatched \"merge\" o \"replace\"", guideHits.length === 0, guideHits.join("; "));
const adapt = fs.readFileSync(path.join(root, "docs", "guides", "n8n-adaptation.md"), "utf8");
check("el ejemplo de n8n-adaptation.md §1.1 usa whenNotMatched \"insert\" y un $set con $$new",
  /"?whenNotMatched"?:\s*"insert"/.test(adapt) && /"?whenMatched"?:\s*\[\{\s*"?\$set"?:/.test(adapt) && /"\$\$new\.updatedAt"/.test(adapt));

// BLAME-VERSION-TEXTO: blame_<operación>.version es texto ("1.2.0"), como en el estándar de la plantilla
const numericVersion = [];
for (const f of walk(path.join(root, "docs", "guides"), ".md")) {
  const blocks = fs.readFileSync(f, "utf8").match(/```[\s\S]*?```/g) || [];
  blocks.forEach((b, i) => { if (/blame/.test(b) && /\bversion"?\s*:\s*-?\d/.test(b)) numericVersion.push(`${rel(f)} (bloque ${i + 1})`); });
}
check("ningún blame de docs/guides/ pone version como número (es texto, \"1.0.0\")", numericVersion.length === 0, numericVersion.join("; "));

console.log("C. Marketing: whenMatched en la forma T47, evaluado como en n8n");
const MKT = {
  "MKT_01_processwebhook.json": [/^MKT_01_06_/, /^MKT_01_07_/],
  "MKT_02_updateEmailResult.json": [/^MongoDB_01_updated_/, /^MongoDB_02_updated_/, /^MongoDB_03_updated_/, /^MongoDB_04_updated_/],
};
const item = { json: { processCustomId: "p", batchIndex: 0 } };
const $ = () => ({ item, first: () => item });
for (const [file, patterns] of Object.entries(MKT)) {
  const nodes = JSON.parse(fs.readFileSync(path.join(root, "workflows", "templates", "marketing", file), "utf8")).nodes;
  for (const re of patterns) {
    const n = nodes.find((x) => re.test(x.name));
    if (!n) { check(`${file}: existe un nodo ${re}`, false); continue; }
    let m = null;
    try {
      const body = n.parameters.query.replace(/^=\{\{/, "").replace(/\}\}\s*$/, "");
      const out = JSON.parse(new Function("$", "$workflow", "$execution", "return " + body)(
        $, { id: "w", name: "wf" }, { id: "e", resumeUrl: "u", resumeFormUrl: "u" }));
      m = out[out.length - 1].$merge;
    } catch (e) { check(`${n.name}: la expresión se evalúa`, false, e.message); continue; }
    const set = Array.isArray(m.whenMatched) && m.whenMatched.length === 1 && m.whenMatched[0].$set;
    const keys = set ? Object.keys(set) : [];
    check(`${n.name}: whenMatched [{ $set }] con "$$new.<campo>" en cada campo, sin campos de creación, discard`,
      !!set && keys.every((k) => set[k] === "$$new." + k) && !keys.some((k) => CREATION.includes(k))
        && ["updatedAt", "updatedAtDate", "updatedBy", "lastUserId", "lastUserName"].every((k) => keys.includes(k))
        && keys.some((k) => k.startsWith("blame_")) && m.whenNotMatched === "discard",
      JSON.stringify(m));
  }
}

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
