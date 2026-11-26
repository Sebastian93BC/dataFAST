#!/usr/bin/env node
/**
 * escenarios.js — Lanza y verifica los escenarios de simulacion (plan VALIDACION-SIMULACION).
 *
 * Solo trabaja sobre la base de DESARROLLO (DATAFAST_MONGO_URI + DATAFAST_MONGO_DB de .env) y sobre los
 * workflows dataFAST de la instancia n8n de desarrollo (N8N_WEBHOOK_URL). Toca solo datos de prueba:
 *   Datafastprocess / Datafastoperationlogs / Datafastprocessmetrics con processName zz_sim_*, y las
 *   colecciones zz_sim_data_*.
 *
 * Uso:
 *   node tests/simulation/escenarios.js seed              blueprints zz_sim_* + datos sinteticos
 *   node tests/simulation/escenarios.js run S01 S02 ...   lanza y verifica (escribe RESULTADOS.md)
 *   node tests/simulation/escenarios.js prepare-s07       genera n8n/dataFAST.s07.json (URL rota)
 *   node tests/simulation/escenarios.js cleanup           borra los datos de prueba
 *
 *   node tests/simulation/escenarios.js seed-cm           datos de tests/collection_management (test_cm_*, Databasecollection)
 *
 * Escenarios: S01 S01b S01c S02 S03 S04 S05 S06 S07 S08 S09 S19 S10 (admite --seq=<id>) S10b S11 S20 S21 S22 S23 S24 S25 S26 S27 S28 S29 S12 S13 (S13 requiere --carga)
 * y de mayor nivel: S14 S15 S16 (modulos via dataFAST_ModuleOrchestrator), S17 (fechas con targetType MODULE),
 * S18 (plantilla little por webhook).
 * S03 usa el processCustomId de S02 y S04 el de S01 (guardados en sim/state.json).
 */
const fs = require("fs");
const path = require("path");
const lib = require("./lib");

const env = lib.readEnv();
const BASE = (() => {
  const b = lib.requireEnv(env, "N8N_WEBHOOK_URL");
  return b.endsWith("/") ? b : b + "/";
})();
const URL = {
  entry: BASE + "datafast-entry",
  splitter: BASE + "webhook-splitter",
  sequential: BASE + "sequential-dates-controller",
  batch: BASE + "batch-controller",
  module: BASE + "module-orchestrator",
  little: BASE + "datafast-little",
  cm: BASE + "datafast-collection-management",
};
const statePath = path.join(lib.paths.simOut, "state.json");
const OP_DATE = "2026-11-13";
const TERMINAL = ["SUCCESS", "FAILED"];

// ---------------------------------------------------------------- utilidades

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const loadState = () => (fs.existsSync(statePath) ? lib.readJson(statePath) : {});
const saveState = (s) => lib.writeJson(statePath, s);
const simProcess = (name) => {
  const docs = lib.ejsonToPlain(lib.readJson(lib.paths.simBlueprints));
  const doc = docs.find((d) => d.processName === name);
  if (!doc) lib.fail(`No existe ${name} en sim/Datafastprocess.sim.json. Ejecuta build_sim_processes.js.`);
  return doc;
};
const q = (script) => lib.mongoJson(env, script);
/** Lectura (GET) de la API de n8n, para inspeccionar ejecuciones. La clave viaja por stdin (curl -K -). */
function n8nGet(apiPath) {
  const base = (env.N8N_API_URL || "").replace(/\/$/, "");
  const r = require("child_process").spawnSync("curl", ["-sS", "-m", "60", "-K", "-", base + apiPath], { input: `header = "X-N8N-API-KEY: ${env.N8N_API_KEY}"\n`, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  try { return JSON.parse(r.stdout); } catch (e) { return null; }
}
const js = (v) => JSON.stringify(v);

class Checks {
  constructor(id) { this.id = id; this.items = []; }
  add(desc, ok, detail, kind = "FUN") { this.items.push({ desc, ok: !!ok, detail, kind }); }
  info(desc, detail) { this.items.push({ desc, ok: true, detail, kind: "INFO" }); }
  get passed() { return this.items.filter((i) => i.kind === "FUN").every((i) => i.ok); }
}

function snapshot(processName, pcid) {
  return q(`
const logs = db.Datafastoperationlogs.aggregate([
  { $match: { processCustomId: ${js(pcid)} } },
  { $project: { _id: 0, operationName: 1, parallelizationValue: 1, status: 1, retryCount: 1, errorMessage: 1,
    startTimestamp: 1, endTimestamp: 1, createdAt: 1, updatedAt: 1, operationSpecificDate: 1, triggeredBy: 1,
    t_createdAt: { $type: "$createdAt" }, t_updatedAt: { $type: "$updatedAt" },
    t_createdAtDate: { $type: "$createdAtDate" }, t_updatedAtDate: { $type: "$updatedAtDate" },
    t_updatedBy: { $type: "$updatedBy" }, t_duration: { $type: "$durationSeconds" } } }
]).toArray();
const metric = db.Datafastprocessmetrics.aggregate([
  { $match: { processName: ${js(processName)} } },
  { $addFields: { t_last: { $type: "$lastExecutionDurationSeconds" }, t_avg: { $type: "$averageDurationSeconds" },
    t_sum: { $type: "$totalDurationSecondsSum" }, t_createdAt: { $type: "$createdAt" }, t_updatedAt: { $type: "$updatedAt" },
    t_createdAtDate: { $type: "$createdAtDate" }, t_updatedAtDate: { $type: "$updatedAtDate" }, t_updatedBy: { $type: "$updatedBy" },
    n_retryHistory: { $size: { $ifNull: ["$retryHistory", []] } } } },
  { $project: { _id: 0, retryHistory: 0 } }
]).toArray()[0] || null;
print(EJSON.stringify({ logs, metric }, { relaxed: true }));`);
}

/** Espera a que la metrica del proceso quede en SUCCESS/FAILED para ese processCustomId. */
/**
 * Tras un crash el ErrorHandler pone la metrica en FAILED de inmediato, pero el splitter puede seguir despachando el lote
 * y el orquestador del proceso cierra despues con Orchestrator_LogicalFailure. Espera a que la corrida termine de verdad:
 * sin logs QUEUED/RUNNING y con la entrada Orchestrator_LogicalFailure de este processCustomId.
 */
async function waitSettledFailure(processName, pcid, timeoutSec) {
  const t0 = Date.now();
  let snap;
  while ((Date.now() - t0) / 1000 < timeoutSec) {
    snap = snapshot(processName, pcid);
    const m = snap.metric || {};
    const computing = snap.logs.some((l) => ["QUEUED", "RUNNING"].includes(l.status));
    const closed = (m.errorsHistory || []).some((e) => e.processCustomId === pcid && e.operationName === "Orchestrator_LogicalFailure");
    if (m.currentProcessCustomId === pcid && m.currentStatus === "FAILED" && !computing && closed) return { snap, seconds: Math.round((Date.now() - t0) / 1000), timedOut: false };
    await sleep(15000);
  }
  return { snap: snapshot(processName, pcid), seconds: timeoutSec, timedOut: true };
}

async function waitTerminal(processName, pcid, timeoutSec) {
  const t0 = Date.now();
  let snap;
  while ((Date.now() - t0) / 1000 < timeoutSec) {
    await sleep(10000);
    snap = snapshot(processName, pcid);
    const m = snap.metric;
    if (m && m.currentProcessCustomId === pcid && TERMINAL.includes(m.currentStatus)) {
      return { snap, seconds: Math.round((Date.now() - t0) / 1000), timedOut: false };
    }
  }
  return { snap: snapshot(processName, pcid), seconds: timeoutSec, timedOut: true };
}

function launch(processName, id) {
  const res = lib.postJson(URL.entry, { processName, operationDate: OP_DATE, triggeredBy: `sim_${id}` });
  return { res, pcid: res.json && res.json.processCustomId };
}

function statusCount(logs) {
  const c = {};
  for (const l of logs) c[l.status] = (c[l.status] || 0) + 1;
  return c;
}

function checkTrazabilidad(ch, snap) {
  const need = ["createdAt", "createdAtDate", "updatedAt", "updatedAtDate"];
  const missLogs = new Set();
  for (const l of snap.logs) {
    for (const f of need) if (l["t_" + f] !== "date") missLogs.add(f);
    if (l.t_updatedBy !== "string") missLogs.add("updatedBy");
  }
  ch.add("Trazabilidad en logs (createdAt/createdAtDate/updatedAt/updatedAtDate date, updatedBy)", missLogs.size === 0,
    missLogs.size ? `faltan o con tipo incorrecto: ${[...missLogs].join(", ")}` : "ok", "TRZ");
  const m = snap.metric;
  if (m) {
    const missM = need.filter((f) => m["t_" + f] !== "date");
    if (m.t_updatedBy !== "string") missM.push("updatedBy");
    ch.add("Trazabilidad en la metrica", missM.length === 0, missM.length ? `faltan: ${missM.join(", ")}` : "ok", "TRZ");
  }
}

function checkDependencyOrder(ch, doc, logs) {
  const byOp = {};
  for (const l of logs) (byOp[l.operationName] = byOp[l.operationName] || []).push(l);
  const violations = [];
  for (const op of doc.operations) {
    if (op.isActive === false || !byOp[op.operationName]) continue;
    const starts = byOp[op.operationName].map((l) => l.startTimestamp).filter(Boolean).map((d) => Date.parse(d));
    if (!starts.length) continue;
    const firstStart = Math.min(...starts);
    for (const dep of op.dependencies) {
      const ends = (byOp[dep] || []).map((l) => l.endTimestamp).filter(Boolean).map((d) => Date.parse(d));
      if (ends.length && firstStart < Math.max(...ends)) violations.push(`${op.operationName} empezo antes de terminar ${dep}`);
    }
  }
  ch.add("Ninguna operacion empieza antes de que terminen sus dependencias", violations.length === 0, violations.slice(0, 5).join("; ") || "ok");
}

function checkMetricDuration(ch, m, expectSuccess) {
  ch.add("lastExecutionDurationSeconds es double", m && m.t_last === "double", m && m.t_last);
  ch.add("totalDurationSecondsSum es double", m && m.t_sum === "double", m && m.t_sum);
  if (expectSuccess) {
    const avg = m.totalSuccessCount ? m.totalDurationSecondsSum / m.totalSuccessCount : null;
    ch.add("averageDurationSeconds = suma / exitos", m && m.t_avg === "double" && Math.abs(m.averageDurationSeconds - avg) < 0.02,
      `${m && m.averageDurationSeconds} vs ${avg}`);
  }
}

function expectedRows(doc) {
  return doc.operations.reduce((acc, op) => acc + (op.isActive === false ? 1 : op.parallelBatchCount || 1), 0);
}

// ---------------------------------------------------------------- modulos

const moduleProcesses = (moduleName) =>
  lib.ejsonToPlain(lib.readJson(lib.paths.simBlueprints)).filter((d) => d.moduleName === moduleName)
    .map((d) => ({ processName: d.processName, stage: d.moduleStage, processType: d.processType }));

function moduleSnapshot(moduleExecutionId) {
  return q(`
const metrics = db.Datafastprocessmetrics.find({ moduleExecutionId: ${js(moduleExecutionId)} },
  { _id: 0, processName: 1, currentStatus: 1, currentStartTimestamp: 1, endTimestamp: 1, moduleStage: 1 }).toArray();
const logs = db.Datafastoperationlogs.aggregate([{ $match: { moduleExecutionId: ${js(moduleExecutionId)} } },
  { $group: { _id: "$processName", n: { $sum: 1 } } }]).toArray();
print(EJSON.stringify({ metrics, logs }, { relaxed: true }));`);
}

const DONE = ["SUCCESS", "FAILED", "IDLE"];

/** Lanza un modulo y espera a que terminen todos sus procesos, o a que falle uno sin avance posterior. */
async function runModule(ch, moduleName, id, timeoutSec) {
  const procs = moduleProcesses(moduleName);
  const r = lib.postJson(URL.module, { moduleName, operationDate: OP_DATE, mode: "FULL", triggeredBy: `sim_${id}` });
  const meid = r.json && r.json.moduleExecutionId;
  ch.add(`ACK del orquestador de modulos (${moduleName})`, r.code === 200 && meid, `HTTP ${r.code} ${r.body.slice(0, 160)}`);
  if (!meid) return null;
  const t0 = Date.now();
  let snap = { metrics: [], logs: [] };
  let failedAt = null;
  while ((Date.now() - t0) / 1000 < timeoutSec) {
    await sleep(20000);
    snap = moduleSnapshot(meid);
    const done = snap.metrics.filter((m) => DONE.includes(m.currentStatus));
    if (done.length === procs.length) break;
    if (snap.metrics.some((m) => m.currentStatus === "FAILED")) {
      failedAt = failedAt || Date.now();
      if ((Date.now() - failedAt) / 1000 > 180) break;
    }
  }
  return { meid, procs, snap, seconds: Math.round((Date.now() - t0) / 1000) };
}

function checkStageOrder(ch, procs, metrics) {
  const byName = Object.fromEntries(metrics.map((m) => [m.processName, m]));
  const stages = [...new Set(procs.map((p) => p.stage))].sort((a, b) => a - b);
  const problems = [];
  for (let i = 1; i < stages.length; i++) {
    const prev = procs.filter((p) => p.stage === stages[i - 1]).map((p) => byName[p.processName]).filter(Boolean);
    const cur = procs.filter((p) => p.stage === stages[i]).map((p) => byName[p.processName]).filter(Boolean);
    if (!prev.length || !cur.length) continue;
    const prevEnd = Math.max(...prev.map((m) => Date.parse(m.endTimestamp || 0)));
    const curStart = Math.min(...cur.map((m) => Date.parse(m.currentStartTimestamp || 0)));
    if (curStart < prevEnd) problems.push(`etapa ${stages[i]} empezo antes de terminar la etapa ${stages[i - 1]}`);
  }
  ch.add("Las etapas corren en orden (ninguna empieza antes de que termine la anterior)", problems.length === 0, problems.join("; ") || "ok");
}

function checkModuleOutcome(ch, run, expected) {
  const byName = Object.fromEntries(run.snap.metrics.map((m) => [m.processName, m]));
  for (const p of run.procs) {
    const m = byName[p.processName];
    const want = expected[p.processName];
    if (want === "NO_LANZADO") ch.add(`${p.processName} (etapa ${p.stage}) no se lanza`, !m, m ? m.currentStatus : "sin metrica");
    else ch.add(`${p.processName} (etapa ${p.stage}, ${p.processType}) termina ${want.join("/")}`, m && want.includes(m.currentStatus), m ? m.currentStatus : "sin metrica para este moduleExecutionId");
  }
  const logsBy = Object.fromEntries(run.snap.logs.map((l) => [l._id, l.n]));
  const lanzados = run.procs.filter((p) => expected[p.processName] !== "NO_LANZADO");
  ch.info("Logs con moduleExecutionId por proceso", lanzados.map((p) => `${p.processName}=${logsBy[p.processName] || 0}`).join(", "));
  ch.info("Duracion del modulo", `${run.seconds} s`);
}

function seqRuns(seqId) {
  return q(`
const r = db.Datafastoperationlogs.aggregate([
  { $match: { sequenceExecutionId: ${js(seqId)} } },
  { $group: { _id: "$processCustomId", date: { $first: "$operationSpecificDate" }, statuses: { $push: "$status" },
    firstCreated: { $min: "$createdAt" }, lastEnd: { $max: "$endTimestamp" } } },
  { $sort: { firstCreated: 1 } }
]).toArray();
print(EJSON.stringify(r, { relaxed: true }));`);
}

/** Busca, entre las ejecuciones recientes del ErrorHandler posteriores a `sinceMs`, el aviso fail-fast del controlador de fechas que cumpla `match`. */
async function findFailFastAlert(sinceMs, match, tries = 12) {
  const ehId = (lib.readJson(lib.paths.targets).targets.find((x) => x.name === "dataFAST_ErrorHandler") || {}).id;
  for (let i = 0; i < tries; i++) {
    const lst = n8nGet(`/api/v1/executions?workflowId=${ehId}&limit=15&includeData=true`);
    for (const ex of (lst && lst.data) || []) {
      if (Date.parse(ex.startedAt) < sinceMs) continue;
      const rd = (ex.data && ex.data.resultData && ex.data.resultData.runData) || {};
      const norm = rd.Code_NormalizeExternalFailFast && rd.Code_NormalizeExternalFailFast[0].data.main[0][0].json;
      if (norm && match(norm)) return norm;
    }
    await sleep(15000);
  }
  return null;
}

// ---------------------------------------------------------------- escenarios

const SCENARIOS = {
  async S01(ch, state) {
    const doc = simProcess("zz_sim_ventas_diarias");
    const antes = snapshot(doc.processName, "-").metric;
    const { res, pcid } = launch(doc.processName, "S01");
    ch.add("ACK del orquestador con processCustomId", res.code === 200 && pcid, `HTTP ${res.code} ${res.body.slice(0, 160)}`);
    if (!pcid) return;
    state.S01 = pcid;
    const { snap, seconds, timedOut } = await waitTerminal(doc.processName, pcid, 600);
    ch.add("Termina SUCCESS", !timedOut && snap.metric.currentStatus === "SUCCESS", `${snap.metric && snap.metric.currentStatus} en ${seconds} s`);
    if (antes && antes.totalRetriesCount >= 1) {
      ch.add("A4: una corrida NEW conserva totalRetriesCount y retryHistory", snap.metric.totalRetriesCount === antes.totalRetriesCount && snap.metric.n_retryHistory === antes.n_retryHistory, `totalRetriesCount ${antes.totalRetriesCount} -> ${snap.metric.totalRetriesCount}; retryHistory ${antes.n_retryHistory} -> ${snap.metric.n_retryHistory}`);
    }
    const sc = statusCount(snap.logs);
    ch.add("Logs: 4 COMPLETED + 1 SKIPPED", sc.COMPLETED === 4 && sc.SKIPPED === 1, js(sc));
    ch.add("durationSeconds double en los COMPLETED", snap.logs.filter((l) => l.status === "COMPLETED").every((l) => l.t_duration === "double"));
    checkDependencyOrder(ch, doc, snap.logs);
    checkMetricDuration(ch, snap.metric, true);
    checkTrazabilidad(ch, snap);
  },

  async S01b(ch) {
    const doc = simProcess("zz_sim_trx_daily_format");
    const { res, pcid } = launch(doc.processName, "S01b");
    ch.add("ACK", res.code === 200 && pcid, `HTTP ${res.code}`);
    if (!pcid) return;
    const { snap, seconds, timedOut } = await waitTerminal(doc.processName, pcid, 1800);
    ch.add("Termina SUCCESS", !timedOut && snap.metric.currentStatus === "SUCCESS", `${snap.metric && snap.metric.currentStatus} en ${seconds} s`);
    const rows = expectedRows(doc);
    const sc = statusCount(snap.logs);
    ch.add(`${rows} logs (operaciones x paralelismo), todos COMPLETED`, snap.logs.length === rows && sc.COMPLETED === rows, `${snap.logs.length} logs ${js(sc)}`);
    const keys = new Set(snap.logs.map((l) => `${l.operationName}|${l.parallelizationValue}`));
    ch.add("Clave unica sin duplicados", keys.size === snap.logs.length);
    checkDependencyOrder(ch, doc, snap.logs);
    checkTrazabilidad(ch, snap);
  },

  async S01c(ch) {
    const doc = simProcess("zz_sim_trx_grouping");
    const { res, pcid } = launch(doc.processName, "S01c");
    ch.add("ACK", res.code === 200 && pcid, `HTTP ${res.code}`);
    if (!pcid) return;
    const { snap, seconds, timedOut } = await waitTerminal(doc.processName, pcid, 1200);
    ch.add("Termina SUCCESS", !timedOut && snap.metric.currentStatus === "SUCCESS", `${snap.metric && snap.metric.currentStatus} en ${seconds} s`);
    checkDependencyOrder(ch, doc, snap.logs);
    checkTrazabilidad(ch, snap);
    const ops = doc.operations.filter((o) => o.isActive !== false).map((o) => o.operationName);
    const biz = q(`
const t = db.getCollection("zz_sim_data_trx_grouping");
const ops = ${js(ops)};
const bad = (cond) => t.countDocuments(cond);
const r = {
  total: t.countDocuments({}),
  source: db.zz_sim_data_trx.countDocuments({}),
  tipos: bad({ $or: [ { createdAt: { $not: { $type: "date" } } }, { updatedAt: { $not: { $type: "date" } } },
    { createdAtDate: { $not: { $type: "date" } } }, { updatedAtDate: { $not: { $type: "date" } } },
    { createdBy: { $not: { $type: "string" } } }, { updatedBy: { $not: { $type: "string" } } },
    { lastUserId: { $exists: false } }, { userId: { $exists: false } } ] }),
  sinBlame: bad({ $or: ops.map((o) => ({ ["blame_" + o]: { $exists: false } })) }),
  createdPisado: bad({ $or: ops.map((o) => ({ $expr: { $gt: ["$createdAt", "$blame_" + o + ".updatedAt"] } })) }),
  updatedAntes: bad({ $expr: { $lt: ["$updatedAt", "$createdAt"] } })
};
print(EJSON.stringify(r));`);
    ch.add("Cada documento de origen tiene su documento de negocio", biz.total === biz.source && biz.total > 0, `${biz.total}/${biz.source}`);
    ch.add("Trazabilidad de negocio: tipos y campos de autoria", biz.tipos === 0, `${biz.tipos} documentos con problemas`, "TRZ");
    ch.add("blame_<operacion> de todas las operaciones", biz.sinBlame === 0, `${biz.sinBlame} documentos sin algun blame`, "TRZ");
    ch.add("createdAt no se pisa en actualizaciones", biz.createdPisado === 0 && biz.updatedAntes === 0,
      `pisados ${biz.createdPisado}, updatedAt<createdAt ${biz.updatedAntes}`, "TRZ");
  },

  async S02(ch, state) {
    const doc = simProcess("zz_sim_mkt_email_result");
    const before = snapshot(doc.processName, "-").metric;
    const { res, pcid } = launch(doc.processName, "S02");
    ch.add("ACK", res.code === 200 && pcid, `HTTP ${res.code}`);
    if (!pcid) return;
    state.S02 = pcid;
    const { snap, seconds, timedOut } = await waitTerminal(doc.processName, pcid, 600);
    const m = snap.metric;
    ch.add("Termina FAILED", !timedOut && m.currentStatus === "FAILED", `${m && m.currentStatus} en ${seconds} s`);
    const by = Object.fromEntries(snap.logs.map((l) => [l.operationName, l]));
    ch.add("01_updated_graylist_people FAILED (sin ruta)", by["01_updated_graylist_people"]?.status === "FAILED" && /sin ruta/.test(by["01_updated_graylist_people"]?.errorMessage || ""), by["01_updated_graylist_people"]?.errorMessage);
    ch.add("03_updated_email_blacklist_people sigue PENDING", by["03_updated_email_blacklist_people"]?.status === "PENDING", by["03_updated_email_blacklist_people"]?.status);
    ch.add("Rama company COMPLETED", ["02_updated_graylist_company", "04_updated_email_blacklist_company"].every((o) => by[o]?.status === "COMPLETED"));
    const last = (m.errorsHistory || []).slice(-1)[0];
    ch.add("errorsHistory termina en Orchestrator_LogicalFailure", last && last.operationName === "Orchestrator_LogicalFailure", last && last.operationName);
    checkMetricDuration(ch, m, false);
    ch.add("En fallo no suma a totalDurationSecondsSum", !before || m.totalDurationSecondsSum === before.totalDurationSecondsSum, `${before && before.totalDurationSecondsSum} -> ${m.totalDurationSecondsSum}`);
    checkTrazabilidad(ch, snap);
  },

  async S03(ch, state) {
    const pcid = state.S02;
    if (!pcid) return ch.add("Requiere S02 previo", false, "ejecuta S02 primero");
    const r1 = lib.postJson(URL.entry, { processCustomId: pcid, mode: "RETRY_FULL", triggeredBy: "sim_S03" });
    ch.add("1er RETRY_FULL aceptado", r1.code === 200 && /accepted/.test(r1.body), `HTTP ${r1.code} ${r1.body.slice(0, 160)}`);
    const { snap, timedOut } = await waitTerminal("zz_sim_mkt_email_result", pcid, 600);
    const op = snap.logs.find((l) => l.operationName === "01_updated_graylist_people");
    ch.add("Tras el reintento vuelve a FAILED con retryCount 1", !timedOut && op?.status === "FAILED" && op?.retryCount === 1, `${op?.status} retryCount=${op?.retryCount}`);
    const m3 = snap.metric || {};
    ch.add("A4: el FAILED conserva totalRetriesCount y retryHistory", m3.totalRetriesCount >= 1 && m3.n_retryHistory >= 1, `totalRetriesCount=${m3.totalRetriesCount} retryHistory=${m3.n_retryHistory}`);
    const r2 = lib.postJson(URL.entry, { processCustomId: pcid, mode: "RETRY_FULL", triggeredBy: "sim_S03b" });
    ch.add("2o RETRY_FULL rechazado (Reintentos agotados)", r2.code >= 400 || /agotados/i.test(r2.body), `HTTP ${r2.code} ${r2.body.slice(0, 200)}`);
  },

  async S04(ch, state) {
    const pcid = state.S01;
    if (!pcid) return ch.add("Requiere S01 previo", false, "ejecuta S01 primero");
    const r = lib.postJson(URL.entry, { processCustomId: pcid, mode: "RETRY_GROUP", operations: ["op4_calculo_kpis"], triggeredBy: "sim_S04" });
    ch.add("RETRY_GROUP aceptado", r.code === 200 && /accepted/.test(r.body), `HTTP ${r.code} ${r.body.slice(0, 160)}`);
    const { snap, timedOut } = await waitTerminal("zz_sim_ventas_diarias", pcid, 600);
    const op = snap.logs.find((l) => l.operationName === "op4_calculo_kpis");
    ch.add("op4 se reejecuta: COMPLETED con retryCount 1", op?.status === "COMPLETED" && op?.retryCount === 1, `${op?.status} retryCount=${op?.retryCount}`);
    ch.add("El proceso vuelve a SUCCESS", !timedOut && snap.metric.currentStatus === "SUCCESS", snap.metric && snap.metric.currentStatus);
    const m4 = snap.metric || {};
    ch.add("A4: el SUCCESS conserva totalRetriesCount y retryHistory", m4.totalRetriesCount >= 1 && m4.n_retryHistory >= 1, `totalRetriesCount=${m4.totalRetriesCount} retryHistory=${m4.n_retryHistory}`);
  },

  async S05(ch) {
    const doc = simProcess("zz_sim_mkt_profile360");
    const { res, pcid } = launch(doc.processName, "S05");
    ch.add("ACK", res.code === 200 && pcid, `HTTP ${res.code}`);
    if (!pcid) return;
    const { snap, seconds, timedOut } = await waitSettledFailure(doc.processName, pcid, 1500);
    ch.add("Termina FAILED (sin operaciones en curso y cerrada por el orquestador)", !timedOut && snap.metric.currentStatus === "FAILED", `${snap.metric && snap.metric.currentStatus} en ${seconds} s`);
    const by = Object.fromEntries(snap.logs.map((l) => [l.operationName, l]));
    ch.add("07_banking_people sellada FAILED por el ErrorHandler", by["07_banking_people"]?.status === "FAILED", `${by["07_banking_people"]?.status}: ${(by["07_banking_people"]?.errorMessage || "").slice(0, 120)}`);
    ch.add("12_consolidate_profile360_people no se despacha (PENDING)", by["12_consolidate_profile360_people"]?.status === "PENDING", by["12_consolidate_profile360_people"]?.status);
    ch.add("Ninguna operacion queda QUEUED/RUNNING", !snap.logs.some((l) => ["QUEUED", "RUNNING"].includes(l.status)), js(statusCount(snap.logs)));
    // R-EH4: el ErrorHandler agrega a errorsHistory una entrada con operationName = workflow caido (el ejecutor del proceso),
    // nodeName = ultimo nodo y message = el error de n8n (con comillas). El orquestador agrega despues Orchestrator_LogicalFailure.
    // Se compara con el errorMessage del log sellado, que es el mismo texto.
    const hist = snap.metric.errorsHistory || [];
    // El log lleva el mensaje con el tipo de fallo como prefijo ("Operacion caida en su ejecutor: ..."); errorsHistory guarda el error tal cual.
    const ehEntry = hist.find((e) => e.operationName !== "Orchestrator_LogicalFailure" && /07_banking_people/.test(String(e.message || "")));
    ch.add("R-EH4: errorsHistory conserva la entrada del ErrorHandler con el mensaje del crash", !!ehEntry, ehEntry ? `${ehEntry.operationName} / ${ehEntry.nodeName}` : `sin entrada del ErrorHandler; errorsHistory = ${hist.map((e) => e.operationName).join(", ") || "vacio"}`);
  },

  async S06(ch) {
    const { res, pcid } = launch("zz_sim_sin_ejecutor", "S06");
    ch.add("ACK", res.code === 200 && pcid, `HTTP ${res.code}`);
    if (!pcid) return;
    const { snap, seconds, timedOut } = await waitTerminal("zz_sim_sin_ejecutor", pcid, 600);
    const op = snap.logs[0];
    ch.add("La operacion queda FAILED (ErrorHandler nivel 2)", op && op.status === "FAILED", `${op && op.status} en ${seconds} s`);
    ch.add("El proceso termina FAILED", !timedOut && snap.metric.currentStatus === "FAILED", snap.metric && snap.metric.currentStatus);
  },

  async S07(ch) {
    ch.info("Requiere preparacion", "1) node escenarios.js prepare-s07  2) n8n_api.js update n8n/dataFAST.s07.json --confirm (con confirmacion)  3) run S07  4) n8n_api.js update n8n/dataFAST.json --confirm para restaurar");
    const { res, pcid } = launch("zz_sim_ventas_diarias", "S07");
    ch.add("ACK", res.code === 200 && pcid, `HTTP ${res.code}`);
    if (!pcid) return;
    await sleep(120000);
    const snap = snapshot("zz_sim_ventas_diarias", pcid);
    const sc = statusCount(snap.logs);
    ch.add("Los logs PENDING pasan a FAILED (ErrorHandler nivel 3)", !sc.PENDING && sc.FAILED > 0, js(sc));
  },

  async S08(ch) {
    const r1 = lib.postJson(URL.splitter, { processCustomId: "zz_sim_s08", operationsToExecute: [] }, { timeoutSec: 20 });
    ch.add("Lote vacio: 400 con motivo (R-SPL1)", r1.code === 400 && /operationsToExecute/.test(r1.body), `HTTP ${r1.code} ${r1.body.slice(0, 160)}`);
    const r2 = lib.postJson(URL.splitter, {}, { timeoutSec: 20 });
    ch.add("Payload {}: 400 con motivo (R-SPL1)", r2.code === 400 && /rejected/.test(r2.body), `HTTP ${r2.code} ${r2.body.slice(0, 160)}`);
    const r3 = lib.postJson(URL.splitter, { processCustomId: "zz_sim_s08", operationsToExecute: [{ nombre: "sin_id" }] }, { timeoutSec: 20 });
    ch.add("Operacion sin _id: 400 con motivo", r3.code === 400 && /_id/.test(r3.body), `HTTP ${r3.code} ${r3.body.slice(0, 160)}`);
  },

  // S19: validacion de entrada (plan ROBUSTEZ-PENDIENTES, A1 y A2). Solo envia entradas rechazables: no crea logs.
  async S19(ch) {
    const evil = `zz_sim_x" }, { "$ne": "`;
    const casos = [
      ["processName con comillas y operador", URL.entry, { processName: evil }, 400, /processName/],
      ["processName con espacios", URL.entry, { processName: "a b" }, 400, /processName/],
      ["processName objeto", URL.entry, { processName: { $ne: null } }, 400, /processName/],
      ["RETRY con processCustomId hostil", URL.entry, { mode: "RETRY_FULL", processCustomId: evil }, 400, /processCustomId/],
      ["moduleExecutionId hostil", URL.entry, { processName: "zz_sim_ventas_diarias", moduleExecutionId: evil }, 400, /moduleExecutionId/],
      ["moduleStage no numerico", URL.entry, { processName: "zz_sim_ventas_diarias", moduleStage: "1; drop" }, 400, /moduleStage/],
      ["operationDate no fecha", URL.entry, { processName: "zz_sim_ventas_diarias", operationDate: "no-es-fecha" }, 400, /operationDate/],
      ["RETRY de un processCustomId inexistente", URL.entry, { mode: "RETRY_FULL", processCustomId: "zz_sim_no_existe" }, 404, /rejected/],
      ["blueprint inexistente", URL.entry, { processName: "zz_sim_no_existe" }, 404, /rejected/],
    ];
    for (const [label, url, body, code, re] of casos) {
      const r = lib.postJson(url, body, { timeoutSec: 30 });
      ch.add(label + " -> " + code, r.code === code && re.test(r.body), `HTTP ${r.code} ${r.body.slice(0, 160)}`);
    }
    const m = lib.postJson(URL.module, { moduleName: evil, mode: "FULL" }, { timeoutSec: 30 });
    ch.add("Modulo con moduleName hostil: 404 (no encuentra, no inyecta)", m.code === 404, `HTTP ${m.code} ${m.body.slice(0, 160)}`);
  },

  async S09(ch) {
    const r = lib.postJson(BASE + "zz_sim_ventas_diarias", {}, { timeoutSec: 20 });
    ch.add("Ejecutor con {}: ACK 200 con n8nExecutionId", r.code === 200 && r.json && r.json.n8nExecutionId, `HTTP ${r.code} ${r.body.slice(0, 160)}`);
    ch.info("Nivel 4 del ErrorHandler", "La ejecucion debe fallar despues del ACK; se revisa en n8n (ver ejecucion, con confirmacion) si hace falta.");
  },

  async S10(ch) {
    // Fechas con targetType PROCESS sobre zz_sim_trx_enrichment. Con --seq=<sequenceExecutionId> se
    // adjunta a una secuencia ya lanzada (p. ej. tras un corte de red) en vez de lanzar otra.
    const arg = process.argv.find((a) => a.startsWith("--seq="));
    let seqId = arg ? arg.slice(6) : null;
    if (!seqId) {
      const r = lib.postJson(URL.sequential, { targetType: "PROCESS", processName: "zz_sim_trx_enrichment", startDate: "2026-01-01", endDate: "2026-01-03", triggeredBy: "sim_S10" });
      seqId = r.json && r.json.sequenceExecutionId;
      ch.add("ACK del controlador (PROCESS zz_sim_trx_enrichment)", r.code === 200 && seqId, `HTTP ${r.code} ${r.body.slice(0, 160)}`);
      if (!seqId) return;
    } else ch.info("Adjunto a la secuencia", seqId);
    const t0 = Date.now();
    let runs = [];
    while ((Date.now() - t0) / 1000 < 3600) {
      runs = seqRuns(seqId);
      if (runs.length === 3 && runs.every((x) => x.statuses.every((st) => ["COMPLETED", "SKIPPED"].includes(st)))) break;
      if (runs.some((x) => x.statuses.includes("FAILED"))) break;
      await sleep(30000);
    }
    ch.add("3 fechas, una corrida por fecha, todas COMPLETED", runs.length === 3 && runs.every((x) => x.statuses.every((st) => ["COMPLETED", "SKIPPED"].includes(st))),
      runs.map((x) => `${x.date}:${x.statuses.length}`).join(", "));
    let ordered = true;
    for (let i = 1; i < runs.length; i++) if (Date.parse(runs[i].firstCreated) < Date.parse(runs[i - 1].lastEnd || 0)) ordered = false;
    ch.add("Una fecha a la vez, en orden", ordered && runs.length === 3);
  },

  async S10b(ch) {
    // Fail-fast del controlador de fechas (PROCESS) con un proceso que falla en la 1a fecha.
    const tS10b = Date.now();
    const r = lib.postJson(URL.sequential, { targetType: "PROCESS", processName: "zz_sim_mkt_email_result", startDate: "2026-01-01", endDate: "2026-01-03", triggeredBy: "sim_S10b" });
    const seqId = r.json && r.json.sequenceExecutionId;
    ch.add("ACK del controlador (PROCESS zz_sim_mkt_email_result)", r.code === 200 && seqId, `HTTP ${r.code} ${r.body.slice(0, 160)}`);
    if (!seqId) return;
    const t0 = Date.now();
    let runs = [];
    let failedAt = null;
    while ((Date.now() - t0) / 1000 < 1200) {
      await sleep(20000);
      runs = seqRuns(seqId);
      if (runs.some((x) => x.statuses.includes("FAILED"))) {
        failedAt = failedAt || Date.now();
        if ((Date.now() - failedAt) / 1000 > 240) break;
      }
    }
    ch.add("Fail-fast: solo se lanza la 1a fecha", runs.length === 1 && runs[0].statuses.includes("FAILED"), `${runs.length} corridas`);
    // D1: el aviso llega al ErrorHandler con el contexto (antes llegaba vacio: «Fecha null (1/null)»)
    const al = await findFailFastAlert(tS10b, (n) => n.processName === "zz_sim_mkt_email_result" && /Fail-Fast Secuencial/.test(n.errorMessage || ""));
    ch.add("Aviso fail-fast en el ErrorHandler: rol, proceso, fecha y motivo (no vacio)", !!al && al.role === "DATES_CONTROLLER" && al.processName === "zz_sim_mkt_email_result" && al.operationDate === "2026-01-01" && /Fecha 2026-01-01 \(1\/3\)|Fecha 2026-01-01 \(01\/3\)/.test(al.errorMessage), al ? JSON.stringify({ role: al.role, processName: al.processName, operationDate: al.operationDate, msg: String(al.errorMessage).slice(0, 100) }) : "no se encontro el aviso en el ErrorHandler");
  },

  async S11(ch) {
    lib.mongosh(env, `db.zz_sim_data_webhook.updateMany({}, { $unset: { processCustomId: "", batchIndex: "", batchStatus: "", claimedAt: "", processedAt: "", processedByBatchId: "" } });`);
    const r = lib.postJson(URL.batch, { processName: "zz_sim_mkt_webhook_batch", operationDate: OP_DATE, triggeredBy: "sim_S11" });
    const pcid = r.json && r.json.processCustomId;
    ch.add("ACK del controlador batch (2xx)", r.code >= 200 && r.code < 300 && pcid, `HTTP ${r.code} ${r.body.slice(0, 160)}`);
    if (!pcid) return;
    const t0 = Date.now();
    let s;
    while ((Date.now() - t0) / 1000 < 900) {
      await sleep(15000);
      s = q(`
const ctrl = db.Datafastoperationlogs.findOne({ processCustomId: ${js(pcid)}, operationName: "batch_controller" }, { status: 1, endTimestamp: 1 });
const workers = db.Datafastoperationlogs.aggregate([{ $match: { processCustomId: ${js(pcid)}, operationName: { $ne: "batch_controller" } } }, { $group: { _id: "$status", n: { $sum: 1 } } }]).toArray();
const lastWorker = db.Datafastoperationlogs.find({ processCustomId: ${js(pcid)}, operationName: { $ne: "batch_controller" } }, { endTimestamp: 1 }).sort({ endTimestamp: -1 }).limit(1).toArray()[0] || null;
const data = { total: db.zz_sim_data_webhook.countDocuments({}), processed: db.zz_sim_data_webhook.countDocuments({ batchStatus: "PROCESSED", processCustomId: ${js(pcid)} }) };
const metric = db.Datafastprocessmetrics.findOne({ processName: "zz_sim_mkt_webhook_batch" }, { currentStatus: 1, currentProcessCustomId: 1 });
print(EJSON.stringify({ ctrl, workers, lastWorker, data, metric }, { relaxed: true }));`);
      if (s.ctrl && ["COMPLETED", "FAILED"].includes(s.ctrl.status)) break;
    }
    const cfg = lib.readJson(lib.paths.config).processes.find((p) => p.name === "zz_sim_mkt_webhook_batch");
    const expectedBatches = Math.ceil(s.data.total / cfg.overrides.batchSize);
    const done = (s.workers.find((w) => w._id === "COMPLETED") || {}).n || 0;
    ch.add("Controlador COMPLETED", s.ctrl && s.ctrl.status === "COMPLETED", s.ctrl && s.ctrl.status);
    ch.add(`${expectedBatches} lotes COMPLETED`, done === expectedBatches, js(s.workers));
    ch.add("Todos los documentos PROCESSED", s.data.processed === s.data.total, `${s.data.processed}/${s.data.total}`);
    ch.add("Metrica cerrada", s.metric && s.metric.currentProcessCustomId === pcid && ["IDLE", "SUCCESS"].includes(s.metric.currentStatus), s.metric && s.metric.currentStatus);
    // R-BATCH2: el controlador espera a sus workers, asi que cierra despues del ultimo
    const tEnd = (v) => (v && v.$date ? new Date(v.$date) : v ? new Date(v) : null);
    const ctrlEnd = tEnd(s.ctrl && s.ctrl.endTimestamp), lastEnd = tEnd(s.lastWorker && s.lastWorker.endTimestamp);
    ch.add("R-BATCH2: el controlador cierra despues de su ultimo worker", !!ctrlEnd && !!lastEnd && ctrlEnd >= lastEnd, js({ ctrlEnd, lastEnd }));
  },

  // S29: R-BATCH2. Un worker batch falla despues del lanzamiento: el controlador lo espera y cierra FAILED.
  // Un validador en zz_sim_data_rbatch2 rechaza marcar PROCESSED el documento failMe, asi que solo falla el worker
  // de ese lote (los otros dos terminan bien). Usa la plantilla batch con un blueprint propio (zz_sim_rbatch2_fail).
  async S29(ch) {
    const before = q(`
const base = db.Datafastprocess.findOne({ processName: "zz_sim_mkt_webhook_batch" });
if (!base) throw new Error("falta el blueprint zz_sim_mkt_webhook_batch (ejecuta seed)");
const doc = Object.assign({}, base, { processName: "zz_sim_rbatch2_fail", collectionName: "zz_sim_data_rbatch2", batchSize: 3 });
delete doc._id;
db.Datafastprocess.deleteMany({ processName: "zz_sim_rbatch2_fail" });
db.Datafastprocess.insertOne(doc);
db.zz_sim_data_rbatch2.drop();
db.createCollection("zz_sim_data_rbatch2", { validator: { $or: [{ failMe: { $ne: true } }, { batchStatus: { $ne: "PROCESSED" } }] }, validationLevel: "strict", validationAction: "error" });
db.zz_sim_data_rbatch2.insertMany(Array.from({ length: 9 }, (_, i) => ({ seq: i, failMe: i === 4 })));
const m = db.Datafastprocessmetrics.findOne({ processName: "zz_sim_rbatch2_fail" }, { totalFailedCount: 1 });
print(EJSON.stringify({ failed: (m && m.totalFailedCount) || 0 }, { relaxed: true }));`);
    const r = lib.postJson(URL.batch, { processName: "zz_sim_rbatch2_fail", operationDate: OP_DATE, triggeredBy: "sim_S29" });
    const pcid = r.json && r.json.processCustomId;
    ch.add("ACK del controlador batch (2xx)", r.code >= 200 && r.code < 300 && pcid, `HTTP ${r.code} ${r.body.slice(0, 160)}`);
    if (!pcid) return;
    const t0 = Date.now();
    let s;
    while ((Date.now() - t0) / 1000 < 900) {
      await sleep(15000);
      s = q(`
const ctrl = db.Datafastoperationlogs.findOne({ processCustomId: ${js(pcid)}, operationName: "batch_controller" }, { _id: 0, status: 1, batchesLaunched: 1, batchesFailed: 1, errorMessage: 1, endTimestamp: 1 });
const workers = db.Datafastoperationlogs.find({ processCustomId: ${js(pcid)}, operationName: { $ne: "batch_controller" } }, { _id: 0, parallelizationValue: 1, status: 1, endTimestamp: 1, updatedAt: 1 }).toArray();
const metric = db.Datafastprocessmetrics.findOne({ processName: "zz_sim_rbatch2_fail" }, { _id: 0, currentStatus: 1, currentProcessCustomId: 1, totalFailedCount: 1, errorsHistory: { $slice: -1 } });
print(EJSON.stringify({ ctrl, workers, metric }, { relaxed: true }));`);
      if (s.ctrl && ["COMPLETED", "FAILED"].includes(s.ctrl.status)) break;
    }
    const by = (st) => s.workers.filter((w) => w.status === st);
    ch.add("3 lotes lanzados: 2 COMPLETED y 1 FAILED", s.ctrl && s.ctrl.batchesLaunched === 3 && by("COMPLETED").length === 2 && by("FAILED").length === 1, js(s.workers.map((w) => `${w.parallelizationValue}:${w.status}`)));
    ch.add("El log del controlador queda FAILED con batchesFailed 1 y el motivo", s.ctrl && s.ctrl.status === "FAILED" && s.ctrl.batchesFailed === 1 && /^1 de 3 lotes fallaron \(batchIndex \d+\)$/.test(s.ctrl.errorMessage || ""), js(s.ctrl));
    const tEnd = (v) => (v && v.$date ? new Date(v.$date) : v ? new Date(v) : null);
    const ctrlEnd = tEnd(s.ctrl && s.ctrl.endTimestamp);
    const lastEnd = s.workers.map((w) => tEnd(w.endTimestamp) || tEnd(w.updatedAt)).filter(Boolean).sort((a, b) => b - a)[0];
    ch.add("El controlador cierra despues de que terminaran todos sus workers", !!ctrlEnd && !!lastEnd && ctrlEnd >= lastEnd, js({ ctrlEnd, lastEnd }));
    ch.add("La metrica queda FAILED para esta corrida", s.metric && s.metric.currentProcessCustomId === pcid && s.metric.currentStatus === "FAILED", js(s.metric));
    ch.add("totalFailedCount sube exactamente 1 (el cierre no duplica el fallo que ya anoto el ErrorHandler)", s.metric && s.metric.totalFailedCount === before.failed + 1, `antes ${before.failed}, ahora ${s.metric && s.metric.totalFailedCount}`);
  },

  // S20: caida del controlador batch (plan ROBUSTEZ-PENDIENTES, A6 / R-BATCH1). Un blueprint con batchSize 0.5 hace que
  // MongoDB_AtomicServerSideLock falle (\$limit debe ser entero) despues de crear el log del controlador en RUNNING.
  async S20(ch) {
    lib.mongosh(env, `
const base = db.Datafastprocess.findOne({ processName: "zz_sim_mkt_webhook_batch" });
if (!base) throw new Error("falta el blueprint zz_sim_mkt_webhook_batch (ejecuta seed)");
const doc = Object.assign({}, base, { processName: "zz_sim_batch_crash", batchSize: 0.5 });
delete doc._id;
db.Datafastprocess.deleteMany({ processName: "zz_sim_batch_crash" });
db.Datafastprocess.insertOne(doc);`);
    const r = lib.postJson(URL.batch, { processName: "zz_sim_batch_crash", operationDate: OP_DATE, triggeredBy: "sim_S20" });
    const pcid = r.json && r.json.processCustomId;
    ch.add("ACK del controlador batch (2xx)", r.code >= 200 && r.code < 300 && pcid, `HTTP ${r.code} ${r.body.slice(0, 160)}`);
    if (!pcid) return;
    let s;
    for (let i = 0; i < 18; i++) {
      await sleep(10000);
      s = q(`
const ctrl = db.Datafastoperationlogs.findOne({ processCustomId: ${js(pcid)}, operationName: "batch_controller" }, { _id: 0, status: 1, errorMessage: 1, updatedBy: 1, updatedAtDate: 1 });
const metric = db.Datafastprocessmetrics.findOne({ processName: "zz_sim_batch_crash" }, { _id: 0, currentStatus: 1, currentProcessCustomId: 1, totalFailedCount: 1 });
print(EJSON.stringify({ ctrl, metric }, { relaxed: true }));`);
      // El ErrorHandler sella primero el log y unos segundos despues la metrica: se espera a las dos.
      if (s.ctrl && s.ctrl.status === "FAILED" && s.metric && s.metric.currentProcessCustomId === pcid && s.metric.currentStatus === "FAILED") break;
    }
    ch.add("El log del controlador queda FAILED (sellado por el ErrorHandler)", s.ctrl && s.ctrl.status === "FAILED", js(s.ctrl));
    ch.add("El log lleva el motivo del error", s.ctrl && !!s.ctrl.errorMessage, s.ctrl && String(s.ctrl.errorMessage).slice(0, 120));
    ch.add("La metrica queda FAILED", s.metric && s.metric.currentProcessCustomId === pcid && s.metric.currentStatus === "FAILED", js(s.metric));
    ch.add("Trazabilidad: updatedBy y updatedAtDate en el log sellado", s.ctrl && s.ctrl.updatedBy === "dataFAST_ErrorHandler" && !!s.ctrl.updatedAtDate, js(s.ctrl));
  },

  // S21: RETRY_FULL con el proceso aun en ejecucion (plan ROBUSTEZ-PENDIENTES, A8 / N10). Requiere el ejecutor zz_sim_ventas_diarias.
  async S21(ch) {
    const doc = simProcess("zz_sim_ventas_diarias");
    const { res, pcid } = launch(doc.processName, "S21");
    ch.add("ACK", res.code === 200 && pcid, `HTTP ${res.code}`);
    if (!pcid) return;
    // Espera a que la metrica este en RUNNING con este processCustomId
    let running = false;
    for (let i = 0; i < 12 && !running; i++) {
      await sleep(5000);
      const m = snapshot(doc.processName, pcid).metric;
      running = !!m && m.currentProcessCustomId === pcid && m.currentStatus === "RUNNING";
    }
    ch.add("La metrica esta en RUNNING", running);
    const antes = snapshot(doc.processName, pcid).logs.map((l) => `${l.operationName}:${l.status}:${l.retryCount}`).sort().join(",");
    const r1 = lib.postJson(URL.entry, { processCustomId: pcid, mode: "RETRY_FULL", triggeredBy: "sim_S21" });
    ch.add("RETRY_FULL con el proceso en RUNNING: 409 con motivo", r1.code === 409 && /no se relanza/i.test(r1.body), `HTTP ${r1.code} ${r1.body.slice(0, 220)}`);
    const despues = snapshot(doc.processName, pcid).logs.map((l) => `${l.operationName}:${l.status}:${l.retryCount}`).sort();
    ch.add("El rechazo no resetea ningun log (retryCount sigue en 0)", despues.every((s) => s.endsWith(":0")), despues.join(", "));
    const { snap, timedOut } = await waitTerminal(doc.processName, pcid, 600);
    ch.add("El proceso termina SUCCESS sin interferencia", !timedOut && snap.metric.currentStatus === "SUCCESS", snap.metric && snap.metric.currentStatus);
    const r2 = lib.postJson(URL.entry, { processCustomId: pcid, mode: "RETRY_FULL", triggeredBy: "sim_S21b" });
    ch.add("Ya terminado, RETRY_FULL responde 400 (nada que reejecutar), no 409", r2.code === 400 && /No hay operaciones para reejecutar/.test(r2.body), `HTTP ${r2.code} ${r2.body.slice(0, 200)}`);
  },

  // S22: fallo de red al despachar un proceso desde el orquestador de modulos (plan ROBUSTEZ-PENDIENTES, B1 fila 3 / R-NET1).
  // El modulo zz_sim_BADURL tiene dos procesos en la etapa 1: uno con webhookUrl valida (zz_sim_badurl_ok, una operacion
  // inactiva: cierra SUCCESS sin ejecutor) y otro con una URL inexistente (404). Antes la llamada fallida abortaba la ejecucion del
  // modulo al instante; ahora la etapa sigue y R-MOD1 la falla a los 5 minutos, con la ejecucion terminada en error por Error_ModuleFailed.
  async S22(ch) {
    const base = URL.entry.replace(/datafast-entry$/, "");
    lib.mongosh(env, `
const mk = (processName, webhookUrl) => ({ processName, processDescription: "S22 (tests/simulation)", processType: "DailyExecution", moduleName: "zz_sim_BADURL", moduleStage: 1, version: 1, webhookUrl,
  operations: [{ operationName: "op1_inactiva", operationType: "code", processStage: 1, dependencies: [], parallelBatchCount: 1, retryAttempts: 0, isActive: false }],
  updateAt: new Date().toISOString(), updateBy: "tests/simulation" });
for (const d of [mk("zz_sim_badurl_ok", ${js(URL.entry)}), mk("zz_sim_badurl_bad", ${js(base + "zz_sim_no_existe_entrada")})]) db.Datafastprocess.updateOne({ processName: d.processName }, { $set: d }, { upsert: true });`);
    const r = lib.postJson(URL.module, { moduleName: "zz_sim_BADURL", operationDate: OP_DATE, mode: "FULL", triggeredBy: "sim_S22" });
    const meid = r.json && r.json.moduleExecutionId;
    ch.add("ACK del orquestador de modulos", r.code === 200 && meid, `HTTP ${r.code} ${r.body.slice(0, 160)}`);
    if (!meid) return;
    const t0 = Date.now();
    let snap = { metrics: [] };
    for (let i = 0; i < 24; i++) {
      await sleep(20000);
      snap = moduleSnapshot(meid);
      const ok = snap.metrics.find((m) => m.processName === "zz_sim_badurl_ok");
      if (ok && DONE.includes(ok.currentStatus)) break;
    }
    const ok = snap.metrics.find((m) => m.processName === "zz_sim_badurl_ok");
    ch.add("El proceso con URL valida arranca y termina SUCCESS", ok && ok.currentStatus === "SUCCESS", ok && ok.currentStatus);
    ch.add("El proceso con URL inexistente no tiene metrica", !snap.metrics.some((m) => m.processName === "zz_sim_badurl_bad"));
    // Espera el cierre de la etapa por R-MOD1 (5 min desde el despacho) y busca la ejecucion en n8n
    let line = "";
    for (let i = 0; i < 24 && !line; i++) {
      await sleep(20000);
      const out = require("child_process").spawnSync("node", [path.join(__dirname, "n8n_api.js"), "executions", "dataFAST_ModuleOrchestrator", "6"], { encoding: "utf8" }).stdout || "";
      const block = out.split("== ejecucion").find((b) => b.includes(meid));
      // Solo cuenta cuando la ejecucion ya termino: ultimo nodo Error_ModuleFailed (esperado) o HTTP_CallProcessExecutor (el comportamiento anterior).
      if (block && /ultimo nodo: (Error_ModuleFailed|HTTP_CallProcessExecutor)/.test(block)) line = block;
    }
    ch.add("La ejecucion del modulo termina en error en Error_ModuleFailed (no antes, en HTTP_CallProcessExecutor)", /ultimo nodo: Error_ModuleFailed/.test(line), line.split("\n").slice(0, 2).join(" ").slice(0, 300));
    ch.add("El mensaje nombra el proceso fallido y el completado", /zz_sim_badurl_bad/.test(line) && /zz_sim_badurl_ok/.test(line), "");
    ch.add("La etapa tarda al menos 5 minutos en fallar (R-MOD1), no al instante", (Date.now() - t0) / 1000 >= 240, `${Math.round((Date.now() - t0) / 1000)} s`);
  },

  // S23: lote reenviado al splitter (plan ROBUSTEZ-PENDIENTES, B1 paso 4 / R-NET1). Requiere el ejecutor zz_sim_ventas_diarias.
  // Tras una corrida normal (que ya valida el reclamo guardado y el despacho), se reenvia el mismo lote al splitter, como haria un
  // corte de red con respuesta perdida. La segunda entrega no debe reclamar nada, despachar nada ni cambiar ningun log.
  async S23(ch) {
    const doc = simProcess("zz_sim_ventas_diarias");
    const { res, pcid } = launch(doc.processName, "S23");
    ch.add("ACK", res.code === 200 && pcid, `HTTP ${res.code}`);
    if (!pcid) return;
    const { snap, timedOut } = await waitTerminal(doc.processName, pcid, 600);
    ch.add("La corrida normal (reclamo guardado + despacho) termina SUCCESS", !timedOut && snap.metric.currentStatus === "SUCCESS" && snap.logs.filter((l) => l.status === "COMPLETED").length === 4, js(statusCount(snap.logs)));
    const read = () => q(`print(EJSON.stringify({ logs: db.Datafastoperationlogs.find({ processCustomId: ${js(pcid)} }).sort({ operationName: 1 }).toArray() }, { relaxed: true }));`).logs;
    const antes = read();
    const r = lib.postJson(URL.splitter, { processCustomId: pcid, operationsToExecute: antes }, { timeoutSec: 60 });
    ch.add("El splitter responde 200 con received=5 y claimed=0", r.code === 200 && r.json && r.json.received === antes.length && r.json.claimed === 0, `HTTP ${r.code} ${r.body.slice(0, 200)}`);
    await sleep(30000); // margen: si despachara algo, su ejecutor ya habria tocado los logs
    const despues = read();
    const firma = (ls) => ls.map((l) => `${l.operationName}|${l.status}|${l.updatedAt}|${l.n8nExecutionId}|${l.n8nParentExecutionId}`).join("\n");
    ch.add("Ningun log cambio (estado, updatedAt, ids de ejecucion)", firma(antes) === firma(despues), firma(antes) === firma(despues) ? "" : firma(despues).slice(0, 300));
  },

  // S24: fallo de despacho de UNA operacion (plan ROBUSTEZ-PENDIENTES, B1 paso 3 / R-NET1). Dos logs PENDING en un mismo lote:
  // el primero apunta a un ejecutor que no existe (404 «not registered»), el segundo a zz_sim_ventas_diarias.
  // Antes el primer fallo abortaba el lote y el ErrorHandler sellaba el segundo; ahora solo el primero queda FAILED y el segundo se despacha.
  async S24(ch) {
    const pcid = `zz_sim_s24_${Date.now()}`;
    const docs = q(`
const now = new Date();
const base = { processCustomId: ${js(pcid)}, dependencies: [], isSubOperation: false, parallelizationValue: null, status: "PENDING", isSelected: true,
  retryAttempts: 3, retryCount: 0, errorHistory: [], executionHistory: [], moduleName: "STANDALONE", moduleStage: 1, moduleExecutionId: "STANDALONE",
  operationSpecificDate: ${js(OP_DATE)}, triggeredBy: "sim_S24", createdAt: now, updatedAt: now };
const a = Object.assign({}, base, { processName: "zz_sim_ghost_noexec", operationName: "op_ghost" });
const b = Object.assign({}, base, { processName: "zz_sim_ventas_diarias", operationName: "op1_descarga_ventas_fisicas" });
db.Datafastoperationlogs.insertMany([a, b]);
print(EJSON.stringify({ docs: db.Datafastoperationlogs.find({ processCustomId: ${js(pcid)} }).sort({ _id: 1 }).toArray() }, { relaxed: true }));`).docs;
    ch.add("Dos logs PENDING preparados (el del ejecutor inexistente primero)", docs.length === 2 && docs[0].operationName === "op_ghost");
    const r = lib.postJson(URL.splitter, { processCustomId: pcid, operationsToExecute: docs }, { timeoutSec: 60 });
    ch.add("El splitter reclama los dos (200, claimed=2)", r.code === 200 && r.json && r.json.claimed === 2, `HTTP ${r.code} ${r.body.slice(0, 200)}`);
    let ls = [];
    for (let i = 0; i < 18; i++) {
      await sleep(10000);
      ls = q(`print(EJSON.stringify({ logs: db.Datafastoperationlogs.find({ processCustomId: ${js(pcid)} }).sort({ operationName: 1 }).toArray() }, { relaxed: true }));`).logs;
      const g = ls.find((l) => l.operationName === "op_ghost"), o = ls.find((l) => l.operationName === "op1_descarga_ventas_fisicas");
      if (g && g.status === "FAILED" && o && o.status === "COMPLETED") break;
    }
    const g = ls.find((l) => l.operationName === "op_ghost"), o = ls.find((l) => l.operationName === "op1_descarga_ventas_fisicas");
    ch.add("La operacion sin ejecutor queda FAILED con el motivo del despacho", g && g.status === "FAILED" && /Fallo al despachar el ejecutor/.test(g.errorMessage || "") && g.n8nNodeNameOnError === "HTTP_CallExecutor", g && `${g.status} ${String(g.errorMessage).slice(0, 160)}`);
    ch.add("Su errorHistory registra el fallo", g && Array.isArray(g.errorHistory) && g.errorHistory.length === 1, g && js(g.errorHistory).slice(0, 200));
    ch.add("La otra operacion del lote SI se despacha y termina COMPLETED (el lote no se aborta)", o && o.status === "COMPLETED", o && o.status);
    ch.add("Ningun log queda QUEUED/RUNNING", !ls.some((l) => ["QUEUED", "RUNNING"].includes(l.status)), js(statusCount(ls)));
    ch.add("Trazabilidad del sellado: updatedBy y updatedAtDate", g && g.updatedBy === "dataFAST_splitter" && !!g.updatedAtDate, g && `${g.updatedBy} ${g.updatedAtDate}`);
  },

  // S25: ErrorHandler simplificado, con la API de n8n como fuente de verdad (plan ROBUSTEZ-PENDIENTES, C1). Requiere el ejecutor
  // zz_sim_mkt_profile360. Se llama al ejecutor DIRECTAMENTE (sin splitter) con un log QUEUED: crashea en 07_banking_people.
  // Comprueba que el ErrorHandler (a) lee la ejecucion caida con la API y la clasifica como EXECUTOR con su clave de operacion,
  // (b) sella ese log como FAILED y no toca el otro log PENDING del mismo proceso, y (c) una segunda caida de la misma operacion,
  // cuando el log ya esta FAILED, no sella nada (solo se sella lo que sigue PENDING/QUEUED/RUNNING).
  async S25(ch) {
    const pcid = `zz_sim_s25_${Date.now()}`;
    const docs = q(`
const now = new Date();
const base = { processCustomId: ${js(pcid)}, processName: "zz_sim_mkt_profile360", dependencies: [], isSubOperation: false, parallelizationValue: null, isSelected: true,
  retryAttempts: 3, retryCount: 0, errorHistory: [], executionHistory: [], moduleName: "STANDALONE", moduleStage: 1, moduleExecutionId: "STANDALONE",
  operationSpecificDate: ${js(OP_DATE)}, triggeredBy: "sim_S25", createdAt: now, updatedAt: now };
db.Datafastoperationlogs.insertMany([Object.assign({}, base, { operationName: "07_banking_people", status: "QUEUED" }), Object.assign({}, base, { operationName: "12_consolidate_profile360_people", status: "PENDING" })]);
print(EJSON.stringify({ docs: db.Datafastoperationlogs.find({ processCustomId: ${js(pcid)} }).sort({ _id: 1 }).toArray() }, { relaxed: true }));`).docs;
    const [a, b] = docs;
    ch.add("Dos logs preparados: 07_banking_people QUEUED y otro PENDING", docs.length === 2 && a.status === "QUEUED" && b.status === "PENDING");
    const readLogs = () => q(`print(EJSON.stringify({ logs: db.Datafastoperationlogs.find({ processCustomId: ${js(pcid)} }).sort({ _id: 1 }).toArray() }, { relaxed: true }));`).logs;
    const hit = lib.postJson(BASE + "zz_sim_mkt_profile360", a, { timeoutSec: 60 });
    const failedId = hit.json && String(hit.json.n8nExecutionId);
    ch.add("El ejecutor acepta la llamada directa y devuelve su id de ejecucion", hit.code === 200 && !!failedId, `HTTP ${hit.code} ${hit.body.slice(0, 160)}`);
    let ls = [];
    for (let i = 0; i < 12; i++) { await sleep(10000); ls = readLogs(); if (ls[0].status === "FAILED") break; }
    ch.add("El log queda FAILED, sellado por el ErrorHandler (tipo de fallo, motivo y trazabilidad)", ls[0].status === "FAILED" && /Operacion caida en su ejecutor/.test(ls[0].errorMessage || "") && /07_banking_people/.test(ls[0].errorMessage || "") && ls[0].updatedBy === "dataFAST_ErrorHandler" && !!ls[0].updatedAtDate, `${ls[0].status} ${String(ls[0].errorMessage).slice(0, 140)} ${ls[0].updatedBy}`);
    ch.add("El otro log del mismo proceso NO se toca (PENDING)", ls[1].status === "PENDING" && !ls[1].errorMessage, ls[1].status);
    // Lo que el ErrorHandler leyo con la API
    const ehId = (lib.readJson(lib.paths.targets).targets.find((x) => x.name === "dataFAST_ErrorHandler") || {}).id;
    const findAnalysis = (fid) => {
      const lst = n8nGet(`/api/v1/executions?workflowId=${ehId}&limit=10&includeData=true`);
      for (const ex of (lst && lst.data) || []) {
        const rd = (ex.data && ex.data.resultData && ex.data.resultData.runData) || {};
        const trig = rd.Error_Trigger_Global && rd.Error_Trigger_Global[0] && rd.Error_Trigger_Global[0].data.main[0][0].json;
        if (trig && trig.execution && String(trig.execution.id) === fid) return { an: rd.Code_AnalyzeExecution && rd.Code_AnalyzeExecution[0].data.main[0][0].json, rd };
      }
      return { an: null, rd: {} };
    };
    const r1 = findAnalysis(failedId);
    const an = r1.an;
    ch.add("Code_AnalyzeExecution leyo la ejecucion caida con la API: rol EXECUTOR, proceso, operacion y clave de sellado", !!an && an.apiContext === true && an.role === "EXECUTOR" && an.processCustomId === pcid && an.operationName === "07_banking_people" && an.sealMode === "OPERATION_KEY" && !!an.sealQuery, an ? js({ apiContext: an.apiContext, role: an.role, processCustomId: an.processCustomId, operationName: an.operationName, sealMode: an.sealMode, apiNote: an.apiNote }) : "no se encontro la ejecucion del ErrorHandler");
    // Segunda caida de la misma operacion: el log ya esta FAILED, no hay nada que sellar. La llamada lleva un _id inexistente con la misma
    // clave: asi el ejecutor no vuelve a pasar el log a RUNNING (UpdateToRunning actualiza por _id) y el ErrorHandler solo ve un log terminado.
    const hit2 = lib.postJson(BASE + "zz_sim_mkt_profile360", Object.assign({}, a, { _id: "6b01053000000000000000ff" }), { timeoutSec: 60 });
    const failedId2 = hit2.json && String(hit2.json.n8nExecutionId);
    ch.add("Segunda llamada con la misma clave de operacion (log ya FAILED) aceptada", hit2.code === 200 && !!failedId2, `HTTP ${hit2.code}`);
    await sleep(60000);
    const ls2 = readLogs();
    ch.add("Guarda de estado: no se vuelve a sellar el log FAILED ni se toca el PENDING", ls2[0].status === "FAILED" && ls2[0].updatedAt === ls[0].updatedAt && ls2[1].status === "PENDING", `${ls2[0].status} ${ls2[0].updatedAt}, ${ls2[1].status}`);
    const r2 = findAnalysis(failedId2);
    ch.add("El ErrorHandler leyo la segunda caida y no selló nada (Code_BuildSeal sin logs)", !!r2.an && r2.an.apiContext === true && !r2.rd.MongoDB_Unified_Update, r2.an ? "" : "no se encontro la ejecucion del ErrorHandler");
  },

  // S28: reconciliador de ejecuciones muertas del ErrorHandler (plan ROBUSTEZ-PENDIENTES, G2). NO usa ejecutores: siembra logs y metricas
  // de prueba (zz_sim_s28_*) cuyas ejecuciones responsables no existen en n8n (ids inexistentes, 404 en la API) y espera al cron del
  // ErrorHandler (cada 10 min; el workflow debe estar ACTIVO). Comprueba que (a) los logs RUNNING y PENDING sin actividad hace 40 min
  // pasan a FAILED con el motivo del reconciliador, (b) la metrica de su proceso se cierra FAILED porque su orquestador tampoco existe,
  // (c) un log con el mismo aspecto pero con actividad reciente (guarda de 15 min) NO se toca, ni su metrica.
  async S28(ch) {
    const tag = Date.now();
    const pc = `zz_sim_s28_${tag}`, pcCtl = `zz_sim_s28ctl_${tag}`;
    const nameA = "zz_sim_s28_proc", nameC = "zz_sim_s28_ctl";
    q(`
const now = new Date(), old = new Date(Date.now() - 40 * 60 * 1000);
db.Datafastoperationlogs.deleteMany({ processName: { $in: [${js(nameA)}, ${js(nameC)}] } });
db.Datafastprocessmetrics.deleteMany({ processName: { $in: [${js(nameA)}, ${js(nameC)}] } });
const base = (pcid, pname, execP, at) => ({ processCustomId: pcid, processName: pname, dependencies: [], isSubOperation: false, parallelizationValue: null, isSelected: true,
  retryAttempts: 3, retryCount: 0, errorHistory: [], executionHistory: [], moduleName: "STANDALONE", moduleStage: 1, moduleExecutionId: "STANDALONE",
  operationSpecificDate: ${js(OP_DATE)}, triggeredBy: "sim_S28", n8nProcessExecutionId: execP, n8nParentExecutionId: "999999990", createdAt: at, updatedAt: at });
db.Datafastoperationlogs.insertMany([
  Object.assign(base(${js(pc)}, ${js(nameA)}, "999999992", old), { operationName: "op_running", status: "RUNNING", n8nExecutionId: "999999991" }),
  Object.assign(base(${js(pc)}, ${js(nameA)}, "999999992", old), { operationName: "op_pending", status: "PENDING", n8nExecutionId: null }),
  Object.assign(base(${js(pcCtl)}, ${js(nameC)}, "999999994", now), { operationName: "op_recent", status: "RUNNING", n8nExecutionId: "999999993" }),
]);
const m = (pcid, pname, at) => ({ processName: pname, currentProcessCustomId: pcid, currentStartTimestamp: at, currentStatus: "RUNNING", endTimestamp: null, errorsHistory: [],
  lastSuccessfulExecution: null, totalDurationSecondsSum: 0, totalExecutionsCount: 1, totalFailedCount: 0, totalSuccessCount: 0, createdAt: at, createdAtDate: at, updatedAt: at, updatedAtDate: at, updatedBy: "sim_S28" });
db.Datafastprocessmetrics.insertMany([m(${js(pc)}, ${js(nameA)}, old), m(${js(pcCtl)}, ${js(nameC)}, now)]);
print(EJSON.stringify({ ok: true }));`);
    const read = () => q(`print(EJSON.stringify({ a: db.Datafastoperationlogs.find({ processCustomId: ${js(pc)} }).sort({ operationName: 1 }).toArray(), c: db.Datafastoperationlogs.find({ processCustomId: ${js(pcCtl)} }).toArray(),
  ma: db.Datafastprocessmetrics.findOne({ processName: ${js(nameA)} }), mc: db.Datafastprocessmetrics.findOne({ processName: ${js(nameC)} }) }, { relaxed: true }));`);
    let r = read();
    ch.add("Sembrados: 2 logs sin actividad hace 40 min (RUNNING y PENDING), 1 log reciente y 2 metricas RUNNING", r.a.length === 2 && r.c.length === 1 && r.ma.currentStatus === "RUNNING" && r.mc.currentStatus === "RUNNING");
    const t0 = Date.now();
    for (let i = 0; i < 80; i++) { await sleep(10000); r = read(); if (r.a.every((l) => l.status === "FAILED")) break; }
    ch.info("Espera hasta el sellado (s)", Math.round((Date.now() - t0) / 1000));
    // El cron sella primero los logs y despues la metrica (dos nodos seguidos): se espera a que termine antes de comprobar.
    for (let i = 0; i < 12 && r.ma.currentStatus !== "FAILED"; i++) { await sleep(5000); r = read(); }
    ch.add("Los dos logs sin actividad pasan a FAILED, con el motivo del reconciliador y su ejecucion caida", r.a.every((l) => l.status === "FAILED" && /Reconciliador/.test(l.errorMessage || "") && /99999999[12] \((inexistente|error|crashed|canceled|success)\)/.test(l.errorMessage || "") && l.n8nNodeNameOnError === "Reconciler" && l.updatedBy === "dataFAST_ErrorHandler"), JSON.stringify(r.a.map((l) => l.status + " " + (l.errorMessage || "").slice(0, 120))));
    ch.add("La metrica del proceso se cierra FAILED (su orquestador no existe) con el error en errorsHistory", r.ma.currentStatus === "FAILED" && r.ma.totalFailedCount === 1 && (r.ma.errorsHistory || []).some((e) => e.nodeName === "Reconciler" && e.processCustomId === pc), r.ma.currentStatus);
    ch.add("Guarda de actividad reciente: el log reciente sigue RUNNING y su metrica RUNNING", r.c[0].status === "RUNNING" && !r.c[0].errorMessage && r.mc.currentStatus === "RUNNING", r.c[0].status + " " + r.mc.currentStatus);
    const ehId = (lib.readJson(lib.paths.targets).targets.find((x) => x.name === "dataFAST_ErrorHandler") || {}).id;
    let ex = null;
    for (let i = 0; i < 6 && !ex; i++) {
      if (i) await sleep(10000);
      const lst = n8nGet(`/api/v1/executions?workflowId=${ehId}&limit=6&includeData=true`);
      ex = ((lst && lst.data) || []).find((e) => e.mode === "trigger" && e.data && e.data.resultData && e.data.resultData.runData && e.data.resultData.runData.Code_BuildReconcile && JSON.stringify(e.data.resultData.runData.Code_BuildReconcile[0].data.main[0][0].json.deadExecutions).includes("999999991")) || null;
    }
    const rd = (ex && ex.data.resultData.runData) || {};
    const rec = rd.Code_BuildReconcile && rd.Code_BuildReconcile[0].data.main[0][0].json;
    ch.add("La ejecucion del cron del ErrorHandler lo hizo: confirmo las candidatas con la API (404) y envio el aviso", !!ex && !!rec && rec.deadExecutions.some((d) => d.executionId === "999999991") && !!rd.Gmail, ex ? "" : "no se encontro la ejecucion por cron");
    // La siembra queda marcada zz_sim_ y la borra `cleanup`.
  },

  // S26: controlador de fechas con targetType PROCESS sobre plantillas (plan ROBUSTEZ-PENDIENTES, D2). El controlador despacha al
  // webhookUrl del blueprint: aqui a `little` (zz_sim_little) y a `collection_management` (zz_sim_mkt_gestion), 2 fechas cada una.
  // Tambien comprueba los rechazos antes del ACK (proceso inexistente: 404; nombre hostil: 400).
  // `batch` queda fuera a proposito: su metrica pasa a SUCCESS cuando el controlador termina de lanzar los lotes, sin esperar a los workers.
  async S26(ch) {
    const r404 = lib.postJson(URL.sequential, { targetType: "PROCESS", processName: "zz_sim_no_existe", startDate: "2026-03-01", endDate: "2026-03-02" });
    ch.add("Proceso inexistente: 404 con motivo, antes del ACK", r404.code === 404 && /No existe el proceso/.test(r404.body), `HTTP ${r404.code} ${r404.body.slice(0, 160)}`);
    const r400 = lib.postJson(URL.sequential, { targetType: "PROCESS", processName: 'x" }, { "$ne": "', startDate: "2026-03-01", endDate: "2026-03-02" });
    ch.add("processName hostil: 400 con motivo", r400.code === 400 && /processName no es válido/.test(r400.body), `HTTP ${r400.code} ${r400.body.slice(0, 160)}`);
    const viaTemplate = async (processName, timeoutSec) => {
      const r = lib.postJson(URL.sequential, { targetType: "PROCESS", processName, startDate: "2026-03-01", endDate: "2026-03-02", triggeredBy: "sim_S26" });
      const seqId = r.json && r.json.sequenceExecutionId;
      ch.add(`ACK del controlador (PROCESS ${processName})`, r.code === 200 && !!seqId, `HTTP ${r.code} ${r.body.slice(0, 160)}`);
      if (!seqId) return;
      const t0 = Date.now();
      let runs = [];
      while ((Date.now() - t0) / 1000 < timeoutSec) {
        await sleep(20000);
        runs = seqRuns(seqId);
        if (runs.length === 2 && runs.every((x) => x.statuses.every((st) => ["COMPLETED", "SKIPPED"].includes(st)))) break;
        if (runs.some((x) => x.statuses.includes("FAILED"))) break;
      }
      ch.add(`${processName}: 2 fechas, una corrida por fecha, todas COMPLETED`, runs.length === 2 && runs.every((x) => x.statuses.every((st) => ["COMPLETED", "SKIPPED"].includes(st))), runs.map((x) => `${x.date}:${x.statuses.length}`).join(", "));
      let ordered = runs.length === 2;
      for (let i = 1; i < runs.length; i++) if (Date.parse(runs[i].firstCreated) < Date.parse(runs[i - 1].lastEnd || 0)) ordered = false;
      ch.add(`${processName}: una fecha a la vez, en orden`, ordered);
      const sinSeq = q(`print(EJSON.stringify({ n: db.Datafastoperationlogs.countDocuments({ sequenceExecutionId: ${js(seqId)}, n8nSequenceExecutionId: { $ne: ${js(String(r.json.n8nSequenceExecutionId))} } }) }));`).n;
      ch.add(`${processName}: todos los logs llevan la secuencia y el id de ejecucion del controlador`, sinSeq === 0, `${sinSeq} logs con otro n8nSequenceExecutionId`);
      const m = snapshot(processName, "-").metric;
      ch.add(`${processName}: la metrica queda SUCCESS`, m && m.currentStatus === "SUCCESS", m && m.currentStatus);
    };
    await viaTemplate("zz_sim_little", 600);
    await viaTemplate("zz_sim_mkt_gestion", 2400);
  },

  // S27: fechas -> modulo -> proceso (plan ROBUSTEZ-PENDIENTES, D1). Requiere los ejecutores zz_sim_trxf_daily_format y zz_sim_trxf_enrichment.
  // El modulo zz_sim_TRX_falla falla en la etapa 2 de la 1a fecha. Comprueba: fail-fast (solo la 1a fecha), trazabilidad de la secuencia y del
  // modulo en todos los logs, y los dos avisos del ErrorHandler: el del controlador de fechas (fail-fast, rol DATES_CONTROLLER) y el de la
  // ejecucion del modulo caida (rol MODULE_ORCHESTRATOR).
  async S27(ch) {
    const t0 = Date.now();
    const r = lib.postJson(URL.sequential, { targetType: "MODULE", moduleName: "zz_sim_TRX_falla", startDate: "2026-04-01", endDate: "2026-04-03", triggeredBy: "sim_S27" });
    const seqId = r.json && r.json.sequenceExecutionId;
    const n8nSeq = r.json && String(r.json.n8nSequenceExecutionId);
    ch.add("ACK del controlador (MODULE zz_sim_TRX_falla)", r.code === 200 && !!seqId, `HTTP ${r.code} ${r.body.slice(0, 160)}`);
    if (!seqId) return;
    const nProcs = moduleProcesses("zz_sim_TRX_falla").length;
    let runs = [];
    let failedAt = null;
    while ((Date.now() - t0) / 1000 < 3000) {
      await sleep(30000);
      runs = q(`
const r = db.Datafastoperationlogs.aggregate([
  { $match: { sequenceExecutionId: ${js(seqId)} } },
  { $group: { _id: "$moduleExecutionId", date: { $first: "$operationSpecificDate" }, procs: { $addToSet: "$processName" }, statuses: { $push: "$status" } } }
]).toArray();
print(EJSON.stringify(r, { relaxed: true }));`);
      if (runs.some((x) => x.statuses.includes("FAILED"))) {
        failedAt = failedAt || Date.now();
        if ((Date.now() - failedAt) / 1000 > 420) break; // deja que el modulo cierre (R-MOD1) y salten los avisos
      }
    }
    ch.add("Fail-fast: solo se lanza la 1a fecha", runs.length === 1 && runs[0].statuses.includes("FAILED"), `${runs.length} corridas de modulo`);
    const meid = runs[0] && runs[0]._id;
    ch.add("El modulo tiene un moduleExecutionId propio (no STANDALONE) y sus procesos", !!meid && meid !== "STANDALONE" && runs[0].procs.length >= 2, `${meid} ${runs[0] && runs[0].procs.join(",")}`);
    const tz = q(`
const base = { sequenceExecutionId: ${js(seqId)} };
print(EJSON.stringify({
  total: db.Datafastoperationlogs.countDocuments(base),
  sinN8nSeq: db.Datafastoperationlogs.countDocuments(Object.assign({}, base, { n8nSequenceExecutionId: { $ne: ${js(n8nSeq)} } })),
  sinN8nModule: db.Datafastoperationlogs.countDocuments(Object.assign({}, base, { $or: [{ n8nModuleExecutionId: null }, { n8nModuleExecutionId: { $exists: false } }] })),
  otroModulo: db.Datafastoperationlogs.countDocuments(Object.assign({}, base, { moduleExecutionId: { $ne: ${js(meid)} } })),
  sinNombreModulo: db.Datafastoperationlogs.countDocuments(Object.assign({}, base, { moduleName: { $ne: "zz_sim_TRX_falla" } })),
}));`);
    ch.add("Trazabilidad: todos los logs de la secuencia llevan el id de ejecucion del controlador", tz.total > 0 && tz.sinN8nSeq === 0, js(tz));
    ch.add("Trazabilidad: todos llevan n8nModuleExecutionId, el mismo moduleExecutionId y el nombre del modulo", tz.sinN8nModule === 0 && tz.otroModulo === 0 && tz.sinNombreModulo === 0, js(tz));
    // Avisos del ErrorHandler
    const failFast = await findFailFastAlert(t0, (n) => n.moduleName === "zz_sim_TRX_falla" && /Fail-Fast Secuencial/.test(n.errorMessage || ""));
    const ehId = (lib.readJson(lib.paths.targets).targets.find((x) => x.name === "dataFAST_ErrorHandler") || {}).id;
    let moduleDown = null;
    for (let i = 0; i < 12 && !moduleDown; i++) {
      const lst = n8nGet(`/api/v1/executions?workflowId=${ehId}&limit=15&includeData=true`);
      for (const ex of (lst && lst.data) || []) {
        if (Date.parse(ex.startedAt) < t0) continue;
        const rd = (ex.data && ex.data.resultData && ex.data.resultData.runData) || {};
        const an = rd.Code_AnalyzeExecution && rd.Code_AnalyzeExecution[0].data.main[0][0].json;
        if (an && an.role === "MODULE_ORCHESTRATOR" && an.moduleExecutionId === meid) moduleDown = an;
      }
      if (!moduleDown) await sleep(15000);
    }
    ch.add("Aviso fail-fast del controlador de fechas: rol, modulo, fecha y motivo", !!failFast && failFast.role === "DATES_CONTROLLER" && failFast.moduleName === "zz_sim_TRX_falla" && /1\/3/.test(failFast.errorMessage), failFast ? js({ role: failFast.role, moduleName: failFast.moduleName, operationDate: failFast.operationDate, msg: String(failFast.errorMessage).slice(0, 120) }) : "no se encontro la ejecucion del ErrorHandler");
    ch.add("Aviso de la ejecucion caida del modulo (A5): rol MODULE_ORCHESTRATOR con su moduleExecutionId, sin sellar nada", !!moduleDown && moduleDown.moduleName === "zz_sim_TRX_falla" && moduleDown.sealQuery === null && moduleDown.processCustomId === null, moduleDown ? js({ role: moduleDown.role, moduleName: moduleDown.moduleName, sealQuery: moduleDown.sealQuery }) : "no se encontro la ejecucion del ErrorHandler");
  },

  async S12(ch) {
    // MongoDB_ExecutePhysicalDelete esta deshabilitado (decision del usuario): se valida orquestacion,
    // logs, metrica y que no se borre nada. Modo ALL: colecciones con retencion activa (test_cm_*).
    const counts = () => q(`
const r = {};
for (const n of db.getCollectionNames().filter((n) => /^test_cm_/.test(n)).sort()) r[n] = db.getCollection(n).countDocuments({});
print(EJSON.stringify(r));`);
    const before = counts();
    const r = lib.postJson(URL.cm, { processName: "zz_sim_mkt_gestion", operationSpecificDate: OP_DATE, triggeredBy: "sim_S12" });
    const pcid = r.json && r.json.processCustomId;
    ch.add("ACK del controlador de collection_management", r.code === 200 && pcid, `HTTP ${r.code} ${r.body.slice(0, 160)}`);
    if (!pcid) return;
    const t0 = Date.now();
    let s;
    while ((Date.now() - t0) / 1000 < 900) {
      await sleep(15000);
      s = q(`
const ctrl = db.Datafastoperationlogs.findOne({ processCustomId: ${js(pcid)}, operationName: "collection_management_controller" }, { _id: 0, status: 1 });
const ops = db.Datafastoperationlogs.find({ processCustomId: ${js(pcid)}, operationName: /^delete_/ }, { _id: 0, operationName: 1, parallelizationValue: 1, status: 1, deletedCount: 1 }).toArray();
print(EJSON.stringify({ ctrl, ops }, { relaxed: true }));`);
      if (s.ctrl && ["COMPLETED", "FAILED"].includes(s.ctrl.status)) break;
    }
    const sc = statusCount(s.ops);
    const deleted = s.ops.reduce((a, o) => a + (Number(o.deletedCount) || 0), 0);
    ch.add("Controlador COMPLETED", s.ctrl && s.ctrl.status === "COMPLETED", s.ctrl && s.ctrl.status);
    ch.add("Operaciones delete_* despachadas y COMPLETED", s.ops.length > 0 && sc.COMPLETED === s.ops.length, `${s.ops.length} operaciones ${js(sc)}`);
    ch.add("Borrado deshabilitado: deletedCount total 0", deleted === 0, String(deleted));
    const after = counts();
    const changed = Object.keys(before).filter((k) => before[k] !== after[k]);
    ch.add("Ninguna coleccion test_cm_* cambia de tamano", changed.length === 0, changed.map((k) => `${k}: ${before[k]} -> ${after[k]}`).join(", ") || "sin cambios");
    const snap = snapshot("zz_sim_mkt_gestion", pcid);
    ch.add("Metrica SUCCESS para esta corrida", snap.metric && snap.metric.currentProcessCustomId === pcid && snap.metric.currentStatus === "SUCCESS", snap.metric && snap.metric.currentStatus);
    if (snap.metric) checkMetricDuration(ch, snap.metric, true);
    checkTrazabilidad(ch, snap);
    ch.info("Operaciones", s.ops.map((o) => `${o.operationName}${o.parallelizationValue !== null && o.parallelizationValue !== undefined ? "#" + o.parallelizationValue : ""}`).join(", "));
  },

  async S13(ch) {
    if (!process.argv.includes("--carga")) return ch.add("Requiere --carga", false, "escenario de carga opcional (unos 600 despachos)");
    const doc = simProcess("zz_sim_trx_enrichment_carga");
    const t0 = Date.now();
    const { res, pcid } = launch(doc.processName, "S13");
    ch.add("ACK", res.code === 200 && pcid, `HTTP ${res.code}`);
    if (!pcid) return;
    const { snap, timedOut } = await waitTerminal(doc.processName, pcid, 5400);
    const sc = statusCount(snap.logs);
    ch.add("Termina SUCCESS sin operaciones colgadas", !timedOut && snap.metric.currentStatus === "SUCCESS" && !sc.QUEUED && !sc.RUNNING && !sc.PENDING, js(sc));
    ch.info("Duracion total", `${Math.round((Date.now() - t0) / 1000)} s para ${expectedRows(doc)} logs`);
  },
  async S14(ch) {
    const run = await runModule(ch, "zz_sim_TRX", "S14", 3600);
    if (!run) return;
    checkModuleOutcome(ch, run, Object.fromEntries(run.procs.map((p) => [p.processName, ["SUCCESS"]])));
    checkStageOrder(ch, run.procs, run.snap.metrics);
  },

  async S15(ch) {
    lib.mongosh(env, `db.zz_sim_data_webhook_m.updateMany({}, { $unset: { processCustomId: "", batchIndex: "", batchStatus: "", claimedAt: "", processedAt: "", processedByBatchId: "" } });`);
    const run = await runModule(ch, "zz_sim_MKT", "S15", 3600);
    if (!run) return;
    checkModuleOutcome(ch, run, {
      zz_sim_mkt_m_webhook_batch: ["SUCCESS"],
      zz_sim_mkt_m_email_result: ["SUCCESS"],
      zz_sim_mkt_m_gestion: ["SUCCESS"],
    });
    checkStageOrder(ch, run.procs, run.snap.metrics);
    ch.info("Batch dentro del modulo", "la plantilla batch cierra su metrica cuando terminan todos sus workers (R-BATCH2, S11 y S29); si su controlador cae, el ErrorHandler la sella FAILED (A6, S20)");
  },

  async S16(ch) {
    const run = await runModule(ch, "zz_sim_TRX_falla", "S16", 3600);
    if (!run) return;
    checkModuleOutcome(ch, run, {
      zz_sim_trxf_daily_format: ["SUCCESS"],
      zz_sim_trxf_enrichment: ["FAILED"],
      zz_sim_trxf_grouping: "NO_LANZADO",
    });
  },

  async S17(ch) {
    const seqModule = async (moduleName, expectFail) => {
      const r = lib.postJson(URL.sequential, { targetType: "MODULE", moduleName, startDate: "2026-02-01", endDate: "2026-02-03", triggeredBy: "sim_S17" });
      const seqId = r.json && r.json.sequenceExecutionId;
      ch.add(`ACK del controlador (MODULE ${moduleName})`, r.code === 200 && seqId, `HTTP ${r.code} ${r.body.slice(0, 160)}`);
      if (!seqId) return;
      const nProcs = moduleProcesses(moduleName).length;
      const t0 = Date.now();
      let runs = [];
      let failedAt = null;
      while ((Date.now() - t0) / 1000 < (expectFail ? 2400 : 10800)) {
        await sleep(30000);
        runs = q(`
const r = db.Datafastoperationlogs.aggregate([
  { $match: { sequenceExecutionId: ${js(seqId)} } },
  { $group: { _id: "$moduleExecutionId", date: { $first: "$operationSpecificDate" }, procs: { $addToSet: "$processName" },
    statuses: { $push: "$status" }, firstCreated: { $min: "$createdAt" }, lastEnd: { $max: "$endTimestamp" } } },
  { $sort: { firstCreated: 1 } }
]).toArray();
print(EJSON.stringify(r, { relaxed: true }));`);
        const complete = runs.filter((x) => x.procs.length === nProcs && x.statuses.every((s) => ["COMPLETED", "SKIPPED"].includes(s)));
        if (!expectFail && complete.length === 3) break;
        if (runs.some((x) => x.statuses.includes("FAILED"))) {
          failedAt = failedAt || Date.now();
          if ((Date.now() - failedAt) / 1000 > 300) break;
        }
      }
      if (!expectFail) {
        ch.add("3 fechas, un moduleExecutionId por fecha, con sus procesos completos", runs.length === 3 && runs.every((x) => x.procs.length === nProcs), runs.map((x) => `${x.date}:${x.procs.length}`).join(", "));
        let ordered = true;
        for (let i = 1; i < runs.length; i++) if (Date.parse(runs[i].firstCreated) < Date.parse(runs[i - 1].lastEnd || 0)) ordered = false;
        ch.add("Una fecha a la vez, en orden", ordered);
      } else {
        ch.add("Fail-fast: solo se lanza la 1a fecha", runs.length === 1 && runs[0].statuses.includes("FAILED"), `${runs.length} corridas de modulo`);
      }
    };
    await seqModule("zz_sim_TRX", false);
    await seqModule("zz_sim_TRX_falla", true);
  },

  async S18(ch) {
    const pcid = lib.uuid();
    const r = lib.postJson(URL.little, { processName: "zz_sim_little", processCustomId: pcid, operationDate: OP_DATE, triggeredBy: "sim_S18" });
    ch.add("ACK inmediato de little con n8nExecutionId", r.code === 200 && r.json && r.json.n8nExecutionId, `HTTP ${r.code} ${r.body.slice(0, 160)}`);
    const t0 = Date.now();
    let snap;
    while ((Date.now() - t0) / 1000 < 300) {
      await sleep(10000);
      snap = snapshot("zz_sim_little", pcid);
      if (snap.logs.length && ["COMPLETED", "FAILED"].includes(snap.logs[0].status) && snap.metric && DONE.includes(snap.metric.currentStatus)) break;
    }
    ch.add("Log de little COMPLETED", snap && snap.logs[0] && snap.logs[0].status === "COMPLETED", snap && snap.logs[0] && snap.logs[0].status);
    ch.add("Metrica en SUCCESS (estado que entienden los orquestadores)", snap && snap.metric && snap.metric.currentStatus === "SUCCESS", snap && snap.metric && snap.metric.currentStatus);
    if (snap && snap.metric) checkMetricDuration(ch, snap.metric, true);
    if (snap) checkTrazabilidad(ch, snap);
  },
};

// ---------------------------------------------------------------- comandos

function seed() {
  const blueprints = fs.readFileSync(lib.paths.simBlueprints, "utf8");
  const cfg = lib.readJson(lib.paths.config);
  const out = q(`
const docs = EJSON.parse(${js(blueprints)});
const res = { blueprints: 0, abort: [] };
for (const d of docs) {
  const ex = db.Datafastprocess.findOne({ processName: d.processName });
  if (ex && ex.isTestData !== true) { res.abort.push(d.processName); continue; }
  db.Datafastprocess.replaceOne({ processName: d.processName }, d, { upsert: true });
  res.blueprints++;
}
const data = ${js(cfg.syntheticData)};
res.data = {};
for (const [name, spec] of Object.entries(data)) {
  if (!name.startsWith("zz_sim_data_")) continue;
  db.getCollection(name).drop();
  const batch = [];
  for (let i = 0; i < spec.count; i++) batch.push({ seq: i, amount: Double(Math.round(Math.random() * 100000) / 100), account: "ACC" + (i % 97), seededAt: new Date() });
  if (batch.length) db.getCollection(name).insertMany(batch);
  res.data[name] = db.getCollection(name).countDocuments({});
}
for (const name of db.getCollectionNames()) if (/^zz_sim_data_trx_/.test(name)) db.getCollection(name).drop();
print(EJSON.stringify(res));`);
  if (out.abort.length) lib.fail(`Hay blueprints NO de prueba con estos nombres; no se tocaron: ${out.abort.join(", ")}`);
  console.log(`✅ seed: ${out.blueprints} blueprints zz_sim_*; datos sinteticos ${js(out.data)}`);
}

function runCmSeed(mode) {
  const src = fs.readFileSync(path.join(lib.repoRoot, "tests", "collection_management", "seed_test_data.js"), "utf8")
    .replace(/var MODE = "[a-z]+";/, `var MODE = ${js(mode)};`);
  const res = lib.mongosh(env, src, { timeoutMs: 300000 });
  const lines = res.stdout.split("\n").filter((l) => /^\[(seed|reset|cleanup|ABORTADO|aviso)/.test(l));
  console.log(lines.join("\n") || res.stdout.slice(-800));
  if (res.status !== 0) lib.fail(`seed_test_data.js (${mode}) fallo: ${res.stderr.slice(0, 500)}`);
}

function cleanup() {
  const out = q(`
const r = {
  logs: db.Datafastoperationlogs.deleteMany({ processName: /^zz_sim_/ }).deletedCount,
  metrics: db.Datafastprocessmetrics.deleteMany({ processName: /^zz_sim_/ }).deletedCount,
  blueprints: db.Datafastprocess.deleteMany({ processName: /^zz_sim_/, isTestData: true }).deletedCount,
  dropped: []
};
for (const name of db.getCollectionNames()) if (/^zz_sim_data_/.test(name)) { db.getCollection(name).drop(); r.dropped.push(name); }
print(EJSON.stringify(r));`);
  console.log(`✅ cleanup: ${js(out)}`);
  runCmSeed("cleanup");
  if (fs.existsSync(statePath)) fs.rmSync(statePath);
}

function prepareS07() {
  const file = path.join(lib.paths.n8nOut, "dataFAST.json");
  const wf = lib.readJson(file);
  const node = wf.nodes.find((n) => n.name === "HTTP_SendToSplitter");
  node.parameters.url = node.parameters.url + "-xx";
  const out = path.join(lib.paths.n8nOut, "dataFAST.s07.json");
  lib.writeJson(out, wf);
  console.log(`✅ ${path.relative(lib.repoRoot, out)}: HTTP_SendToSplitter -> ${node.parameters.url}`);
}

function writeResults(results) {
  const lines = [`\n## Corrida ${new Date().toISOString()}\n`];
  for (const r of results) {
    const trz = r.items.filter((i) => i.kind === "TRZ");
    lines.push(`### ${r.id}: ${r.passed ? "PASA" : "FALLA"}${trz.length ? ` · trazabilidad ${trz.filter((i) => i.ok).length}/${trz.length}` : ""}\n`);
    lines.push("| Tipo | Comprobacion | Resultado | Detalle |", "| :--- | :--- | :--- | :--- |");
    for (const i of r.items) {
      const detail = String(i.detail === undefined ? "" : i.detail).replace(/\|/g, "\\|").replace(/\n/g, " ");
      lines.push(`| ${i.kind} | ${i.desc} | ${i.kind === "INFO" ? "—" : i.ok ? "OK" : "FALLA"} | ${detail} |`);
    }
    lines.push("");
  }
  if (!fs.existsSync(lib.paths.results)) {
    fs.writeFileSync(lib.paths.results, "# Resultados de la simulacion (plan VALIDACION-SIMULACION)\n\nGenerado por `tests/simulation/escenarios.js`. FUN: funcional; TRZ: estandar de trazabilidad (Tarea a); INFO: informativo.\n");
  }
  fs.appendFileSync(lib.paths.results, lines.join("\n"));
}

/**
 * Proceso de humo: confirma que el n8n de desarrollo lee la base sidisDataFast (la misma que este runner) antes de
 * gastar una tanda. Usa un blueprint zz_sim_humo con una unica operacion inactiva: todos sus logs nacen SKIPPED, el
 * proceso cierra en SUCCESS sin despachar nada ni necesitar ejecutor. Si n8n leyera otra base, respondera 404
 * («No existe blueprint») porque zz_sim_humo solo existe aqui.
 */
async function smoke() {
  lib.mongosh(env, `
db.Datafastprocess.updateOne({ processName: "zz_sim_humo" }, { $set: {
  processName: "zz_sim_humo", processDescription: "Proceso de humo (tests/simulation): una operacion inactiva.", processType: "DailyExecution",
  moduleName: "zz_sim", moduleStage: 1, version: 1,
  operations: [{ operationName: "op1_inactiva", operationType: "code", processStage: 1, dependencies: [], parallelBatchCount: 1, retryAttempts: 0, isActive: false }],
  updateAt: new Date().toISOString(), updateBy: "tests/simulation" } }, { upsert: true });`);
  const res = lib.postJson(URL.entry, { processName: "zz_sim_humo", operationDate: OP_DATE, triggeredBy: "sim_humo" }, { timeoutSec: 30 });
  const pcid = res.json && res.json.processCustomId;
  if (res.code === 404) return { ok: false, detail: "n8n responde 404 «No existe blueprint»: su credencial de Mongo apunta a otra base (no a la de .env). No lances la tanda." };
  if (res.code !== 200 || !pcid) return { ok: false, detail: `HTTP ${res.code} ${res.body.slice(0, 160)}` };
  for (let i = 0; i < 12; i++) {
    await sleep(10000);
    const m = q(`print(EJSON.stringify({ m: db.Datafastprocessmetrics.findOne({ processName: "zz_sim_humo" }, { _id: 0, currentStatus: 1, currentProcessCustomId: 1 }) }, { relaxed: true }));`).m;
    if (m && m.currentProcessCustomId === pcid && m.currentStatus === "SUCCESS") return { ok: true, detail: `n8n lee sidisDataFast (proceso de humo SUCCESS en ${(i + 1) * 10} s)` };
  }
  return { ok: false, detail: "el proceso de humo no llego a SUCCESS en 120 s: revisa n8n antes de lanzar la tanda" };
}

async function run(ids) {
  if (!process.argv.includes("--no-smoke")) {
    const s = await smoke();
    console.log(`${s.ok ? "✔" : "✘"} humo: ${s.detail}`);
    if (!s.ok) process.exit(1);
  }
  const state = loadState();
  const results = [];
  for (const id of ids) {
    const fn = SCENARIOS[id];
    if (!fn) lib.fail(`Escenario desconocido: ${id}`);
    const ch = new Checks(id);
    console.log(`▶ ${id}`);
    try {
      await fn(ch, state);
    } catch (e) {
      ch.add("Excepcion del runner", false, e.message.slice(0, 300));
    }
    saveState(state);
    for (const i of ch.items) console.log(`   ${i.kind === "INFO" ? "ℹ" : i.ok ? "✔" : "✘"} [${i.kind}] ${i.desc}${i.detail !== undefined ? ` -> ${String(i.detail).slice(0, 200)}` : ""}`);
    console.log(`   ${id}: ${ch.passed ? "PASA" : "FALLA"}`);
    results.push(ch);
  }
  writeResults(results);
  console.log(`📝 ${path.relative(lib.repoRoot, lib.paths.results)}`);
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "seed") seed();
else if (cmd === "seed-cm") runCmSeed("seed");
else if (cmd === "cleanup") cleanup();
else if (cmd === "prepare-s07") prepareS07();
else if (cmd === "run") run(args.filter((a) => !a.startsWith("--")));
else if (cmd === "smoke") smoke().then((s) => { console.log(`${s.ok ? "✔" : "✘"} humo: ${s.detail}`); process.exit(s.ok ? 0 : 1); });
else lib.fail("Uso: seed | seed-cm | smoke | run <S01 ... [--no-smoke]> | prepare-s07 | cleanup");
