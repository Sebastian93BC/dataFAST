#!/usr/bin/env node
/**
 * test_dfa_build_project.js — prueba local de build_project.js (plan INTEGRACION-DFA, D12 e I5).
 *
 * Trabaja sobre copias de tests/proyecto_dfa en un directorio temporal. No toca n8n ni MongoDB.
 * El proyecto de prueba tiene PROJECT_CODE DEMO (T51): se pasa como variable de entorno.
 * Uso: node tests/offline/test_dfa_build_project.js
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.resolve(__dirname, "..", "..");
const BUILD = path.join(root, "deploy", "build", "build_project.js");
const FIXTURE = path.join(root, "tests", "proyecto_dfa");
let total = 0, fails = 0;
const check = (label, cond, detail = "") => { total++; if (cond) console.log(`  ✔ ${label}`); else { fails++; console.log(`  ✘ ${label} ${detail}`); } };

function copyFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dfa-build-"));
  fs.cpSync(FIXTURE, dir, { recursive: true, filter: (src) => !src.includes(`${path.sep}.deploy`) });
  return dir;
}
// Entorno sin PROJECT_CODE heredado; code === null: sin la variable (la toma del archivo de variables, si lo hay)
function run(project, ...args) {
  return runWith("DEMO", project, ...args);
}
function runWith(code, project, ...args) {
  const env = { ...process.env };
  delete env.PROJECT_CODE;
  if (code !== null) env.PROJECT_CODE = code;
  try {
    return { code: 0, out: execFileSync("node", [BUILD, "--project", project, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env }) };
  } catch (e) {
    return { code: e.status, out: (e.stdout || "") + (e.stderr || "") };
  }
}
const proc = (p, ...rest) => path.join(p, "src", "DMS", ...rest);

console.log("A. El proyecto de prueba versionado está al día");
{
  const r = run(FIXTURE, "--check");
  check("--check sobre tests/proyecto_dfa", r.code === 0, r.out);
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
  const wf = JSON.parse(fs.readFileSync(proc(p, "01_base_demo", "dataFAST", "workflows", "DEMO_DMS_01_base_demo.json"), "utf8"));
  check("ejecutor <PROJECT_CODE>_<módulo>_<proceso> (T51)", wf.name === "DEMO_DMS_01_base_demo", wf.name);
  check("ejecutor con el nodo de entrada que reconoce el ErrorHandler", wf.nodes.some((n) => n.name === "Webhook_ReceiveSingleOp" && n.parameters.path === "01_base_demo"));
  check("la ruta del webhook sigue siendo el processName, sin el código", wf.nodes.find((n) => n.name === "Webhook_ReceiveSingleOp").parameters.path === "01_base_demo");
  const test = JSON.parse(fs.readFileSync(proc(p, "01_base_demo", "dataFAST", "test", "01_normaliza.json"), "utf8"));
  check("prueba <PROJECT_CODE>_<módulo>_<proceso>_test_<operación> (T51)", test.name === "DEMO_DMS_01_base_demo_test_01_normaliza", test.name);
  check("ejecutor con la credencial de ejemplo (la cambia el despliegue)", wf.nodes.filter((n) => n.credentials).every((n) => n.credentials.mongoDb.id === "1"));
  // CABECERA-GENERADOR: la cabecera de 01_normaliza dice D, semanal (lunes) y base_demo { day: D }
  check("cadencia de la cabecera en Datafastprocess (semanal (lunes) y diaria)", doc.operations.map((o) => o.cadence).join("|") === "semanal (lunes)|diaria");
  check("ejecutor con Set_RunDate y el borrado previo de 01_normaliza en su rama", wf.nodes.some((n) => n.name === "Set_RunDate")
    && wf.connections.Switch_RouteOperation.main[0][0].node === "MongoDB_01_normaliza_BorradoPrevio");
  check("prueba de 01_normaliza con Set_RunDate y el borrado previo", test.nodes.map((n) => n.name).join() === "Trigger_Manual,Set_RunDate,MongoDB_01_normaliza_BorradoPrevio,MongoDB_01_normaliza");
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

  // retryAttempts es obligatoria (RETRY-OBLIGATORIA): con 0 dataFAST rechaza todo reintento, y eso no lo decide una celda vacía
  const dpFile = proc(p, "01_base_demo", "dataFAST", "Datafastprocess.json");
  const dpBefore = fs.readFileSync(dpFile, "utf8");
  fs.writeFileSync(csv, original.replace("02_enriquece,aggregation,2,01_normaliza,1,1,true", "02_enriquece,aggregation,2,01_normaliza,1,,true"));
  r = run(p);
  check("retryAttempts vacío: error con la fila y la operación", r.code === 1 && /fila 3: falta retryAttempts \(02_enriquece\)/.test(r.out), r.out);
  check("y no escribe nada", fs.readFileSync(dpFile, "utf8") === dpBefore);
  fs.writeFileSync(csv, original.trim().split("\n").map((l) => { const c = l.split(","); c.splice(5, 1); return c.join(","); }).join("\n") + "\n");
  r = run(p);
  check("sin la columna retryAttempts: error en cada fila", r.code === 1 && (r.out.match(/falta retryAttempts/g) || []).length === 2, r.out);
  fs.writeFileSync(csv, original.replace("02_enriquece,aggregation,2,01_normaliza,1,1,true", "02_enriquece,aggregation,2,01_normaliza,1,tres,true"));
  r = run(p);
  check("retryAttempts que no es un entero: error (antes quedaba en 0 en silencio)", r.code === 1 && /retryAttempts "tres" \(02_enriquece\) debe ser un entero/.test(r.out), r.out);
  fs.writeFileSync(csv, original.replace("01_normaliza,aggregation,1,,1,3,true", "01_normaliza,aggregation,1,,1,0,true"));
  r = run(p);
  const zero = JSON.parse(fs.readFileSync(dpFile, "utf8"))[0].operations[0].retryAttempts;
  check("retryAttempts 0 escrito: vale (ningún reintento, a propósito)", r.code === 0 && zero.$numberInt === "0", r.out + JSON.stringify(zero));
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
  const wf = proc(p, "02_resumen_demo", "dataFAST", "workflows", "DEMO_DMS_02_resumen_demo.json");
  fs.writeFileSync(wf, fs.readFileSync(wf, "utf8").replace("Code_PrepareRunning", "Code_Editado"));
  let r = run(p, "--check");
  check("generado editado a mano: falla", r.code === 1 && /DEMO_DMS_02_resumen_demo.json \(difiere/.test(r.out), r.out);
  run(p);
  const csv = proc(p, "02_resumen_demo", "dataFAST", "blueprint.csv");
  fs.writeFileSync(csv, fs.readFileSync(csv, "utf8").replace(",1,3,true,DailyExecution", ",1,2,true,DailyExecution"));
  r = run(p, "--check");
  check("blueprint cambiado sin regenerar: falla", r.code === 1 && /Datafastprocess.json \(difiere/.test(r.out), r.out);
  run(p);
  fs.writeFileSync(path.join(path.dirname(wf), "viejo.json"), "{}\n");
  r = run(p, "--check");
  check("ejecutor sobrante: falla", r.code === 1 && /viejo.json \(sobra/.test(r.out), r.out);
  check("--check no lo borra", fs.existsSync(path.join(path.dirname(wf), "viejo.json")));
  r = run(p);
  check("al generar se borra y se dice", r.code === 0 && !fs.existsSync(path.join(path.dirname(wf), "viejo.json")) && /✖ .*viejo.json \(borrado/.test(r.out), r.out);
  const before = fs.readFileSync(csv, "utf8");
  run(p, "--check");
  check("--check no escribe", fs.readFileSync(csv, "utf8") === before);
}

console.log("G. El código del proyecto (PROJECT_CODE, T51)");
{
  const ENVF = "." + "env"; // el archivo de variables del proyecto
  let p = copyFixture();
  const listing = () => fs.readdirSync(proc(p, "01_base_demo", "dataFAST", "workflows")).join();
  const before = listing();
  let r = runWith(null, p);
  check("sin PROJECT_CODE: error y no escribe nada", r.code === 1 && /falta PROJECT_CODE/.test(r.out) && listing() === before, r.out);
  r = runWith(null, p, "--check");
  check("sin PROJECT_CODE, --check también falla", r.code === 1 && /falta PROJECT_CODE/.test(r.out), r.out);
  r = runWith("sb7", p);
  check("código que no cumple la regla de la plantilla: error", r.code === 1 && /PROJECT_CODE "sb7"/.test(r.out) && listing() === before, r.out);
  r = runWith("DEMO_X", p);
  check("código con guion bajo: error", r.code === 1 && /PROJECT_CODE "DEMO_X"/.test(r.out), r.out);

  fs.writeFileSync(path.join(p, ENVF), "# variables del proyecto\nPROJECT_CODE=DEMO\nLOCAL__ENVIRONMENT=local\n");
  r = runWith(null, p, "--check");
  check("lo toma de la línea sin prefijo del archivo de variables", r.code === 0, r.out);
  fs.writeFileSync(path.join(p, ENVF), "LOCAL__PROJECT_CODE=DEMO\n");
  r = runWith(null, p);
  check("solo con prefijo de rama: error (es el mismo en todas las ramas)", r.code === 1 && /LOCAL__PROJECT_CODE/.test(r.out), r.out);
  fs.writeFileSync(path.join(p, ENVF), "PROJECT_CODE=\"SB7\"\n");
  r = runWith("DEMO", p, "--check");
  check("la variable de entorno gana al archivo", r.code === 0, r.out);

  // AJUSTES-PILOTO, P6: sin archivo de variables (un clon recién hecho), project_code de .copier-answers.yml
  p = copyFixture();
  const COPIER = path.join(p, ".copier-answers.yml");
  fs.writeFileSync(COPIER, "# Changes here will be overwritten by Copier\n_commit: abc1234\nproject_code: DEMO\nproject_name: demo\n");
  r = runWith(null, p, "--check");
  check("sin archivo de variables: el código sale de .copier-answers.yml", r.code === 0 && /PROJECT_CODE DEMO/.test(r.out), r.out);
  fs.writeFileSync(path.join(p, ENVF), "PROJECT_CODE=DEMO\n");
  r = runWith(null, p, "--check");
  check("archivo de variables y .copier-answers.yml iguales: vale", r.code === 0, r.out);
  fs.writeFileSync(path.join(p, ENVF), "PROJECT_CODE=SB7\n");
  r = runWith(null, p, "--check");
  check("archivo de variables y .copier-answers.yml distintos: error que nombra los dos", r.code === 1
    && /PROJECT_CODE=SB7 y \.copier-answers\.yml dice project_code: DEMO/.test(r.out), r.out);
  r = runWith("DEMO", p, "--check");
  check("la variable de entorno manda sobre los dos", r.code === 0, r.out);
  fs.rmSync(path.join(p, ENVF));
  fs.writeFileSync(COPIER, "project_code: 'demo'\n");
  r = runWith(null, p, "--check");
  check("un project_code que no cumple la regla: error que dice de dónde sale", r.code === 1 && /PROJECT_CODE "demo" \(de \.copier-answers\.yml/.test(r.out), r.out);
  fs.rmSync(COPIER);
  r = runWith(null, p, "--check");
  check("sin ninguno de los tres: el error nombra también .copier-answers.yml", r.code === 1 && /falta PROJECT_CODE/.test(r.out) && /\.copier-answers\.yml/.test(r.out), r.out);

  p = copyFixture();
  r = runWith("SB7", p);
  const names = fs.readdirSync(proc(p, "01_base_demo", "dataFAST", "workflows"));
  check("otro código: ejecutor con ese código y se borra el anterior", r.code === 0 && names.join() === "SB7_DMS_01_base_demo.json"
    && /✖ .*DEMO_DMS_01_base_demo.json \(borrado/.test(r.out), names.join() + r.out);
  const test = JSON.parse(fs.readFileSync(proc(p, "02_resumen_demo", "dataFAST", "test", "01_resume.json"), "utf8"));
  check("prueba con ese código", test.name === "SB7_DMS_02_resumen_demo_test_01_resume", test.name);
}

console.log("F. La base operativa: database de module.yaml o process.yaml (N8N-MULTIPROYECTO)");
{
  let p = copyFixture();
  const dpFile = proc(p, "01_base_demo", "dataFAST", "Datafastprocess.json");
  const doc = JSON.parse(fs.readFileSync(dpFile, "utf8"))[0];
  check("Datafastprocess.json lleva projectCode y la database del module.yaml", doc.projectCode === "DEMO" && doc.database === "demo", JSON.stringify([doc.projectCode, doc.database]));
  const before = fs.readFileSync(dpFile, "utf8");
  const modYaml = proc(p, "module.yaml");
  const original = fs.readFileSync(modYaml, "utf8");
  fs.rmSync(modYaml);
  let r = run(p);
  check("sin module.yaml: error que dice qué falta, y no escribe", r.code === 1 && /falta src\/DMS\/module\.yaml/.test(r.out) && fs.readFileSync(dpFile, "utf8") === before, r.out);
  fs.writeFileSync(modYaml, original.replace(/^database:.*\n/m, ""));
  r = run(p);
  check("sin database: error", r.code === 1 && /src\/DMS\/module\.yaml: falta database/.test(r.out), r.out);
  fs.writeFileSync(modYaml, original.replace(/^database:.*$/m, "database: dataFAST"));
  r = run(p);
  check("database: dataFAST (la de control): error", r.code === 1 && /es el nombre de la base de control/.test(r.out), r.out);
  fs.writeFileSync(modYaml, original.replace(/^database:.*$/m, "database: bad.name"));
  r = run(p);
  check("database con un punto: error", r.code === 1 && /database "bad\.name" no vale/.test(r.out), r.out);
  fs.writeFileSync(modYaml, original.replace(/^tool:.*$/m, "tool: dagster"));
  r = run(p);
  check("tool de otra herramienta con dataFAST/blueprint.csv: error", r.code === 1 && /declara tool: dagster/.test(r.out), r.out);
  fs.writeFileSync(modYaml, original.replace(/^database:.*$/m, 'database: "pagos"   # con comillas y comentario'));
  r = run(p);
  const quoted = JSON.parse(fs.readFileSync(dpFile, "utf8"))[0].database;
  check("comillas y comentario: la base sin ellos", r.code === 0 && quoted === "pagos", quoted + r.out);
  fs.writeFileSync(modYaml, original);
  fs.writeFileSync(proc(p, "02_resumen_demo", "process.yaml"), "tool: dataFAST\nengines: [mongo]\ndatabase: resumen\n");
  r = run(p);
  const d1 = JSON.parse(fs.readFileSync(dpFile, "utf8"))[0].database;
  const d2 = JSON.parse(fs.readFileSync(proc(p, "02_resumen_demo", "dataFAST", "Datafastprocess.json"), "utf8"))[0].database;
  check("un process.yaml manda en su proceso; los demás, el module.yaml", r.code === 0 && d1 === "demo" && d2 === "resumen", `${d1} ${d2} ${r.out}`);
  fs.writeFileSync(proc(p, "02_resumen_demo", "process.yaml"), "tool: dataFAST\nengines: [mongo]\n");
  r = run(p);
  check("un process.yaml sustituye entero al module.yaml: sin database, error", r.code === 1 && /02_resumen_demo\/process\.yaml: falta database/.test(r.out), r.out);
}

console.log("H. Un proyecto sin procesos (AJUSTES-PILOTO, P1)");
{
  const p = copyFixture();
  fs.rmSync(path.join(p, "src", "DMS"), { recursive: true });
  let r = run(p);
  check("sin procesos: aviso y sale con 0", r.code === 0 && /ningún proceso de dataFAST en src\//.test(r.out) && /0 proceso\(s\)/.test(r.out), r.out);
  r = run(p, "--check");
  check("--check sin procesos: aviso y sale con 0", r.code === 0 && /ningún proceso de dataFAST/.test(r.out) && /0 proceso\(s\) al día/.test(r.out), r.out);
  r = run(p, "--process", "src/DMS/01_base_demo");
  check("un --process que no existe sigue siendo error", r.code === 1 && /no es un proceso de dataFAST/.test(r.out), r.out);
}

console.log("I. --process con las tres formas de deploy.py (AVISOS-DESPLIEGUE, P3)");
{
  const p = copyFixture();
  for (const form of ["02_resumen_demo", "DMS/02_resumen_demo", "src/DMS/02_resumen_demo", "./src/DMS/02_resumen_demo/", path.join(p, "src", "DMS", "02_resumen_demo")]) {
    const r = run(p, "--process", form, "--check");
    check(`--process ${form.startsWith("/") ? "<ruta absoluta>" : form}: solo ese proceso`, r.code === 0 && /1 proceso\(s\) al día/.test(r.out), r.out);
  }
  let r = run(p, "--process", "01_transactions", "--check");
  check("un nombre que no existe: dice las tres formas y lista los procesos", r.code === 1
    && /--process: 01_transactions no es un proceso de dataFAST del proyecto\. Vale el nombre \(01_transactions\), <módulo>\/<proceso> \(DMS\/01_transactions\) o src\/<módulo>\/<proceso>\. Procesos del proyecto: DMS\/01_base_demo, DMS\/02_resumen_demo, DMS\/03_compuesta_demo\./.test(r.out), r.out);
  // El mismo nombre en dos módulos: el nombre solo no basta (y el processName repetido ya es un error del proyecto)
  fs.cpSync(path.join(p, "src", "DMS"), path.join(p, "src", "MER"), { recursive: true });
  r = run(p, "--process", "02_resumen_demo", "--check");
  check("un nombre en dos módulos: pide <módulo>/<proceso>", r.code === 1 && /--process: 02_resumen_demo está en 2 módulos \(DMS\/02_resumen_demo, MER\/02_resumen_demo\): di cuál con <módulo>\/<proceso>/.test(r.out), r.out);
}

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
