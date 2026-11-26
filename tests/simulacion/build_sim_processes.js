#!/usr/bin/env node
/**
 * build_sim_processes.js — Genera los procesos simulados del plan VALIDACION-SIMULACION.
 *
 * Lee tests/simulacion/sim_config.json y, para cada proceso:
 *   1. Clona la topologia del proceso de ejemplo de tests/simulacion/fixtures/<project>.Datafastprocess.json
 *      (operaciones, dependencias, etapas, tipo, nombres de operacion), lo renombra (zz_sim_*)
 *      y escala su parallelBatchCount.
 *   2. Lo valida con las mismas reglas que generate_process_json.js.
 *   3. Genera su ejecutor con buildExecutorWorkflow (collections/scripts/build_executor.js) y
 *      reemplaza cada NoOp_<operacion> por el comportamiento simulado (wait | sinruta | crash | agg).
 *
 * Salidas (regenerables, no versionadas):
 *   tests/simulacion/sim/Datafastprocess.sim.json   EJSON de los blueprints (isTestData: true)
 *   tests/simulacion/sim/executors/<proceso>.json ejecutores (nombre dataFAST_operations_<proceso>)
 *
 * No se conecta a MongoDB ni a n8n. Lee N8N_MONGO_CREDENTIALS (ID de la credencial Mongo de
 * desarrollo en n8n) y, opcional, N8N_MONGO_CREDENTIALS_NAME de .env.
 *
 * Uso: node tests/simulacion/build_sim_processes.js
 */
const path = require("path");
const fs = require("fs");
const lib = require("./lib");
const { buildExecutorWorkflow } = require(path.join(lib.repoRoot, "collections", "scripts", "build_executor.js"));
const { validateProcess, toEjson } = require(path.join(lib.repoRoot, "collections", "scripts", "generate_process_json.js"));

const DEFAULT_CRED_NAME = "MongoDB_dev_sidisDataFast";
const BEHAVIORS = new Set(["wait", "sinruta", "crash", "agg"]);

function loadSourceProcess(source) {
  const file = path.join(lib.paths.fixtures, `${source.project}.Datafastprocess.json`);
  if (!fs.existsSync(file)) lib.fail(`No existe ${path.relative(lib.repoRoot, file)}`);
  const docs = lib.ejsonToPlain(lib.readJson(file));
  const doc = (Array.isArray(docs) ? docs : [docs]).find((d) => d.processName === source.processName);
  if (!doc) lib.fail(`No se encontro el proceso "${source.processName}" en ${path.relative(lib.repoRoot, file)}`);
  return doc;
}

function scalePar(value, scale) {
  if (scale === "real") return value;
  const mapped = scale[String(value)];
  return mapped !== undefined ? mapped : value;
}

function buildBlueprint(entry, defaults, nowIso, webhookBase) {
  const base = entry.source ? loadSourceProcess(entry.source) : entry.blueprint;
  if (!base) lib.fail(`${entry.name}: falta "source" o "blueprint" en sim_config.json`);
  const scale = entry.parallelScale || defaults.parallelScale;

  const operations = (base.operations || []).map((op) => ({
    operationName: op.operationName,
    operationType: op.operationType,
    processStage: op.processStage,
    dependencies: [...(op.dependencies || [])],
    parallelBatchCount: scalePar(op.parallelBatchCount, scale),
    retryAttempts: op.retryAttempts,
    isActive: op.isActive,
  }));
  for (const extra of entry.addOperations || []) operations.push({ ...extra });

  const doc = {
    processName: entry.name,
    processDescription: entry.source
      ? `Simulacion basada en ${entry.source.project} / ${entry.source.processName} (tests/simulacion).`
      : `Proceso sintetico de tests/simulacion.`,
    processType: base.processType || "DailyExecution",
    moduleName: (entry.module && entry.module.name) || defaults.moduleName,
    moduleStage: (entry.module && entry.module.stage) || 1,
    version: 1,
    operations,
    createAt: nowIso,
    createBy: "tests/simulacion",
    updateAt: nowIso,
    updateBy: "tests/simulacion",
  };
  // URL con la que dataFAST_ModuleOrchestrator lanza el proceso, segun su tipo.
  const hookPath = (defaults.webhookPaths || {})[doc.processType];
  if (hookPath && webhookBase) doc.webhookUrl = webhookBase + hookPath;
  Object.assign(doc, entry.overrides || {});
  return doc;
}

// ---------- Ejecutor: reemplazo de NoOp por comportamiento ----------

function aggQuery(opName, par, multiplier, agg) {
  // Expresion n8n: la agregacion se arma en tiempo de ejecucion con el contexto del log.
  const O = JSON.stringify(opName);
  return `={{ JSON.stringify((() => {
  const cfg = $('Code_PrepareRunning').first().json.operationConfig;
  const pv = cfg.parallelizationValue;
  const par = ${par};
  const op = ${O};
  const match = (pv === null || pv === undefined || par <= 1) ? {} : { $expr: { $eq: [ { $mod: ['$seq', par] }, pv ] } };
  const blame = {
    workflow: $workflow.id,
    workflowName: $workflow.name,
    executionId: $execution.id,
    updatedAt: '$$NOW',
    processCustomId: cfg.processCustomId || null,
    parallelizationValue: (pv === undefined ? null : pv)
  };
  const fields = {
    createdAt: '$$NOW',
    createdAtDate: { $dateTrunc: { date: '$$NOW', unit: 'day' } },
    createdBy: $workflow.name,
    userId: 'dataFAST',
    userName: 'dataFAST',
    updatedAt: '$$NOW',
    updatedAtDate: { $dateTrunc: { date: '$$NOW', unit: 'day' } },
    updatedBy: $workflow.name,
    lastUserId: 'dataFAST',
    lastUserName: 'dataFAST'
  };
  fields['f_' + op] = { $multiply: ['$amount', ${multiplier}] };
  fields['blame_' + op] = blame;
  return [
    { $match: match },
    { $project: { _id: 1, seq: 1, amount: 1 } },
    { $addFields: fields },
    { $merge: {
        into: ${JSON.stringify(agg.target)},
        on: '_id',
        whenNotMatched: 'insert',
        whenMatched: [ { $replaceWith: { $mergeObjects: [ '$$ROOT', '$$new', {
          createdAt: '$createdAt', createdAtDate: '$createdAtDate', createdBy: '$createdBy',
          userId: '$userId', userName: '$userName'
        } ] } } ]
    } }
  ];
})()) }}`;
}

function applyBehaviors(workflow, entry, doc, defaults, credentials) {
  const nodes = workflow.nodes;
  const conns = workflow.connections;
  const sw = nodes.find((n) => n.name === "Switch_RouteOperation");
  const counts = { wait: 0, sinruta: 0, crash: 0, agg: 0 };
  const behaviors = entry.behaviors || {};
  for (const name of Object.keys(behaviors)) {
    if (!doc.operations.some((op) => op.operationName === name)) {
      lib.fail(`${entry.name}: behaviors.${name} no corresponde a ninguna operacion del proceso.`);
    }
  }

  doc.operations.forEach((op, opIndex) => {
    const behavior = behaviors[op.operationName] || entry.defaultBehavior || defaults.defaultBehavior;
    if (!BEHAVIORS.has(behavior)) lib.fail(`${entry.name}/${op.operationName}: comportamiento desconocido "${behavior}"`);
    if (behavior === "agg" && !entry.agg) lib.fail(`${entry.name}: comportamiento agg sin bloque "agg" en sim_config.json`);
    counts[behavior]++;

    const noOpName = `NoOp_${op.operationName}_${op.operationType}`;
    const nodeIdx = nodes.findIndex((n) => n.name === noOpName);
    if (nodeIdx < 0) lib.fail(`${entry.name}: no se encontro el nodo ${noOpName} en el ejecutor generado.`);
    const noOp = nodes[nodeIdx];
    const ruleIdx = sw.parameters.rules.values.findIndex((r) => r.outputKey === op.operationName);
    if (ruleIdx < 0) lib.fail(`${entry.name}: no se encontro la regla del Switch para ${op.operationName}.`);

    if (behavior === "sinruta") {
      sw.parameters.rules.values.splice(ruleIdx, 1);
      conns["Switch_RouteOperation"].main.splice(ruleIdx, 1);
      nodes.splice(nodeIdx, 1);
      delete conns[noOpName];
      return;
    }

    let replacement;
    if (behavior === "wait") {
      const seconds = lib.hashInt(`${entry.name}/${op.operationName}`, defaults.waitSeconds.min, defaults.waitSeconds.max);
      replacement = {
        parameters: { amount: seconds, unit: "seconds" },
        type: "n8n-nodes-base.wait",
        typeVersion: 1.1,
        name: `Wait_${op.operationName}`,
        webhookId: lib.uuid(),
        notes: `Simulacion: espera ${seconds} s.`,
      };
    } else if (behavior === "crash") {
      replacement = {
        parameters: {
          jsCode: `// Simulacion (tests/simulacion): fallo no controlado para el ErrorHandler (nivel 1).\nthrow new Error('Simulacion: fallo de "${op.operationName}" con comillas\\ny salto de linea');`,
        },
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        name: `Code_Crash_${op.operationName}`,
      };
    } else {
      replacement = {
        parameters: {
          operation: "aggregate",
          collection: entry.agg.source,
          query: aggQuery(op.operationName, op.parallelBatchCount, opIndex + 1, entry.agg),
        },
        type: "n8n-nodes-base.mongoDb",
        typeVersion: 1.1,
        name: `MongoDB_Agg_${op.operationName}`,
        alwaysOutputData: true,
        credentials: { mongoDb: credentials.mongoDb },
        notes: `Simulacion: agregacion sobre ${entry.agg.source} con $merge en ${entry.agg.target} (estandar de trazabilidad).`,
      };
    }
    replacement.id = noOp.id;
    replacement.position = noOp.position;
    nodes[nodeIdx] = replacement;
    conns["Switch_RouteOperation"].main[ruleIdx] = [{ node: replacement.name, type: "main", index: 0 }];
    conns[replacement.name] = conns[noOpName];
    delete conns[noOpName];
  });

  // Ningun NoOp de operacion debe sobrevivir.
  const leftover = nodes.filter((n) => n.type === "n8n-nodes-base.noOp" && n.name.startsWith("NoOp_"));
  if (leftover.length) lib.fail(`${entry.name}: quedaron NoOp sin reemplazar: ${leftover.map((n) => n.name).join(", ")}`);
  if (sw.parameters.rules.values.length + 1 !== conns["Switch_RouteOperation"].main.length) {
    lib.fail(`${entry.name}: el Switch quedo con reglas y salidas desalineadas.`);
  }
  return counts;
}

function main() {
  const config = lib.readJson(lib.paths.config);
  const defaults = config.defaults;
  const env = lib.readEnv();
  const credentials = {
    mongoDb: { id: lib.requireEnv(env, "N8N_MONGO_CREDENTIALS"), name: env.N8N_MONGO_CREDENTIALS_NAME || DEFAULT_CRED_NAME },
  };
  const schema = lib.readJson(path.join(lib.paths.schemas, "Datafastprocess.schema.json")).$jsonSchema;
  const rootSpec = { bsonType: "object", properties: schema.properties };
  const nowIso = new Date().toISOString();
  let webhookBase = env.N8N_WEBHOOK_URL || "";
  if (webhookBase && !webhookBase.endsWith("/")) webhookBase += "/";

  const names = new Set();
  const blueprints = [];
  const errors = [];
  const warnings = [];
  const summary = [];

  fs.rmSync(lib.paths.simExecutors, { recursive: true, force: true });

  for (const entry of config.processes) {
    if (!/^zz_sim_/.test(entry.name)) lib.fail(`${entry.name}: los procesos simulados deben empezar por zz_sim_.`);
    if (names.has(entry.name)) lib.fail(`${entry.name}: nombre repetido en sim_config.json.`);
    names.add(entry.name);

    const doc = buildBlueprint(entry, defaults, nowIso, webhookBase);
    validateProcess(doc, schema, errors, warnings);
    blueprints.push({ ...toEjson(doc, rootSpec), isTestData: true });

    const active = doc.operations.filter((op) => op.isActive !== false);
    const dispatches = active.reduce((acc, op) => acc + (op.parallelBatchCount || 1), 0);
    let line = `${entry.name} [${doc.moduleName}/${doc.moduleStage}, ${doc.processType}]: ${doc.operations.length} operaciones, ${dispatches} despachos por corrida`;

    if (entry.executor !== false) {
      const workflow = buildExecutorWorkflow(doc, credentials);
      const counts = applyBehaviors(workflow, entry, doc, defaults, credentials);
      workflow.name = `dataFAST_operations_${entry.name}`;
      workflow.active = false;
      lib.writeJson(path.join(lib.paths.simExecutors, `${entry.name}.json`), workflow);
      line += ` | ejecutor: ${Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `${k}=${n}`).join(", ")}`;
    } else {
      line += ` | sin ejecutor${entry.template ? ` (usa la plantilla ${entry.template})` : ""}`;
    }
    summary.push(line);
  }

  if (errors.length) {
    console.error(`❌ ${errors.length} error(es) de validacion:`);
    for (const e of errors) console.error("   - " + e);
    process.exit(1);
  }

  lib.writeJson(lib.paths.simBlueprints, blueprints);
  console.log(`✅ ${blueprints.length} procesos simulados -> ${path.relative(lib.repoRoot, lib.paths.simBlueprints)}`);
  for (const line of summary) console.log("   - " + line);
  if (warnings.length) {
    console.log(`⚠ ${warnings.length} advertencia(s) (heredadas de los blueprints reales):`);
    for (const w of warnings) console.log("   - " + w);
  }
}

main();
