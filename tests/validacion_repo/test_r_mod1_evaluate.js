#!/usr/bin/env node
/**
 * Prueba unitaria local de R-MOD1 (opcion A, beta 0.0.9 de dataFAST_ModuleOrchestrator).
 *
 * Carga el jsCode REAL de Code_PrepareStageDispatch y Code_EvaluateStage desde
 * workflows/core/dataFAST_ModuleOrchestrator.json y los ejecuta con entradas simuladas
 * ($input, $(), Date). No toca n8n ni MongoDB.
 *
 * Uso: node tests/validacion_repo/test_r_mod1_evaluate.js
 * Sale con codigo 1 si alguna comprobacion falla.
 */
const fs = require("fs");
const path = require("path");

const repoRoot = path.resolve(__dirname, "..", "..");
const wf = JSON.parse(fs.readFileSync(path.join(repoRoot, "workflows", "core", "dataFAST_ModuleOrchestrator.json"), "utf8"));
const code = (name) => {
  const n = wf.nodes.find((x) => x.name === name);
  if (!n) throw new Error(`No existe el nodo ${name}`);
  return n.parameters.jsCode;
};
const EVAL = code("Code_EvaluateStage");
const DISPATCH = code("Code_PrepareStageDispatch");

const T0 = Date.parse("2026-11-17T18:00:00.000Z");
const MIN = 60 * 1000;
const initParams = { moduleName: "zz_sim_MOD", moduleExecutionId: "mod-1", n8nModuleExecutionId: "n8n-1" };

// Ejecuta un Code de n8n con un $input y un $() simulados.
function runCode(src, { input = [], dispatchItems = [], nowMs = T0 } = {}) {
  const $input = { first: () => ({ json: input[0] || {} }), all: () => input.map((j) => ({ json: j })) };
  const $ = (name) => ({
    first: () => ({ json: name === "Code_InitParams" ? initParams : (dispatchItems[0] || {}) }),
    all: () => (name === "Code_PrepareStageDispatch" ? dispatchItems.map((j) => ({ json: j })) : []),
  });
  // Date fijado a nowMs: new Date() y Date.now() devuelven ese instante.
  class FakeDate extends Date {
    constructor(...args) { if (args.length) super(...args); else super(nowMs); }
    static now() { return nowMs; }
  }
  return new Function("$input", "$", "Date", src)($input, $, FakeDate);
}

function dispatchFor(names, stageDispatchedAt = new Date(T0).toISOString()) {
  return names.map((processName) => ({ processName, stageDispatchedAt }));
}

let fails = 0;
let total = 0;
function check(label, cond, detail = "") {
  total++;
  if (cond) console.log(`  ✔ ${label}`);
  else { fails++; console.log(`  ✘ ${label} ${detail}`); }
}

const P = ["zz_p1", "zz_p2"];
const dispatch = dispatchFor(P);
// VerifyStageStatus con alwaysOutputData: sin documentos llega un item vacio.
const EMPTY = [{}];

console.log("A. Sin metricas, dentro del plazo (2 min): sigue esperando");
{
  const out = runCode(EVAL, { input: EMPTY, dispatchItems: dispatch, nowMs: T0 + 2 * MIN })[0].json;
  check("isStillRunning = true", out.isStillRunning === true, JSON.stringify(out));
  check("hasErrors = false", out.hasErrors === false);
  check("stageCompleted = false", out.stageCompleted === false);
  check("missingMetrics = [zz_p1, zz_p2]", JSON.stringify(out.missingMetrics) === JSON.stringify(P));
}

console.log("B. Sin metricas, plazo superado (6 min): la etapa falla");
{
  const out = runCode(EVAL, { input: EMPTY, dispatchItems: dispatch, nowMs: T0 + 6 * MIN })[0].json;
  check("hasErrors = true", out.hasErrors === true, JSON.stringify(out));
  check("isStillRunning = false (no espera mas)", out.isStillRunning === false);
  check("stageCompleted = false", out.stageCompleted === false);
  check("failedProcesses = los dos sin metricas", JSON.stringify(out.failedProcesses) === JSON.stringify(P));
}

console.log("C. Metricas completas en SUCCESS: etapa completada");
{
  const metrics = P.map((processName) => ({ processName, currentStatus: "SUCCESS" }));
  const out = runCode(EVAL, { input: metrics, dispatchItems: dispatch, nowMs: T0 + 2 * MIN })[0].json;
  check("stageCompleted = true", out.stageCompleted === true, JSON.stringify(out));
  check("hasErrors = false y isStillRunning = false", !out.hasErrors && !out.isStillRunning);
}

console.log("D. Parcial dentro del plazo: p1 SUCCESS, p2 sin metrica (2 min)");
{
  const out = runCode(EVAL, { input: [{ processName: "zz_p1", currentStatus: "SUCCESS" }], dispatchItems: dispatch, nowMs: T0 + 2 * MIN })[0].json;
  check("isStillRunning = true", out.isStillRunning === true, JSON.stringify(out));
  check("hasErrors = false", out.hasErrors === false);
  check("completedProcesses = [zz_p1]", JSON.stringify(out.completedProcesses) === JSON.stringify(["zz_p1"]));
}

console.log("E. Parcial con plazo superado: p1 SUCCESS, p2 sin metrica (6 min)");
{
  const out = runCode(EVAL, { input: [{ processName: "zz_p1", currentStatus: "SUCCESS" }], dispatchItems: dispatch, nowMs: T0 + 6 * MIN })[0].json;
  check("hasErrors = true", out.hasErrors === true, JSON.stringify(out));
  check("failedProcesses = [zz_p2]", JSON.stringify(out.failedProcesses) === JSON.stringify(["zz_p2"]));
  check("isStillRunning = false", out.isStillRunning === false);
}

console.log("F. p1 FAILED y p2 sin metrica dentro del plazo: espera a p2, la etapa ya tiene error");
{
  const out = runCode(EVAL, { input: [{ processName: "zz_p1", currentStatus: "FAILED" }], dispatchItems: dispatch, nowMs: T0 + 2 * MIN })[0].json;
  check("hasErrors = true", out.hasErrors === true, JSON.stringify(out));
  check("isStillRunning = true (espera a p2)", out.isStillRunning === true);
  check("stageCompleted = false", out.stageCompleted === false);
}

console.log("G. Un proceso RUNNING: sigue esperando, sin plazo");
{
  const out = runCode(EVAL, { input: [{ processName: "zz_p1", currentStatus: "RUNNING" }, { processName: "zz_p2", currentStatus: "RUNNING" }], dispatchItems: dispatch, nowMs: T0 + 30 * MIN })[0].json;
  check("isStillRunning = true aunque pase el plazo", out.isStillRunning === true, JSON.stringify(out));
  check("hasErrors = false", out.hasErrors === false);
}

console.log("H. PrepareStageDispatch registra stageDispatchedAt en cada proceso");
{
  const input = [{ processes: [{ processName: "zz_p1" }, { processName: "zz_p2" }], stage: 1, moduleName: "zz_sim_MOD", moduleExecutionId: "mod-1" }];
  const items = runCode(DISPATCH, { input, dispatchItems: [], nowMs: T0 });
  check("dos items de salida", items.length === 2, `len=${items.length}`);
  const iso = items[0] && items[0].json.stageDispatchedAt;
  check("stageDispatchedAt es ISO valido", typeof iso === "string" && !Number.isNaN(Date.parse(iso)), String(iso));
  check("mismo instante para todos los procesos de la etapa", items.every((i) => i.json.stageDispatchedAt === iso));
}

console.log(`\n${total - fails}/${total} comprobaciones correctas`);
process.exit(fails ? 1 : 0);
