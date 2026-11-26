#!/usr/bin/env node
/**
 * test_dfa_build_project.js — prueba local de build_project.js (plan INTEGRACION-DFA, D12 e I5).
 *
 * Trabaja sobre copias de pruebas/proyecto_dfa en un directorio temporal. No toca n8n ni MongoDB.
 * Uso: node pruebas/validacion_repo/test_dfa_build_project.js
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.resolve(__dirname, "..", "..");
const BUILD = path.join(root, "collections", "scripts", "build_project.js");
const FIXTURE = path.join(root, "tests", "proyecto_dfa");
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };

function copyFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dfa-build-"));
  fs.cpSync(FIXTURE, dir, { recursive: true, filter: (src) => !src.includes(`${path.sep}.deploy`) });
  return dir;
}
function run(project, ...args) {
  try {
    return { code: 0, out: execFileSync("node", [BUILD, "--project", project, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) };
  } catch (e) {
    return { code: e.status, out: (e.stdout || "") + (e.stderr || "") };
  }
}
const proc = (p, ...rest) => path.join(p, "src", "DMS", ...rest);

console.log("A. El proyecto de prueba versionado está al día");
{
  const r = run(FIXTURE, "--check");
  check("--check sobre pruebas/proyecto_dfa", r.code === 0, r.out);
}

console.log("B. Lo que sale de la carpeta y del blueprint");
{
  const p = copyFixture();
  const doc = JSON.parse(fs.readFileSync(proc(p, "01_base_demo", "dataFAST", "Datafastprocess.json"), "utf8"))[0];
  check("processName = carpeta del proceso", doc.processName === "01_base_demo");
  check("moduleName = carpeta del módulo", doc.moduleName === "DMS");
  check("operaciones en el orden de operations/mongo/", doc.operations.map((o) => o.operationName).join() === "01_normaliza,02_enriquece");
  check("dependencias del blueprint", JSON.stringify(doc.operations[1].dependencies) === '["01_normaliza"]');
  check("sin valores de ambiente ni fechas", !("webhookUrl" in doc) && !("createAt" in doc) && !("updateAt" in doc));
  check("enteros tipados (EJSON)", doc.moduleStage.$numberInt === "1");
  const wf = JSON.parse(fs.readFileSync(proc(p, "01_base_demo", "dataFAST", "workflows", "DMS_01_base_demo.json"), "utf8"));
  check("ejecutor con el nodo de entrada que reconoce el ErrorHandler", wf.nodes.some((n) => n.name === "Webhook_ReceiveSingleOp" && n.parameters.path === "01_base_demo"));
  check("ejecutor con la credencial de ejemplo (la cambia el despliegue)", wf.nodes.filter((n) => n.credentials).every((n) => n.credentials.mongoDb.id === "1"));
  const again = run(p);
  check("regenerar no cambia nada (ids deterministas)", again.code === 0 && !again.out.includes("↻"), again.out);
}

console.log("C. Comprobación cruzada filas ↔ operaciones");
{
  const p = copyFixture();
  fs.writeFileSync(proc(p, "01_base_demo", "operations", "mongo", "03_sin_fila.mongodb"), "// sin fila\n");
  let r = run(p);
  check("operación sin fila: error", r.code === 1 && /03_sin_fila.mongodb no tiene fila/.test(r.out), r.out);
  fs.unlinkSync(proc(p, "01_base_demo", "operations", "mongo", "03_sin_fila.mongodb"));
  fs.unlinkSync(proc(p, "01_base_demo", "operations", "mongo", "02_enriquece.mongodb"));
  r = run(p);
  check("fila sin operación: error", r.code === 1 && /"02_enriquece" no tiene operación/.test(r.out), r.out);
  fs.mkdirSync(proc(p, "01_base_demo", "operations", "mongo", "02_enriquece"));
  fs.writeFileSync(proc(p, "01_base_demo", "operations", "mongo", "02_enriquece", "a_tasas.mongodb"), "// pieza a\n");
  r = run(p);
  check("una operación compuesta (carpeta) cuenta como una fila", r.code === 0, r.out);
}

console.log("D. Columnas del blueprint");
{
  const p = copyFixture();
  const csv = proc(p, "01_base_demo", "dataFAST", "blueprint.csv");
  const original = fs.readFileSync(csv, "utf8");
  fs.writeFileSync(csv, original.replace("processDescription\n", "processDescription,webhookUrl\n").replace("INTEGRACION-DFA\n", "INTEGRACION-DFA,http://x/webhook/y\n"));
  let r = run(p);
  check("webhookUrl en el blueprint: error", r.code === 1 && /"webhookUrl" no va en blueprint.csv/.test(r.out), r.out);
  fs.writeFileSync(csv, original.replace("operationName,", "processName,operationName,").replace("01_normaliza,aggregation", "otro_nombre,01_normaliza,aggregation").replace("02_enriquece,aggregation", ",02_enriquece,aggregation"));
  r = run(p);
  check("processName distinto de la carpeta: error", r.code === 1 && /no coincide con la carpeta/.test(r.out), r.out);
  fs.writeFileSync(csv, original.replace("02_enriquece,aggregation,2,01_normaliza", "02_enriquece,aggregation,2,99_inexistente"));
  r = run(p);
  check("dependencia inexistente: error (reglas de generate_process_json)", r.code === 1 && /99_inexistente/.test(r.out), r.out);
  fs.writeFileSync(csv, original.replace("DailyExecution", "Batch"));
  r = run(p);
  check("batch sin batchSize: error del schema", r.code === 1 && /batch/.test(r.out), r.out);
}

console.log("E. processName único en el proyecto");
{
  const p = copyFixture();
  fs.cpSync(proc(p, "01_base_demo"), path.join(p, "src", "OTRO", "01_base_demo"), { recursive: true });
  const r = run(p);
  check("dos módulos con el mismo proceso: error", r.code === 1 && /repetido en src\/DMS\/01_base_demo y src\/OTRO\/01_base_demo/.test(r.out), r.out);
}

console.log("F. --check");
{
  const p = copyFixture();
  const wf = proc(p, "02_resumen_demo", "dataFAST", "workflows", "DMS_02_resumen_demo.json");
  fs.writeFileSync(wf, fs.readFileSync(wf, "utf8").replace("Code_PrepareRunning", "Code_Editado"));
  let r = run(p, "--check");
  check("generado editado a mano: falla", r.code === 1 && /DMS_02_resumen_demo.json \(difiere/.test(r.out), r.out);
  run(p);
  const csv = proc(p, "02_resumen_demo", "dataFAST", "blueprint.csv");
  fs.writeFileSync(csv, fs.readFileSync(csv, "utf8").replace(",1,0,true,DailyExecution", ",1,3,true,DailyExecution"));
  r = run(p, "--check");
  check("blueprint cambiado sin regenerar: falla", r.code === 1 && /Datafastprocess.json \(difiere/.test(r.out), r.out);
  fs.writeFileSync(path.join(path.dirname(wf), "viejo.json"), "{}\n");
  run(p);
  r = run(p, "--check");
  check("ejecutor sobrante: falla", r.code === 1 && /viejo.json \(sobra/.test(r.out), r.out);
  const before = fs.readFileSync(csv, "utf8");
  run(p, "--check");
  check("--check no escribe", fs.readFileSync(csv, "utf8") === before);
}

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
