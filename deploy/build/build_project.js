#!/usr/bin/env node
/**
 * build_project.js — genera los artefactos de dataFAST de un proyecto de template-data-flow-automation
 * (plan INTEGRACION-DFA, D12 e I5). El proceso es la fuente del blueprint:
 *
 *   src/<módulo>/<proceso>/
 *     operations/mongo/NN_nombre.mongodb   una operación por archivo (o una carpeta NN_nombre/ si es compuesta, D4)
 *     dataFAST/blueprint.csv               solo lo que la carpeta no dice (etapas, dependencias, tipo, lotes…)
 *     dataFAST/Datafastprocess.json           GENERADO: el documento de Datafastprocess, sin valores de ambiente
 *     dataFAST/workflows/<módulo>_<proceso>.json   GENERADO: el ejecutor del proceso, con el nodo de cada operación
 *     dataFAST/test/<operación>.json        GENERADO: workflow de prueba de la operación (disparador manual + el
 *                                          mismo nodo); lo despliega deploy.py --only test
 *
 * La forma n8n de cada operación sale de operations/mongo/ con adapt_operation.js (OPERACIONES-N8N) y solo vive en
 * esos dos generados. Si una operación todavía no se adapta sola, el ejecutor lleva el nodo vacío de siempre y se
 * avisa del motivo.
 *
 * De la carpeta salen processName (nombre de la carpeta del proceso), moduleName (la del módulo) y los
 * nombres de las operaciones. Un proceso es de dataFAST si tiene dataFAST/blueprint.csv.
 *
 * Lo generado es igual en todas las ramas: no lleva webhookUrl, createAt, updateAt, IDs de credencial ni
 * de workflow. La webhookUrl y las fechas las pone el despliegue (deploy/deploy.py) al sembrar
 * Datafastprocess; las credenciales y el errorWorkflow, al parchear la copia que despliega.
 *
 * Uso:
 *   node deploy/build/build_project.js --project <raíz del proyecto> [--process src/<módulo>/<proceso>] [--check]
 *   --check  regenera en memoria y compara con lo versionado; sale con 1 si algo difiere (un generado
 *            editado a mano, o un blueprint u operación cambiados sin regenerar). No escribe nada.
 *
 * No conecta a MongoDB ni a n8n.
 */

const fs = require("fs");
const path = require("path");
const { validateProcess, toEjson, readCsvFile, toInt, str, schemaPath } = require("./generate_process_json");
const { buildExecutorWorkflow, buildOperationTestWorkflow } = require("./build_executor");
const { adaptOperation } = require("./adapt_operation");

// Credencial de ejemplo, la misma de los workflows generales (D15): el despliegue la reemplaza en la copia
const PLACEHOLDER_CREDENTIALS = { mongoDb: { id: "1", name: "MongoDB_example" } };
// Valores que pone el despliegue; solo para validar contra el schema
const DEPLOY_FIELDS = { createAt: "2000-01-01T00:00:00.000Z", updateAt: "2000-01-01T00:00:00.000Z" };
const DEFAULT_AUTHOR = "dataFAST_build_project";

// Columnas de blueprint.csv. Las de operación van en cada fila; las de proceso pueden repetirse
// (se toma el primer valor no vacío y se avisa si otra fila lo contradice).
const OPERATION_COLUMNS = ["operationName", "operationType", "processStage", "dependencies", "parallelBatchCount", "retryAttempts", "isActive"];
const PROCESS_COLUMNS = ["processType", "moduleStage", "version", "collectionName", "batchSize", "processDescription"];
// Las dice la carpeta: se admiten solo si coinciden (compatibilidad con la planilla de siempre)
const FOLDER_COLUMNS = ["processName", "moduleName"];
// Son del ambiente o del generador: no van en el blueprint
const FORBIDDEN_COLUMNS = {
  webhookUrl: "depende del ambiente; el despliegue la calcula con el N8N_BASE_URL de la rama",
  createAt: "la pone el despliegue al sembrar", createdAt: "la pone el despliegue al sembrar",
  createBy: "la pone el generador", createdBy: "la pone el generador",
  updateAt: "la pone el despliegue", updateBy: "la pone el generador",
};
const INT_PROCESS_FIELDS = ["moduleStage", "version", "batchSize"];

const OPERATION_ENTRY = /^\d+[_-].+/; // NN_nombre[.ext] o carpeta NN_nombre/
const OPERATION_EXT = /\.(mongodb|js|json)$/i;

function parseArgs(argv) {
  const opts = { project: null, process: null, check: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--project") opts.project = argv[++i];
    else if (a === "--process") opts.process = argv[++i];
    else if (a === "--check") opts.check = true;
    else throw new Error(`Opción desconocida: ${a}`);
  }
  if (!opts.project) throw new Error("Uso: node deploy/build/build_project.js --project <raíz> [--process src/<módulo>/<proceso>] [--check]");
  opts.project = path.resolve(opts.project);
  if (!fs.existsSync(path.join(opts.project, "src"))) throw new Error(`${opts.project} no tiene carpeta src/: ¿es la raíz del proyecto?`);
  return opts;
}

/** Procesos de dataFAST del proyecto: src/<módulo>/<proceso>/dataFAST/blueprint.csv */
function findProcesses(projectRoot) {
  const src = path.join(projectRoot, "src");
  const found = [];
  for (const mod of fs.readdirSync(src, { withFileTypes: true })) {
    if (!mod.isDirectory() || mod.name.startsWith(".")) continue;
    const modDir = path.join(src, mod.name);
    for (const proc of fs.readdirSync(modDir, { withFileTypes: true })) {
      if (!proc.isDirectory() || proc.name.startsWith(".")) continue;
      const dir = path.join(modDir, proc.name);
      if (fs.existsSync(path.join(dir, "dataFAST", "blueprint.csv"))) {
        found.push({ moduleName: mod.name, processName: proc.name, dir });
      }
    }
  }
  return found.sort((a, b) => a.dir.localeCompare(b.dir));
}

/** Operaciones del proceso, en orden: archivos NN_*.mongodb|js|json o carpetas NN_* (compuestas). */
function listOperations(processDir) {
  const opsDir = path.join(processDir, "operations", "mongo");
  if (!fs.existsSync(opsDir)) return [];
  return fs.readdirSync(opsDir, { withFileTypes: true })
    .filter((e) => OPERATION_ENTRY.test(e.name) && (e.isDirectory() || OPERATION_EXT.test(e.name)))
    .map((e) => ({ name: e.isDirectory() ? e.name : e.name.replace(OPERATION_EXT, ""), composite: e.isDirectory(), file: e.name }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}

/** Construye el documento de Datafastprocess de un proceso. Devuelve { doc, errors, warnings }. */
function buildProcessDoc(proc, schema) {
  const errors = [];
  const warnings = [];
  const label = `src/${proc.moduleName}/${proc.processName}`;
  const csvPath = path.join(proc.dir, "dataFAST", "blueprint.csv");
  const [sheet] = readCsvFile(csvPath);
  const rows = sheet.rows.filter(({ data }) => Object.values(data).some((v) => v !== ""));

  const header = Object.keys(sheet.rows[0] ? sheet.rows[0].data : {});
  for (const col of header) {
    if (FORBIDDEN_COLUMNS[col]) errors.push(`${label}: la columna "${col}" no va en blueprint.csv (${FORBIDDEN_COLUMNS[col]}).`);
    else if (![...OPERATION_COLUMNS, ...PROCESS_COLUMNS, ...FOLDER_COLUMNS].includes(col)) {
      warnings.push(`${label}: columna "${col}" desconocida; se ignora.`);
    }
  }

  const doc = {
    processName: proc.processName,
    processType: "DailyExecution",
    moduleName: proc.moduleName,
    moduleStage: 1,
    version: 1,
    createBy: DEFAULT_AUTHOR,
    updateBy: DEFAULT_AUTHOR,
    operations: [],
  };
  const seen = {};
  for (const { rowNumber, data } of rows) {
    for (const col of FOLDER_COLUMNS) {
      if (str(data[col]) && str(data[col]) !== proc[col]) {
        errors.push(`${label}, fila ${rowNumber}: ${col} "${data[col]}" no coincide con la carpeta ("${proc[col]}"). Lo dice la carpeta: quita la columna o corrígela.`);
      }
    }
    for (const col of PROCESS_COLUMNS) {
      const v = str(data[col]);
      if (!v) continue;
      const value = INT_PROCESS_FIELDS.includes(col) ? toInt(v, NaN) : v;
      if (Number.isNaN(value)) { errors.push(`${label}, fila ${rowNumber}: ${col} "${v}" debe ser un entero.`); continue; }
      if (seen[col] === undefined) { seen[col] = value; doc[col] = value; }
      else if (seen[col] !== value) warnings.push(`${label}, fila ${rowNumber}: ${col} "${v}" distinto de la primera fila; se usa "${seen[col]}".`);
    }
    const operationName = str(data.operationName);
    if (!operationName) { errors.push(`${label}, fila ${rowNumber}: falta operationName.`); continue; }
    const isActive = str(data.isActive).toLowerCase();
    doc.operations.push({
      operationName,
      operationType: str(data.operationType) || "aggregation",
      processStage: toInt(data.processStage, 1),
      dependencies: str(data.dependencies).split(",").map((d) => d.trim()).filter(Boolean),
      parallelBatchCount: toInt(data.parallelBatchCount, 1),
      retryAttempts: toInt(data.retryAttempts, 0),
      isActive: !(isActive === "false" || isActive === "0"),
    });
  }

  // Comprobación cruzada filas <-> operaciones de la carpeta
  const ops = listOperations(proc.dir);
  const opNames = new Set(ops.map((o) => o.name));
  const rowNames = new Set(doc.operations.map((o) => o.operationName));
  for (const o of doc.operations) {
    if (!opNames.has(o.operationName)) {
      errors.push(`${label}: la fila "${o.operationName}" no tiene operación en operations/mongo/ (se espera ${o.operationName}.mongodb, .js, .json o la carpeta ${o.operationName}/).`);
    }
  }
  for (const o of ops) {
    if (!rowNames.has(o.name)) {
      errors.push(`${label}: la operación operations/mongo/${o.file} no tiene fila en blueprint.csv. Si es una pieza de otra operación, va dentro de la carpeta de esa operación (operación compuesta, D4).`);
    }
  }
  if (doc.operations.length === 0) errors.push(`${label}: blueprint.csv no tiene operaciones.`);

  validateProcess({ ...doc, ...DEPLOY_FIELDS }, schema, errors, warnings);
  return { doc, errors, warnings, label };
}

/** Nodo n8n de cada operación del proceso: { operationName -> nodo }, y los avisos de las que no se adaptan. */
function adaptOperations(proc, doc) {
  const label = `src/${proc.moduleName}/${proc.processName}`;
  const files = Object.fromEntries(listOperations(proc.dir).map((o) => [o.name, o.file]));
  const nodes = {};
  const warnings = [];
  for (const op of doc.operations) {
    if (!files[op.operationName]) continue;
    const file = path.join(proc.dir, "operations", "mongo", files[op.operationName]);
    const r = adaptOperation(file, { operationName: op.operationName, credentials: PLACEHOLDER_CREDENTIALS,
      sourceLabel: `${label}/operations/mongo/${files[op.operationName]}` });
    warnings.push(...r.warnings);
    if (r.node) nodes[op.operationName] = r.node;
    else warnings.push(`${label}: ${op.operationName} queda con el nodo vacío: ${r.reason}.`);
  }
  return { nodes, warnings };
}

/** Archivos que deben existir para un proceso: { ruta absoluta -> contenido }, y avisos. */
function renderProcess(proc, doc, schema) {
  const rootSpec = { bsonType: "object", properties: schema.properties };
  const outDir = path.join(proc.dir, "dataFAST");
  const { nodes, warnings } = adaptOperations(proc, doc);
  const executor = buildExecutorWorkflow(doc, PLACEHOLDER_CREDENTIALS, { deterministic: true, operationNodes: nodes });
  const files = {
    [path.join(outDir, "Datafastprocess.json")]: JSON.stringify([toEjson(doc, rootSpec)], null, 2) + "\n",
    [path.join(outDir, "workflows", `${executor.name}.json`)]: JSON.stringify(executor, null, 2) + "\n",
  };
  for (const [operationName, node] of Object.entries(nodes)) {
    const test = buildOperationTestWorkflow(doc, node, operationName);
    files[path.join(outDir, "test", `${operationName}.json`)] = JSON.stringify(test, null, 2) + "\n";
  }
  return { files, warnings };
}

function build(opts) {
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8")).$jsonSchema;
  let procs = findProcesses(opts.project);
  if (procs.length === 0) throw new Error(`No hay procesos de dataFAST en ${opts.project}/src (ninguna carpeta <módulo>/<proceso>/dataFAST/blueprint.csv).`);

  const errors = [];
  const warnings = [];
  // processName es la clave única de Datafastprocess y da las rutas de webhook: único en todo el proyecto
  const byName = {};
  for (const p of procs) (byName[p.processName] = byName[p.processName] || []).push(`src/${p.moduleName}/${p.processName}`);
  for (const [name, where] of Object.entries(byName)) {
    if (where.length > 1) errors.push(`processName "${name}" repetido en ${where.join(" y ")}: es la clave única de Datafastprocess. Renombra una de las carpetas.`);
  }

  if (opts.process) {
    const target = path.resolve(opts.project, opts.process);
    procs = procs.filter((p) => p.dir === target);
    if (procs.length === 0) throw new Error(`--process: ${opts.process} no es un proceso de dataFAST del proyecto.`);
  }

  const files = {};
  const built = [];
  for (const proc of procs) {
    const r = buildProcessDoc(proc, schema);
    errors.push(...r.errors);
    warnings.push(...r.warnings);
    if (r.errors.length === 0) {
      const rendered = renderProcess(proc, r.doc, schema);
      Object.assign(files, rendered.files);
      warnings.push(...rendered.warnings);
      built.push(r);
    }
  }
  return { files, built, errors, warnings };
}

function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (e) { console.error("❌ " + e.message); process.exit(1); }
  let result;
  try { result = build(opts); } catch (e) { console.error("❌ " + e.message); process.exit(1); }
  const { files, built, errors, warnings } = result;
  const rel = (f) => path.relative(opts.project, f);

  for (const w of warnings) console.log("⚠ " + w);
  if (errors.length > 0) {
    console.error(`❌ ${errors.length} error(es)${opts.check ? "" : "; no se escribe ningún archivo"}:`);
    for (const e of errors) console.error("   - " + e);
    process.exit(1);
  }

  if (opts.check) {
    const stale = [];
    for (const [file, content] of Object.entries(files)) {
      if (!fs.existsSync(file)) stale.push(`${rel(file)} (no existe)`);
      else if (fs.readFileSync(file, "utf8") !== content) stale.push(`${rel(file)} (difiere de lo que genera su blueprint)`);
    }
    // Generados sobrantes en dataFAST/workflows/ y dataFAST/test/ (p. ej. tras renombrar el módulo o una operación)
    for (const r of built) {
      for (const sub of ["workflows", "test"]) {
        const wfDir = path.join(opts.project, "src", r.doc.moduleName, r.doc.processName, "dataFAST", sub);
        if (!fs.existsSync(wfDir)) continue;
        for (const f of fs.readdirSync(wfDir)) {
          const full = path.join(wfDir, f);
          if (f.endsWith(".json") && !files[full]) stale.push(`${rel(full)} (sobra: no lo genera ningún blueprint)`);
        }
      }
    }
    if (stale.length) {
      console.error(`❌ ${stale.length} generado(s) desactualizado(s). Ejecuta build_project.js --project ${opts.project} y revisa el diff:`);
      for (const s of stale) console.error("   - " + s);
      process.exit(1);
    }
    console.log(`✅ ${built.length} proceso(s) al día.`);
    return;
  }

  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const changed = !fs.existsSync(file) || fs.readFileSync(file, "utf8") !== content;
    if (changed) fs.writeFileSync(file, content);
    console.log(`${changed ? "↻" : "✔"} ${rel(file)}`);
  }
  console.log(`✅ ${built.length} proceso(s): ${built.map((r) => r.label).join(", ")}`);
}

if (require.main === module) main();

module.exports = { build, findProcesses, listOperations, buildProcessDoc, adaptOperations, PLACEHOLDER_CREDENTIALS, FORBIDDEN_COLUMNS };
