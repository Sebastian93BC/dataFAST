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
 *      otro tipo, es un error. La fecha de la corrida, la constante D del estándar, se sustituye dentro de una
 *      expresión por { $dateFromString: { dateString: $('Set_RunDate').first().json.D } } (CABECERA-GENERADOR); en
 *      un filtro directo es un error. Cualquier otra fecha (Date) deja el nodo vacío: convertirla la dejaría fija en
 *      el valor de ejemplo (FORMA-DESARROLLO-T49).
 *   5. Lee la cabecera (readHeader): Parámetros, Cadencia y Borrado previo, con la forma del estándar de la
 *      plantilla. Del borrado previo sale un nodo MongoDB Delete aparte, MongoDB_<operación>_BorradoPrevio.
 *   6. Escribe el nodo.
 *
 * adaptOperation() devuelve { node, prior, runDate, header, warnings } si la operación se puede adaptar, o
 * { node: null, reason, warnings, errors } si todavía no (el ejecutor deja entonces el nodo vacío de siempre, con
 * aviso). errors son los fallos del contrato de la cabecera: build_project.js no genera nada con ellos.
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
/** Fallo del contrato de la operación: build_project.js no genera nada (no es un nodo vacío con aviso). */
class ContractError extends AdaptError {}

// Un módulo trabaja con una sola base, la database de su module.yaml (regla de la plantilla, naming-and-structure.md).
// Una etapa que nombra una base (db) se la saltaría; en n8n además fijaría el nombre, sin el prefijo de local
// (AJUSTES-PILOTO, P7)
function otherDatabase(op, v, at) {
  const named = (x) => x && typeof x === "object" && !Array.isArray(x) && "db" in x;
  const where = op === "$merge" ? (named(v && v.into) && v.into)
    : op === "$out" ? (named(v) && v)
    : op === "$lookup" || op === "$graphLookup" ? (named(v && v.from) && v.from)
    : op === "$unionWith" ? (named(v) && v) : null;
  if (!where) return;
  const what = op === "$merge" ? "into" : op === "$lookup" || op === "$graphLookup" ? "from" : op;
  throw new ContractError(`${at}: nombra la base ${JSON.stringify(where.db)} (${what}: { db, coll }). Un módulo trabaja con una sola base, la database de su module.yaml (regla de la plantilla, naming-and-structure.md): la colección va en la base del módulo, sin db, o la operación va en un módulo cuya base sea esa. En n8n el nodo trabaja en la base de su credencial, y un db fijo se saltaría además el prefijo de local`);
}

// ── La cabecera (docs/standards/operation-development.md de la plantilla, commit 650c871) ───────────────────────
// Parámetros: D <- fecha de la corrida · rates <- pieza a_exchange_rates
// Cadencia: diaria | semanal (<día>) | fin de mes
// Borrado previo: ninguno | <colección> { <filtro> }
// La plantilla quitó la cadencia "catálogo" de su estándar (decisión del usuario, 2026-12-02): es un valor no válido.

const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const sinTilde = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");
/** Forma canónica de las cadencias válidas: la que lleva Datafastprocess y evalúa dataFAST (Code_PreExpandLogs). */
const CADENCE_PATTERN = "^(diaria|fin de mes|semanal \\((lunes|martes|miércoles|jueves|viernes|sábado|domingo)\\))$";
const DEFAULT_CADENCE = "diaria";
// Declaración de la fecha de la corrida en el cuerpo: const D = new Date("…"); (o ISODate("…"))
const DECLARES_D = /^\s*const\s+D\s*=\s*(?:new\s+Date|ISODate)\s*\(/m;

/** Valor de una línea de la cabecera (`// Nombre: valor`) en el bloque de comentarios del principio, o null. */
function headerLine(lines, name) {
  const re = new RegExp(`^//\\s*${name}\\s*:\\s*(.*)$`, "i");
  for (const l of lines) { const m = sinTilde(l).match(re); if (m) return l.slice(l.length - m[1].length).trim(); }
  return null;
}

/**
 * Lee y valida la cabecera de una operación. Devuelve { params, cadence, prior, declaresD, warnings, errors }:
 *   params   [{ name, origin, kind }] o null si la línea falta o tiene la forma anterior al estándar
 *   cadence  la forma canónica (diaria si falta, con aviso)
 *   prior    { collection, filter } (filter: el texto del filtro) o null (ninguno; también si falta, con aviso)
 * Una línea que falta o con la forma de antes da aviso y su valor por defecto (decisión del usuario, 2026-12-02);
 * una línea con la forma nueva y un valor que no vale da error.
 */
function readHeader(text, label, opts = {}) {
  const warnings = [];
  const errors = [];
  const lines = [];
  for (const l of text.split(/\r?\n/)) {
    const t = l.trim();
    if (t.startsWith("//")) lines.push(t);
    else if (t !== "") break;
  }
  const declaresD = DECLARES_D.test(text);
  const missing = [];
  const old = [];

  // Parámetros
  let params = null;
  const rawParams = headerLine(lines, "Parametros");
  if (rawParams === null) missing.push("Parámetros");
  else if (/^ninguno$/i.test(rawParams)) params = [];
  else {
    const items = rawParams.split("·").map((x) => x.trim()).filter(Boolean);
    if (items.some((x) => !x.includes("<-"))) old.push("Parámetros sin la forma <nombre> <- <origen>");
    else {
      params = items.map((x) => {
        const [name, origin] = x.split("<-").map((y) => y.trim());
        const o = sinTilde(origin.toLowerCase());
        const kind = o === "fecha de la corrida" ? "runDate" : o === "constante" ? "constant"
          : /^pieza\s+[a-z]_\S+$/.test(o) ? "piece" : /^operacion\s+\d+_\S+$/.test(o) ? "operation" : null;
        return { name, origin, kind };
      });
      for (const p of params) {
        if (!p.kind) warnings.push(`${label}: el parámetro ${p.name} tiene un origen que el estándar no conoce ("${p.origin}"): fecha de la corrida, pieza <letra>_<nombre>, operación <NN>_<nombre> o constante.`);
        if (p.kind === "runDate" && p.name !== "D") errors.push(`${label}: el parámetro ${p.name} es la fecha de la corrida, y en el estándar se llama D (const D = new Date("…");).`);
        // En una compuesta, `<- pieza` lo resuelve compose_operation.js (AJUSTES-PILOTO, P3)
        if (p.kind === "piece" && !opts.inComposite) {
          warnings.push(`${label}: el parámetro ${p.name} sale de una pieza (${p.origin}), y eso solo vale dentro de una operación compuesta (una carpeta con piezas a_, b_…); aquí se queda con su valor de ejemplo (guía n8n-adaptation.md §2.4).`);
        }
        if (p.kind === "operation") {
          warnings.push(`${label}: el parámetro ${p.name} sale de otra operación (${p.origin}); el generador no lo crea y en n8n se queda con su valor de ejemplo (guía n8n-adaptation.md §2.1).`);
        }
      }
      const dParam = params.some((p) => p.name === "D" && p.kind === "runDate");
      if (dParam && !declaresD) errors.push(`${label}: la cabecera dice D <- fecha de la corrida y el cuerpo no declara const D = new Date("…");.`);
      if (!dParam && declaresD) errors.push(`${label}: el cuerpo declara const D (la fecha de la corrida) y la línea Parámetros no dice D <- fecha de la corrida.`);
    }
  }

  // Cadencia
  let cadence = DEFAULT_CADENCE;
  const rawCadence = headerLine(lines, "Cadencia");
  if (rawCadence === null) missing.push("Cadencia");
  else {
    const c = sinTilde(rawCadence.toLowerCase()).replace(/\s+/g, " ").trim();
    const weekly = c.match(/^semanal ?\((.+)\)$/);
    const day = weekly && DIAS.find((d) => sinTilde(d) === weekly[1].trim());
    if (c === "diaria" || c === "fin de mes") cadence = c;
    else if (day) cadence = `semanal (${day})`;
    else if (c === "catalogo") errors.push(`${label}: Cadencia "${rawCadence}" no es un valor válido: la plantilla quitó catálogo de su estándar. Una operación que carga datos de referencia lleva diaria, semanal (<día>) o fin de mes, como las demás.`);
    else errors.push(`${label}: Cadencia "${rawCadence}" no es un valor válido: diaria, semanal (<día>) (lunes … domingo) o fin de mes.`);
  }

  // Borrado previo
  let prior = null;
  const rawPrior = headerLine(lines, "Borrado previo");
  if (rawPrior === null) missing.push("Borrado previo");
  else if (!/^ninguno$/i.test(rawPrior)) {
    const m = rawPrior.match(/^([A-Za-z_][\w.-]*)\s+(\{.*\})$/);
    if (!m) errors.push(`${label}: Borrado previo "${rawPrior}" no tiene la forma <colección> { <filtro> } (p. ej. payments { day: D }), ni es ninguno.`);
    else if (/^\{\s*\}$/.test(m[2])) errors.push(`${label}: Borrado previo con un filtro vacío (${rawPrior}): borraría la colección entera, y el estándar lo prohíbe.`);
    else prior = { collection: m[1], filter: m[2] };
  }

  if (missing.length || old.length) {
    const list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}` : xs[0]);
    const what = [missing.length && `sin ${missing.length > 1 ? "las líneas" : "la línea"} ${list(missing)}`, ...old].filter(Boolean).join(", ");
    const defaults = [missing.includes("Cadencia") && "Cadencia: diaria", missing.includes("Borrado previo") && "Borrado previo: ninguno"].filter(Boolean);
    warnings.push(`${label}: cabecera ${what} (forma anterior al estándar de la plantilla, 650c871)${defaults.length ? `; se toma ${defaults.join(" y ")}` : ""}. Ver docs/guides/n8n-adaptation.md §1.5.`);
  }
  return { params, cadence, prior, declaresD, warnings, errors };
}

// La fecha de la corrida en n8n: la da el nodo Set_RunDate del ejecutor (del log) o del workflow de prueba (de ejemplo)
const RUN_DATE_NODE = "Set_RunDate";
const runDateExpr = () => ({ $dateFromString: { dateString: expr(`$('${RUN_DATE_NODE}').first().json.D`) } });
const isD = (v, cx) => cx && cx.D !== undefined && v === cx.D;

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

/** Ejecuta la operación con un `db` simulado. Devuelve las llamadas a aggregate, las escrituras directas y evaluate(). */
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
  const context = vm.createContext(sandbox);
  try {
    vm.runInContext(source, context, { filename: file, timeout: 2000 });
  } catch (e) {
    throw new AdaptError(`no se pudo ejecutar como JavaScript (${e.message.split("\n")[0]})`);
  }
  // Las constantes de la operación (const D, los parámetros) siguen en el contexto: el borrado previo se evalúa con ellas
  const evaluate = (code) => vm.runInContext(code, context, { timeout: 2000 });
  return { aggregates, writes, evaluate };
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

/** Una fecha que no es la constante D: el nodo la dejaría fija en el valor de ejemplo. */
function dateError(v, at) {
  const iso = Number.isNaN(v.getTime()) ? "inválida" : v.toISOString();
  return new AdaptError(`${at}: una fecha (${iso}) que no es la constante D. Si es la fecha de la corrida, se declara como const D = new Date("…"); y se usa D; si sale de ella, se calcula en el pipeline desde D. Así, el nodo la dejaría fija en este valor (guía §1.4)`);
}
/** La constante D en un filtro directo: el nodo MongoDB lee la consulta como JSON y ahí no puede ir una fecha. */
const dInQueryError = (at) => new AdaptError(`${at}: la fecha de la corrida (D) en un filtro directo; el estándar exige compararla dentro de $expr, donde el generador la sustituye (guía §1.3)`);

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

/**
 * Dentro de una expresión de agregación: convierte lo que tiene equivalente en MQL; el resto es error.
 * cx = { conv: [anotaciones], D: la constante D de la operación o undefined, usedD }.
 */
function walkExpr(v, at, cx) {
  if (isExpr(v)) return v;
  if (isD(v, cx)) { cx.usedD = true; return runDateExpr(); }
  if (typeof v === "number" && !Number.isFinite(v)) {
    cx.conv.push(`${at}: ${NON_FINITE(v)} → { $toDouble: "${NON_FINITE(v)}" }`);
    return { $toDouble: NON_FINITE(v) };
  }
  if (tagOf(v) === "Date") throw dateError(v, at);
  const bad = lossy(v);
  if (bad) throw new AdaptError(`${at}: ${bad} no se conserva en JSON.stringify (guía §1.3)`);
  if (Array.isArray(v)) return v.map((x, i) => walkExpr(x, `${at}[${i}]`, cx));
  if (v && typeof v === "object") {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = k === "$literal" ? walkLiteral(x, `${at}.$literal`, "aquí", cx) : walkExpr(x, `${at}.${k}`, cx);
    return out;
  }
  return v;
}

/** Valores que van tal cual (filtros de consulta, $literal, nombres): cualquier pérdida es error. */
function walkLiteral(v, at, context = "aquí", cx = null) {
  if (isExpr(v)) return v;
  if (isD(v, cx)) throw context === "consulta" ? dInQueryError(at) : new AdaptError(`${at}: la fecha de la corrida (D) en un valor literal; va en una expresión (guía §1.3)`);
  if (tagOf(v) === "Date") throw dateError(v, at);
  const bad = lossy(v);
  if (bad) {
    const hint = context === "consulta" ? " En un filtro de consulta no hay expresión que lo sustituya (guía §1.3)." : "";
    throw new AdaptError(`${at}: ${bad} no se conserva en JSON.stringify.${hint}`);
  }
  if (Array.isArray(v)) return v.map((x, i) => walkLiteral(x, `${at}[${i}]`, context, cx));
  if (v && typeof v === "object") {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = walkLiteral(x, `${at}.${k}`, context, cx);
    return out;
  }
  return v;
}

function walkQuery(q, at, cx) {
  if (!q || tagOf(q) !== "Object") return walkLiteral(q, at, "consulta", cx);
  const out = {};
  for (const [k, v] of Object.entries(q)) {
    if (k === "$expr") out[k] = walkExpr(v, `${at}.$expr`, cx);
    else if (["$and", "$or", "$nor"].includes(k) && Array.isArray(v)) out[k] = v.map((x, i) => walkQuery(x, `${at}.${k}[${i}]`, cx));
    else out[k] = walkLiteral(v, `${at}.${k}`, "consulta", cx);
  }
  return out;
}

// Operadores de comparación que el filtro del borrado previo puede usar con D: pasan a $expr
const CMP = ["$eq", "$ne", "$gt", "$gte", "$lt", "$lte"];

/**
 * Filtro del borrado previo: `campo: D` y `campo: { $gte: D, … }` pasan a $expr con la fecha de Set_RunDate; el
 * resto va tal cual (un Date que no es D, Infinity… es error, como en cualquier filtro).
 */
function priorQuery(q, at, cx) {
  if (!q || tagOf(q) !== "Object") throw new AdaptError(`${at}: el filtro no es un objeto`);
  const out = {};
  const exprs = [];
  for (const [k, v] of Object.entries(q)) {
    const here = `${at}.${k}`;
    if (k === "$expr") out[k] = walkExpr(v, here, cx);
    else if (["$and", "$or", "$nor"].includes(k) && Array.isArray(v)) out[k] = v.map((x, i) => priorQuery(x, `${here}[${i}]`, cx));
    else if (k.startsWith("$")) out[k] = walkLiteral(v, here, "consulta", cx);
    else if (isD(v, cx)) { cx.usedD = true; exprs.push({ $eq: [`$${k}`, runDateExpr()] }); }
    else if (v && tagOf(v) === "Object" && Object.values(v).some((x) => isD(x, cx))) {
      const rest = {};
      for (const [op, x] of Object.entries(v)) {
        if (!isD(x, cx)) rest[op] = walkLiteral(x, `${here}.${op}`, "consulta", cx);
        else if (CMP.includes(op)) { cx.usedD = true; exprs.push({ [op]: [`$${k}`, runDateExpr()] }); }
        else throw new AdaptError(`${here}.${op}: la fecha de la corrida (D) con ${op}; solo se convierte con ${CMP.join(", ")}`);
      }
      if (Object.keys(rest).length) out[k] = rest;
    } else out[k] = walkLiteral(v, here, "consulta", cx);
  }
  if (exprs.length) {
    const all = [...(out.$expr ? [out.$expr] : []), ...exprs];
    out.$expr = all.length === 1 ? all[0] : { $and: all };
  }
  return out;
}

/** Objeto de etapa con sus claves en el orden original: cada una con su tratamiento, o tal cual. */
function byKey(v, at, handlers, cx) {
  const out = {};
  for (const [k, x] of Object.entries(v)) out[k] = handlers[k] ? handlers[k](x, `${at}.${k}`) : walkLiteral(x, `${at}.${k}`, "aquí", cx);
  return out;
}

function walkStages(stages, at, cx) {
  if (!Array.isArray(stages)) throw new AdaptError(`${at}: el pipeline no es un array`);
  return stages.map((stage, i) => {
    const here = `${at}[${i}]`;
    const keys = Object.keys(stage || {});
    if (keys.length !== 1) throw new AdaptError(`${here}: cada etapa debe tener un solo operador`);
    const [op] = keys;
    const v = stage[op];
    const s = `${here}.${op}`;
    otherDatabase(op, v, s);
    switch (op) {
      case "$match": return { $match: walkQuery(v, s, cx) };
      case "$lookup": {
        return { $lookup: byKey(v, s, { let: (x, a) => walkExpr(x, a, cx), pipeline: (x, a) => walkStages(x, a, cx) }, cx) };
      }
      case "$facet": return { $facet: Object.fromEntries(Object.entries(v).map(([k, p]) => [k, walkStages(p, `${s}.${k}`, cx)])) };
      case "$unionWith": {
        if (typeof v === "string") return stage;
        const o = { ...v };
        if (v.pipeline) o.pipeline = walkStages(v.pipeline, `${s}.pipeline`, cx);
        return { $unionWith: o };
      }
      case "$merge": {
        return { $merge: byKey(v, s, { whenMatched: (x, a) => (Array.isArray(x) ? walkStages(x, a, cx) : walkLiteral(x, a, "aquí", cx)),
          let: (x, a) => walkExpr(x, a, cx) }, cx) };
      }
      case "$graphLookup": {
        return { $graphLookup: byKey(v, s, { startWith: (x, a) => walkExpr(x, a, cx),
          restrictSearchWithMatch: (x, a) => walkQuery(x, a, cx) }, cx) };
      }
      default: return { [op]: walkExpr(v, s, cx) };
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
 * Sustituye en el pipeline el { $literal: <ejemplo> } de cada parámetro `<- pieza` por lo que devuelve el nodo de esa
 * pieza (compose_operation.js). El ejemplo es el valor de `const X = …;`; tiene que aparecer exactamente una vez.
 * Devuelve { stages, notes, info: { X: { isArray } } }.
 */
function applyPieceInputs(stages, inputs, evaluate) {
  const { pieceExpr } = require("./compose_operation");
  const notes = [];
  const info = {};
  let out = stages;
  for (const [name, inp] of Object.entries(inputs || {})) {
    let example;
    try { example = evaluate(`typeof ${name} === 'undefined' ? undefined : ${name}`); } catch (e) { example = undefined; }
    if (example === undefined) {
      throw new ContractError(`la cabecera dice ${name} <- pieza ${inp.piece} y el cuerpo no declara const ${name} = <ejemplo>; (lo que devuelve ${inp.piece}, en la forma JSON en que llega: fechas como texto)`);
    }
    const isArray = Array.isArray(example);
    if (!isArray && (example === null || typeof example !== "object")) {
      throw new ContractError(`${name} <- pieza ${inp.piece}: su ejemplo tiene que ser un objeto (el documento que devuelve la pieza) o un array (los documentos)`);
    }
    const want = JSON.stringify(example);
    const code = pieceExpr(inp.node, isArray);
    let hits = 0;
    const sub = (v) => {
      if (Array.isArray(v)) return v.map(sub);
      if (!v || typeof v !== "object" || isExpr(v)) return v;
      const keys = Object.keys(v);
      if (keys.length === 1 && keys[0] === "$literal" && JSON.stringify(v.$literal) === want) { hits++; return { $literal: expr(code) }; }
      return Object.fromEntries(keys.map((k) => [k, sub(v[k])]));
    };
    out = sub(out);
    if (hits !== 1) {
      throw new ContractError(`${name} <- pieza ${inp.piece}: su valor de ejemplo aparece ${hits} veces en el pipeline como { $literal: ${name} }, y tiene que aparecer exactamente una (el generador lo cambia ahí por lo que devuelve la pieza). Usa ${name} una sola vez, dentro de { $literal: ${name} } (p. ej. en las vars de un $let)`);
    }
    info[name] = { isArray };
    notes.push(`// ${name} <- pieza ${inp.piece}: ${isArray ? "los documentos" : "el documento"} que devuelve ${inp.node}. Si no devuelve ${isArray ? "ninguno" : "exactamente uno"}, la operación falla en ${inp.guard} y ${inp.reader} no corre`);
  }
  return { stages: out, notes, info };
}

/**
 * Adapta un archivo de operación. opts: { operationName, credentials, sourceLabel, header, piece, pieceInputs,
 * expectWrite }. piece ({ name, of, file }), pieceInputs ({ X: { node, piece, reader, op } }) y expectWrite (false: no
 * avisa si no escribe) son de una pieza de una compuesta (compose_operation.js).
 * opts.header: la cabecera ya leída por build_project.js (que ya dio sus avisos y errores); sin él, se lee aquí y
 * sus avisos van en warnings y sus errores en errors.
 * Devuelve { node, prior, runDate, usesRunDate, header, warnings, conversions } o { node: null, reason, warnings, errors }.
 *   prior    el nodo MongoDB Delete del borrado previo, o null
 *   runDate  la fecha de ejemplo de D (ISO), para el Set_RunDate del workflow de prueba, o null si no declara D
 */
function adaptOperation(file, opts) {
  const warnings = [];
  const errors = [];
  const label = opts.sourceLabel || path.basename(file);
  if (fs.statSync(file).isDirectory()) return { node: null, reason: "operación compuesta (carpeta): se compone con compose_operation.js, no con adaptOperation (guía §2.4)", warnings, errors };
  if (!/\.mongodb$/i.test(file)) return { node: null, reason: `${path.extname(file)}: solo se adaptan operaciones .mongodb`, warnings, errors };
  const text = fs.readFileSync(file, "utf8");
  let header = opts.header;
  if (!header) {
    header = readHeader(text, label);
    warnings.push(...header.warnings);
    errors.push(...header.errors);
  }
  if (header.errors.length) return { node: null, reason: `la cabecera no cumple el estándar: ${header.errors.join(" ")}`, warnings, errors };
  try {
    const [source] = applyContract(text);
    const { aggregates, writes, evaluate } = capture(source, label);
    if (writes.length) throw new AdaptError(`escribe fuera del pipeline (${writes.join(", ")}): el borrado previo se declara en la cabecera (// Borrado previo: <colección> { <filtro> }) y el generador lo crea como un nodo aparte; otra escritura no va en una operación (guía §1.4)`);
    if (aggregates.length !== 1) throw new AdaptError(`ejecuta ${aggregates.length} aggregate en modo "run"; se espera exactamente uno`);
    const D = header.declaresD ? evaluate("typeof D === 'undefined' ? undefined : D") : undefined;
    if (header.declaresD && (tagOf(D) !== "Date" || Number.isNaN(D.getTime()))) throw new AdaptError("const D no es una fecha válida");
    const cx = { conv: [], D, usedD: false };
    const { collection, pipeline } = aggregates[0];
    const plain = Array.isArray(pipeline) ? [...pipeline] : pipeline;
    addBlameN8n(plain, warnings, `${label}: pipeline`);
    let stages = walkStages(plain, "pipeline", cx);
    const usedInPipeline = cx.usedD;
    const last = stages[stages.length - 1] || {};
    const endsInWrite = !!(last.$merge || last.$out);
    if (!endsInWrite && opts.expectWrite !== false) warnings.push(`${label}: el pipeline no termina en $merge; el nodo no escribe nada.`);
    const inputs = applyPieceInputs(stages, opts.pieceInputs, evaluate);
    stages = inputs.stages;
    const top = [opts.piece
      ? `// MongoDB_${opts.operationName}: pieza ${opts.piece.name} de ${opts.piece.of}, generada por build_project.js desde operations/mongo/${opts.piece.of}/${opts.piece.file}. No editar: se edita la pieza y se regenera.`
      : `// ${opts.operationName}: generado por build_project.js desde operations/mongo/${path.basename(file)}. No editar: se edita la operación y se regenera.`];
    top.push(...inputs.notes);
    if (usedInPipeline) top.push(`// D, la fecha de la corrida, sale del nodo ${RUN_DATE_NODE} (guía §1.4)`);
    for (const c of cx.conv) top.push(`// Convertido (guía §1.3): ${c}`);
    const node = {
      parameters: { operation: "aggregate", collection, query: `={{ JSON.stringify(\n${top.join("\n")}\n${toJs(stages)}\n) }}` },
      type: "n8n-nodes-base.mongoDb",
      typeVersion: 1.1,
      name: `MongoDB_${opts.operationName}`,
      alwaysOutputData: true,
      credentials: { mongoDb: opts.credentials.mongoDb },
    };

    // Borrado previo de la cabecera: un nodo Delete delante de la operación. Un filtro que no se puede escribir es
    // un error del contrato, no un nodo vacío: sin él, reprocesar duplicaría
    let prior = null;
    if (header.prior) {
      const at = `Borrado previo ${header.prior.collection} ${header.prior.filter}`;
      let filter;
      try { filter = evaluate(`(${header.prior.filter})`); } catch (e) {
        return { node: null, reason: `${at}: el filtro no se puede evaluar con las constantes de la operación (${e.message.split("\n")[0]})`, warnings, errors: [...errors, `${label}: ${at}: el filtro no se puede evaluar con las constantes de la operación (${e.message.split("\n")[0]}).`] };
      }
      let q;
      try {
        if (!filter || tagOf(filter) !== "Object" || Object.keys(filter).length === 0) throw new AdaptError(`${at}: el filtro está vacío o no es un objeto; borraría la colección entera`);
        q = priorQuery(filter, "filtro", cx);
      } catch (e) {
        if (!(e instanceof AdaptError)) throw e;
        return { node: null, reason: e.message, warnings, errors: [...errors, `${label}: ${e.message}.`] };
      }
      const why = `// ${opts.operationName}: borrado previo de la cabecera (Borrado previo: ${header.prior.collection} ${header.prior.filter}). No editar: se edita la operación y se regenera.`;
      prior = {
        parameters: { operation: "delete", collection: header.prior.collection, query: `={{ JSON.stringify(\n${why}\n${toJs(q)}\n) }}` },
        type: "n8n-nodes-base.mongoDb",
        typeVersion: 1.1,
        name: `MongoDB_${opts.operationName}_BorradoPrevio`,
        alwaysOutputData: true,
        credentials: { mongoDb: opts.credentials.mongoDb },
      };
    }
    return { node, prior, runDate: D ? D.toISOString() : null, usesRunDate: cx.usedD, header, warnings, conversions: cx.conv, errors,
      writes: endsInWrite, pieceInputs: inputs.info };
  } catch (e) {
    if (e instanceof ContractError) return { node: null, reason: e.message, warnings, errors: [...errors, `${label}: ${e.message}.`] };
    if (e instanceof AdaptError) return { node: null, reason: e.message, warnings, errors };
    throw e;
  }
}

module.exports = { adaptOperation, applyContract, capture, readHeader, CONTRACT, CADENCE_PATTERN, DEFAULT_CADENCE, RUN_DATE_NODE, AdaptError, ContractError };
