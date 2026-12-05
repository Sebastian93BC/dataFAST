#!/usr/bin/env node
/**
 * test_cabecera_generador.js — el generador lee la cabecera de la operación (plan CABECERA-GENERADOR).
 *
 * El estándar de la plantilla (commit 650c871, docs/standards/operation-development.md) fija tres líneas de la
 * cabecera y la fecha de la corrida:
 *   // Parámetros: D <- fecha de la corrida · …      const D = new Date("2026-11-01T00:00:00Z");
 *   // Cadencia: diaria | semanal (<día>) | fin de mes  (catálogo ya no existe: es un valor no válido)
 *   // Borrado previo: ninguno | <colección> { <filtro> }
 *
 * A. readHeader: las formas válidas, la cabecera vieja (aviso y diaria/ninguno) y los valores que no valen.
 * B. D en el pipeline: dentro de una expresión sale de Set_RunDate; en un filtro directo, u otra fecha, nodo vacío.
 * C. El borrado previo: un nodo MongoDB Delete con `campo: D` en $expr; los filtros que no se pueden escribir.
 * D. build_project.js: Set_RunDate en el ejecutor (del log) y en la prueba (de ejemplo), el borrado previo en su
 *    rama y en la prueba, la cadencia en Datafastprocess, y los errores de la cabecera, que no escriben nada.
 * E. dataFAST (Code_PreExpandLogs, el código real del JSON): SKIPPED con skipReason a las operaciones a las que no les
 *    toca ese día, según su cadencia.
 * No toca n8n ni MongoDB.  Uso: node tests/offline/test_cabecera_generador.js
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const root = path.resolve(__dirname, "..", "..");
const { adaptOperation, readHeader, CADENCE_PATTERN } = require(path.join(root, "deploy", "build", "adapt_operation"));
const { build } = require(path.join(root, "deploy", "build", "build_project"));
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };
const CREDS = { mongoDb: { id: "1", name: "MongoDB_example" } };

/** Evalúa una expresión ={{ … }} de n8n con $execution, $workflow y $('<nodo>').first().json = refs[nodo]. */
function n8nEval(text, refs = {}) {
  const body = text.replace(/^=\{\{/, "").replace(/\}\}\s*$/, "");
  const $ = (name) => ({ first: () => ({ json: refs[name] || {} }) });
  return new Function("$execution", "$workflow", "$", "return " + body)({ id: "EXE-1" }, { id: "WF-1", name: "wf" }, $);
}
const queryOf = (node, D = "2026-11-02T00:00:00.000Z") => JSON.parse(n8nEval(node.parameters.query, { Set_RunDate: { D } }));

const HEADER = (o = {}) => [
  "// DEMO-DMS-01-01  01_pagos  v1.0.0",
  "// Input: pagos_raw (origen)",
  "// Output: pagos (destino, $merge por _id)",
  `// Parámetros: ${o.params ?? "D <- fecha de la corrida · MONEDAS <- constante"}`,
  ...(o.cadence === null ? [] : [`// Cadencia: ${o.cadence ?? "diaria"}`]),
  ...(o.prior === null ? [] : [`// Borrado previo: ${o.prior ?? "pagos { day: D }"}`]),
  "// Ficha: operations/docs/01_pagos.md",
].join("\n");
const BODY = (pipeline = '{ $match: { $expr: { $eq: ["$day", D] } } },') => `
const D = new Date("2026-11-01T00:00:00Z");
const MONEDAS = ["USD", "EUR"];
const TOOL = "manual";
const RUN_ID = null;
db.getCollection("pagos_raw").aggregate([
  ${pipeline}
  { $set: { tool: TOOL } },
  { $merge: { into: "pagos", on: "_id", whenMatched: "replace", whenNotMatched: "insert" } }
]);
`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cabecera-"));
const opFile = (name, text) => { const f = path.join(tmp, name); fs.writeFileSync(f, text); return f; };
const adapt = (text, name = "01_pagos") => adaptOperation(opFile(`${name}.mongodb`, text), { operationName: name, credentials: CREDS });

console.log("A. La cabecera");
{
  const h = readHeader(HEADER() + BODY(), "op");
  check("forma del estándar: sin avisos ni errores", h.warnings.length === 0 && h.errors.length === 0, JSON.stringify(h));
  check("Parámetros con su origen", JSON.stringify(h.params.map((p) => [p.name, p.kind])) === '[["D","runDate"],["MONEDAS","constant"]]');
  check("Cadencia y Borrado previo", h.cadence === "diaria" && h.prior.collection === "pagos" && h.prior.filter === "{ day: D }");
  const forms = [["semanal (lunes)", "semanal (lunes)"], ["Semanal (Miercoles)", "semanal (miércoles)"], ["semanal(sábado)", "semanal (sábado)"],
    ["fin de mes", "fin de mes"], ["Fin de mes", "fin de mes"]];
  for (const [raw, want] of forms) {
    const x = readHeader(HEADER({ cadence: raw }) + BODY(), "op");
    check(`Cadencia "${raw}" → "${want}"`, x.errors.length === 0 && x.cadence === want && new RegExp(CADENCE_PATTERN).test(x.cadence), JSON.stringify(x.errors));
  }
  const cat = readHeader(HEADER({ cadence: "catálogo" }) + BODY(), "op");
  check("Cadencia catálogo: no válida (la plantilla la quitó)", /catálogo.*no es un valor válido.*quitó catálogo/.test(cat.errors.join(" ")), JSON.stringify(cat.errors));
  check("Cadencia quincenal: no válida", readHeader(HEADER({ cadence: "quincenal" }) + BODY(), "op").errors.some((e) => /quincenal" no es un valor válido/.test(e)));
  check("semanal (feriado): no válida", readHeader(HEADER({ cadence: "semanal (feriado)" }) + BODY(), "op").errors.length === 1);

  const old = readHeader("// 00_bcv_rates  v1.0.0\n// Parámetros: D (fecha), TOOL\n" + BODY(), "op");
  check("cabecera vieja (00_bcv_rates del piloto): un aviso, diaria y ninguno, sin error",
    old.errors.length === 0 && old.warnings.length === 1 && old.cadence === "diaria" && old.prior === null && old.params === null
      && /sin las líneas Cadencia y Borrado previo, Parámetros sin la forma/.test(old.warnings[0]), JSON.stringify(old));
  const none = readHeader("db.x.aggregate([]);\n", "op");
  check("sin cabecera: un aviso y los valores por defecto", none.errors.length === 0 && none.warnings.length === 1 && none.cadence === "diaria" && none.prior === null);
  check("Parámetros: ninguno", readHeader(HEADER({ params: "ninguno", prior: "ninguno" }) + BODY().replace(/const D = .*\n/, ""), "op").params.length === 0);

  const noConst = readHeader(HEADER() + BODY().replace(/const D = .*\n/, ""), "op");
  check("D <- fecha de la corrida sin const D: error", noConst.errors.some((e) => /dice D <- fecha de la corrida y el cuerpo no declara const D/.test(e)), JSON.stringify(noConst.errors));
  const noParam = readHeader(HEADER({ params: "MONEDAS <- constante" }) + BODY(), "op");
  check("const D sin D <- fecha de la corrida: error", noParam.errors.some((e) => /declara const D .* no dice D <- fecha de la corrida/.test(e)), JSON.stringify(noParam.errors));
  const otherName = readHeader(HEADER({ params: "F <- fecha de la corrida · D <- fecha de la corrida" }) + BODY(), "op");
  check("la fecha de la corrida con otro nombre: error (se llama D)", otherName.errors.some((e) => /parámetro F es la fecha de la corrida.*se llama D/.test(e)));
  const piece = readHeader(HEADER({ params: "D <- fecha de la corrida · rates <- pieza a_exchange_rates · tope <- operación 02_limites" }) + BODY(), "op");
  check("pieza y operación como origen fuera de una compuesta: aviso, sin error",
    piece.errors.length === 0 && piece.warnings.some((w) => /rates sale de una pieza.*solo vale dentro de una operación compuesta/.test(w))
      && piece.warnings.some((w) => /tope sale de otra operación.*no lo crea/.test(w)), JSON.stringify(piece));
  // AJUSTES-PILOTO, P3: dentro de una compuesta, `<- pieza` lo resuelve el generador y no avisa
  const inComposite = readHeader(HEADER({ params: "D <- fecha de la corrida · rates <- pieza a_exchange_rates" }) + BODY(), "op", { inComposite: true });
  check("pieza como origen dentro de una compuesta: sin aviso", inComposite.errors.length === 0 && inComposite.warnings.length === 0, JSON.stringify(inComposite));
  check("Borrado previo con filtro vacío: error", readHeader(HEADER({ prior: "pagos {}" }) + BODY(), "op").errors.some((e) => /filtro vacío/.test(e)));
  check("Borrado previo sin filtro: error de forma", readHeader(HEADER({ prior: "pagos" }) + BODY(), "op").errors.some((e) => /<colección> \{ <filtro> \}/.test(e)));
}

console.log("B. D, la fecha de la corrida, en el pipeline");
{
  const r = adapt(HEADER({ prior: "ninguno" }) + BODY());
  check("se adapta, sin avisos", !!r.node && r.warnings.length === 0, r.reason || JSON.stringify(r.warnings));
  if (r.node) {
    const q = queryOf(r.node, "2026-11-02T00:00:00.000Z");
    check("D en $expr → $dateFromString de Set_RunDate (la fecha del log, no la de ejemplo)",
      JSON.stringify(q[0]) === '{"$match":{"$expr":{"$eq":["$day",{"$dateFromString":{"dateString":"2026-11-02T00:00:00.000Z"}}]}}}', JSON.stringify(q[0]));
    check("el query lo dice en su cabecera", r.node.parameters.query.includes("// D, la fecha de la corrida, sale del nodo Set_RunDate"));
    check("runDate: la fecha de ejemplo, para el workflow de prueba", r.runDate === "2026-11-01T00:00:00.000Z" && r.usesRunDate === true);
  }
  const derived = adapt(HEADER({ prior: "ninguno" }) + BODY('{ $match: { $expr: { $gte: ["$day", { $dateSubtract: { startDate: D, unit: "day", amount: 29 } }] } } },'));
  check("fecha derivada en el pipeline desde D ($dateSubtract): se adapta", !!derived.node
    && JSON.stringify(queryOf(derived.node)[0].$match.$expr.$gte[1].$dateSubtract.startDate) === '{"$dateFromString":{"dateString":"2026-11-02T00:00:00.000Z"}}', derived.reason);
  const direct = adapt(HEADER({ prior: "ninguno" }) + BODY("{ $match: { day: D } },"));
  check("D en un filtro directo: nodo vacío, con su ruta y $expr", direct.node === null && /pipeline\[0\]\.\$match\.day: la fecha de la corrida \(D\) en un filtro directo.*\$expr/.test(direct.reason || ""), direct.reason);
  const other = adapt(HEADER({ prior: "ninguno" }) + BODY('{ $match: { $expr: { $gte: ["$day", new Date("2026-10-01T00:00:00Z")] } } },'));
  check("otra fecha (no D): nodo vacío", other.node === null && /no es la constante D/.test(other.reason || ""), other.reason);
  const copy = adapt(HEADER({ prior: "ninguno" }) + BODY('{ $match: { $expr: { $gte: ["$day", new Date(D)] } } },'));
  check("una copia de D (new Date(D)) no es D: nodo vacío", copy.node === null && /no es la constante D/.test(copy.reason || ""), copy.reason);
  const bad = adapt(HEADER({ cadence: "catálogo" }) + BODY());
  check("cabecera que no cumple: sin nodo y con el error en errors", bad.node === null && bad.errors.length === 1, JSON.stringify(bad));
}

console.log("C. El borrado previo");
{
  const r = adapt(HEADER() + BODY());
  check("nodo MongoDB Delete MongoDB_<op>_BorradoPrevio, con Always Output Data", !!r.prior && r.prior.name === "MongoDB_01_pagos_BorradoPrevio"
    && r.prior.type === "n8n-nodes-base.mongoDb" && r.prior.typeVersion === 1.1 && r.prior.parameters.operation === "delete"
    && r.prior.parameters.collection === "pagos" && r.prior.alwaysOutputData === true && r.prior.credentials.mongoDb.name === "MongoDB_example", JSON.stringify(r.prior || r.reason));
  if (r.prior) {
    check("campo: D → $expr $eq con la fecha de Set_RunDate",
      JSON.stringify(queryOf(r.prior)) === '{"$expr":{"$eq":["$day",{"$dateFromString":{"dateString":"2026-11-02T00:00:00.000Z"}}]}}', JSON.stringify(queryOf(r.prior)));
    check("el query dice de qué línea sale", r.prior.parameters.query.includes("borrado previo de la cabecera (Borrado previo: pagos { day: D })"));
  }
  const mixed = adapt(HEADER({ prior: "pagos { day: { $gte: D }, moneda: { $in: MONEDAS }, tipo: \"cierre\" }" }) + BODY());
  check("$gte con D, una constante de la operación y un literal", !!mixed.prior
    && JSON.stringify(queryOf(mixed.prior)) === '{"moneda":{"$in":["USD","EUR"]},"tipo":"cierre","$expr":{"$gte":["$day",{"$dateFromString":{"dateString":"2026-11-02T00:00:00.000Z"}}]}}', mixed.reason || JSON.stringify(queryOf(mixed.prior)));
  const two = adapt(HEADER({ prior: "pagos { day: D, cierre: { $lte: D } }" }) + BODY());
  check("dos comparaciones con D: $and dentro de $expr", !!two.prior && queryOf(two.prior).$expr.$and.length === 2);
  const errs = [
    ["un filtro que evalúa a vacío", "pagos { ...{} }", /vacío/],
    ["una constante que no existe", "pagos { day: NO_EXISTE }", /no se puede evaluar/],
    ["otra fecha en el filtro", 'pagos { day: new Date("2026-01-01") }', /no es la constante D/],
    ["D con un operador que no es de comparación", "pagos { day: { $in: [D] } }", /filtro\.day\.\$in\[0\]: la fecha de la corrida \(D\) en un filtro directo/],
  ];
  for (const [label, prior, re] of errs) {
    const x = adapt(HEADER({ prior }) + BODY());
    check(`${label}: error del contrato (sin nodo)`, x.node === null && x.errors.length === 1 && re.test(x.errors[0]), JSON.stringify(x.errors) + (x.reason || ""));
  }
  const noD = adapt(HEADER({ params: "MONEDAS <- constante", prior: "pagos { moneda: { $in: MONEDAS } }" }) + BODY("").replace(/const D = .*\n/, ""));
  check("borrado sin D: tal cual, y la operación no necesita Set_RunDate", !!noD.prior && noD.runDate === null && noD.usesRunDate === false
    && JSON.stringify(queryOf(noD.prior)) === '{"moneda":{"$in":["USD","EUR"]}}', noD.reason);
}

console.log("D. build_project.js");
const ENVF = "." + "env";
function project(files) {
  const proj = fs.mkdtempSync(path.join(tmp, "proyecto-"));
  const pdir = path.join(proj, "src", "DMS", "01_demo");
  fs.mkdirSync(path.join(pdir, "operations", "mongo"), { recursive: true });
  fs.mkdirSync(path.join(pdir, "dataFAST"), { recursive: true });
  fs.writeFileSync(path.join(proj, "src", "DMS", "module.yaml"), "tool: dataFAST\nengines: [mongo]\ndatabase: demo\n"); // N8N-MULTIPROYECTO
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(pdir, "operations", "mongo", name), text);
  const rows = Object.keys(files).map((f, i) => `${f.replace(/\.mongodb$/, "")},${i + 1},,3`).join("\n");
  fs.writeFileSync(path.join(pdir, "dataFAST", "blueprint.csv"), `operationName,processStage,dependencies,retryAttempts\n${rows}\n`);
  return proj;
}
process.env.PROJECT_CODE = "DEMO";
{
  const proj = project({
    "01_pagos.mongodb": HEADER({ cadence: "semanal (lunes)" }) + BODY(),
    "02_resumen.mongodb": HEADER({ params: "ninguno", cadence: "fin de mes", prior: "ninguno" }) + BODY("").replace(/const D = .*\n/, ""),
    "03_vieja.mongodb": "// 03_vieja  v1.0.0\n// Parámetros: MONEDAS\n" + BODY("").replace(/const D = .*\n/, ""),
  });
  const res = build({ project: proj, process: null, check: false });
  check("sin errores; un aviso por la cabecera vieja", res.errors.length === 0 && res.warnings.filter((w) => /03_vieja.*forma anterior/.test(w)).length === 1, res.errors.join("; ") + res.warnings.join("; "));
  const fileOf = (rel) => (Object.entries(res.files).find(([f]) => f.endsWith(rel)) || [])[1];
  const doc = JSON.parse(fileOf("Datafastprocess.json"))[0];
  check("la cadencia de cada operación va a Datafastprocess (la vieja, diaria)",
    doc.operations.map((o) => o.cadence).join("|") === "semanal (lunes)|fin de mes|diaria", doc.operations.map((o) => o.cadence).join("|"));
  const ex = JSON.parse(fileOf(path.join("workflows", "DEMO_DMS_01_demo.json")));
  const to = (n, i = 0) => ((ex.connections[n] || { main: [] }).main[i] || []).map((x) => x.node).join();
  const set = ex.nodes.find((n) => n.name === "Set_RunDate");
  check("ejecutor: MongoDB_UpdateToRunning → Set_RunDate → Switch_RouteOperation", to("MongoDB_UpdateToRunning") === "Set_RunDate" && to("Set_RunDate") === "Switch_RouteOperation");
  check("Set_RunDate es un Set 3.4 con una asignación D de texto", !!set && set.type === "n8n-nodes-base.set" && set.typeVersion === 3.4
    && set.parameters.assignments.assignments.length === 1 && set.parameters.assignments.assignments[0].name === "D" && set.parameters.assignments.assignments[0].type === "string");
  if (set) {
    const D = (date) => n8nEval(set.parameters.assignments.assignments[0].value, { Code_PrepareRunning: { operationConfig: { operationSpecificDate: date } } });
    check('D desde operationSpecificDate "2026-11-02" (la llamada con fecha)', D("2026-11-02") === "2026-11-02T00:00:00.000Z", D("2026-11-02"));
    check("D desde la hora ISO (la llamada sin fecha): el día en UTC", D("2026-11-02T23:59:10.123Z") === "2026-11-02T00:00:00.000Z");
    check("D con una fecha no válida: vacío, sin romper las operaciones que no usan D", D("no-es-fecha") === "" && D(undefined) === "");
  }
  check("rama de 01_pagos: Switch → borrado previo → operación → cierre del log", to("Switch_RouteOperation", 0) === "MongoDB_01_pagos_BorradoPrevio"
    && to("MongoDB_01_pagos_BorradoPrevio") === "MongoDB_01_pagos" && to("MongoDB_01_pagos") === "Code_CalculateDuration");
  check("rama de 02_resumen: sin borrado previo", to("Switch_RouteOperation", 1) === "MongoDB_02_resumen");
  const t1 = JSON.parse(fileOf(path.join("test", "01_pagos.json")));
  check("prueba de 01_pagos: Trigger_Manual → Set_RunDate → borrado previo → operación",
    t1.nodes.map((n) => n.name).join() === "Trigger_Manual,Set_RunDate,MongoDB_01_pagos_BorradoPrevio,MongoDB_01_pagos"
      && t1.connections.Trigger_Manual.main[0][0].node === "Set_RunDate" && t1.connections.Set_RunDate.main[0][0].node === "MongoDB_01_pagos_BorradoPrevio"
      && t1.connections.MongoDB_01_pagos_BorradoPrevio.main[0][0].node === "MongoDB_01_pagos", t1.nodes.map((n) => n.name).join());
  const tset = t1.nodes.find((n) => n.name === "Set_RunDate");
  check("Set_RunDate de la prueba: la fecha de ejemplo de la operación, fija (se cambia en n8n)", tset && tset.parameters.assignments.assignments[0].value === "2026-11-01T00:00:00.000Z");
  const strip = (n) => JSON.stringify({ ...n, id: undefined, position: undefined });
  check("el borrado previo y la operación son los mismos en el ejecutor y en la prueba", ["MongoDB_01_pagos_BorradoPrevio", "MongoDB_01_pagos"]
    .every((name) => strip(ex.nodes.find((n) => n.name === name)) === strip(t1.nodes.find((n) => n.name === name))));
  const t2 = JSON.parse(fileOf(path.join("test", "02_resumen.json")));
  check("prueba de una operación sin D ni borrado: Trigger_Manual → operación", t2.nodes.map((n) => n.name).join() === "Trigger_Manual,MongoDB_02_resumen");
  const again = build({ project: proj, process: null, check: false });
  check("determinista", JSON.stringify(again.files) === JSON.stringify(res.files));
}
{
  const proj = project({ "01_pagos.mongodb": HEADER({ cadence: "catálogo" }) + BODY() });
  const r = build({ project: proj, process: null, check: false });
  check("Cadencia catálogo: error de build_project.js", r.errors.some((e) => /catálogo.*no es un valor válido/.test(e)), r.errors.join("; "));
  const proj2 = project({ "01_pagos.mongodb": HEADER({ prior: "pagos { day: NO_EXISTE }" }) + BODY() });
  const r2 = build({ project: proj2, process: null, check: false });
  check("borrado previo que no se puede escribir: error, y ese proceso no genera nada", r2.errors.some((e) => /no se puede evaluar/.test(e)) && Object.keys(r2.files).length === 0, r2.errors.join("; "));
}
{
  // Por la línea de órdenes: con un error de la cabecera no se escribe ningún archivo
  const { execFileSync } = require("child_process");
  const proj = project({ "01_pagos.mongodb": HEADER({ prior: "pagos {}" }) + BODY() });
  let code = 0, out = "";
  try { out = execFileSync("node", [path.join(root, "deploy", "build", "build_project.js"), "--project", proj], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, PROJECT_CODE: "DEMO" } }); }
  catch (e) { code = e.status; out = (e.stdout || "") + (e.stderr || ""); }
  check("build_project.js con Borrado previo vacío: sale con 1 y no escribe", code === 1 && /filtro vacío/.test(out)
    && !fs.existsSync(path.join(proj, "src", "DMS", "01_demo", "dataFAST", "Datafastprocess.json")), out);
}

console.log("E. dataFAST: la cadencia en Code_PreExpandLogs (código real)");
{
  const dfast = JSON.parse(fs.readFileSync(path.join(root, "workflows", "core", "dataFAST.json"), "utf8"));
  const src = dfast.nodes.find((n) => n.name === "Code_PreExpandLogs").parameters.jsCode;
  const run = (operationDate, operations) => {
    const $ = (n) => ({ first: () => ({ json: n === "Code_InitParams" ? { operationDate, triggeredBy: "t" } : {} }) });
    try {
      return new Function("$input", "$", "$execution", src)({ first: () => ({ json: { processName: "p", operations } }) }, $, { id: "9" });
    } catch (e) { return e; }
  };
  const ops = [
    { operationName: "a" },
    { operationName: "b", cadence: "diaria" },
    { operationName: "c", cadence: "semanal (lunes)" },
    { operationName: "d", cadence: "fin de mes" },
    { operationName: "e", cadence: "semanal (lunes)", isActive: false },
  ];
  const st = (items) => items.map((i) => `${i.json.operationName}:${i.json.status}`).join(" ");
  const mon = run("2026-11-30", ops); // lunes y último día de noviembre
  check("lunes 30 de noviembre: diaria, semanal (lunes) y fin de mes corren", st(mon) === "a:PENDING b:PENDING c:PENDING d:PENDING e:SKIPPED", st(mon));
  check("las que corren llevan skipReason null (el insert toma los campos del primer ítem)", mon.every((i) => "skipReason" in i.json) && mon[0].json.skipReason === null);
  check("isActive false: skipReason isActive: false", mon[4].json.skipReason === "isActive: false");
  const tue = run("2026-12-01", ops);
  check("martes 1 de diciembre: la semanal y la de fin de mes quedan SKIPPED", st(tue) === "a:PENDING b:PENDING c:SKIPPED d:SKIPPED e:SKIPPED", st(tue));
  check("skipReason dice por qué", tue[2].json.skipReason === "cadencia semanal (lunes): 2026-12-01 es martes"
    && tue[3].json.skipReason === "cadencia fin de mes: 2026-12-01 no es el último día del mes", `${tue[2].json.skipReason} | ${tue[3].json.skipReason}`);
  const iso = run("2026-11-30T23:30:00.000Z", ops);
  check("operationDate con hora (la llamada sin fecha): el día en UTC", st(iso) === st(mon), st(iso));
  check("29 de febrero de 2028 es fin de mes; el 28 no", run("2028-02-29", [ops[3]])[0].json.status === "PENDING" && run("2028-02-28", [ops[3]])[0].json.status === "SKIPPED");
  check("domingo y semanal (domingo); sábado y semanal (sábado)", run("2026-11-29", [{ operationName: "x", cadence: "semanal (domingo)" }])[0].json.status === "PENDING"
    && run("2026-11-28", [{ operationName: "x", cadence: "semanal (sábado)" }])[0].json.status === "PENDING");
  const unknown = run("2026-11-30", [{ operationName: "x", cadence: "catálogo" }]);
  check("cadencia desconocida en Datafastprocess: error (la rechaza el orquestador)", unknown instanceof Error && /cadencia desconocida.*catálogo/.test(unknown.message), String(unknown));
  const badDate = run("no-es-fecha", [{ operationName: "x", cadence: "fin de mes" }]);
  check("fecha no válida con una cadencia que no es diaria: error", badDate instanceof Error && /no es una fecha/.test(badDate.message));
  check("fecha no válida y todo diario: corre como antes", st(run("no-es-fecha", [ops[0]])) === "a:PENDING");
  const err = dfast.connections.Code_PreExpandLogs.main[1] || [];
  check("el error de Code_PreExpandLogs sale por Respond_Rejected_PreExpandLogs", err.some((x) => x.node === "Respond_Rejected_PreExpandLogs"));
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
