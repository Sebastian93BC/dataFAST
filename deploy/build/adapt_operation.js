/**
 * adapt_operation.js — de la forma de desarrollo de una operación (operations/mongo/NN_nombre.mongodb) a su
 * forma n8n: un nodo MongoDB (Aggregate) con el pipeline dentro de ={{ JSON.stringify([...]) }}.
 * Plan OPERACIONES-N8N (adelanta I6). Guía: docs/guides/n8n-adaptation.md.
 *
 * Cómo lo hace, sin reescribir el texto de la operación:
 *   La forma de desarrollo la define la plantilla (docs/standards/operation-development.md y
 *   traceability-metadata.md del proyecto); aquí solo se adapta.
 *   1. Si la operación declara las constantes TOOL, RUN_ID y MODE (CONTRACT), las sustituye. El resto de constantes
 *      (los parámetros de negocio, OP_ID, la colección…) son de la operación y se quedan como están.
 *   2. Ejecuta el archivo en un contexto aislado de Node (vm) con un `db` simulado que captura la colección y el
 *      pipeline de su único aggregate. No conecta a ninguna base.
 *   3. Añade el subobjeto `n8n` a cada blame (docs/guides/n8n-traceability.md §2).
 *   4. Revisa los valores que JSON.stringify no conserva (guía §1.3): Infinity/-Infinity/NaN se convierten en
 *      { $toDouble: "Infinity" } cuando están dentro de una expresión; dentro de un filtro de consulta, o si son de
 *      otro tipo, es un error. Una fecha (Date) es siempre motivo de nodo vacío: casi siempre es la fecha de la
 *      corrida, y convertirla la dejaría fija en el valor de ejemplo (FORMA-DESARROLLO-T49).
 *   5. Escribe el nodo.
 *
 * adaptOperation() devuelve { node, warnings } si la operación se puede adaptar, o { node: null, reason, warnings }
 * si todavía no (el ejecutor deja entonces el nodo vacío de siempre, con aviso).
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");

// Marcas de expresiones n8n dentro de los valores capturados: al escribir el query salen como código, no como texto
const MARK = "⁣n8n:";
const expr = (code) => `${MARK}${code}${MARK}`;
const isExpr = (v) => typeof v === "string" && v.startsWith(MARK) && v.endsWith(MARK) && v.length > 2 * MARK.length;

/** Constantes que dataFAST sustituye si la operación las declara (guía §1.2). */
const CONTRACT = {
  TOOL: JSON.stringify("dataFAST"),
  RUN_ID: JSON.stringify(expr("$execution.id")),
  MODE: JSON.stringify("run"),
};
const BLAME_N8N = { workflow: expr("$workflow.id"), workflowName: expr("$workflow.name"), executionId: expr("$execution.id") };

class AdaptError extends Error {}

const tagOf = (v) => Object.prototype.toString.call(v).slice(8, -1);

/** Sustituye el valor de `const NOMBRE = …;` de las constantes del contrato. Devuelve [texto, sustituidas]. */
function applyContract(source) {
  const replaced = [];
  let text = source;
  for (const [name, value] of Object.entries(CONTRACT)) {
    const re = new RegExp(`^(\\s*(?:const|let|var)\\s+${name}\\s*=\\s*)[^;\\n]*;`, "m");
    if (re.test(text)) { text = text.replace(re, `$1${value};`); replaced.push(name); }
  }
  return [text, replaced];
}

/** Ejecuta la operación con un `db` simulado. Devuelve las llamadas a aggregate y las escrituras directas. */
function capture(source, file) {
  const aggregates = [];
  const writes = [];
  const cursor = new Proxy({}, { get: (_, k) => (k === "toArray" ? () => [] : k === "hasNext" ? () => false : () => cursor) });
  const collection = (name) => new Proxy({}, {
    get: (_, method) => {
      if (method === "aggregate") return (pipeline) => { aggregates.push({ collection: name, pipeline }); return cursor; };
      if (["countDocuments", "estimatedDocumentCount"].includes(method)) return () => 0;
      if (["find", "findOne"].includes(method)) return () => cursor;
      if (typeof method === "string" && /^(insert|update|delete|replace|drop|bulkWrite|findOneAnd|createIndex|rename)/.test(method)) {
        return () => { writes.push(`${name}.${method}`); return {}; };
      }
      return () => cursor;
    },
  });
  const database = (name) => new Proxy({}, {
    get: (_, k) => {
      if (k === "getName") return () => name;
      if (k === "getSiblingDB") return (n) => database(n);
      if (k === "getCollection") return (c) => collection(c);
      if (typeof k === "symbol") return undefined;
      return collection(k);
    },
  });
  const mongoshType = (type) => function () { return { __mongoshType: type, args: [...arguments] }; };
  const sandbox = {
    db: database("test"), print: () => {}, printjson: () => {}, console: { log: () => {}, error: () => {}, warn: () => {} },
    ISODate: (s) => (s === undefined ? new Date() : new Date(s)),
    NumberDecimal: mongoshType("NumberDecimal"), Decimal128: mongoshType("Decimal128"), NumberLong: mongoshType("NumberLong"),
    NumberInt: mongoshType("NumberInt"), ObjectId: mongoshType("ObjectId"), UUID: mongoshType("UUID"),
    Timestamp: mongoshType("Timestamp"), BinData: mongoshType("BinData"),
  };
  try {
    vm.runInNewContext(source, sandbox, { filename: file, timeout: 2000 });
  } catch (e) {
    throw new AdaptError(`no se pudo ejecutar como JavaScript (${e.message.split("\n")[0]})`);
  }
  return { aggregates, writes };
}

/** Añade el subobjeto n8n a cada blame: un objeto con operation, tool y runId. */
function addBlameN8n(value, warnings, at) {
  if (Array.isArray(value)) return value.forEach((v, i) => addBlameN8n(v, warnings, `${at}[${i}]`));
  if (!value || tagOf(value) !== "Object") return;
  if ("operation" in value && "tool" in value && "runId" in value) {
    if (!("n8n" in value)) value.n8n = { ...BLAME_N8N };
    if (value.tool !== "dataFAST") warnings.push(`${at}: el blame tiene tool ${JSON.stringify(value.tool)} y n8n lo escribirá así: el generador solo lo cambia si sale de la constante TOOL (guía §1.2).`);
    if (!JSON.stringify(value.runId === undefined ? null : value.runId).includes("$execution.id")) {
      warnings.push(`${at}: el runId del blame no será la ejecución de n8n: el generador solo lo cambia si sale de la constante RUN_ID (guía §1.2).`);
    }
  }
  for (const [k, v] of Object.entries(value)) addBlameN8n(v, warnings, `${at}.${k}`);
}

const NON_FINITE = (n) => (Number.isNaN(n) ? "NaN" : n > 0 ? "Infinity" : "-Infinity");

/** Una fecha en el pipeline: casi siempre la de la corrida, que el generador todavía no sustituye. */
function dateError(v, at) {
  const iso = Number.isNaN(v.getTime()) ? "inválida" : v.toISOString();
  return new AdaptError(`${at}: una fecha (${iso}). Si es la fecha de la corrida, el generador todavía no la sustituye por la del log y el nodo la dejaría fija en este valor (guía §1.4)`);
}

/** Valor que JSON no puede llevar: devuelve la descripción, o null si se conserva. */
function lossy(v) {
  if (v === undefined) return "undefined";
  if (typeof v === "number" && !Number.isFinite(v)) return NON_FINITE(v);
  if (typeof v === "bigint") return "BigInt";
  if (typeof v === "function") return "una función";
  const tag = tagOf(v);
  if (tag === "Date") return "una fecha (Date)";
  if (tag === "RegExp") return "una expresión regular";
  if (v && typeof v === "object" && v.__mongoshType) return `${v.__mongoshType}(…) de mongosh`;
  return null;
}

/** Dentro de una expresión de agregación: convierte lo que tiene equivalente en MQL; el resto es error. */
function walkExpr(v, at, conv) {
  if (isExpr(v)) return v;
  if (typeof v === "number" && !Number.isFinite(v)) {
    conv.push(`${at}: ${NON_FINITE(v)} → { $toDouble: "${NON_FINITE(v)}" }`);
    return { $toDouble: NON_FINITE(v) };
  }
  if (tagOf(v) === "Date") throw dateError(v, at);
  const bad = lossy(v);
  if (bad) throw new AdaptError(`${at}: ${bad} no se conserva en JSON.stringify (guía §1.3)`);
  if (Array.isArray(v)) return v.map((x, i) => walkExpr(x, `${at}[${i}]`, conv));
  if (v && typeof v === "object") {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = k === "$literal" ? walkLiteral(x, `${at}.$literal`) : walkExpr(x, `${at}.${k}`, conv);
    return out;
  }
  return v;
}

/** Valores que van tal cual (filtros de consulta, $literal, nombres): cualquier pérdida es error. */
function walkLiteral(v, at, context = "aquí") {
  if (isExpr(v)) return v;
  if (tagOf(v) === "Date") throw dateError(v, at);
  const bad = lossy(v);
  if (bad) {
    const hint = context === "consulta" ? " En un filtro de consulta no hay expresión que lo sustituya (guía §1.3)." : "";
    throw new AdaptError(`${at}: ${bad} no se conserva en JSON.stringify.${hint}`);
  }
  if (Array.isArray(v)) return v.map((x, i) => walkLiteral(x, `${at}[${i}]`, context));
  if (v && typeof v === "object") {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = walkLiteral(x, `${at}.${k}`, context);
    return out;
  }
  return v;
}

function walkQuery(q, at, conv) {
  if (!q || tagOf(q) !== "Object") return walkLiteral(q, at, "consulta");
  const out = {};
  for (const [k, v] of Object.entries(q)) {
    if (k === "$expr") out[k] = walkExpr(v, `${at}.$expr`, conv);
    else if (["$and", "$or", "$nor"].includes(k) && Array.isArray(v)) out[k] = v.map((x, i) => walkQuery(x, `${at}.${k}[${i}]`, conv));
    else out[k] = walkLiteral(v, `${at}.${k}`, "consulta");
  }
  return out;
}

/** Objeto de etapa con sus claves en el orden original: cada una con su tratamiento, o tal cual. */
function byKey(v, at, handlers) {
  const out = {};
  for (const [k, x] of Object.entries(v)) out[k] = handlers[k] ? handlers[k](x, `${at}.${k}`) : walkLiteral(x, `${at}.${k}`);
  return out;
}

function walkStages(stages, at, conv) {
  if (!Array.isArray(stages)) throw new AdaptError(`${at}: el pipeline no es un array`);
  return stages.map((stage, i) => {
    const here = `${at}[${i}]`;
    const keys = Object.keys(stage || {});
    if (keys.length !== 1) throw new AdaptError(`${here}: cada etapa debe tener un solo operador`);
    const [op] = keys;
    const v = stage[op];
    const s = `${here}.${op}`;
    switch (op) {
      case "$match": return { $match: walkQuery(v, s, conv) };
      case "$lookup": {
        return { $lookup: byKey(v, s, { let: (x, a) => walkExpr(x, a, conv), pipeline: (x, a) => walkStages(x, a, conv) }) };
      }
      case "$facet": return { $facet: Object.fromEntries(Object.entries(v).map(([k, p]) => [k, walkStages(p, `${s}.${k}`, conv)])) };
      case "$unionWith": {
        if (typeof v === "string") return stage;
        const o = { ...v };
        if (v.pipeline) o.pipeline = walkStages(v.pipeline, `${s}.pipeline`, conv);
        return { $unionWith: o };
      }
      case "$merge": {
        return { $merge: byKey(v, s, { whenMatched: (x, a) => (Array.isArray(x) ? walkStages(x, a, conv) : walkLiteral(x, a)),
          let: (x, a) => walkExpr(x, a, conv) }) };
      }
      case "$graphLookup": {
        return { $graphLookup: byKey(v, s, { startWith: (x, a) => walkExpr(x, a, conv),
          restrictSearchWithMatch: (x, a) => walkQuery(x, a, conv) }) };
      }
      default: return { [op]: walkExpr(v, s, conv) };
    }
  });
}

/** El valor en una sola línea, o null si lleva expresiones n8n. */
function inline(v) {
  if (isExpr(v)) return null;
  if (Array.isArray(v)) { const p = v.map(inline); return p.includes(null) ? null : `[${p.join(", ")}]`; }
  if (v && typeof v === "object") {
    const p = Object.entries(v).map(([k, x]) => { const s = inline(x); return s === null ? null : `${JSON.stringify(k)}: ${s}`; });
    return p.includes(null) ? null : `{ ${p.join(", ")} }`.replace("{  }", "{}");
  }
  return JSON.stringify(v);
}

/** Texto JavaScript del valor: JSON con las marcas de expresión n8n como código. */
function toJs(v, indent = "") {
  const next = indent + "  ";
  if (isExpr(v)) return v.slice(MARK.length, -MARK.length);
  const flat = inline(v);
  if (flat !== null && indent.length + flat.length <= 100) return flat;
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => next + toJs(x, next)).join(",\n")}\n${indent}]` : "[]";
  if (v && typeof v === "object") {
    const e = Object.entries(v);
    return e.length ? `{\n${e.map(([k, x]) => `${next}${JSON.stringify(k)}: ${toJs(x, next)}`).join(",\n")}\n${indent}}` : "{}";
  }
  return JSON.stringify(v);
}

/**
 * Adapta un archivo de operación. opts: { operationName, credentials, sourceLabel }.
 * Devuelve { node, warnings, conversions } o { node: null, reason, warnings }.
 */
function adaptOperation(file, opts) {
  const warnings = [];
  const label = opts.sourceLabel || path.basename(file);
  if (fs.statSync(file).isDirectory()) return { node: null, reason: "operación compuesta (carpeta): todavía no se adapta sola (guía §1.4)", warnings };
  if (!/\.mongodb$/i.test(file)) return { node: null, reason: `${path.extname(file)}: solo se adaptan operaciones .mongodb`, warnings };
  try {
    const [source] = applyContract(fs.readFileSync(file, "utf8"));
    const { aggregates, writes } = capture(source, label);
    if (writes.length) throw new AdaptError(`escribe fuera del pipeline (${writes.join(", ")}): un borrado previo u otra escritura es un nodo aparte que todavía no se genera (guía §1.4)`);
    if (aggregates.length !== 1) throw new AdaptError(`ejecuta ${aggregates.length} aggregate en modo "run"; se espera exactamente uno`);
    const { collection, pipeline } = aggregates[0];
    const plain = Array.isArray(pipeline) ? [...pipeline] : pipeline;
    addBlameN8n(plain, warnings, `${label}: pipeline`);
    const conversions = [];
    const stages = walkStages(plain, "pipeline", conversions);
    const last = stages[stages.length - 1] || {};
    if (!last.$merge && !last.$out) warnings.push(`${label}: el pipeline no termina en $merge; el nodo no escribe nada.`);
    const header = [`// ${opts.operationName}: generado por build_project.js desde operations/mongo/${path.basename(file)}. No editar: se edita la operación y se regenera.`];
    for (const c of conversions) header.push(`// Convertido (guía §1.3): ${c}`);
    const node = {
      parameters: { operation: "aggregate", collection, query: `={{ JSON.stringify(\n${header.join("\n")}\n${toJs(stages)}\n) }}` },
      type: "n8n-nodes-base.mongoDb",
      typeVersion: 1.1,
      name: `MongoDB_${opts.operationName}`,
      alwaysOutputData: true,
      credentials: { mongoDb: opts.credentials.mongoDb },
    };
    return { node, warnings, conversions };
  } catch (e) {
    if (e instanceof AdaptError) return { node: null, reason: e.message, warnings };
    throw e;
  }
}

module.exports = { adaptOperation, applyContract, CONTRACT, AdaptError };
