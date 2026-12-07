#!/usr/bin/env node
/**
 * test_find_rejected.js — deploy/build/find_rejected.js (FILAS-Y-HUERFANOS, P1) sin conexión. El script de mongosh que
 * genera corre en un contexto de Node con un `db` falso que apunta cada aggregate. Comprueba que repite la operación
 * como el ejecutor (D, las piezas de una compuesta y su comprobación), que nunca escribe ($merge/$out fuera), que
 * filtra con el validador del destino, y los errores de uso.
 *
 * Uso: node tests/offline/test_find_rejected.js
 */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { buildFindRejected, FindError } = require("../../deploy/build/find_rejected");

const ROOT = path.join(__dirname, "..", "..");
const DMS = path.join(ROOT, "tests", "proyecto_dfa", "src", "DMS");
let total = 0, fails = 0;
function check(name, ok, detail) {
  total++;
  if (ok) console.log(`  ✔ ${name}`);
  else { fails++; console.log(`  ✘ ${name}${detail !== undefined ? " " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : ""}`); }
}

class Quit extends Error {}
/** Corre el script con un db falso. results(collection, pipeline) -> documentos; infos: { colección: options }. */
function runScript(script, { results, infos = {} }) {
  const calls = [];
  const printed = [];
  const db = {
    getName: () => "demo",
    getSiblingDB: () => db,
    getCollectionInfos: ({ name }) => (name in infos ? [{ name, options: infos[name] }] : []),
    getCollection: (name) => ({
      aggregate: (pipeline) => { calls.push({ name, pipeline }); return { toArray: () => results(name, pipeline) }; },
    }),
  };
  const ctx = { db, print: (s) => printed.push(String(s)), quit: () => { throw new Quit(); }, EJSON: { stringify: (d) => JSON.stringify(d) }, JSON, NaN, Infinity };
  try { vm.runInNewContext(script, ctx); } catch (e) { if (!(e instanceof Quit)) throw e; }
  return { calls, printed: printed.join("\n") };
}
const writes = (calls) => calls.some((c) => JSON.stringify(c.pipeline).match(/"\$(merge|out)"/));
const VALIDATOR = { $jsonSchema: { properties: { amount: { bsonType: "string" } } } };

console.log("A. Operación compuesta: las piezas como en el ejecutor");
{
  const script = buildFindRejected({ processDir: path.join(DMS, "03_compuesta_demo"), operation: "01_convierte", date: "2026-03-03", fields: ["amount"], limit: 5 });
  const tasas = [{ _id: null, asOf: "2026-03-03T00:00:00.000Z", rates: [{ currency: "EUR", rate: 0.5 }] }];
  const { calls, printed } = runScript(script, { results: (name) => (name === "tasas_demo" ? tasas : [{ _id: "c1", amount: 987654.32 }]), infos: { convertido_demo: { validator: VALIDATOR } } });
  check("corre a_tasas y después b_aplica sobre su origen", calls.map((c) => c.name).join() === "tasas_demo,base_demo", calls.map((c) => c.name));
  const first = JSON.stringify(calls[0].pipeline), last = calls[1].pipeline;
  check("con D = la fecha pedida, en las dos piezas", first.includes('"2026-03-03T00:00:00.000Z"') && JSON.stringify(last).includes('"2026-03-03T00:00:00.000Z"'), first);
  check("b_aplica lee lo que devolvió a_tasas, no el ejemplo (0.92)", JSON.stringify(last).includes('"rate":0.5') && !JSON.stringify(last).includes("0.92"), JSON.stringify(last));
  const tail = last.slice(-3);
  check("sin $merge, y al final $nor con el validador del destino, $limit y $project", !writes(calls)
        && JSON.stringify(tail) === JSON.stringify([{ $match: { $nor: [VALIDATOR] } }, { $limit: 5 }, { $project: { _id: 1, amount: 1 } }]), tail);
  check("imprime las filas y cuántas son", printed.includes("rechaza con D = 2026-03-03: 1.") && printed.includes('{"_id":"c1","amount":987654.32}'), printed);
  const none = runScript(script, { results: (name) => (name === "tasas_demo" ? [] : [{ _id: "x" }]), infos: { convertido_demo: { validator: VALIDATOR } } });
  check("si a_tasas no devuelve documentos: lo dice como la comprobación del ejecutor y no corre b_aplica", none.calls.length === 1
        && none.printed.includes("La pieza a_tasas devolvió 0 documentos y b_aplica lee uno con D = 2026-03-03"), none.printed);
}

console.log("B. Operación simple y el destino");
{
  const script = buildFindRejected({ processDir: path.join(DMS, "01_base_demo"), operation: "01_normaliza", date: "2026-03-03" });
  const ok = runScript(script, { results: () => [], infos: { base_demo: { validator: VALIDATOR } } });
  check("una sola consulta, sin escribir, sobre su origen", ok.calls.length === 1 && ok.calls[0].name === "raw_demo" && !writes(ok.calls)
        && ok.printed.includes("rechaza con D = 2026-03-03: 0."), ok);
  const noVal = runScript(script, { results: () => [], infos: { base_demo: {} } });
  check("destino sin validador: lo dice y no consulta", noVal.calls.length === 0 && noVal.printed.includes("no tiene validador"), noVal.printed);
  const noColl = runScript(script, { results: () => [] });
  check("destino que no existe: lo dice", noColl.calls.length === 0 && noColl.printed.includes("no existe"), noColl.printed);
  const warn = runScript(script, { results: () => [], infos: { base_demo: { validator: VALIDATOR, validationAction: "warn" } } });
  check("validationAction warn: avisa de que no rechaza", warn.printed.includes('validationAction "warn"'), warn.printed);
}

console.log("C. Salida agregada (como merchants): $group, $merge por otra clave y whenMatched merge");
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "find-rejected-"));
  const proc = path.join(tmp, "src", "M", "02_merchants");
  fs.mkdirSync(path.join(proc, "operations", "mongo"), { recursive: true });
  fs.writeFileSync(path.join(proc, "operations", "mongo", "01_agrega.mongodb"), [
    'const D = new Date("2026-03-01T00:00:00Z");',
    'db.getCollection("movs").aggregate([',
    '  { $match: { $expr: { $eq: ["$day", D] } } },',
    '  { $group: { _id: "$rif", total: { $sum: "$amount" }, lastSourceId: { $last: "$_id" } } },',
    '  { $project: { _id: 0, rif: "$_id", total: 1, lastSourceId: 1 } },',
    '  { $merge: { into: "merchants", on: "rif", whenMatched: "merge", whenNotMatched: "insert" } }',
    "]);"].join("\n"));
  fs.writeFileSync(path.join(proc, "operations", "mongo", "02_cuenta.mongodb"), 'db.getCollection("movs").aggregate([{ $count: "n" }]);\n');
  const script = buildFindRejected({ processDir: proc, operation: "01_agrega", date: "2026-03-04", fields: ["lastSourceId", "rif"] });
  const r = runScript(script, { results: () => [{ rif: "V-2", lastSourceId: "src-3" }], infos: { merchants: { validator: VALIDATOR } } });
  check("muestra la fila agregada con su lastSourceId", r.printed.includes('{"rif":"V-2","lastSourceId":"src-3"}') && !writes(r.calls)
        && JSON.stringify(r.calls[0].pipeline.slice(-1)) === JSON.stringify([{ $project: { _id: 1, lastSourceId: 1, rif: 1 } }]), r);
  check("y avisa de que con whenMatched merge es aproximado para los que actualiza", r.printed.includes('whenMatched "merge"'), r.printed);
  let err = null;
  try { buildFindRejected({ processDir: proc, operation: "02_cuenta", date: "2026-03-04" }); } catch (e) { err = e; }
  check("una operación que no escribe: error claro", err instanceof FindError && /no termina en \$merge ni \$out/.test(err.message), err && err.message);
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log("D. Errores de uso");
{
  const errOf = (o) => { try { buildFindRejected(o); return null; } catch (e) { return e; } };
  const e1 = errOf({ processDir: path.join(DMS, "01_base_demo"), operation: "99_no", date: "2026-03-03" });
  check("operación que no existe: la lista de las que hay", e1 instanceof FindError && e1.message.includes("Operaciones: 01_normaliza, 02_enriquece"), e1 && e1.message);
  const e2 = errOf({ processDir: path.join(DMS, "01_base_demo"), operation: "01_normaliza", date: "03/03/2026" });
  check("fecha mal escrita: pide AAAA-MM-DD", e2 instanceof FindError && e2.message.includes("AAAA-MM-DD"), e2 && e2.message);
}

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
