#!/usr/bin/env node
/**
 * find_rejected.js — el script de mongosh que muestra las filas que el validador del destino rechaza en una operación,
 * para una fecha (plan FILAS-Y-HUERFANOS, P1). Lo usa `deploy.py --find-rejected`, que lo ejecuta en la base operativa
 * del proceso; lo corre una persona, porque imprime datos de esa base en la terminal.
 *
 * Por qué hace falta: MongoDB rechaza el documento de un $merge con errInfo.failingDocumentId y las reglas, sin el
 * documento. Si el pipeline no fija el _id (un $group, una salida agregada), ese _id lo generó MongoDB al insertar y no
 * está en ninguna colección. Aquí se repite la operación tal cual la corre el ejecutor, sin escribir:
 *   1. Toma la operación de src/<módulo>/<proceso>/operations/mongo/: OP.mongodb, o la carpeta OP/ de una compuesta.
 *   2. La captura como build_project.js (adapt_operation.js, sin conectar), con D = la fecha pedida.
 *   3. En una compuesta corre antes las piezas que leen las siguientes, y pone lo que devuelven donde el ejecutor pone
 *      la salida de su nodo: el { $literal: X } del parámetro `X <- pieza p`, en forma JSON (fechas como texto).
 *   4. A la pieza que escribe le quita el $merge/$out final y le añade
 *        { $match: { $nor: [ <validador de la colección destino> ] } }, $limit y, con --fields, un $project.
 *      Es un aggregate sin $merge: no escribe en ninguna base.
 *
 * Uso (deploy.py lo hace por la persona):
 *   node deploy/build/find_rejected.js --process-dir <src/M/P> --operation OP --date YYYY-MM-DD [--fields a,b] [--limit N]
 * Escribe el script de mongosh en la salida estándar; los errores, en la de errores, con salida 1.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { applyContract, capture, AdaptError, ContractError } = require("./adapt_operation");
const { compositeHeader, listPieces } = require("./compose_operation");

class FindError extends Error {}

/** El texto con `const D = …;` cambiado por la fecha pedida. */
function withRunDate(text, date) {
  const re = /^(\s*(?:const|let|var)\s+D\s*=\s*)[^;\n]*;/m;
  if (!re.test(text)) return { text, usesD: false };
  return { text: text.replace(re, `$1new Date(${JSON.stringify(date + "T00:00:00.000Z")});`), usesD: true };
}

/** Texto JavaScript de mongosh para un valor capturado: fechas, tipos de mongosh y las salidas de las piezas. */
function toMongosh(v) {
  if (Object.prototype.toString.call(v) === "[object Date]") return `new Date(${JSON.stringify(v.toISOString())})`;
  if (Array.isArray(v)) return `[${v.map(toMongosh).join(", ")}]`;
  if (v && typeof v === "object") {
    if (v.__pieceRef) return v.isArray ? `__pieces[${JSON.stringify(v.__pieceRef)}]` : `__pieces[${JSON.stringify(v.__pieceRef)}][0]`;
    if (v.__mongoshType) return `${v.__mongoshType}(${v.args.map((a) => JSON.stringify(a)).join(", ")})`;
    return `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${toMongosh(x)}`).join(", ")} }`;
  }
  if (typeof v === "number" && !Number.isFinite(v)) return Number.isNaN(v) ? "NaN" : (v > 0 ? "Infinity" : "-Infinity");
  return v === undefined ? "undefined" : JSON.stringify(v);
}

/** Cambia el { $literal: <ejemplo> } de cada parámetro `<- pieza` por la salida de esa pieza (exactamente una vez).
 *  Devuelve { stages, guards }: guards, las líneas que paran si la pieza no devolvió lo que el ejecutor exige. */
function pieceInputs(stages, inputs, evaluate, label, reader, date) {
  let out = stages;
  const guards = [];
  for (const [name, piece] of Object.entries(inputs)) {
    let example;
    try { example = evaluate(`typeof ${name} === 'undefined' ? undefined : ${name}`); } catch (e) { example = undefined; }
    if (example === undefined || example === null || typeof example !== "object") {
      throw new FindError(`${label}: ${name} <- pieza ${piece} no declara un ejemplo (const ${name} = …;) con la forma de lo que devuelve la pieza`);
    }
    const want = JSON.stringify(example);
    const isArray = Array.isArray(example);
    let hits = 0;
    const sub = (v) => {
      if (Array.isArray(v)) return v.map(sub);
      // Las fechas capturadas son del contexto de vm (otro realm): instanceof Date no las reconoce
      if (!v || typeof v !== "object" || Object.prototype.toString.call(v) === "[object Date]") return v;
      const keys = Object.keys(v);
      if (keys.length === 1 && keys[0] === "$literal" && JSON.stringify(v.$literal) === want) { hits++; return { $literal: { __pieceRef: piece, isArray } }; }
      return Object.fromEntries(keys.map((k) => [k, sub(v[k])]));
    };
    out = sub(out);
    if (hits !== 1) throw new FindError(`${label}: el ejemplo de ${name} aparece ${hits} veces como { $literal: ${name} } (tiene que ser una, como pide el generador)`);
    // Como la comprobación del ejecutor (Code_<op>_<pieza>_Comprueba, D28): sin documentos, o más de uno si se lee uno
    const ref = `__pieces[${JSON.stringify(piece)}]`;
    const tail = ` con D = ${date}, así que ${reader} no corre (su parámetro ${name} sale de ella): la operación falla antes de escribir y no hay filas rechazadas.`;
    guards.push(isArray
      ? `if (${ref}.length === 0) { print(${JSON.stringify(`  La pieza ${piece} no devolvió documentos${tail}`)}); quit(0); }`
      : `if (${ref}.length !== 1) { print("  La pieza ${piece} devolvió " + ${ref}.length + ${JSON.stringify(` documentos y ${reader} lee uno${tail}`)}); quit(0); }`);
  }
  return { stages: out, guards };
}

/** La operación y sus piezas, en orden: [{ name, file, label, inputs: { X: pieza } }]. */
function operationPieces(processDir, operation) {
  const base = path.join(processDir, "operations", "mongo");
  const label = `${path.basename(processDir)}/${operation}`;
  const single = path.join(base, `${operation}.mongodb`);
  if (fs.existsSync(single)) return [{ name: null, file: single, label, inputs: {} }];
  const dir = path.join(base, operation);
  if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
    const header = compositeHeader(dir, label);
    if (header.errors.length) throw new FindError(`${label}: la cabecera de una pieza no cumple el estándar: ${header.errors.join(" ")}`);
    return listPieces(dir).filter((p) => /\.mongodb$/i.test(p.file)).map((p) => {
      const inputs = {};
      for (const prm of (header.pieces[p.name] && header.pieces[p.name].params) || []) {
        if (prm.kind === "piece") inputs[prm.name] = prm.origin.replace(/^pieza\s+/i, "").trim();
      }
      return { name: p.name, file: path.join(dir, p.file), label: `${label}/${p.name}`, inputs };
    });
  }
  const known = fs.existsSync(base) ? fs.readdirSync(base).filter((f) => /\.mongodb$/i.test(f) || fs.statSync(path.join(base, f)).isDirectory())
    .map((f) => f.replace(/\.mongodb$/i, "")).sort() : [];
  throw new FindError(`${label}: no es una operación del proceso. Operaciones: ${known.join(", ") || "(ninguna)"}`);
}

/** Construye el script de mongosh. */
function buildFindRejected({ processDir, operation, date, fields = [], limit = 20 }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || Number.isNaN(Date.parse(date + "T00:00:00Z"))) {
    throw new FindError(`--date "${date}": pon la fecha de la corrida como AAAA-MM-DD (operationSpecificDate del log)`);
  }
  const pieces = operationPieces(processDir, operation);
  const notes = [];
  const lines = [
    `// find_rejected.js: ${path.basename(processDir)} · ${operation} · D = ${date}. Generado; no escribe en ninguna base.`,
    "const __pieces = {};",
    "const __show = (d) => print(EJSON.stringify(d, { relaxed: true }));",
  ];
  let writer = null;
  for (const [i, p] of pieces.entries()) {
    const [contracted] = applyContract(fs.readFileSync(p.file, "utf8"));
    const { text, usesD } = withRunDate(contracted, date);
    if (!usesD) notes.push(`${p.label} no declara D: corre igual para cualquier fecha`);
    let cap;
    try { cap = capture(text, p.file); } catch (e) {
      if (e instanceof AdaptError || e instanceof ContractError) throw new FindError(`${p.label}: ${e.message}`);
      throw e;
    }
    if (cap.aggregates.length !== 1) throw new FindError(`${p.label}: tiene ${cap.aggregates.length} aggregate; el ejecutor corre exactamente uno por pieza`);
    const { collection, pipeline } = cap.aggregates[0];
    const { stages, guards } = pieceInputs(pipeline, p.inputs, cap.evaluate, p.label, p.name || operation, date);
    lines.push(...guards);
    const last = stages[stages.length - 1] || {};
    const writes = last.$merge !== undefined || last.$out !== undefined;
    if (i < pieces.length - 1 || !writes) {
      if (i === pieces.length - 1) throw new FindError(`${p.label}: la operación no termina en $merge ni $out, así que no hay validador de destino que mirar`);
      if (writes) throw new FindError(`${p.label}: escribe antes de la última pieza; el diagnóstico solo mira la pieza que escribe al final`);
      lines.push(
        `// Pieza ${p.name}: lo que devuelve, en forma JSON, como lo recibe la siguiente en n8n`,
        `__pieces[${JSON.stringify(p.name)}] = JSON.parse(JSON.stringify(db.getCollection(${JSON.stringify(collection)}).aggregate(${toMongosh(stages)}).toArray()));`);
      continue;
    }
    writer = { collection, stages, last, label: p.label };
  }
  const { stages, last, collection } = writer;
  const target = last.$merge !== undefined ? (typeof last.$merge === "string" ? last.$merge : last.$merge.into) : last.$out;
  const targetDb = target && typeof target === "object" ? target.db : null;
  const targetColl = target && typeof target === "object" ? target.coll : target;
  const whenMatched = last.$merge && typeof last.$merge === "object" ? last.$merge.whenMatched : undefined;
  if (Array.isArray(whenMatched) || whenMatched === "merge") {
    notes.push(`$merge con whenMatched ${Array.isArray(whenMatched) ? "en pipeline" : "\"merge\""}: el documento que se valida es la mezcla con el que ya existe. Aquí se valida la salida de la operación: exacto para los documentos nuevos, aproximado para los que actualiza`);
  }
  const projection = fields.length ? `, { $project: ${toMongosh(Object.fromEntries([["_id", 1], ...fields.map((f) => [f, 1])]))} }` : "";
  const targetDbExpr = targetDb ? `db.getSiblingDB(${JSON.stringify(targetDb)})` : "db";
  lines.push(
    `const __target = ${JSON.stringify(targetColl)};`,
    `const __info = ${targetDbExpr}.getCollectionInfos({ name: __target })[0];`,
    `const __validator = __info && __info.options && __info.options.validator;`,
    `if (!__info) { print("  La colección destino " + __target + " no existe en " + ${targetDbExpr}.getName() + ": no hay validador que rechace filas."); quit(0); }`,
    `if (!__validator) { print("  La colección destino " + __target + " no tiene validador: no rechaza filas."); quit(0); }`,
    `if (__info.options.validationAction === "warn") print("  Ojo: el validador de " + __target + " tiene validationAction \\"warn\\": avisa, pero no rechaza.");`,
    `const __rows = db.getCollection(${JSON.stringify(collection)}).aggregate(${toMongosh([...stages.slice(0, -1)])}.concat([{ $match: { $nor: [__validator] } }, { $limit: ${Number(limit)} }${projection}])).toArray();`,
    ...notes.map((n) => `print(${JSON.stringify("  Nota: " + n + ".")});`),
    `print("  Filas que el validador de " + __target + " rechaza con D = ${date}: " + __rows.length + (__rows.length === ${Number(limit)} ? " (las primeras ${Number(limit)}; --limit para ver más)" : "") + ". Datos de la base operativa: no los copies a otro sitio.");`,
    `__rows.forEach(__show);`,
  );
  return lines.join("\n") + "\n";
}

module.exports = { buildFindRejected, FindError, toMongosh };

if (require.main === module) {
  const argv = process.argv.slice(2);
  const opt = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
  try {
    const script = buildFindRejected({
      processDir: path.resolve(opt("--process-dir", "")), operation: opt("--operation"), date: opt("--date"),
      fields: (opt("--fields", "") || "").split(",").map((s) => s.trim()).filter(Boolean),
      limit: parseInt(opt("--limit", "20"), 10) || 20,
    });
    process.stdout.write(script);
  } catch (e) {
    if (e instanceof FindError) { process.stderr.write(`ERROR: ${e.message}\n`); process.exit(1); }
    throw e;
  }
}
