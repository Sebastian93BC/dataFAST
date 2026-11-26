/**
 * Utilidades comunes de tests/simulation (plan VALIDACION-SIMULACION).
 * Sin dependencias externas: solo node, y mongosh / curl donde se indique.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");

const repoRoot = path.resolve(__dirname, "..", "..");
const simDir = __dirname;
const paths = {
  config: path.join(simDir, "sim_config.json"),
  simOut: path.join(simDir, "sim"),
  simBlueprints: path.join(simDir, "sim", "Datafastprocess.sim.json"),
  simExecutors: path.join(simDir, "sim", "executors"),
  n8nOut: path.join(simDir, "n8n"),
  backup: path.join(simDir, "backup"),
  targets: path.join(simDir, "n8n_targets.json"),
  devConfig: path.join(simDir, "dev.config.json"),
  results: path.join(simDir, "RESULTADOS.md"),
  schemas: path.join(repoRoot, "collections", "schemas"),
  workflows: path.join(repoRoot, "workflows"),
  fixtures: path.join(__dirname, "fixtures"),
};

function fail(message) {
  console.error("❌ " + message);
  process.exit(1);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
}

/** Lee .env sin evaluarlo y sin imprimir valores. */
// Nombres viejos -> normalizados (docs/guides/environment-configuration.md). Se aceptan con un aviso.
// Ojo: el N8N_BASE_URL viejo de la simulación era la URL de la API; ahora es N8N_API_URL.
const ENV_ALIASES = {
  N8N_MONGO_CREDENTIALS: "N8N_MONGO_CRED_ID",
  N8N_MONGO_CREDENTIALS_NAME: "N8N_MONGO_CRED_NAME",
  N8N_API_CREDENTIALS: "N8N_API_CRED_ID",
  N8N_API_CREDENTIALS_NAME: "N8N_API_CRED_NAME",
};

/** Rama cuyos valores <RAMA>__VAR se usan: DFA_BRANCH o la rama git actual (como deploy/deploy.py). */
function currentBranch() {
  if (process.env.DFA_BRANCH) return process.env.DFA_BRANCH;
  const r = require("child_process").spawnSync("git", ["-C", repoRoot, "rev-parse", "--abbrev-ref", "HEAD"], { encoding: "utf8" });
  return (r.stdout || "").trim() || "local";
}

/** .env de la raíz del repo + entorno, con la misma precedencia que deploy/deploy.py:
 *  variable de entorno > <RAMA>__VAR > VAR. */
function readEnv() {
  const file = path.join(repoRoot, ".env");
  const env = {};
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=\s*(.*)$/);
      if (!m) continue;
      env[m[1]] = m[2].trim().replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
    }
    const prefix = currentBranch().toUpperCase().replace(/[^A-Z0-9]/g, "_") + "__";
    for (const k of Object.keys(env)) {
      const p = k.match(/^([A-Z0-9_]+?)__([A-Za-z][A-Za-z0-9_]*)$/);
      if (!p) continue;
      if (p[1] + "__" === prefix) env[p[2]] = env[k];
      delete env[k];
    }
  }
  for (const [k, v] of Object.entries(process.env)) if (/^(N8N_|DATAFAST_|MONGODB_)/.test(k) && v) env[k] = v;
  for (const [old, name] of Object.entries(ENV_ALIASES)) {
    if (env[old] && !env[name]) {
      env[name] = env[old];
      console.warn(`⚠ ${old} es un nombre antiguo: renómbralo a ${name} en .env`);
    }
  }
  if (!env.N8N_API_URL && env.N8N_BASE_URL) {
    env.N8N_API_URL = env.N8N_BASE_URL;
    console.warn("⚠ Falta N8N_API_URL: se usa N8N_BASE_URL como URL de la API (esquema viejo). Define N8N_API_URL en .env");
  }
  return env;
}

function requireEnv(env, name) {
  if (!env[name]) fail(`Falta ${name} en .env.`);
  return env[name];
}

/** Convierte EJSON canonico/relajado a valores JS planos (fechas como ISO string). */
function ejsonToPlain(value) {
  if (Array.isArray(value)) return value.map(ejsonToPlain);
  if (value && typeof value === "object") {
    const keys = Object.keys(value);
    if (keys.length === 1) {
      const k = keys[0];
      const v = value[k];
      if (k === "$numberInt" || k === "$numberLong" || k === "$numberDouble") return Number(v);
      if (k === "$oid") return v;
      if (k === "$date") {
        if (typeof v === "string") return v;
        if (v && v.$numberLong) return new Date(Number(v.$numberLong)).toISOString();
        return new Date(v).toISOString();
      }
    }
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, ejsonToPlain(v)]));
  }
  return value;
}

function uuid() {
  return crypto.randomUUID();
}

/** Entero determinista en [min, max] a partir de un texto. */
function hashInt(text, min, max) {
  const h = crypto.createHash("sha1").update(String(text)).digest();
  return min + (h.readUInt32BE(0) % (max - min + 1));
}

/** Ejecuta mongosh contra la base de desarrollo: MONGODB_URI + MONGODB_DATABASE (los del proyecto) o, si dataFAST
 * usa otra base, DATAFAST_MONGO_URI + DATAFAST_MONGO_DB, que ganan. */
function mongosh(env, script, { timeoutMs = 120000 } = {}) {
  const uri = env.DATAFAST_MONGO_URI || env.MONGODB_URI;
  const dbName = env.DATAFAST_MONGO_DB || env.MONGODB_DATABASE;
  if (!uri) fail("Falta MONGODB_URI (o DATAFAST_MONGO_URI) en .env.");
  // Sin nombre de base se usa la de la URI (como deploy/deploy.py).
  const prelude = dbName ? `db = db.getSiblingDB(${JSON.stringify(dbName)});\n` : "";
  // Script en un archivo temporal propio (mongosh --file); se borra al terminar.
  const tmpDir = fs.mkdtempSync(path.join(require("os").tmpdir(), "sim-mongosh-"));
  const tmpFile = path.join(tmpDir, "script.js");
  fs.writeFileSync(tmpFile, prelude + script);
  let res;
  try {
    res = spawnSync("mongosh", [uri, "--quiet", "--norc", "--file", tmpFile], {
      encoding: "utf8",
      timeout: timeoutMs,
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  const redact = (s) => String(s || "").split(uri).join("<uri>").replace(/mongodb(\+srv)?:\/\/\S+/g, "<uri>");
  return { status: res.status, stdout: redact(res.stdout), stderr: redact(res.stderr) };
}

const TRANSIENT = /ServerSelection|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ETIMEOUT|EAI_AGAIN|querySrv|queryTxt|ECONNRESET|network/i;

/** Ejecuta un script mongosh que imprime una sola linea JSON (EJSON relajado) y la parsea.
 *  Reintenta ante errores transitorios de red (hasta 5 intentos, 20 s entre intentos). */
function mongoJson(env, script, opts) {
  let res;
  for (let attempt = 1; attempt <= 5; attempt++) {
    res = mongosh(env, script, opts);
    const text = `${res.stderr} ${res.stdout}`;
    if (res.status === 0 || !TRANSIENT.test(text)) break;
    if (attempt < 5) {
      console.error(`   (mongosh: error de red, reintento ${attempt}/4 en 20 s)`);
      spawnSync("sleep", ["20"]);
    }
  }
  const lines = res.stdout.trim().split("\n").filter(Boolean);
  const last = lines[lines.length - 1];
  if (res.status !== 0 || !last) {
    throw new Error(`mongosh fallo (status ${res.status}): ${res.stderr || res.stdout}`.slice(0, 1500));
  }
  return ejsonToPlain(JSON.parse(last));
}

/** POST JSON con curl; la URL no lleva secretos. Devuelve { code, body }. */
function postJson(url, payload, { timeoutSec = 30 } = {}) {
  const res = spawnSync(
    "curl",
    ["-s", "-m", String(timeoutSec), "-X", "POST", url, "-H", "Content-Type: application/json", "--data-binary", "@-", "-w", "\n%{http_code}"],
    { input: JSON.stringify(payload), encoding: "utf8" }
  );
  const out = res.stdout || "";
  const idx = out.lastIndexOf("\n");
  const body = idx >= 0 ? out.slice(0, idx) : out;
  const code = Number(idx >= 0 ? out.slice(idx + 1) : 0);
  let json = null;
  try { json = JSON.parse(body); } catch (_) {}
  return { code, body, json, error: res.status !== 0 ? (res.stderr || `curl status ${res.status}`) : null };
}

module.exports = {
  repoRoot, paths, fail, readJson, writeJson, readEnv, requireEnv,
  ejsonToPlain, uuid, hashInt, mongosh, mongoJson, postJson,
};
