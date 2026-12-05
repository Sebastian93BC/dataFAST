#!/usr/bin/env node
/**
 * test_compuesta.js — operaciones compuestas en el generador (plan AJUSTES-PILOTO, P3 y P12; I6 y D4 del backlog).
 *
 * A. El proceso compuesto de ejemplo (tests/proyecto_dfa/src/DMS/03_compuesta_demo, piezas a_tasas y b_aplica): un nodo
 *    por pieza, en cadena, en el ejecutor y en el workflow de prueba; el query de b_aplica, evaluado como en n8n, recibe
 *    lo que devuelve a_tasas; si a_tasas no devuelve nada (o devuelve dos), su nodo de comprobación falla con un mensaje
 *    que la nombra (un nodo Code: n8n 1.89 se traga el error lanzado dentro de una expresión).
 * B. Lo que es un error del contrato: el ejemplo de `<- pieza` cero o dos veces, una pieza que no existe o va después,
 *    una pieza leída que escribe, cadencias o D distintas. Lo que deja el nodo vacío dice cómo se compone (P12).
 * C. Borrado previo de una pieza, una pieza leída como array y executeOnce tras una pieza que no se lee ni escribe.
 * D. --check nombra el proceso desactualizado con su --process.
 * No toca n8n ni MongoDB.  Uso: node tests/offline/test_compuesta.js
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const root = path.resolve(__dirname, "..", "..");
const { build } = require(path.join(root, "deploy", "build", "build_project"));
const BUILD = path.join(root, "deploy", "build", "build_project.js");
const FIXTURE = path.join(root, "tests", "proyecto_dfa");
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };
process.env.PROJECT_CODE = "DEMO";

const OP = "01_convierte";
const A = `MongoDB_${OP}_a_tasas`;
const B = `MongoDB_${OP}`;

/** Evalúa el query de un nodo como n8n: $('Nodo').first()/.all() con lo que devolvió cada nodo. */
function evaluate(node, outputs) {
  const body = node.parameters.query.replace(/^=\{\{/, "").replace(/\}\}\s*$/, "");
  const $ = (name) => {
    if (!(name in outputs)) throw new Error(`lee un nodo inesperado: ${name}`);
    const items = outputs[name].map((json) => ({ json }));
    return { first: () => items[0], all: () => items };
  };
  return JSON.parse(new Function("$execution", "$workflow", "$", "return " + body)({ id: "EXE-1" }, { id: "WF-1", name: "wf" }, $));
}
function copyFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dfa-compuesta-"));
  fs.cpSync(FIXTURE, dir, { recursive: true, filter: (src) => !src.includes(`${path.sep}.deploy`) });
  return dir;
}
/** Ejecuta el jsCode de un nodo Code (runOnceForAllItems) con lo que recibe. */
function runCode(node, input) {
  const items = input.map((json) => ({ json }));
  return new Function("$input", node.parameters.jsCode)({ all: () => items });
}
const G = `Code_${OP}_a_tasas_Comprueba`;
const pieceDir = (p) => path.join(p, "src", "DMS", "03_compuesta_demo", "operations", "mongo", OP);
const fileOf = (res, rel) => { const e = Object.entries(res.files).find(([f]) => f.endsWith(rel)); return e && JSON.parse(e[1]); };
const D = { D: "2026-03-02T00:00:00.000Z" };
const TASAS = { asOf: "2026-03-02T00:00:00.000Z", rates: [{ currency: "EUR", rate: 0.5 }] };

console.log("A. El proceso compuesto de ejemplo");
{
  const res = build({ project: FIXTURE, process: "src/DMS/03_compuesta_demo", check: false });
  check("sin errores ni avisos", res.errors.length === 0 && res.warnings.length === 0, res.errors.concat(res.warnings).join("; "));
  const ex = fileOf(res, path.join("workflows", "DEMO_DMS_03_compuesta_demo.json"));
  const names = ex.nodes.map((n) => n.name);
  check("el ejecutor lleva un nodo por pieza: la última con el nombre de la operación", names.includes(A) && names.includes(B)
    && !names.some((n) => n.startsWith("NoOp_")), names.join());
  check("cadena: Switch → a_tasas → su comprobación → b_aplica → cierre del log", ex.connections.Switch_RouteOperation.main[0][0].node === A
    && ex.connections[A].main[0][0].node === G && ex.connections[G].main[0][0].node === B && ex.connections[B].main[0][0].node === "Code_CalculateDuration");
  const a = ex.nodes.find((n) => n.name === A);
  const g = ex.nodes.find((n) => n.name === G);
  const b = ex.nodes.find((n) => n.name === B);
  check("posiciones: a, comprobación, b", [a, g, b].map((n) => n.position[0]).join() === "2400,2640,2880", JSON.stringify([a.position, g.position, b.position]));
  check("la comprobación es un Code 2 sin Always Output Data (su error para la rama)", g.type === "n8n-nodes-base.code" && g.typeVersion === 2 && !g.alwaysOutputData);
  check("las dos con Always Output Data y sin executeOnce (a_tasas devuelve un documento)", a.alwaysOutputData && b.alwaysOutputData
    && !a.executeOnce && !b.executeOnce);
  check("cabecera del query: pieza, origen y de dónde sale TASAS", /^=\{\{ JSON\.stringify\(\n\/\/ MongoDB_01_convierte: pieza b_aplica de 01_convierte, generada por build_project\.js desde operations\/mongo\/01_convierte\/b_aplica\.mongodb/.test(b.parameters.query)
    && /\/\/ TASAS <- pieza a_tasas: el documento que devuelve MongoDB_01_convierte_a_tasas/.test(b.parameters.query));
  const pa = evaluate(a, { Set_RunDate: [D] });
  check("a_tasas: D desde Set_RunDate y no escribe", JSON.stringify(pa[0]) === '{"$match":{"$expr":{"$eq":["$day",{"$dateFromString":{"dateString":"2026-03-02T00:00:00.000Z"}}]}}}'
    && !pa.some((s) => "$merge" in s || "$out" in s), JSON.stringify(pa[0]));
  const pb = evaluate(b, { Set_RunDate: [D], [A]: [TASAS] });
  check("b_aplica recibe como TASAS lo que devuelve a_tasas (no su ejemplo)", JSON.stringify(pb[1].$set.rateEur.$let.vars.t) === JSON.stringify({ $literal: TASAS }), JSON.stringify(pb[1]));
  check("y termina en $merge", "$merge" in pb[pb.length - 1]);
  check("sus mensajes no llevan \": \" (n8n partiría el error y el log perdería la pieza)", (g.parameters.jsCode.match(/throw new Error\((.*)\);/g) || []).length === 2
    && !(g.parameters.jsCode.match(/throw new Error\((.*)\);/g) || []).some((t) => (t.match(/"(?:[^"\\]|\\.)*"/g) || []).some((q) => q.includes(": "))));
  check("con un documento la comprobación deja un elemento (b_aplica corre una vez)", JSON.stringify(runCode(g, [TASAS])) === '[{"json":{"piece":"a_tasas","documents":1}}]');
  let err = "";
  try { runCode(g, [{}]); } catch (e) { err = e.message; }
  check("a_tasas sin documentos (Always Output Data da {}): falla y nombra la pieza", err === "la pieza a_tasas de 01_convierte no devolvió documentos, así que b_aplica no corre (su parámetro TASAS sale de ella)", err);
  err = "";
  try { runCode(g, [TASAS, TASAS]); } catch (e) { err = e.message; }
  check("a_tasas con dos documentos: falla (TASAS espera uno)", err === "la pieza a_tasas de 01_convierte devolvió 2 documentos y TASAS, en b_aplica, espera uno", err);
  const t = fileOf(res, path.join("test", `${OP}.json`));
  check("workflow de prueba: Trigger_Manual → Set_RunDate → a_tasas → comprobación → b_aplica", t.nodes.map((n) => n.name).join() === `Trigger_Manual,Set_RunDate,${A},${G},${B}`
    && t.connections.Set_RunDate.main[0][0].node === A && t.connections[A].main[0][0].node === G && t.connections[G].main[0][0].node === B, t.nodes.map((n) => n.name).join());
  const strip = (n) => JSON.stringify({ ...n, id: undefined, position: undefined });
  check("con los mismos nodos que el ejecutor", strip(t.nodes[2]) === strip(a) && strip(t.nodes[3]) === strip(g) && strip(t.nodes[4]) === strip(b));
  const doc = JSON.parse(fs.readFileSync(path.join(FIXTURE, "src", "DMS", "03_compuesta_demo", "dataFAST", "Datafastprocess.json"), "utf8"))[0];
  check("Datafastprocess: una sola operación, con la cadencia de sus piezas", doc.operations.length === 1 && doc.operations[0].operationName === OP && doc.operations[0].cadence === "diaria");
}

console.log("B. Errores del contrato y nodos vacíos que dicen cómo se compone");
{
  const errOf = (mut) => {
    const p = copyFixture();
    mut(pieceDir(p));
    return build({ project: p, process: "src/DMS/03_compuesta_demo", check: false });
  };
  const edit = (f, a, b) => fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace(a, b));
  const bFile = (d) => path.join(d, "b_aplica.mongodb");
  const aFile = (d) => path.join(d, "a_tasas.mongodb");
  const cases = [
    ["el ejemplo de TASAS no aparece como { $literal: TASAS }", (d) => edit(bFile(d), "{ $literal: TASAS }", "TASAS"), /TASAS <- pieza a_tasas: su valor de ejemplo aparece 0 veces/],
    ["el ejemplo aparece dos veces", (d) => edit(bFile(d), '{ $set: { amountEur:', '{ $set: { copia: { $literal: TASAS } } },\n  { $set: { amountEur:'), /aparece 2 veces .*exactamente una/],
    ["sin const TASAS en el cuerpo", (d) => edit(bFile(d), /^const TASAS = .*$/m, ""), /no declara const TASAS = <ejemplo>/],
    ["una pieza que no está en la carpeta", (d) => edit(bFile(d), "TASAS <- pieza a_tasas", "TASAS <- pieza a_otra"), /sale de la pieza a_otra, que no está en la carpeta \(piezas: a_tasas, b_aplica\)/],
    ["una pieza que va después", (d) => { edit(aFile(d), "// Parámetros: D <- fecha de la corrida", "// Parámetros: D <- fecha de la corrida · X <- pieza b_aplica"); }, /sale de la pieza b_aplica, que va después/],
    ["la pieza leída escribe", (d) => edit(aFile(d), '{ $project: { _id: 0, asOf: D, rates: 1 } }', '{ $project: { _id: 0, asOf: D, rates: 1 } },\n  { $merge: { into: "tasas_copia" } }'), /a_tasas\.mongodb escribe \(\$merge u \$out\) y otra pieza usa lo que devuelve/],
    ["cadencias distintas", (d) => edit(aFile(d), "// Cadencia: diaria", "// Cadencia: semanal (lunes)"), /las piezas declaran cadencias distintas \(a_tasas: semanal \(lunes\), b_aplica: diaria\)/],
    ["D de ejemplo distinta", (d) => edit(aFile(d), 'new Date("2026-03-02T00:00:00Z")', 'new Date("2026-03-03T00:00:00Z")'), /distinta D de ejemplo/],
    ["dos piezas con la misma letra", (d) => fs.copyFileSync(aFile(d), path.join(d, "a_copia.mongodb")), /dos piezas con la misma letra \(a_copia\.mongodb y a_tasas\.mongodb\)/],
  ];
  for (const [label, mut, re] of cases) {
    const r = errOf(mut);
    check(`${label}: error, no genera`, r.errors.some((e) => re.test(e)) && Object.keys(r.files).length === 0, r.errors.join("; "));
  }
  const how = /Una compuesta es una carpeta operations\/mongo\/<NN>_<nombre>\/ con piezas a_<nombre>\.mongodb.*§2\.4/;
  let r = errOf((d) => fs.writeFileSync(path.join(d, "c_extra.js"), "1"));
  check("una pieza que no es .mongodb: nodo vacío con aviso que dice cómo se compone", r.errors.length === 0
    && r.warnings.some((w) => /01_convierte queda con el nodo vacío: operación compuesta con piezas que no son \.mongodb \(c_extra\.js\)/.test(w) && how.test(w)), r.warnings.join("; "));
  r = errOf((d) => edit(bFile(d), "{ $match: { $expr:", '{ $match: { when: new Date("2026-01-01T00:00:00Z") } },\n  { $match: { $expr:'));
  check("una pieza que no se adapta: nodo vacío con su motivo y cómo se compone", r.errors.length === 0
    && r.warnings.some((w) => /queda con el nodo vacío: pieza b_aplica\.mongodb: .*no es la constante D/.test(w) && how.test(w)), r.warnings.join("; "));
  r = errOf((d) => { for (const f of fs.readdirSync(d)) fs.rmSync(path.join(d, f)); });
  check("una carpeta sin piezas: nodo vacío que dice cómo se compone", r.warnings.some((w) => /operación compuesta sin piezas/.test(w) && how.test(w)), r.warnings.join("; ") + r.errors.join("; "));
}

console.log("C. Borrado previo de una pieza, pieza leída como array, executeOnce");
{
  const p = copyFixture();
  const d = pieceDir(p);
  const b = path.join(d, "b_aplica.mongodb");
  const aF = path.join(d, "a_tasas.mongodb");
  fs.writeFileSync(b, fs.readFileSync(b, "utf8").replace("// Borrado previo: ninguno", "// Borrado previo: convertido_demo { day: D }"));
  let res = build({ project: p, process: "src/DMS/03_compuesta_demo", check: false });
  let ex = fileOf(res, path.join("workflows", "DEMO_DMS_03_compuesta_demo.json"));
  const prior = `${B}_BorradoPrevio`;
  check("el borrado previo de b_aplica va entre la comprobación de a_tasas y b_aplica", res.errors.length === 0 && ex.connections[G].main[0][0].node === prior
    && ex.connections[prior].main[0][0].node === B, res.errors.join("; "));
  check("columnas: a, comprobación, borrado, b", [A, G, prior, B].map((n) => ex.nodes.find((x) => x.name === n).position[0]).join() === "2400,2640,2880,3120");
  check("sin executeOnce: la comprobación deja un elemento", !ex.nodes.find((n) => n.name === prior).executeOnce);
  const t = fileOf(res, path.join("test", `${OP}.json`));
  check("también en la prueba", t.nodes.map((n) => n.name).join() === `Trigger_Manual,Set_RunDate,${A},${G},${prior},${B}`, t.nodes.map((n) => n.name).join());

  // TASAS como array: a_tasas devuelve un documento por moneda y b_aplica los recibe todos
  fs.writeFileSync(aF, fs.readFileSync(aF, "utf8")
    .replace(/\{ \$group:.*\n.*\{ \$project: \{ _id: 0, asOf: D, rates: 1 \} \}/, '{ $project: { _id: 0, currency: 1, rate: 1 } }'));
  fs.writeFileSync(b, fs.readFileSync(b, "utf8").replace(/^const TASAS = .*$/m, 'const TASAS = [{"currency":"EUR","rate":0.92}];')
    .replace('input: "$$t.rates"', 'input: "$$t"'));
  res = build({ project: p, process: "src/DMS/03_compuesta_demo", check: false });
  ex = fileOf(res, path.join("workflows", "DEMO_DMS_03_compuesta_demo.json"));
  check("ejemplo array: se adapta", res.errors.length === 0 && !!ex, res.errors.concat(res.warnings).join("; "));
  if (ex) {
    const docs = [{ currency: "EUR", rate: 1 }, { currency: "USD", rate: 2 }];
    const pb = evaluate(ex.nodes.find((n) => n.name === B), { Set_RunDate: [D], [A]: docs });
    check("b_aplica recibe todos los documentos de la pieza", JSON.stringify(pb[1].$set.rateEur.$let.vars.t.$literal) === JSON.stringify(docs));
    const g = ex.nodes.find((n) => n.name === G);
    check("la comprobación acepta varios y deja un elemento", JSON.stringify(runCode(g, docs)) === '[{"json":{"piece":"a_tasas","documents":2}}]');
    let err = "";
    try { runCode(g, [{}]); } catch (e) { err = e.message; }
    check("sin documentos falla", /la pieza a_tasas de 01_convierte no devolvió documentos, así que b_aplica no corre/.test(err), err);
  }

  // Una pieza que no se lee ni escribe devuelve varios elementos: la primera de la siguiente lleva executeOnce
  fs.writeFileSync(b, fs.readFileSync(b, "utf8").replace(" · TASAS <- pieza a_tasas", ""));
  res = build({ project: p, process: "src/DMS/03_compuesta_demo", check: false });
  ex = fileOf(res, path.join("workflows", "DEMO_DMS_03_compuesta_demo.json"));
  check("pieza no leída: sin comprobación y el borrado previo de la siguiente con executeOnce", res.errors.length === 0 && !!ex
    && !ex.nodes.some((n) => n.name === G) && ex.connections[A].main[0][0].node === prior
    && ex.nodes.find((n) => n.name === prior).executeOnce === true && !ex.nodes.find((n) => n.name === B).executeOnce, res.errors.concat(res.warnings).join("; "));
}

console.log("D. --check nombra el proceso desactualizado y su --process");
{
  const p = copyFixture();
  const b = path.join(pieceDir(p), "b_aplica.mongodb");
  fs.writeFileSync(b, fs.readFileSync(b, "utf8").replace('"$$this.currency", "EUR"', '"$$this.currency", "USD"'));
  let out = "";
  try { execFileSync("node", [BUILD, "--project", p, "--check"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, PROJECT_CODE: "DEMO" } }); } catch (e) { out = (e.stdout || "") + (e.stderr || ""); }
  check("falla y da el comando del proceso, no el del proyecto entero", /1 proceso\(s\)/.test(out) && /src\/DMS\/03_compuesta_demo: node .*build_project\.js --project .* --process src\/DMS\/03_compuesta_demo/.test(out)
    && /DEMO_DMS_03_compuesta_demo\.json \(difiere/.test(out), out);
}

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
