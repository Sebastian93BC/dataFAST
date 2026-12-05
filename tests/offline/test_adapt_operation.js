#!/usr/bin/env node
/**
 * Prueba local de OPERACIONES-N8N: de la forma de desarrollo de una operación (operations/mongo/*.mongodb) al nodo
 * de n8n (deploy/build/adapt_operation.js), el ejecutor con ese nodo y el workflow de prueba con el mismo nodo.
 *
 * A. La operación de ejemplo (fixtures/operations/00_tasas_demo.mongodb, mismas construcciones que una real:
 *    Infinity dentro de $expr, $top, $lookup de los campos de creación, $merge T47) se adapta, y el pipeline que
 *    n8n construye al evaluar el nodo es el de la forma de desarrollo, salvo lo que dataFAST cambia a propósito:
 *    TOOL, RUN_ID, el subobjeto n8n del blame e Infinity -> { $toDouble: "Infinity" }.
 * B. Lo que no se puede adaptar da motivo, no un nodo malo: Infinity o Date en un filtro de consulta, un borrado
 *    previo escrito en el cuerpo, dos aggregate, una carpeta (compuesta), un .js. La constante D y la cabecera las
 *    prueba test_cabecera_generador.js (CABECERA-GENERADOR).
 * C. build_project.js: el ejecutor lleva MongoDB_<operación>, el workflow de prueba lleva el mismo nodo, y una
 *    operación que no se adapta deja el nodo vacío con aviso y sin workflow de prueba.
 * No toca n8n ni MongoDB.  Uso: node tests/offline/test_adapt_operation.js
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const root = path.resolve(__dirname, "..", "..");
const { adaptOperation } = require(path.join(root, "deploy", "build", "adapt_operation"));
const { build } = require(path.join(root, "deploy", "build", "build_project"));
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };
const CREDS = { mongoDb: { id: "1", name: "MongoDB_example" } };
const FIXTURE = path.join(__dirname, "fixtures", "operations", "00_tasas_demo.mongodb");

/** Evalúa el query del nodo como n8n: la expresión ={{ ... }} con $execution, $workflow y $('Set_RunDate'), y JSON.parse. */
function n8nPipeline(node, runDate = "2026-11-05T00:00:00.000Z") {
  const body = node.parameters.query.replace(/^=\{\{/, "").replace(/\}\}\s*$/, "");
  const $ = (name) => ({ first: () => ({ json: name === "Set_RunDate" ? { D: runDate } : {} }) });
  const text = new Function("$execution", "$workflow", "$", "return " + body)({ id: "EXE-1" }, { id: "WF-1", name: "wf" }, $);
  return JSON.parse(text);
}

/** La forma de desarrollo tal cual, ejecutada aparte: la colección y el pipeline de su aggregate en modo run. */
function devPipeline(file) {
  const calls = [];
  const cursor = { toArray: () => [] };
  const coll = (c) => ({ aggregate: (p) => { calls.push({ c, p }); return cursor; }, countDocuments: () => 0 });
  const dbo = { getSiblingDB: () => dbo, getCollection: coll };
  vm.runInNewContext(fs.readFileSync(file, "utf8"), { db: dbo, print() {}, printjson() {} });
  return JSON.parse(JSON.stringify(calls[0].p, (k, v) => (v === Infinity ? "__INF__" : v)));
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "adapt-op-"));
const op = (name, text) => { const f = path.join(tmp, name); fs.writeFileSync(f, text); return f; };

console.log("A. Operación de ejemplo: el pipeline en n8n es el de desarrollo, salvo lo que dataFAST cambia");
const r = adaptOperation(FIXTURE, { operationName: "00_tasas_demo", credentials: CREDS });
check("se adapta, sin avisos", !!r.node && r.warnings.length === 0, r.reason || JSON.stringify(r.warnings));
if (r.node) {
  const n = r.node;
  check("nodo MongoDB Aggregate sobre la colección de origen, con Always Output Data y la credencial de ejemplo",
    n.type === "n8n-nodes-base.mongoDb" && n.typeVersion === 1.1 && n.parameters.operation === "aggregate"
      && n.parameters.collection === "tasas_demo_raw" && n.alwaysOutputData === true && n.credentials.mongoDb.name === "MongoDB_example"
      && n.name === "MongoDB_00_tasas_demo");
  check("el query usa el envoltorio ={{ JSON.stringify(...) }}", /^=\{\{ JSON\.stringify\(\n/.test(n.parameters.query) && /\n\) \}\}$/.test(n.parameters.query));
  const got = n8nPipeline(n);
  const want = devPipeline(FIXTURE);
  // Lo que dataFAST cambia a propósito
  want[0].$match.$expr.$and[3].$lt[1] = { $toDouble: "Infinity" };
  const set = want[4].$set;
  set.userId.$ifNull[1] = set.userName.$ifNull[1] = set.lastUserId = set.lastUserName = "dataFAST";
  set.blame_00_tasas_demo.tool = "dataFAST";
  set.blame_00_tasas_demo.runId = { $literal: "EXE-1" };
  set.blame_00_tasas_demo.n8n = { workflow: "WF-1", workflowName: "wf", executionId: "EXE-1" };
  check("pipeline evaluado = forma de desarrollo + TOOL, RUN_ID, blame.n8n e Infinity convertido",
    JSON.stringify(got) === JSON.stringify(want), `\n    got:  ${JSON.stringify(got).slice(0, 300)}\n    want: ${JSON.stringify(want).slice(0, 300)}`);
  check("sin la conversión, JSON.stringify habría dejado null en el filtro (el defecto de la guía §1.3)",
    JSON.stringify([{ $lt: ["$tasa", Infinity] }]) === '[{"$lt":["$tasa",null]}]');
  check("el query lleva la conversión anotada en su cabecera", n.parameters.query.includes('Infinity → { $toDouble: "Infinity" }'));
  check("el $merge T47 llega intacto", JSON.stringify(got[got.length - 1].$merge.whenMatched[0].$set.tasa) === '"$$new.tasa"');
}

console.log("B. Lo que no se adapta da un motivo");
const base = fs.readFileSync(FIXTURE, "utf8");
const cases = [
  ["Infinity en un filtro de consulta", "01_a.mongodb", base.replace("{ $match: { $expr: { $and: [", "{ $match: { tasa: { $lt: Infinity } } },\n  { $match: { $expr: { $and: ["), /filtro de consulta/],
  ["Date en un filtro de consulta", "01_b.mongodb", base.replace("{ $match: { $expr: { $and: [", '{ $match: { fecha: new Date("2026-11-01T00:00:00Z") } },\n  { $match: { $expr: { $and: ['), /una fecha \(2026-11-01T00:00:00.000Z\) que no es la constante D/],
  ["borrado previo escrito en el cuerpo", "01_c.mongodb", base.replace("target.getCollection(SOURCE).aggregate([...PIPELINE, MERGE])", 'target.getCollection(TARGET).deleteMany({ dia: 1 });\n  target.getCollection(SOURCE).aggregate([...PIPELINE, MERGE])'), /deleteMany.*el borrado previo se declara en la cabecera/],
  ["dos aggregate", "01_d.mongodb", base + "\ndb.otra.aggregate([]);\n", /2 aggregate/],
  ["un undefined en el pipeline", "01_e.mongodb", base.replace("updatedAt: \"$$NOW\",\n      updatedBy", "updatedAt: undefined,\n      updatedBy"), /undefined/],
  ["NumberDecimal de mongosh", "01_f.mongodb", base.replace("{ $gt: [\"$tasa\", 0] }", '{ $gt: ["$tasa", NumberDecimal("0")] }'), /NumberDecimal/],
];
for (const [label, name, text, re] of cases) {
  const x = adaptOperation(op(name, text), { operationName: name, credentials: CREDS });
  check(`${label}: sin nodo, con motivo`, x.node === null && re.test(x.reason || ""), x.reason);
}
const dateExpr = adaptOperation(op("01_g.mongodb", base.replace('{ $gt: ["$tasa", 0] }', '{ $gt: ["$fecha", new Date("2026-11-01T00:00:00Z")] }')), { operationName: "g", credentials: CREDS });
// FORMA-DESARROLLO-T49: convertirla en { $toDate } dejaba la fecha de la corrida fija en el valor de ejemplo
check("Date que no es D dentro de $expr: sin nodo (quedaría fija)", dateExpr.node === null
  && /pipeline\[0\]\.\$match\.\$expr\.\$and\[2\]\.\$gt\[1\]: una fecha .*no es la constante D.*fija/.test(dateExpr.reason || ""), dateExpr.reason);
const runDate = adaptOperation(op("01_h.mongodb", base.replace("// Parámetros: MONEDAS <- constante", "// Parámetros: MONEDAS <- constante · D <- fecha de la corrida")
  .replace('const MONEDAS = ["USD", "EUR"];', 'const MONEDAS = ["USD", "EUR"];\nconst D = new Date("2026-11-01T00:00:00Z");')
  .replace('{ $gt: ["$tasa", 0] }', '{ $gte: ["$fecha", D] }')), { operationName: "h", credentials: CREDS });
check("la constante D del estándar dentro de $expr: se adapta y sale de Set_RunDate (CABECERA-GENERADOR)", !!runDate.node
  && JSON.stringify(n8nPipeline(runDate.node)[0].$match.$expr.$and[2]) === '{"$gte":["$fecha",{"$dateFromString":{"dateString":"2026-11-05T00:00:00.000Z"}}]}', runDate.reason);
fs.mkdirSync(path.join(tmp, "02_compuesta"));
check("operación compuesta (carpeta): sin nodo", adaptOperation(path.join(tmp, "02_compuesta"), { operationName: "x", credentials: CREDS }).node === null);
check(".js: sin nodo", adaptOperation(op("03_x.js", "1"), { operationName: "x", credentials: CREDS }).node === null);
const noTool = adaptOperation(op("04_t.mongodb", base.replace('const TOOL = "manual";', "").replace(/TOOL/g, '"manual"')), { operationName: "t", credentials: CREDS });
check("blame sin la constante TOOL: se adapta, con aviso", !!noTool.node && noTool.warnings.some((w) => /constante TOOL/.test(w)), JSON.stringify(noTool.warnings));

console.log("B2. Una operación que nombra otra base: error del contrato (AJUSTES-PILOTO, P7)");
const dbCases = [
  ["$merge a { db, coll }", base.replace("into: TARGET,", 'into: { db: "reportes", coll: TARGET },'), /\$merge: nombra la base "reportes" \(into: \{ db, coll \}\)/],
  ["$lookup desde { db, coll }", base.replace("from: TARGET, localField", 'from: { db: "otra", coll: TARGET }, localField'), /\$lookup: nombra la base "otra" \(from/],
  ["$out a { db, coll }", base.replace("target.getCollection(SOURCE).aggregate([...PIPELINE, MERGE])", 'target.getCollection(SOURCE).aggregate([...PIPELINE, { $out: { db: "copia", coll: "x" } }])'), /\$out: nombra la base "copia"/],
  ["$unionWith de { db, coll }", base.replace("target.getCollection(SOURCE).aggregate([...PIPELINE, MERGE])", 'target.getCollection(SOURCE).aggregate([{ $unionWith: { db: "vieja", coll: "y" } }, ...PIPELINE, MERGE])'), /\$unionWith: nombra la base "vieja"/],
  ["$unionWith anidado en un $facet", base.replace("target.getCollection(SOURCE).aggregate([...PIPELINE, MERGE])", 'target.getCollection(SOURCE).aggregate([{ $facet: { a: [{ $unionWith: { db: "vieja", coll: "y" } }] } }, ...PIPELINE, MERGE])'), /\$facet\.a\[0\]\.\$unionWith: nombra la base "vieja"/],
];
for (const [label, text, re] of dbCases) {
  const x = adaptOperation(op(`05_${label.replace(/\W+/g, "_")}.mongodb`, text), { operationName: "db", credentials: CREDS });
  check(`${label}: error del contrato, que cita la regla de una sola base`, x.node === null && x.errors.length === 1
    && re.test(x.errors[0]) && /una sola base, la database de su module\.yaml/.test(x.errors[0]), JSON.stringify(x.errors) + x.reason);
}
check("sin db (la colección en la base del módulo): se adapta igual", !!adaptOperation(op("05_sin_db.mongodb", base.replace("into: TARGET,", "into: { coll: TARGET },")), { operationName: "x", credentials: CREDS }).node);

console.log("C. build_project.js: ejecutor y workflow de prueba con el mismo nodo");
const proj = path.join(tmp, "proyecto");
const pdir = path.join(proj, "src", "DMS", "01_demo");
fs.mkdirSync(path.join(pdir, "operations", "mongo"), { recursive: true });
fs.mkdirSync(path.join(pdir, "dataFAST"), { recursive: true });
fs.writeFileSync(path.join(proj, "src", "DMS", "module.yaml"), "tool: dataFAST\nengines: [mongo]\ndatabase: demo\n"); // N8N-MULTIPROYECTO
fs.copyFileSync(FIXTURE, path.join(pdir, "operations", "mongo", "00_tasas_demo.mongodb"));
fs.writeFileSync(path.join(pdir, "operations", "mongo", "01_borra.mongodb"), cases[2][2].replace(/00_tasas_demo/g, "01_borra"));
fs.writeFileSync(path.join(pdir, "dataFAST", "blueprint.csv"), "operationName,processStage,dependencies,retryAttempts\n00_tasas_demo,1,,3\n01_borra,2,00_tasas_demo,3\n");
process.env.PROJECT_CODE = "DEMO"; // el código del proyecto (T51), delante del nombre de sus workflows
const res = build({ project: proj, process: null, check: false });
check("sin errores", res.errors.length === 0, res.errors.join("; "));
const fileOf = (rel) => Object.entries(res.files).find(([f]) => f.endsWith(rel));
const ex = JSON.parse(fileOf(path.join("workflows", "DEMO_DMS_01_demo.json"))[1]);
const testWf = fileOf(path.join("test", "00_tasas_demo.json"));
check("el ejecutor lleva MongoDB_00_tasas_demo y NoOp_01_borra_aggregation", ex.nodes.some((n) => n.name === "MongoDB_00_tasas_demo")
  && ex.nodes.some((n) => n.name === "NoOp_01_borra_aggregation" && n.type === "n8n-nodes-base.noOp"));
check("la rama del Switch lleva al nodo y el nodo cierra el log", ex.connections.Switch_RouteOperation.main[0][0].node === "MongoDB_00_tasas_demo"
  && ex.connections.MongoDB_00_tasas_demo.main[0][0].node === "Code_CalculateDuration");
check("hay workflow de prueba solo para la operación adaptada", !!testWf && !fileOf(path.join("test", "01_borra.json")));
check("aviso del nodo vacío con su motivo", res.warnings.some((w) => /01_borra queda con el nodo vacío: .*borrado previo/.test(w)), res.warnings.join("; "));
if (testWf) {
  const t = JSON.parse(testWf[1]);
  const strip = (n) => JSON.stringify({ ...n, id: undefined, position: undefined });
  const a = ex.nodes.find((n) => n.name === "MongoDB_00_tasas_demo");
  const b = t.nodes.find((n) => n.name === "MongoDB_00_tasas_demo");
  check("workflow de prueba: disparador manual conectado al nodo, inactivo, sin errorWorkflow",
    t.name === "DEMO_DMS_01_demo_test_00_tasas_demo" && t.active === false && t.nodes[0].type === "n8n-nodes-base.manualTrigger"
      && t.connections.Trigger_Manual.main[0][0].node === "MongoDB_00_tasas_demo" && !("errorWorkflow" in t.settings));
  check("el nodo de la prueba es idéntico al del ejecutor (salvo id y posición)", !!a && !!b && strip(a) === strip(b));
}
const again = build({ project: proj, process: null, check: false });
fs.writeFileSync(path.join(pdir, "operations", "mongo", "02_otra_base.mongodb"), dbCases[0][1].replace(/00_tasas_demo/g, "02_otra_base"));
fs.writeFileSync(path.join(pdir, "dataFAST", "blueprint.csv"), "operationName,processStage,dependencies,retryAttempts\n00_tasas_demo,1,,3\n01_borra,2,00_tasas_demo,3\n02_otra_base,3,,3\n");
const withDb = build({ project: proj, process: null, check: false });
check("build_project.js con una operación que nombra otra base: error, no genera", withDb.errors.some((e) => /02_otra_base\.mongodb: pipeline\[\d+\]\.\$merge: nombra la base "reportes"/.test(e)), withDb.errors.join("; "));
check("determinista: dos generaciones dan los mismos archivos", JSON.stringify(again.files) === JSON.stringify(res.files));
fs.rmSync(tmp, { recursive: true, force: true });

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
