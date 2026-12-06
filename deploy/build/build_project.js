#!/usr/bin/env node
/**
 * build_project.js — genera los artefactos de dataFAST de un proyecto de template-data-flow-automation
 * (plan INTEGRACION-DFA, D12 e I5). El proceso es la fuente del blueprint:
 *
 *   src/<módulo>/<proceso>/
 *     operations/mongo/NN_nombre.mongodb   una operación por archivo (o una carpeta NN_nombre/ si es compuesta, D4)
 *     dataFAST/blueprint.csv               solo lo que la carpeta no dice (etapas, dependencias, tipo, lotes…)
 *     dataFAST/Datafastprocess.json           GENERADO: el documento de Datafastprocess, sin valores de ambiente
 *     dataFAST/workflows/<CÓDIGO>_<módulo>_<proceso>.json   GENERADO: el ejecutor del proceso, con el nodo de
 *                                          cada operación
 *     dataFAST/test/<operación>.json        GENERADO: workflow de prueba de la operación (disparador manual + el
 *                                          mismo nodo), <CÓDIGO>_<módulo>_<proceso>_test_<operación>; lo despliega
 *                                          deploy.py --only test
 *
 * <CÓDIGO> es PROJECT_CODE (decisión T51 de la plantilla): la variable de entorno; si no está, la línea sin prefijo
 * de rama del .env del proyecto, donde la pone la plantilla (no es secreto, T39); y si no hay .env (un clon recién
 * hecho), project_code de .copier-answers.yml, la respuesta que dio la plantilla al generar el proyecto
 * (AJUSTES-PILOTO, P6). Si el .env y .copier-answers.yml dicen códigos distintos, es un error. Si falta, no se genera
 * nada. Al escribir se borran de dataFAST/workflows/ y dataFAST/test/ los .json que ya no genera ningún blueprint
 * (p. ej. los de nombre anterior a T51), y se dice cuáles.
 *
 * La forma n8n de cada operación sale de operations/mongo/ con adapt_operation.js (OPERACIONES-N8N) y solo vive en
 * esos dos generados. Si una operación todavía no se adapta sola, el ejecutor lleva el nodo vacío de siempre y se
 * avisa del motivo.
 *
 * La cabecera de cada operación (CABECERA-GENERADOR, estándar de la plantilla): su Cadencia va a la operación en
 * Datafastprocess (cadence; dataFAST marca SKIPPED las que no tocan ese día), su Borrado previo es un nodo delante del
 * de la operación y su D, la fecha de la corrida, sale del nodo Set_RunDate. Una cabecera vieja o sin esas líneas da
 * aviso y toma diaria y ninguno; un valor que no vale (catálogo, un filtro vacío…) es un error.
 *
 * De la carpeta salen processName (nombre de la carpeta del proceso), moduleName (la del módulo) y los
 * nombres de las operaciones. Un proceso es de dataFAST si tiene dataFAST/blueprint.csv.
 *
 * La base operativa (N8N-MULTIPROYECTO) sale de la línea `database` del process.yaml del proceso o, si no tiene,
 * del module.yaml de su módulo (estándar de la plantilla: un process.yaml sustituye entero al module.yaml). Es
 * obligatoria, con `tool: dataFAST`, y va a Datafastprocess.json junto con projectCode (el PROJECT_CODE): el
 * despliegue elige con ella la credencial de los nodos de las operaciones, y los documentos de la base de control
 * dicen de qué proyecto son. Es el nombre lógico, el mismo en todas las ramas; el prefijo de `local` lo pone el
 * despliegue.
 *
 * Lo generado es igual en todas las ramas: no lleva webhookUrl, createAt, updateAt, IDs de credencial ni
 * de workflow. La webhookUrl y las fechas las pone el despliegue (deploy/deploy.py) al sembrar
 * Datafastprocess; las credenciales y el errorWorkflow, al parchear la copia que despliega.
 *
 * Uso:
 *   node deploy/build/build_project.js --project <raíz del proyecto> [--process <proceso>|<módulo>/<proceso>|src/<módulo>/<proceso>] [--check]
 *   --check  regenera en memoria y compara con lo versionado; sale con 1 si algo difiere (un generado
 *            editado a mano, o un blueprint u operación cambiados sin regenerar). No escribe nada.
 *
 * No conecta a MongoDB ni a n8n.
 */

const fs = require("fs");
const path = require("path");
const { validateProcess, toEjson, readCsvFile, toInt, str, schemaPath } = require("./generate_process_json");
const { buildExecutorWorkflow, buildOperationTestWorkflow } = require("./build_executor");
const { adaptOperation, readHeader } = require("./adapt_operation");
const { composeOperation, compositeHeader } = require("./compose_operation");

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
// La regla de project_code en el copier.yml de la plantilla
const PROJECT_CODE_RULE = /^[A-Z][A-Z0-9]{1,9}$/;
const OPERATION_EXT = /\.(mongodb|js|json)$/i;
// Base operativa de module.yaml/process.yaml: letras, números, _ y -, como un nombre de base de MongoDB sin
// sorpresas; la de control se llama dataFAST y no puede ser la de un módulo
const DATABASE_RULE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/;
const CONTROL_DATABASE = "dataFAST";
const TOOL = "dataFAST";

function parseArgs(argv) {
  const opts = { project: null, process: null, check: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--project") opts.project = argv[++i];
    else if (a === "--process") opts.process = argv[++i];
    else if (a === "--check") opts.check = true;
    else throw new Error(`Opción desconocida: ${a}`);
  }
  if (!opts.project) throw new Error("Uso: node deploy/build/build_project.js --project <raíz> [--process <proceso>|<módulo>/<proceso>|src/<módulo>/<proceso>] [--check]");
  opts.project = path.resolve(opts.project);
  if (!fs.existsSync(path.join(opts.project, "src"))) throw new Error(`${opts.project} no tiene carpeta src/: ¿es la raíz del proyecto?`);
  return opts;
}

/**
 * project_code de .copier-answers.yml (la respuesta que dio la plantilla al generar el proyecto), o "" si no hay.
 */
function readCopierProjectCode(projectRoot) {
  const file = path.join(projectRoot, ".copier-answers.yml");
  if (!fs.existsSync(file)) return "";
  return String(readToolYaml(file).project_code || "").trim();
}

/**
 * Código del proyecto (T51): PROJECT_CODE de la variable de entorno; si no está, la línea sin prefijo del .env del
 * proyecto; si tampoco, project_code de .copier-answers.yml (AJUSTES-PILOTO, P6). Lanza un error si falta, si el .env
 * y .copier-answers.yml no coinciden o si no cumple la regla de la plantilla. Del .env solo se lee esa línea.
 */
function readProjectCode(projectRoot, env = process.env) {
  let value = (env.PROJECT_CODE || "").trim();
  let where = "la variable de entorno PROJECT_CODE";
  const envFile = path.join(projectRoot, ".env");
  const copier = readCopierProjectCode(projectRoot);
  const prefixed = [];
  if (!value && fs.existsSync(envFile)) {
    where = "el .env del proyecto";
    for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
      const m = line.trim().match(/^(?:export\s+)?(?:([A-Za-z0-9_]+?)__)?PROJECT_CODE=(.*)$/);
      if (!m) continue;
      let v = m[2].trim();
      if (v.length >= 2 && v[0] === v[v.length - 1] && `"'`.includes(v[0])) v = v.slice(1, -1);
      if (m[1]) prefixed.push(`${m[1]}__PROJECT_CODE`);
      else value = v.trim();
    }
  }
  if (!value && prefixed.length) {
    throw new Error(`PROJECT_CODE solo está con prefijo de rama en el .env (${prefixed.join(", ")}): es el mismo en todas las ramas y va sin prefijo, PROJECT_CODE=<código>. No se genera nada.`);
  }
  if (value && where === "el .env del proyecto" && copier && copier !== value) {
    throw new Error(`el .env del proyecto dice PROJECT_CODE=${value} y .copier-answers.yml dice project_code: ${copier}: uno de los dos está mal. Es el código con el que la plantilla generó el proyecto; corrige el .env. No se genera nada.`);
  }
  if (!value && copier) {
    value = copier;
    where = ".copier-answers.yml (project_code)";
  }
  if (!value) {
    throw new Error("falta PROJECT_CODE, el código del proyecto que va delante del nombre de sus workflows (T51). " +
      "La plantilla lo pone en el .env del proyecto, sin prefijo de rama (PROJECT_CODE=SB7), y en .copier-answers.yml (project_code); también vale como variable de entorno. No se genera nada.");
  }
  if (!PROJECT_CODE_RULE.test(value)) {
    throw new Error(`PROJECT_CODE "${value}" (de ${where}) no vale: solo mayúsculas y números, de 2 a 10 caracteres, empezando por letra (la regla de la plantilla). No se genera nada.`);
  }
  return value;
}

/**
 * Lee un module.yaml o process.yaml (formato provisional de la plantilla): solo las claves de primer nivel con valor
 * escalar o lista en línea (`engines: [mongo]`). Sin dependencias: lo demás se ignora. Devuelve { clave: valor }.
 */
function readToolYaml(file) {
  const out = {};
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = raw.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
    if (!m) continue;
    let v = m[2];
    // Comentario al final, fuera de comillas
    let q = null;
    for (let i = 0; i < v.length; i++) {
      const c = v[i];
      if (q) { if (c === q) q = null; continue; }
      if (c === '"' || c === "'") q = c;
      else if (c === "#" && (i === 0 || /\s/.test(v[i - 1]))) { v = v.slice(0, i); break; }
    }
    v = v.trim();
    const unquote = (x) => (x.length >= 2 && x[0] === x[x.length - 1] && `"'`.includes(x[0]) ? x.slice(1, -1) : x);
    if (/^\[.*\]$/.test(v)) out[m[1]] = v.slice(1, -1).split(",").map((x) => unquote(x.trim())).filter(Boolean);
    else out[m[1]] = unquote(v);
  }
  return out;
}

/**
 * Herramienta y base del proceso: su process.yaml o, si no tiene, el module.yaml de su módulo.
 * Devuelve { database, source, errors }.
 */
function readProcessConfig(proc) {
  const label = `src/${proc.moduleName}/${proc.processName}`;
  const candidates = [path.join(proc.dir, "process.yaml"), path.join(path.dirname(proc.dir), "module.yaml")];
  const file = candidates.find((f) => fs.existsSync(f));
  if (!file) {
    return { database: null, source: null, errors: [`${label}: falta src/${proc.moduleName}/module.yaml (o un process.yaml en el proceso) con tool: ${TOOL} y database: <base del módulo>. dataFAST lo necesita para saber en qué base trabajan sus operaciones (N8N-MULTIPROYECTO).`] };
  }
  const source = path.relative(path.dirname(path.dirname(path.dirname(proc.dir))), file);
  const cfg = readToolYaml(file);
  const errors = [];
  const tool = String(cfg.tool || "");
  if (!tool) errors.push(`${source}: falta tool (${TOOL} para un proceso con dataFAST/blueprint.csv).`);
  else if (tool.toLowerCase() !== TOOL.toLowerCase()) {
    errors.push(`${source}: declara tool: ${tool}, pero ${label} tiene dataFAST/blueprint.csv. O el proceso es de ${TOOL} (tool: ${TOOL}, en un process.yaml si su módulo usa otra), o sobra su carpeta dataFAST/.`);
  }
  const database = typeof cfg.database === "string" ? cfg.database : "";
  if (!database) {
    errors.push(`${source}: falta database, la base en la que trabajan las operaciones del módulo, con su nombre real y sin el prefijo de local (database: payments). Es obligatoria con tool: ${TOOL}.`);
  } else if (database.toLowerCase() === CONTROL_DATABASE.toLowerCase()) {
    errors.push(`${source}: database: ${database} es el nombre de la base de control de dataFAST; la de un módulo tiene que ser otra.`);
  } else if (!DATABASE_RULE.test(database)) {
    errors.push(`${source}: database "${database}" no vale: letras, números, _ y -, empezando por letra o número, hasta 48 caracteres.`);
  }
  return { database: errors.length ? null : database, source, errors };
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

/**
 * Construye el documento de Datafastprocess de un proceso. Devuelve { doc, errors, warnings }.
 * projectCode: el PROJECT_CODE (los documentos de la base de control dicen de qué proyecto son).
 */
function buildProcessDoc(proc, schema, projectCode) {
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

  const config = readProcessConfig(proc);
  errors.push(...config.errors);
  const doc = {
    processName: proc.processName,
    processType: "DailyExecution",
    moduleName: proc.moduleName,
    moduleStage: 1,
    version: 1,
    projectCode,
    database: config.database || "",
    createBy: DEFAULT_AUTHOR,
    updateBy: DEFAULT_AUTHOR,
    operations: [],
  };
  const seen = {};
  // Cabecera de cada operación de la carpeta (Cadencia, Borrado previo, Parámetros): sus avisos y errores se dan aquí
  const headers = {};
  for (const o of listOperations(proc.dir)) {
    const h = operationHeader(proc, o, label);
    if (!h) continue;
    headers[o.name] = h;
    errors.push(...h.errors);
    warnings.push(...h.warnings);
  }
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
    // retryAttempts es obligatoria (decisión del usuario, 2026-12-01): con 0 dataFAST rechaza todo reintento (409),
    // y una celda vacía no puede decidirlo en silencio
    const retry = str(data.retryAttempts);
    if (!retry) {
      errors.push(`${label}, fila ${rowNumber}: falta retryAttempts (${operationName}). Es obligatoria: cuántos reintentos manuales admite la operación; 0 = ninguno, dataFAST rechaza cualquier reintento con 409 (docs/guides/blueprint.md).`);
    } else if (!/^\d+$/.test(retry)) {
      errors.push(`${label}, fila ${rowNumber}: retryAttempts "${retry}" (${operationName}) debe ser un entero ≥ 0.`);
    }
    doc.operations.push({
      operationName,
      operationType: str(data.operationType) || "aggregation",
      processStage: toInt(data.processStage, 1),
      dependencies: str(data.dependencies).split(",").map((d) => d.trim()).filter(Boolean),
      parallelBatchCount: toInt(data.parallelBatchCount, 1),
      retryAttempts: /^\d+$/.test(retry) ? parseInt(retry, 10) : 0,
      isActive: !(isActive === "false" || isActive === "0"),
      cadence: headers[operationName] ? headers[operationName].cadence : "diaria",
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

  if (config.database) validateProcess({ ...doc, ...DEPLOY_FIELDS }, schema, errors, warnings);
  return { doc, errors, warnings, label, headers };
}

/**
 * Cabecera de una operación: la del archivo, o la de cada pieza de una compuesta, que tienen que declarar la misma
 * cadencia (compose_operation.js). Un .json no tiene cabecera: diaria, sin aviso. null si no hay qué leer.
 */
function operationHeader(proc, o, label) {
  const opsDir = path.join(proc.dir, "operations", "mongo");
  const file = path.join(opsDir, o.file);
  if (o.composite) return compositeHeader(file, `${label}/operations/mongo/${o.file}`);
  if (!/\.(mongodb|js)$/i.test(file)) return null;
  return readHeader(fs.readFileSync(file, "utf8"), `${label}/operations/mongo/${o.file}`);
}

/**
 * Nodo n8n de cada operación del proceso: { operationName -> nodo }, los nodos que van delante (su borrado previo, o
 * en una compuesta las piezas anteriores con los suyos) y fechas de ejemplo de D, los avisos de las que no se adaptan y
 * los errores del contrato (borrado previo que no se puede escribir, otra base, una compuesta mal escrita).
 */
function adaptOperations(proc, doc, headers = {}) {
  const label = `src/${proc.moduleName}/${proc.processName}`;
  const files = Object.fromEntries(listOperations(proc.dir).map((o) => [o.name, o.file]));
  const nodes = {};
  const priors = {};
  const runDates = {};
  const warnings = [];
  const errors = [];
  for (const op of doc.operations) {
    if (!files[op.operationName]) continue;
    const file = path.join(proc.dir, "operations", "mongo", files[op.operationName]);
    const opts = { operationName: op.operationName, credentials: PLACEHOLDER_CREDENTIALS,
      sourceLabel: `${label}/operations/mongo/${files[op.operationName]}`, header: headers[op.operationName] };
    // Una compuesta (carpeta con piezas a_, b_…): un nodo por pieza, en cadena (AJUSTES-PILOTO, P3)
    const composite = fs.statSync(file).isDirectory();
    const r = composite ? composeOperation(file, opts) : adaptOperation(file, opts);
    warnings.push(...r.warnings);
    errors.push(...(r.errors || []));
    if (r.node) {
      nodes[op.operationName] = r.node;
      const before = composite ? r.chain : [r.prior].filter(Boolean);
      if (before.length) priors[op.operationName] = before;
      if (r.runDate) runDates[op.operationName] = r.runDate;
    } else if (!(r.errors || []).length) warnings.push(`${label}: ${op.operationName} queda con el nodo vacío: ${r.reason}.`);
  }
  return { nodes, priors, runDates, warnings, errors };
}

/** Archivos que deben existir para un proceso: { ruta absoluta -> contenido }, y avisos. */
function renderProcess(proc, doc, schema, projectCode, headers) {
  const rootSpec = { bsonType: "object", properties: schema.properties };
  const outDir = path.join(proc.dir, "dataFAST");
  const { nodes, priors, runDates, warnings, errors } = adaptOperations(proc, doc, headers);
  const executor = buildExecutorWorkflow(doc, PLACEHOLDER_CREDENTIALS, { deterministic: true, operationNodes: nodes, priorNodes: priors, projectCode });
  const files = {
    [path.join(outDir, "Datafastprocess.json")]: JSON.stringify([toEjson(doc, rootSpec)], null, 2) + "\n",
    [path.join(outDir, "workflows", `${executor.name}.json`)]: JSON.stringify(executor, null, 2) + "\n",
  };
  for (const [operationName, node] of Object.entries(nodes)) {
    const test = buildOperationTestWorkflow(doc, node, operationName, { projectCode, prior: priors[operationName], runDate: runDates[operationName] });
    files[path.join(outDir, "test", `${operationName}.json`)] = JSON.stringify(test, null, 2) + "\n";
  }
  return { files, warnings, errors };
}

/**
 * El proceso de --process, en cualquiera de las formas que acepta deploy.py --process (AVISOS-DESPLIEGUE, P3): el
 * nombre (01_transactions), <módulo>/<proceso> o src/<módulo>/<proceso>, también como ruta absoluta o con ./ delante.
 */
function selectProcess(arg, procs, project) {
  const all = procs.map((p) => `${p.moduleName}/${p.processName}`).sort();
  const known = all.length ? all.join(", ") : "ninguno";
  const forms = "Vale el nombre (01_transactions), <módulo>/<proceso> (DMS/01_transactions) o src/<módulo>/<proceso>";
  const byPath = procs.filter((p) => p.dir === path.resolve(project, arg));
  if (byPath.length === 1) return byPath[0];
  let key = String(arg).replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
  if (key.startsWith("src/")) key = key.slice(4);
  const found = key.includes("/")
    ? procs.filter((p) => `${p.moduleName}/${p.processName}` === key)
    : procs.filter((p) => p.processName === key);
  if (found.length === 1) return found[0];
  if (found.length > 1) {
    throw new Error(`--process: ${arg} está en ${found.length} módulos (${found.map((p) => `${p.moduleName}/${p.processName}`).join(", ")}): `
      + "di cuál con <módulo>/<proceso>.");
  }
  throw new Error(`--process: ${arg} no es un proceso de dataFAST del proyecto. ${forms}. Procesos del proyecto: ${known}.`);
}

function build(opts) {
  const projectCode = readProjectCode(opts.project);
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8")).$jsonSchema;
  let procs = findProcesses(opts.project);
  // Un proyecto recién generado no tiene procesos todavía (AJUSTES-PILOTO, P1): no hay nada que generar ni que
  // comprobar, y eso no es un error (el despliegue general no depende de los procesos)
  if (procs.length === 0 && !opts.process) {
    return { files: {}, built: [], errors: [], projectCode, leftovers: [],
      warnings: [`ningún proceso de dataFAST en src/ (ninguna carpeta <módulo>/<proceso>/dataFAST/blueprint.csv): nada que generar.`] };
  }

  const errors = [];
  const warnings = [];
  // processName es la clave única de Datafastprocess y da las rutas de webhook: único en todo el proyecto
  const byName = {};
  for (const p of procs) (byName[p.processName] = byName[p.processName] || []).push(`src/${p.moduleName}/${p.processName}`);
  for (const [name, where] of Object.entries(byName)) {
    if (where.length > 1) errors.push(`processName "${name}" repetido en ${where.join(" y ")}: es la clave única de Datafastprocess. Renombra una de las carpetas.`);
  }

  if (opts.process) procs = [selectProcess(opts.process, procs, opts.project)];

  const files = {};
  const built = [];
  for (const proc of procs) {
    const r = buildProcessDoc(proc, schema, projectCode);
    errors.push(...r.errors);
    warnings.push(...r.warnings);
    if (r.errors.length === 0) {
      const rendered = renderProcess(proc, r.doc, schema, projectCode, r.headers);
      warnings.push(...rendered.warnings);
      errors.push(...rendered.errors);
      if (rendered.errors.length) continue;
      Object.assign(files, rendered.files);
      built.push(r);
    }
  }
  return { files, built, errors, warnings, projectCode, leftovers: leftovers(opts.project, built, files) };
}

/** .json de dataFAST/workflows/ y dataFAST/test/ de los procesos generados que ya no genera ningún blueprint. */
function leftovers(projectRoot, built, files) {
  const out = [];
  for (const r of built) {
    for (const sub of ["workflows", "test"]) {
      const dir = path.join(projectRoot, "src", r.doc.moduleName, r.doc.processName, "dataFAST", sub);
      if (!fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir).sort()) {
        const full = path.join(dir, f);
        if (f.endsWith(".json") && !files[full]) out.push(full);
      }
    }
  }
  return out;
}

function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (e) { console.error("❌ " + e.message); process.exit(1); }
  let result;
  try { result = build(opts); } catch (e) { console.error("❌ " + e.message); process.exit(1); }
  const { files, built, errors, warnings, projectCode } = result;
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
    // Generados sobrantes en dataFAST/workflows/ y dataFAST/test/ (p. ej. tras renombrar el módulo o una
    // operación, o los de nombre anterior a T51)
    for (const full of result.leftovers) stale.push(`${rel(full)} (sobra: no lo genera ningún blueprint)`);
    if (stale.length) {
      // Por proceso, con el comando que lo regenera solo a él (AJUSTES-PILOTO, P3): regenerar el proyecto entero
      // tocaría procesos que no hacen falta
      const byProc = {};
      for (const s of stale) {
        const m = s.match(/^src\/([^/]+)\/([^/]+)\//);
        const key = m ? `src/${m[1]}/${m[2]}` : "";
        (byProc[key] = byProc[key] || []).push(s);
      }
      const short = (f) => { const r = path.relative(process.cwd(), f); return r && !r.startsWith("..") ? r : f; };
      const cmd = `node ${short(__filename)} --project ${short(opts.project) || "."}`;
      console.error(`❌ ${stale.length} generado(s) desactualizado(s) en ${Object.keys(byProc).length} proceso(s). Regenera cada uno y revisa el diff:`);
      for (const [proc, list] of Object.entries(byProc)) {
        console.error(proc ? `   ${proc}: ${cmd} --process ${proc}` : `   ${cmd}`);
        for (const s of list) console.error("     - " + s);
      }
      process.exit(1);
    }
    console.log(`✅ ${built.length} proceso(s) al día (PROJECT_CODE ${projectCode}).`);
    return;
  }

  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const changed = !fs.existsSync(file) || fs.readFileSync(file, "utf8") !== content;
    if (changed) fs.writeFileSync(file, content);
    console.log(`${changed ? "↻" : "✔"} ${rel(file)}`);
  }
  for (const full of result.leftovers) {
    fs.unlinkSync(full);
    console.log(`✖ ${rel(full)} (borrado: ya no lo genera ningún blueprint)`);
  }
  console.log(`✅ ${built.length} proceso(s) con PROJECT_CODE ${projectCode}${built.length ? ": " + built.map((r) => r.label).join(", ") : ""}`);
}

if (require.main === module) main();

module.exports = { build, readProjectCode, readCopierProjectCode, readToolYaml, readProcessConfig, findProcesses, listOperations, buildProcessDoc, adaptOperations,
  PLACEHOLDER_CREDENTIALS, FORBIDDEN_COLUMNS, DATABASE_RULE, CONTROL_DATABASE };
