#!/usr/bin/env node
/**
 * test_redact_error_values.js — deploy/redact_error_values.js (FILAS-Y-HUERFANOS, P2) sin conexión: el script de mongosh
 * corre en un contexto de Node con un `db` en memoria. Comprueba que quita los valores rechazados de los logs y de las
 * métricas del proyecto, que sin APPLY solo cuenta, que no toca otro projectCode, que no imprime valores y que deja
 * los textos como los escribe hoy el ErrorHandler.
 *
 * Uso: node tests/offline/test_redact_error_values.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SCRIPT = fs.readFileSync(path.join(__dirname, "..", "..", "deploy", "redact_error_values.js"), "utf8");
let total = 0, fails = 0;
function check(name, ok, detail) {
  total++;
  if (ok) console.log(`  ✔ ${name}`);
  else { fails++; console.log(`  ✘ ${name}${detail !== undefined ? " " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : ""}`); }
}

const clone = (o) => JSON.parse(JSON.stringify(o));
const matches = (doc, filter) => Object.entries(filter).every(([k, v]) => JSON.stringify(doc[k]) === JSON.stringify(v));

function fakeDb(data, hooks = {}) {
  const updates = [];
  return {
    updates,
    getCollection(name) {
      const docs = data[name] || (data[name] = []);
      return {
        find(q) {
          const found = docs.filter((d) => matches(d, q)).map(clone);
          return { forEach: (fn) => found.forEach(fn) };
        },
        updateOne(filter, update) {
          if (hooks.beforeUpdate) hooks.beforeUpdate(name, filter, docs);
          updates.push({ name, filter, update });
          const d = docs.find((x) => matches(x, filter));
          if (!d) return { matchedCount: 0, modifiedCount: 0 };
          Object.assign(d, clone(update.$set));
          return { matchedCount: 1, modifiedCount: 1 };
        },
      };
    },
  };
}

function run(data, apply, hooks) {
  const db = fakeDb(data, hooks);
  const printed = [];
  vm.runInNewContext(SCRIPT, { db, print: (s) => printed.push(String(s)), PROJECT_CODE: "SB7", APPLY: apply, JSON, Object, Array, RegExp });
  const line = printed.find((l) => l.startsWith("REDACT_REPORT "));
  return { db, printed, report: JSON.parse(line.slice("REDACT_REPORT ".length)) };
}

// Lo que escribía el ErrorHandler antes de D30 (AJUSTES-PILOTO P11), con valores con forma de dato personal
const OLD_MSG = 'Operacion caida en su ejecutor: PlanExecutor error during aggregation :: caused by :: Document failed validation · documento _id "c1": '
  + 'rif: pattern {"pattern":"^J"} (regular expression did not match, valor "V-12345678, (PERSONA)", tipo string); '
  + 'amount: bsonType {"bsonType":"string"} (type did not match, valor 987654.32, tipo double); '
  + 'email: enum {"enum":["A"]} (value was not found in enum, valor {"a":"correo@persona.example","b":[1,")"]})';
const NEW_MSG = 'Operacion caida en su ejecutor: PlanExecutor error during aggregation :: caused by :: Document failed validation · documento _id "c1": '
  + 'rif: pattern {"pattern":"^J"} (regular expression did not match, tipo string); '
  + 'amount: bsonType {"bsonType":"string"} (type did not match, tipo double); '
  + 'email: enum {"enum":["A"]} (value was not found in enum)';
const errInfo = { failingDocumentId: "c1", details: { operatorName: "$jsonSchema", schemaRulesNotSatisfied: [
  { operatorName: "properties", propertiesNotSatisfied: [
    { propertyName: "rif", details: [{ operatorName: "pattern", specifiedAs: { pattern: "^J" }, reason: "regular expression did not match", consideredValue: "V-12345678, (PERSONA)", consideredType: "string" }] },
    { propertyName: "amount", details: [{ operatorName: "bsonType", specifiedAs: { bsonType: "string" }, reason: "type did not match", consideredValue: 987654.32, consideredType: "double" }] }] },
  { operatorName: "enum", specifiedAs: { enum: ["A"] }, reason: "value was not found in enum", consideredValues: [{ a: "correo@persona.example" }] }] } };
const OLD_DETAILS = JSON.stringify({ code: 121, codeName: "DocumentValidationFailure", errInfo });
// errorDetails cortado a 8000 caracteres en mitad de un valor: no es JSON válido
const CUT_DETAILS = '{"code":121,"errInfo":{"failingDocumentId":"c2","details":{"x":[{"consideredValue":"V-12345678","consideredType":"string"},{"consideredValue":"correo@persona.exa';
const PII = /12345678|PERSONA|987654|correo@persona/;

function dataset() {
  return {
    Datafastoperationlogs: [
      { _id: "l1", projectCode: "SB7", errorMessage: OLD_MSG, errorDetails: OLD_DETAILS,
        errorHistory: [{ retryCount: 1, previousStatus: "FAILED", errorMessage: OLD_MSG, errorDetails: CUT_DETAILS, failedAt: "2026-12-06" }] },
      { _id: "l2", projectCode: "SB7", errorMessage: "Operacion caida en su ejecutor: boom", errorDetails: null },
      { _id: "l3", projectCode: "SB7", errorMessage: 'Algo · documento _id "z": faltan a', errorDetails: '{"errInfo":{"failingDocumentId":"z"}}' },
      { _id: "l4", projectCode: "OTRO", errorMessage: OLD_MSG, errorDetails: OLD_DETAILS },
      { _id: "l5", projectCode: "SB7", errorMessage: "Un texto propio, valor 5, sin la marca del ErrorHandler" },
    ],
    Datafastprocessmetrics: [
      { _id: "m1", projectCode: "SB7", errorsHistory: [{ message: OLD_MSG, nodeName: "MongoDB_op", operationName: "op", processCustomId: "p", timestamp: "t" },
                                                       { message: "Dependencia rota", nodeName: "n", operationName: "o", processCustomId: "p", timestamp: "t" }] },
      { _id: "m2", projectCode: "OTRO", errorsHistory: [{ message: OLD_MSG }] },
    ],
  };
}

console.log("A. Sin APPLY: solo cuenta");
{
  const data = dataset();
  const before = JSON.stringify(data);
  const { db, printed, report } = run(data, false);
  check("no escribe nada", db.updates.length === 0 && JSON.stringify(data) === before);
  const L = report.collections.Datafastoperationlogs, M = report.collections.Datafastprocessmetrics;
  check("cuenta solo los del proyecto con valores (l1 en logs, m1 en métricas)", L.documents === 4 && L.toChange === 1 && M.documents === 1 && M.toChange === 1, report);
  check("y por campo", JSON.stringify(L.fields) === '{"errorMessage":1,"errorDetails":1,"errorHistory":1}' && M.fields.errorsHistory === 1, L.fields);
  check("la salida no lleva ningún valor", !PII.test(printed.join("\n")), printed.join("\n"));
}

console.log("B. Con APPLY: limpia logs y métricas del proyecto");
{
  const data = dataset();
  const { report, printed } = run(data, true);
  const l1 = data.Datafastoperationlogs.find((d) => d._id === "l1");
  check("errorMessage queda como lo escribe hoy el ErrorHandler", l1.errorMessage === NEW_MSG, l1.errorMessage);
  const det = JSON.parse(l1.errorDetails);
  const rules = det.errInfo.details.schemaRulesNotSatisfied;
  check("errorDetails: consideredValue y consideredValues son <omitido>; la regla, la razón y el tipo siguen",
        rules[0].propertiesNotSatisfied[0].details[0].consideredValue === "<omitido>" && rules[0].propertiesNotSatisfied[1].details[0].consideredValue === "<omitido>"
        && rules[1].consideredValues === "<omitido>" && rules[0].propertiesNotSatisfied[0].details[0].consideredType === "string"
        && rules[1].reason === "value was not found in enum" && det.code === 121, l1.errorDetails);
  const h = l1.errorHistory[0];
  check("errorHistory: su mensaje y su errorDetails cortado (no es JSON) también, y el resto del intento igual",
        h.errorMessage === NEW_MSG && !PII.test(h.errorDetails) && h.errorDetails.includes('"consideredValue":"<omitido>","consideredType":"string"')
        && h.retryCount === 1 && h.previousStatus === "FAILED" && h.failedAt === "2026-12-06", h);
  const m1 = data.Datafastprocessmetrics.find((d) => d._id === "m1");
  check("métricas: errorsHistory[].message sin el valor; las otras entradas y campos igual", m1.errorsHistory[0].message === NEW_MSG
        && m1.errorsHistory[1].message === "Dependencia rota" && m1.errorsHistory[0].nodeName === "MongoDB_op", m1.errorsHistory);
  const ownSB7 = JSON.stringify(data.Datafastoperationlogs.filter((d) => d.projectCode === "SB7")) + JSON.stringify(m1);
  check("ningún valor queda en los documentos del proyecto", !PII.test(ownSB7), ownSB7.match(PII));
  check("otro projectCode: intacto", data.Datafastoperationlogs.find((d) => d._id === "l4").errorMessage === OLD_MSG
        && data.Datafastprocessmetrics.find((d) => d._id === "m2").errorsHistory[0].message === OLD_MSG);
  check("sin la marca del ErrorHandler o sin valores: intactos", data.Datafastoperationlogs.find((d) => d._id === "l5").errorMessage.includes("valor 5")
        && data.Datafastoperationlogs.find((d) => d._id === "l3").errorDetails === '{"errInfo":{"failingDocumentId":"z"}}');
  check("el informe dice lo limpiado", report.collections.Datafastoperationlogs.changed === 1 && report.collections.Datafastprocessmetrics.changed === 1, report);
  check("la salida no lleva ningún valor", !PII.test(printed.join("\n")));
  const again = run(data, true).report;
  check("una segunda vez no encuentra nada (idempotente)", again.collections.Datafastoperationlogs.toChange === 0 && again.collections.Datafastprocessmetrics.toChange === 0, again);
}

console.log("C. Un documento que cambia mientras tanto no se pisa");
{
  const data = dataset();
  const { report } = run(data, true, { beforeUpdate: (name, filter, docs) => {
    if (name === "Datafastoperationlogs") docs.find((d) => d._id === "l1").errorHistory.push({ retryCount: 2, previousStatus: "FAILED" });
  } });
  const l1 = data.Datafastoperationlogs.find((d) => d._id === "l1");
  check("el updateOne filtra por los textos que leyó: no toca l1 y lo cuenta", l1.errorMessage === OLD_MSG && l1.errorHistory.length === 2
        && report.collections.Datafastoperationlogs.skippedConcurrent === 1, report.collections.Datafastoperationlogs);
}

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
