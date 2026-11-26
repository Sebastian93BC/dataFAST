#!/usr/bin/env node
/**
 * build_n8n_workflows.js — Prepara los JSON que se suben a la instancia n8n de desarrollo
 * (plan VALIDACION-SIMULACION). El repo es la fuente de verdad.
 *
 * Entradas:
 *   - los workflows existentes de n8n_targets.json (se actualizaran por ID con n8n_api.js update);
 *   - los ejecutores simulados de sim/executors/ (build_sim_processes.js; se crean con n8n_api.js create).
 * Salida: tests/simulacion/n8n/<nombre>.json (regenerable, no versionado).
 *
 * Los workflows dataFAST de esta instancia son de desarrollo: se conservan nombre, paths de
 * webhook, URLs entre workflows y errorWorkflow. Solo se ajusta:
 *   - nombre = el que tiene el workflow en n8n (n8n_targets.json);
 *   - todas las credenciales mongoDb -> N8N_MONGO_CREDENTIALS (base de desarrollo sidisDataFast);
 *   - las credenciales n8nApi (ErrorHandler, C1) -> N8N_API_CREDENTIALS (credencial creada en n8n; el workflow que la usa no se genera sin ella);
 *   - nodos Gmail deshabilitados (hasta la API de notificaciones);
 *   - la base de las URLs de webhook -> N8N_WEBHOOK_URL (hoy coincide con la del repo);
 *   - la URL interna de ejemplo de las llamadas entre workflows (http://localhost:5678, R-URL1) -> la
 *     base de la instancia (N8N_WEBHOOK_URL sin /webhook/), que en esta instancia es alcanzable desde n8n;
 *   - sin id, active ni pinData.
 * Autochequeo: aborta si queda una credencial mongoDb ajena, un Gmail activo, un nombre fuera del
 * alcance o una URL de webhook fuera de N8N_WEBHOOK_URL.
 *
 * Uso: node tests/simulacion/build_n8n_workflows.js
 */
const fs = require("fs");
const path = require("path");
const lib = require("./lib");

const DEFAULT_CRED_NAME = "MongoDB_dev_sidisDataFast";
const DEFAULT_API_CRED_NAME = "n8n_api_errorhandler";
const REPO_WEBHOOK_BASE = "https://app.sidis.ai/sidis/workflow/webhook/";
const INTERNAL_EXAMPLE_BASE = "http://localhost:5678"; // R-URL1: la reemplaza el despliegue con la del ambiente
const WEBHOOK_URL_RE = /https?:\/\/[^\s"'`]+?\/webhook\/[A-Za-z0-9_\-]*/g;

function mapStrings(value, fn) {
  if (typeof value === "string") return fn(value);
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)]));
  }
  return value;
}

function prepare(workflow, name, ctx) {
  const wf = JSON.parse(JSON.stringify(workflow));
  wf.name = name;
  delete wf.id;
  delete wf.active;
  delete wf.pinData;
  for (const node of wf.nodes) {
    if (node.type !== "n8n-nodes-base.stickyNote" && ctx.base !== REPO_WEBHOOK_BASE) {
      node.parameters = mapStrings(node.parameters || {}, (s) => s.split(REPO_WEBHOOK_BASE).join(ctx.base));
    }
    if (node.type !== "n8n-nodes-base.stickyNote") {
      const instanceBase = ctx.base.replace(/\/webhook\/$/, "");
      node.parameters = mapStrings(node.parameters || {}, (s) => s.split(INTERNAL_EXAMPLE_BASE + "/").join(instanceBase + "/").split(`"${INTERNAL_EXAMPLE_BASE}"`).join(`"${instanceBase}"`));
    }
    if (node.credentials && node.credentials.mongoDb) node.credentials.mongoDb = { ...ctx.cred };
    if (node.credentials && node.credentials.n8nApi && ctx.apiCred) node.credentials.n8nApi = { ...ctx.apiCred };
    if (/gmail/i.test(node.type)) node.disabled = true;
  }
  wf.settings = { ...(wf.settings || {}) };
  return wf;
}

function selfCheck(wf, ctx, allowedNames) {
  const problems = [];
  if (!allowedNames.has(wf.name) && !wf.name.startsWith(ctx.simPrefix)) problems.push(`nombre fuera del alcance: ${wf.name}`);
  for (const node of wf.nodes) {
    if (node.type === "n8n-nodes-base.stickyNote") continue;
    const cred = node.credentials && node.credentials.mongoDb;
    if (cred && cred.id !== ctx.cred.id) problems.push(`${node.name}: credencial mongoDb ajena (${cred.id})`);
    const api = node.credentials && node.credentials.n8nApi;
    if (api && !ctx.apiCred) problems.push(`${node.name}: usa una credencial n8nApi y falta N8N_API_CREDENTIALS en .env (crea la credencial en n8n y anota su id)`);
    if (api && ctx.apiCred && api.id !== ctx.apiCred.id) problems.push(`${node.name}: credencial n8nApi ajena (${api.id})`);
    if (/gmail/i.test(node.type) && !node.disabled) problems.push(`${node.name}: Gmail activo`);
    for (const m of JSON.stringify(node.parameters || {}).matchAll(WEBHOOK_URL_RE)) {
      if (!m[0].startsWith(ctx.base)) problems.push(`${node.name}: URL de webhook fuera de N8N_WEBHOOK_URL: ${m[0]}`);
    }
  }
  return problems;
}

function main() {
  const env = lib.readEnv();
  let base = lib.requireEnv(env, "N8N_WEBHOOK_URL");
  if (!base.endsWith("/")) base += "/";
  const targets = lib.readJson(lib.paths.targets);
  const ctx = {
    base,
    simPrefix: targets.simExecutorPrefix,
    cred: { id: lib.requireEnv(env, "N8N_MONGO_CREDENTIALS"), name: env.N8N_MONGO_CREDENTIALS_NAME || DEFAULT_CRED_NAME },
    apiCred: env.N8N_API_CREDENTIALS ? { id: env.N8N_API_CREDENTIALS, name: env.N8N_API_CREDENTIALS_NAME || DEFAULT_API_CRED_NAME } : null,
  };
  const allowedNames = new Set(targets.targets.map((t) => t.name));

  const inputs = targets.targets.map((t) => ({ file: path.join(lib.repoRoot, t.repo), name: t.name, kind: `actualizar ID ${t.id}` }));
  if (!fs.existsSync(lib.paths.simExecutors)) lib.fail("No hay ejecutores simulados. Ejecuta antes build_sim_processes.js.");
  for (const f of fs.readdirSync(lib.paths.simExecutors).filter((f) => f.endsWith(".json")).sort()) {
    const wf = lib.readJson(path.join(lib.paths.simExecutors, f));
    inputs.push({ file: path.join(lib.paths.simExecutors, f), name: wf.name, kind: "crear" });
  }

  fs.rmSync(lib.paths.n8nOut, { recursive: true, force: true });
  let failed = false;
  const written = [];
  for (const input of inputs) {
    const wf = prepare(lib.readJson(input.file), input.name, ctx);
    const problems = selfCheck(wf, ctx, allowedNames);
    if (problems.length) {
      failed = true;
      console.error(`❌ ${wf.name}:`);
      for (const p of problems) console.error("   - " + p);
      continue;
    }
    lib.writeJson(path.join(lib.paths.n8nOut, `${wf.name}.json`), wf);
    const hooks = wf.nodes.filter((n) => n.type === "n8n-nodes-base.webhook").map((n) => n.parameters.path);
    written.push(`${wf.name} [${input.kind}]${hooks.length ? `  webhooks: ${hooks.join(", ")}` : ""}`);
  }
  if (failed) lib.fail("Autochequeo fallido: no se escribieron los workflows con problemas.");
  console.log(`✅ ${written.length} workflows -> ${path.relative(lib.repoRoot, lib.paths.n8nOut)}`);
  for (const w of written) console.log("   - " + w);
}

main();
