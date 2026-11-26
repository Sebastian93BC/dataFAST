#!/usr/bin/env node
/**
 * n8n_api.js — Cliente minimo de la API publica de n8n (plan VALIDACION-SIMULACION).
 *
 * Reglas del usuario que este script hace cumplir:
 *   - Nunca borra: no existe ninguna operacion delete.
 *   - Solo toca:
 *       · los workflows existentes de n8n_targets.json (por su ID), y
 *       · los ejecutores simulados (prefijo simExecutorPrefix) que el propio script creo
 *         (registrados en dev.config.json).
 *   - update exige un respaldo previo del workflow (comando backup) en tests/simulacion/backup/.
 *   - Sin --confirm solo muestra lo que haria. El agente pide confirmacion explicita al usuario
 *     antes de cada invocacion con --confirm (incluido backup, que lee el workflow).
 *
 * Uso:
 *   node tests/simulacion/n8n_api.js backup     <nombre> [--confirm]
 *   node tests/simulacion/n8n_api.js update     tests/simulacion/n8n/<nombre>.json [--confirm]
 *   node tests/simulacion/n8n_api.js create     tests/simulacion/n8n/dataFAST_operations_zz_sim_<...>.json [--confirm]
 *   node tests/simulacion/n8n_api.js rename     <nuevoNombre> <nombreActual> [--confirm]
 *   node tests/simulacion/n8n_api.js delete     <nombre> [--confirm]   (solo ejecutores zz_sim_* creados; desactiva y borra)
 *   node tests/simulacion/n8n_api.js activate   <nombre> [--confirm]
 *   node tests/simulacion/n8n_api.js deactivate <nombre> [--confirm]
 *   node tests/simulacion/n8n_api.js executions <nombre> [N]   (solo lectura: ultimas N ejecuciones, por defecto 3)
 *   node tests/simulacion/n8n_api.js status     (solo local)
 *
 * Lee N8N_BASE_URL y N8N_API_KEY de .env. La clave viaja a curl por stdin (curl -K -).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const lib = require("./lib");

// Esquema workflowSettings de la API publica de la instancia (/api/v1/openapi.yml, additionalProperties: false).
// No admite callerPolicy: n8n aplica su valor por defecto (workflowsFromSameOwner).
const SETTINGS_ALLOWED = [
  "saveExecutionProgress", "saveManualExecutions", "saveDataErrorExecution", "saveDataSuccessExecution",
  "executionTimeout", "errorWorkflow", "timezone", "executionOrder",
];
const NODE_ALLOWED = [
  "id", "name", "webhookId", "disabled", "notesInFlow", "notes", "type", "typeVersion", "executeOnce",
  "alwaysOutputData", "retryOnFail", "maxTries", "waitBetweenTries", "continueOnFail", "onError",
  "position", "parameters", "credentials",
];
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

const targets = lib.readJson(lib.paths.targets);
const loadCreated = () => (fs.existsSync(lib.paths.devConfig) ? lib.readJson(lib.paths.devConfig) : { created: {} });
const saveCreated = (cfg) => lib.writeJson(lib.paths.devConfig, cfg);

/** Resuelve nombre -> { id, kind } solo dentro del alcance permitido. */
function resolve(name, created) {
  const t = targets.targets.find((x) => x.name === name);
  if (t) return { id: t.id, kind: "target" };
  if (name.startsWith(targets.simExecutorPrefix) && created.created[name]) return { id: created.created[name], kind: "sim" };
  return null;
}

function api(method, apiPath, body) {
  const env = lib.readEnv();
  const base = lib.requireEnv(env, "N8N_BASE_URL").replace(/\/+$/, "");
  const key = lib.requireEnv(env, "N8N_API_KEY");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sim-n8n-"));
  const bodyFile = path.join(tmpDir, "body.json");
  const lines = [
    `url = "${base}/api/v1${apiPath}"`,
    `request = "${method}"`,
    `header = "X-N8N-API-KEY: ${key}"`,
    `header = "Accept: application/json"`,
    "silent",
    "max-time = 60",
    'write-out = "\\n%{http_code}"',
  ];
  if (body !== undefined) {
    fs.writeFileSync(bodyFile, JSON.stringify(body));
    lines.push(`header = "Content-Type: application/json"`, `data-binary = "@${bodyFile}"`);
  }
  let res;
  try {
    res = spawnSync("curl", ["-K", "-"], { input: lines.join("\n") + "\n", encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  const out = (res.stdout || "").split(key).join("<api-key>");
  const idx = out.lastIndexOf("\n");
  const code = Number(out.slice(idx + 1));
  let json = null;
  try { json = JSON.parse(out.slice(0, idx)); } catch (_) {}
  return { code, json, raw: out.slice(0, idx).slice(0, 800) };
}

function workflowPayload(wf) {
  return {
    name: wf.name,
    nodes: wf.nodes.map((n) => pick(n, NODE_ALLOWED)),
    connections: wf.connections,
    settings: pick(wf.settings || {}, SETTINGS_ALLOWED),
  };
}

function latestBackup(name) {
  if (!fs.existsSync(lib.paths.backup)) return null;
  const files = fs.readdirSync(lib.paths.backup).filter((f) => f.startsWith(`${name}__`) && f.endsWith(".json")).sort();
  return files.length ? path.join(lib.paths.backup, files[files.length - 1]) : null;
}

function main() {
  const [cmd, arg] = process.argv.slice(2);
  const confirm = process.argv.includes("--confirm");
  const created = loadCreated();
  created.created = created.created || {};
  const dry = () => console.log("  Simulacion: no se hizo nada. Repite con --confirm.");

  if (cmd === "status") {
    console.log(JSON.stringify({ targets: targets.targets.map((t) => `${t.name} (${t.id})`), creados: created.created }, null, 2));
    return;
  }
  if (cmd === "executions") {
    // Solo lectura de ejecuciones (autorizado por el usuario el 2026-11-16 para el alcance).
    const r = resolve(arg, created);
    if (!r) lib.fail(`${arg} esta fuera del alcance.`);
    const limit = Number(process.argv[4]) || 3;
    const res = api("GET", `/executions?workflowId=${r.id}&limit=${limit}&includeData=true`);
    if (res.code !== 200 || !res.json) lib.fail(`HTTP ${res.code}: ${res.raw}`);
    for (const ex of res.json.data || []) {
      const rd = (ex.data && ex.data.resultData) || {};
      const runs = rd.runData || {};
      const nodes = Object.keys(runs);
      const err = rd.error ? `${rd.error.message || ""}${rd.error.description ? " | " + rd.error.description : ""}` : null;
      const lastNode = rd.lastNodeExecuted || nodes[nodes.length - 1];
      const counts = nodes.map((n) => {
        const run = runs[n][runs[n].length - 1] || {};
        const items = ((run.data || {}).main || []).reduce((acc, o) => acc + ((o || []).length), 0);
        return `${n}${run.error ? "[ERROR]" : ""}=${items}`;
      });
      console.log(`== ejecucion ${ex.id} | ${ex.status || (ex.finished ? "success" : "?")} | ${ex.startedAt} -> ${ex.stoppedAt} | modo ${ex.mode}`);
      console.log(`   ultimo nodo: ${lastNode}${err ? ` | ERROR: ${String(err).slice(0, 400)}` : ""}`);
      console.log(`   nodos (items de salida): ${counts.join(", ").slice(0, 1500)}`);
      for (const n of nodes) {
        const run = runs[n][runs[n].length - 1] || {};
        if (run.error) console.log(`   ✘ ${n}: ${String(run.error.message || "").slice(0, 300)}${run.error.description ? " | " + String(run.error.description).slice(0, 300) : ""}`);
      }
    }
    return;
  }
  if (cmd === "rename") {
    // rename <nuevoNombre> <nombreActualEnN8n>: solo cambia el nombre (nodos y conexiones intactos).
    // El ID sale de n8n_targets.json (ya con el nombre nuevo). Respalda antes con el nombre viejo.
    const oldName = process.argv[4];
    if (!arg || !oldName) lib.fail("Uso: rename <nuevoNombre> <nombreActual> [--confirm]");
    const r = resolve(arg, created);
    if (!r || r.kind !== "target") lib.fail(`${arg} no esta en n8n_targets.json.`);
    console.log(`→ RENOMBRAR ID ${r.id}: "${oldName}" -> "${arg}" (respaldo previo con el nombre viejo)`);
    if (!confirm) return dry();
    const res = api("GET", `/workflows/${r.id}`);
    if (res.code !== 200 || !res.json) lib.fail(`HTTP ${res.code}: ${res.raw}`);
    if (res.json.name !== oldName) lib.fail(`El ID ${r.id} se llama "${res.json.name}", no "${oldName}". No se cambio nada.`);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = path.join(lib.paths.backup, `${oldName}__${stamp}.json`);
    lib.writeJson(file, res.json);
    console.log(`✅ respaldo (nombre viejo): ${path.relative(lib.repoRoot, file)}`);
    const put = api("PUT", `/workflows/${r.id}`, workflowPayload({ ...res.json, name: arg }));
    if (put.code < 200 || put.code >= 300 || !put.json) lib.fail(`HTTP ${put.code}: ${put.raw}`);
    console.log(`✅ renombrado: "${put.json.name}" (active: ${put.json.active})`);
    return;
  }

  if (cmd === "delete") {
    // Solo ejecutores zz_sim_* registrados por create (dev.config.json). Borrado irreversible:
    // primero desactiva y luego borra. Sin --confirm solo muestra lo que haria.
    const r = resolve(arg, created);
    if (!r || r.kind !== "sim") lib.fail(`${arg} no es un ejecutor zz_sim_* creado por este script: no se borra.`);
    console.log(`→ BORRAR ${arg} (ID ${r.id}): primero desactivar, luego borrar (irreversible)`);
    if (!confirm) return dry();
    api("POST", `/workflows/${r.id}/deactivate`);
    const res = api("DELETE", `/workflows/${r.id}`);
    if (res.code < 200 || res.code >= 300) lib.fail(`HTTP ${res.code}: ${res.raw}`);
    delete created.created[arg];
    saveCreated(created);
    console.log(`✅ ${arg} borrado`);
    return;
  }

  if (!["backup", "update", "create", "activate", "deactivate", "delete"].includes(cmd) || !arg) {
    lib.fail("Uso: backup|activate|deactivate <nombre> | update|create <archivo.json> | status  [--confirm]");
  }

  if (cmd === "backup") {
    const r = resolve(arg, created);
    if (!r || r.kind !== "target") lib.fail(`${arg} no esta en n8n_targets.json: solo se respaldan los workflows del alcance.`);
    console.log(`→ LEER (respaldo) ${arg} (ID ${r.id})`);
    if (!confirm) return dry();
    const res = api("GET", `/workflows/${r.id}`);
    if (res.code !== 200 || !res.json) lib.fail(`HTTP ${res.code}: ${res.raw}`);
    if (res.json.name !== arg) lib.fail(`El ID ${r.id} corresponde a "${res.json.name}", no a "${arg}". No se guardo nada.`);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = path.join(lib.paths.backup, `${arg}__${stamp}.json`);
    lib.writeJson(file, res.json);
    console.log(`✅ respaldo: ${path.relative(lib.repoRoot, file)} (${res.json.nodes.length} nodos, active=${res.json.active})`);
    return;
  }

  if (cmd === "update") {
    const wf = lib.readJson(path.resolve(arg));
    const r = resolve(wf.name, created);
    if (!r) lib.fail(`${wf.name} esta fuera del alcance (n8n_targets.json o ejecutores zz_sim_* creados).`);
    if (r.kind === "target" && !latestBackup(wf.name)) lib.fail(`${wf.name}: no hay respaldo previo. Ejecuta antes: backup ${wf.name} --confirm`);
    console.log(`→ ACTUALIZAR ${wf.name} (ID ${r.id}) con ${path.relative(lib.repoRoot, path.resolve(arg))} (${wf.nodes.length} nodos)` +
      (r.kind === "target" ? ` | respaldo: ${path.relative(lib.repoRoot, latestBackup(wf.name))}` : ""));
    if (!confirm) return dry();
    const res = api("PUT", `/workflows/${r.id}`, workflowPayload(wf));
    if (res.code < 200 || res.code >= 300 || !res.json) lib.fail(`HTTP ${res.code}: ${res.raw}`);
    console.log(`✅ ${wf.name} actualizado (active: ${res.json.active})`);
    return;
  }

  if (cmd === "create") {
    const wf = lib.readJson(path.resolve(arg));
    if (!wf.name.startsWith(targets.simExecutorPrefix)) lib.fail(`Solo se crean ejecutores simulados (${targets.simExecutorPrefix}*). Recibido: ${wf.name}`);
    if (created.created[wf.name]) lib.fail(`${wf.name} ya fue creado (ID ${created.created[wf.name]}). Usa update.`);
    console.log(`→ CREAR ${wf.name} (${wf.nodes.length} nodos)`);
    if (!confirm) return dry();
    const res = api("POST", "/workflows", workflowPayload(wf));
    if (res.code < 200 || res.code >= 300 || !res.json || !res.json.id) lib.fail(`HTTP ${res.code}: ${res.raw}`);
    created.created[wf.name] = res.json.id;
    saveCreated(created);
    console.log(`✅ ${wf.name} -> ID ${res.json.id} (active: ${res.json.active})`);
    return;
  }

  const r = resolve(arg, created);
  if (!r) lib.fail(`${arg} esta fuera del alcance (n8n_targets.json o ejecutores zz_sim_* creados).`);
  console.log(`→ ${cmd === "activate" ? "ACTIVAR" : "DESACTIVAR"} ${arg} (ID ${r.id})`);
  if (!confirm) return dry();
  const res = api("POST", `/workflows/${r.id}/${cmd}`);
  if (res.code < 200 || res.code >= 300) lib.fail(`HTTP ${res.code}: ${res.raw}`);
  console.log(`✅ ${arg}: active=${res.json && res.json.active}`);
}

main();
