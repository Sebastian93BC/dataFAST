#!/usr/bin/env node
/**
 * Genera el JSON (EJSON) de los documentos de Datafastprocess a partir de una
 * planilla con el formato de Process_template.xlsx (formato Sync_Blueprint):
 * una pestaña por proceso, fila 1 = encabezado, una fila por operacion.
 *
 * Transforma cada fila en un documento de Datafastprocess (reglas de defaults y
 * fechas del antiguo workflow Sidis_dataFast_Sync_Blueprint, ya eliminado) y
 * valida contra collections/schemas/Datafastprocess.schema.json (leido en tiempo
 * de ejecucion).
 *
 * Junto a la planilla de entrada (salida del prompt docs/guides/process-table-prompt.md;
 * ejemplo: docs/guides/process-template-example.xlsx) viven:
 *   Datafastprocess.json      salida: EJSON de Datafastprocess para revisar y dar de alta a mano
 *   workflows/*.json       salida: un ejecutor n8n por proceso, para importar a mano
 *                          (Workflows > Import from file). Ver build_executor.js.
 *
 * No conecta a MongoDB ni a n8n.
 *
 * Ejecucion:
 *   node deploy/build/generate_process_json.js ruta/a/planilla.xlsx
 *   node deploy/build/generate_process_json.js --input ruta/a/planilla.csv
 *     [--process NOMBRE] [--set NOMBRE.campo=valor] [--no-executors]
 *     [--out ruta.json] [--workflows-dir carpeta] [--base-url URL]
 *     [--project-code CÓDIGO] [--database BASE]
 *     (por defecto, las salidas van a la carpeta de la planilla)
 *
 * webhookUrl: si la planilla no la trae, se calcula como <base>/webhook/<ruta del processType> con --base-url
 * o, si no, la variable N8N_BASE_URL (docs/guides/environment-configuration.md). Sin ninguna, queda vacía y se avisa.
 *
 * projectCode (obligatorio, N8N-MULTIPROYECTO): el código del proyecto dueño de la base de control. Sale de la
 * columna projectCode, de --project-code o de la variable PROJECT_CODE. database (la base operativa del proceso, la
 * de su module.yaml) sale de la columna database o de --database; sin ella el despliegue no sabe qué credencial
 * llevan los nodos de las operaciones, y se avisa.
 *
 * --input, --out y --workflows-dir permiten leer y escribir fuera de este repo (I5 de INTEGRACION-DFA).
 * Para los proyectos de template-data-flow-automation, con un blueprint por proceso, se usa
 * build_project.js, que reutiliza las reglas de este archivo.
 *
 * Ejemplo de --set (campos que la planilla no contiene, p. ej. batch):
 *   --set Demo_Carga_Lotes.collectionName=RawDataCollection
 *   --set Demo_Carga_Lotes.batchSize=1000
 */

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { buildExecutorWorkflow } = require("./build_executor");

const repoRoot = path.resolve(__dirname, "..", "..");
const schemaPath = path.join(repoRoot, "collections", "schemas", "Datafastprocess.schema.json");

// Minimos de los campos enteros (mismo criterio que el Poka-Yoke del workflow)
const MIN = { moduleStage: 1, version: 1, processStage: 1, parallelBatchCount: 1, retryAttempts: 0 };

// Tipos de proceso del mapeo estándar (normal, batch, sequential dates, little, management)
const PROCESS_TYPES = ["DailyExecution", "Batch", "SequentialDates", "Little", "CollectionManagement"];

function fail(message) {
  console.error("❌ " + message);
  process.exit(1);
}

function parseArgs(argv) {
  const opts = { input: null, out: null, workflowsDir: null, baseUrl: process.env.N8N_BASE_URL || null, process: null, sets: [], executors: true,
    projectCode: process.env.PROJECT_CODE || null, database: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--no-executors") opts.executors = false;
    else if (arg === "--out") opts.out = path.resolve(argv[++i] || fail("--out requiere una ruta."));
    else if (arg === "--base-url") opts.baseUrl = argv[++i] || fail("--base-url requiere una URL.");
    else if (arg === "--project-code") opts.projectCode = argv[++i] || fail("--project-code requiere un código.");
    else if (arg === "--database") opts.database = argv[++i] || fail("--database requiere el nombre de la base.");
    else if (arg === "--input") opts.input = path.resolve(argv[++i] || fail("--input requiere una ruta."));
    else if (arg === "--workflows-dir") opts.workflowsDir = path.resolve(argv[++i] || fail("--workflows-dir requiere una carpeta."));
    else if (arg === "--process") opts.process = argv[++i] || fail("--process requiere un nombre.");
    else if (arg === "--set") opts.sets.push(argv[++i] || fail("--set requiere NOMBRE.campo=valor."));
    else if (arg.startsWith("--")) fail(`Opcion desconocida: ${arg}`);
    else if (!opts.input) opts.input = path.resolve(arg);
    else fail(`Solo se admite una planilla. Recibido: "${opts.input}" y "${arg}".`);
  }

  if (!opts.input) {
    fail("Uso: node deploy/build/generate_process_json.js ruta/a/planilla.xlsx [opciones]");
  }
  // Las salidas van junto a la planilla, salvo que se indiquen otras rutas
  opts.projectDir = path.dirname(opts.input);
  opts.out = opts.out || path.join(opts.projectDir, "Datafastprocess.json");
  opts.executorDir = opts.workflowsDir || path.join(opts.projectDir, "workflows");
  return opts;
}

// Los ejecutores llevan la credencial de ejemplo de los workflows generales: el despliegue
// (deploy/deploy.py) la cambia por la del ambiente, resuelta por nombre (docs/guides/environment-configuration.md).
const PLACEHOLDER_CREDENTIALS = { mongoDb: { id: "1", name: "MongoDB_example" } };
// Ruta del lanzador de cada processType (la misma tabla que deploy/deploy.py, LAUNCHER_PATHS)
const LAUNCHER_PATHS = {
  DailyExecution: "datafast-entry", SequentialDates: "datafast-entry", Batch: "batch-controller",
  Little: "datafast-little", CollectionManagement: "datafast-collection-management",
};

// ---------- Lectura del .xlsx sin dependencias (zip + XML con expresiones regulares) ----------

function unzipEntry(xlsx, entry) {
  try {
    return execFileSync("unzip", ["-p", xlsx, entry], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch (error) {
    return null; // entrada inexistente en el zip
  }
}

function decodeXml(text) {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, "&");
}

function attr(tag, name) {
  const match = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return match ? decodeXml(match[1]) : null;
}

function readSharedStrings(xlsx) {
  const xml = unzipEntry(xlsx, "xl/sharedStrings.xml");
  if (!xml) return [];
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((si) =>
    decodeXml([...si[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(""))
  );
}

function readSheetList(xlsx) {
  const workbook = unzipEntry(xlsx, "xl/workbook.xml");
  const rels = unzipEntry(xlsx, "xl/_rels/workbook.xml.rels");
  if (!workbook || !rels) fail(`No se puede leer ${xlsx}. ¿Es un .xlsx valido?`);

  const targets = {};
  for (const [tag] of rels.matchAll(/<Relationship\s[^>]*>/g)) {
    const target = attr(tag, "Target");
    targets[attr(tag, "Id")] = target.startsWith("/") ? target.slice(1) : "xl/" + target;
  }
  return [...workbook.matchAll(/<sheet\s[^>]*>/g)].map(([tag]) => ({
    name: attr(tag, "name"),
    path: targets[attr(tag, "r:id")],
  }));
}

function colIndex(ref) {
  let n = 0;
  for (const ch of ref.match(/^[A-Z]+/)[0]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function cellValue(tag, body, sharedStrings) {
  const type = attr(tag, "t");
  if (type === "inlineStr") {
    return decodeXml([...body.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(""));
  }
  const v = body.match(/<v>([\s\S]*?)<\/v>/);
  if (!v) return undefined;
  if (type === "s") return sharedStrings[Number(v[1])];
  if (type === "str") return decodeXml(v[1]);
  if (type === "b") return v[1] === "1" ? "TRUE" : "FALSE"; // como lo ve Google Sheets
  if (type === "e") return undefined;
  const number = Number(v[1]);
  return Number.isNaN(number) ? decodeXml(v[1]) : number;
}

/** Devuelve [{ rowNumber, data }] con data indexada por el encabezado de la fila 1. */
function readSheet(xlsx, sheet, sharedStrings) {
  const xml = unzipEntry(xlsx, sheet.path);
  if (!xml) fail(`No se encuentra la hoja "${sheet.name}" (${sheet.path}) en ${xlsx}.`);

  const grid = [];
  for (const [rowTag, rowBody = ""] of xml.matchAll(/<row\s[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rowNumber = Number(attr(rowTag, "r"));
    const cells = [];
    for (const [cellTag, cellBody = ""] of rowBody.matchAll(/<c\s[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(cellTag, "r");
      cells[colIndex(ref)] = cellValue(cellTag, cellBody, sharedStrings);
    }
    grid.push({ rowNumber, cells });
  }

  const header = grid.find((row) => row.rowNumber === 1);
  if (!header) fail(`La hoja "${sheet.name}" no tiene fila de encabezado (fila 1).`);
  const columns = header.cells.map((name) => (name === undefined ? "" : String(name).trim()));

  return grid
    .filter((row) => row.rowNumber > 1)
    .map((row) => {
      const data = {};
      columns.forEach((column, i) => {
        if (column) data[column] = typeof row.cells[i] === "string" ? row.cells[i].trim() : row.cells[i];
      });
      return { rowNumber: row.rowNumber, data };
    });
}

// ---------- Lectura de archivos .csv ----------

function parseCsv(content) {
  const rows = [];
  let currentRow = [];
  let currentCell = "";
  let inQuotes = false;
  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    const nextChar = content[i + 1];
    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentCell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      currentRow.push(currentCell.trim());
      currentCell = "";
    } else if ((char === '\r' || char === '\n') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') i++;
      currentRow.push(currentCell.trim());
      if (currentRow.some((c) => c !== "")) rows.push(currentRow);
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += char;
    }
  }
  if (currentCell !== "" || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((c) => c !== "")) rows.push(currentRow);
  }
  return rows;
}

function readCsvFile(filePath) {
  const content = fs.readFileSync(filePath, "utf8");
  const rawRows = parseCsv(content);
  if (rawRows.length === 0) fail(`El archivo CSV ${filePath} esta vacio.`);
  const header = rawRows[0].map((c) => c.trim());
  const grid = rawRows.slice(1).map((cells, idx) => {
    const data = {};
    header.forEach((col, i) => {
      if (col) data[col] = cells[i] !== undefined ? cells[i].trim() : "";
    });
    return { rowNumber: idx + 2, data };
  });
  return [{ name: path.basename(filePath, path.extname(filePath)), rows: grid }];
}

// ---------- Transformacion (equivalente a built_process_json) ----------

const str = (value) => (value === undefined || value === null ? "" : String(value).trim());
const toInt = (value, fallback) => parseInt(value, 10) || fallback; // mismo criterio que el workflow

/** Acepta serial de Excel (numero), DD-MM-YYYY, DD/MM/YYYY o cualquier fecha parseable. */
function toIsoDate(value) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "number") return new Date(Math.round((value - 25569) * 86400000)).toISOString();

  const text = String(value).trim();
  const parts = text.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (parts) {
    const date = new Date(Date.UTC(Number(parts[3]), Number(parts[2]) - 1, Number(parts[1])));
    const valid = date.getUTCDate() === Number(parts[1]) && date.getUTCMonth() === Number(parts[2]) - 1;
    return valid ? date.toISOString() : null;
  }
  const parsed = Date.parse(text);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

// ---------- Validacion contra el schema ----------

function typeOk(spec, value) {
  switch (spec.bsonType) {
    case "int":
      return Number.isInteger(value);
    case "date":
      return typeof value === "string" && !Number.isNaN(Date.parse(value));
    case "string":
      return typeof value === "string";
    case "bool":
      return typeof value === "boolean";
    case "array":
      return Array.isArray(value);
    case "object":
      return value !== null && typeof value === "object" && !Array.isArray(value);
    default:
      return true;
  }
}

/** Devuelve la lista de nombres de operaciones que forman un ciclo, o null. */
function findCycle(operations) {
  const byName = new Map(operations.map((op) => [op.operationName, op]));
  const state = new Map(); // 1 = en la pila, 2 = terminado
  const stack = [];

  const visit = (name) => {
    if (state.get(name) === 2) return null;
    if (state.get(name) === 1) return [...stack.slice(stack.indexOf(name)), name];
    state.set(name, 1);
    stack.push(name);
    for (const dep of byName.get(name)?.dependencies || []) {
      if (!byName.has(dep)) continue;
      const cycle = visit(dep);
      if (cycle) return cycle;
    }
    stack.pop();
    state.set(name, 2);
    return null;
  };

  for (const op of operations) {
    const cycle = visit(op.operationName);
    if (cycle) return cycle;
  }
  return null;
}

function validateProcess(doc, schema, errors, warnings) {
  const name = doc.processName;
  const opSpec = schema.properties.operations.items;

  for (const field of schema.required) {
    if (field !== "_id" && doc[field] === undefined) errors.push(`${name}: falta el campo obligatorio "${field}".`);
  }

  for (const [field, value] of Object.entries(doc)) {
    const spec = schema.properties[field];
    if (!spec || field === "operations") continue;
    if (!typeOk(spec, value)) errors.push(`${name}: "${field}" debe ser ${spec.bsonType} (valor: ${JSON.stringify(value)}).`);
    if (MIN[field] !== undefined && typeof value === "number" && value < MIN[field]) {
      errors.push(`${name}: "${field}" debe ser >= ${MIN[field]} (valor: ${value}).`);
    }
  }

  const names = new Set();
  for (const op of doc.operations) {
    const label = `${name} / ${op.operationName || "(sin nombre)"}`;

    for (const field of opSpec.required) {
      if (op[field] === undefined) errors.push(`${label}: falta el campo obligatorio "${field}".`);
    }
    for (const [field, value] of Object.entries(op)) {
      const spec = opSpec.properties[field];
      if (!spec) continue;
      if (!typeOk(spec, value)) errors.push(`${label}: "${field}" debe ser ${spec.bsonType}.`);
      if (MIN[field] !== undefined && typeof value === "number" && value < MIN[field]) {
        errors.push(`${label}: "${field}" debe ser >= ${MIN[field]} (valor: ${value}).`);
      }
    }

    if (names.has(op.operationName)) errors.push(`${name}: operationName "${op.operationName}" esta repetido.`);
    names.add(op.operationName);
  }

  // Poka-Yoke: dependencias declaradas en el mismo proceso
  const byName = new Map(doc.operations.map((op) => [op.operationName, op]));
  for (const op of doc.operations) {
    for (const dep of op.dependencies) {
      const depOp = byName.get(dep);
      if (!depOp) {
        errors.push(`${name} / ${op.operationName}: depende de "${dep}", que no esta declarada en el proceso.`);
      } else if (depOp.processStage >= op.processStage) {
        warnings.push(`${name} / ${op.operationName}: depende de "${dep}" que esta en la misma o posterior etapa (${depOp.processStage} >= ${op.processStage}).`);
      }
    }
  }

  const cycle = findCycle(doc.operations);
  if (cycle) errors.push(`${name}: dependencias circulares: ${cycle.join(" -> ")}.`);

  // Misma regla que el schema (anyOf): un proceso batch sin estos campos no entra a la base
  if (/batch/i.test(doc.processType) && (!doc.collectionName || doc.batchSize === undefined)) {
    errors.push(`${name}: processType "${doc.processType}" es batch y faltan collectionName (columna O) y/o batchSize (columna P). Complétalos en la planilla o con --set ${name}.collectionName=... --set ${name}.batchSize=...`);
  }

  if (!PROCESS_TYPES.includes(doc.processType)) {
    warnings.push(`${name}: processType "${doc.processType}" no está en la lista estándar (${PROCESS_TYPES.join(", ")}).`);
  }
}

// ---------- Salida EJSON (fechas y enteros tipados segun el schema) ----------

function toEjson(value, spec) {
  if (!spec || value === undefined) return value;
  if (spec.bsonType === "date") return { $date: value };
  if (spec.bsonType === "int") return { $numberInt: String(value) };
  if (spec.bsonType === "array" && Array.isArray(value) && spec.items) {
    return value.map((item) => toEjson(item, spec.items));
  }
  if (spec.bsonType === "object" && spec.properties && value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toEjson(v, spec.properties[k])]));
  }
  return value;
}

// ---------- Principal ----------

function main() {
  const opts = parseArgs(process.argv.slice(2));
  // Se lee antes de escribir nada: sin credenciales no se genera ningun archivo
  if (!fs.existsSync(opts.input)) fail(`No existe la planilla: ${opts.input}`);
  if (!fs.existsSync(schemaPath)) fail(`No existe el schema: ${schemaPath}`);

  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8")).$jsonSchema;
  const isCsv = /\.csv$/i.test(opts.input);
  const sharedStrings = isCsv ? [] : readSharedStrings(opts.input);
  const sheetEntries = isCsv
    ? readCsvFile(opts.input)
    : readSheetList(opts.input).map((sheet) => ({
        name: sheet.name,
        rows: readSheet(opts.input, sheet, sharedStrings),
      }));

  const errors = [];
  const warnings = [];
  const now = new Date().toISOString();
  const processes = new Map(); // processName -> { sheet, doc }

  for (const sheet of sheetEntries) {
    for (const { rowNumber, data } of sheet.rows) {
      const pName = str(data.processName);
      const hasData = Object.values(data).some((v) => v !== undefined && v !== "");
      if (!pName) {
        if (hasData) errors.push(`Hoja "${sheet.name}", fila ${rowNumber}: hay datos pero falta processName.`);
        continue; // fila vacia de control
      }

      if (!processes.has(pName)) {
        const rawCreate = data.createAt || data.createdAt;
        let createAt = toIsoDate(rawCreate);
        if (!createAt) {
          if (rawCreate) warnings.push(`${pName}: createAt "${rawCreate}" no es valida; se usa la fecha actual (igual que el workflow).`);
          createAt = now;
        }
        const createBy = str(data.createBy || data.createdBy) || "dataFAST_Sync_System";
        processes.set(pName, {
          sheet: sheet.name,
          doc: {
            processName: pName,
            processType: str(data.processType) || "DailyExecution",
            moduleName: str(data.moduleName) || "DefaultModule",
            moduleStage: toInt(data.moduleStage, 1),
            version: toInt(data.version || data.processVersion, 1),
            createAt,
            updateAt: now,
            createBy,
            updateBy: str(data.updateBy || data.updatedBy) || createBy,
            operations: [],
          },
        });
      }

      const entry = processes.get(pName);
      if (entry.sheet !== sheet.name) {
        errors.push(`processName "${pName}" aparece en las hojas "${entry.sheet}" y "${sheet.name}".`);
        continue;
      }

      // Los campos de proceso se repiten en cada fila: avisar si una fila contradice la primera
      const first = entry.doc;
      // Columnas O, P, Q: se toma el primer valor no vacio de cualquier fila del proceso
      if (!first.collectionName && str(data.collectionName)) first.collectionName = str(data.collectionName);
      if (first.batchSize === undefined && parseInt(data.batchSize, 10)) first.batchSize = parseInt(data.batchSize, 10);
      if (!first.processDescription && str(data.processDescription)) first.processDescription = str(data.processDescription);
      if (!first.webhookUrl && str(data.webhookUrl)) first.webhookUrl = str(data.webhookUrl);
      if (!first.projectCode && str(data.projectCode)) first.projectCode = str(data.projectCode);
      if (!first.database && str(data.database)) first.database = str(data.database);
      if (str(data.processType) && str(data.processType) !== first.processType) {
        warnings.push(`${pName}: fila ${rowNumber} tiene processType distinto de la primera fila; se usa "${first.processType}".`);
      }
      if (str(data.moduleName) && str(data.moduleName) !== first.moduleName) {
        warnings.push(`${pName}: fila ${rowNumber} tiene moduleName distinto de la primera fila; se usa "${first.moduleName}".`);
      }

      const operationName = str(data.operationName);
      if (!operationName) {
        errors.push(`Hoja "${sheet.name}", fila ${rowNumber}: falta operationName (processName "${pName}").`);
        continue;
      }

      const dependencies = str(data.dependencies)
        .split(",")
        .map((d) => d.trim())
        .filter((d) => d.length > 0);
      const isActive = str(data.isActive).toLowerCase();

      first.operations.push({
        operationName,
        operationType: str(data.operationType) || "code",
        processStage: toInt(data.processStage, 1),
        dependencies,
        parallelBatchCount: toInt(data.parallelBatchCount, 1),
        retryAttempts: toInt(data.retryAttempts, 0),
        isActive: !(isActive === "false" || isActive === "0"),
      });
    }
  }

  let selected = [...processes.values()];
  if (opts.process) {
    selected = selected.filter((entry) => entry.doc.processName === opts.process);
    if (selected.length === 0) fail(`--process: no existe el proceso "${opts.process}" en ${path.basename(opts.input)}.`);
  }

  for (const setting of opts.sets) {
    const match = setting.match(/^([^.=]+)\.([^=]+)=(.*)$/);
    if (!match) fail(`--set mal formado: "${setting}". Formato: NOMBRE.campo=valor`);
    const [, pName, field, raw] = match;
    const entry = processes.get(pName);
    if (!entry) fail(`--set: no existe el proceso "${pName}" en la planilla.`);
    if (field === "operations" || !schema.properties[field]) {
      fail(`--set: "${field}" no se puede fijar por esta via. Campos validos: los de ${path.basename(schemaPath)} excepto operations.`);
    }
    const spec = schema.properties[field];
    entry.doc[field] = spec.bsonType === "int" ? Number(raw) : raw;
  }

  for (const entry of selected) {
    if (!entry.doc.projectCode && opts.projectCode) entry.doc.projectCode = opts.projectCode;
    if (!entry.doc.database && opts.database) entry.doc.database = opts.database;
    if (!entry.doc.projectCode) errors.push(`${entry.doc.processName}: falta projectCode (columna projectCode, --project-code o PROJECT_CODE).`);
    if (!entry.doc.database) warnings.push(`${entry.doc.processName}: sin database (columna database o --database): el despliegue la exige para elegir la credencial de sus operaciones.`);
    if (!entry.doc.webhookUrl) {
      if (opts.baseUrl) {
        let route = LAUNCHER_PATHS[entry.doc.processType] || LAUNCHER_PATHS.DailyExecution;
        // collection_management: una copia por base operativa (N8N-MULTIPROYECTO), con su ruta
        if (entry.doc.processType === "CollectionManagement" && entry.doc.database) route += `-${entry.doc.database}`;
        entry.doc.webhookUrl = `${String(opts.baseUrl).replace(/\/+$/, "")}/webhook/${route}`;
      } else {
        warnings.push(`${entry.doc.processName}: sin webhookUrl (pasa --base-url o define N8N_BASE_URL); el orquestador de módulos la exige.`);
      }
    }
    validateProcess(entry.doc, schema, errors, warnings);
  }

  if (errors.length > 0) {
    console.error(`❌ ${errors.length} error(es). No se escribe ningun archivo:`);
    for (const error of errors) console.error("   - " + error);
    process.exit(1);
  }

  const rootSpec = { bsonType: "object", properties: schema.properties };
  const documents = selected.map((entry) => toEjson(entry.doc, rootSpec));

  let finalDocuments = documents;
  if (fs.existsSync(opts.out)) {
    try {
      const existing = JSON.parse(fs.readFileSync(opts.out, "utf8"));
      if (Array.isArray(existing)) {
        const newNames = new Set(documents.map((d) => d.processName));
        const kept = existing.filter((d) => !newNames.has(d.processName));
        finalDocuments = [...kept, ...documents];
      }
    } catch (_) {}
  }

  fs.mkdirSync(path.dirname(opts.out), { recursive: true });
  fs.writeFileSync(opts.out, JSON.stringify(finalDocuments, null, 2) + "\n");

  console.log(`✅ ${documents.length} proceso(s) escritos en ${path.relative(repoRoot, opts.out)}`);
  for (const entry of selected) {
    console.log(`   - ${entry.doc.processName}: ${entry.doc.operations.length} operacion(es)`);
  }

  if (opts.executors) {
    fs.mkdirSync(opts.executorDir, { recursive: true });
    for (const entry of selected) {
      const workflow = buildExecutorWorkflow(entry.doc, PLACEHOLDER_CREDENTIALS);
      const file = path.join(opts.executorDir, `${workflow.name}.json`);
      fs.writeFileSync(file, JSON.stringify(workflow, null, 2) + "\n");
      console.log(`   ↳ ejecutor: ${path.relative(repoRoot, file)}`);
    }
  }
  if (warnings.length > 0) {
    console.log(`⚠ ${warnings.length} advertencia(s):`);
    for (const warning of warnings) console.log("   - " + warning);
  }
}

// Ejecutable como script; como modulo expone las reglas de validacion
// (las usa tests/simulation/build_sim_processes.js).
if (require.main === module) {
  main();
}

module.exports = { validateProcess, findCycle, toEjson, readCsvFile, parseCsv, toInt, str, PROCESS_TYPES, schemaPath };
