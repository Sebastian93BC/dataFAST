#!/usr/bin/env python3
"""
deploy.py — despliega dataFAST en el ambiente de la rama actual de un proyecto (plan INTEGRACION-DFA, fase 1).

Lo llama `dfa deploy` desde la raíz del proyecto, con el submódulo en .modules/dataFAST:

    python3 .modules/dataFAST/deploy/deploy.py --project . [--branch RAMA] [--dry-run]
        [--only general|process|mongo|test] [--process NOMBRE ...] [--module NOMBRE ...]
        [--skip-mongo] [--skip-check] [--allow-legacy] [--result ARCHIVO]

Con --process o --module (repetibles) se despliegan solo los blueprints y los ejecutores de esos procesos:
ni los generales, ni el panel de control, ni los workflows del proyecto entero. Con --only mongo, solo sus
blueprints; con --only process, solo sus ejecutores. Con --only test, solo los workflows de prueba de sus
operaciones (dataFAST/test/<operación>.json: disparador manual + el mismo nodo que el ejecutor), parcheados igual
que el ejecutor y sin activar: se prueban en n8n antes de desplegar el proceso. Un despliegue sin --only no los
incluye.

Los workflows de un proceso se llaman <PROJECT_CODE>_<módulo>_<proceso> (y ..._test_<operación> los de prueba,
decisión T51 de la plantilla): el código lo pone build_project.js, que lo toma de PROJECT_CODE. Si ese n8n tiene
todavía el ejecutor con el nombre anterior (<módulo>_<proceso>), el despliegue aborta: el nuevo tiene la misma ruta
de webhook.

Orden (sección 4.5 del plan):
  0. Comprueba que lo generado está al día (build_project.js --check, con el PROJECT_CODE de la rama).
  1. Colecciones de dataFAST: apply_validators.js (crea las que faltan; collMod e índices en las demás). Nunca drop().
  2. Datafastprocess: upsert por processName de cada src/<módulo>/<proceso>/dataFAST/Datafastprocess.json,
     con la webhookUrl del ambiente; createAt solo al insertar. Nunca borra un documento.
  3. Workflows generales desde este repo (el submódulo): el ErrorHandler primero.
  4. Workflows de cada proceso, el panel de control del proyecto (dataFAST/control.json, si existe) y los
     workflows del proyecto entero (dataFAST/workflows/*.json, p. ej. copias de templates/marketing/).
  5. Activación de los que tienen webhook o disparador por tiempo.
  6. Registro: dataFAST/.deploy/<rama>/deploy-result.json (D9, el último despliegue), que `dfa deploy` lleva a
     plans/, y workflow-ids.json (el ID de cada workflow en ese n8n, acumulado entre despliegues parciales).

Variables: nombres normalizados en docs/guides/environment-configuration.md (plantilla copiable: .env.example
del módulo). Orden de precedencia: variable de entorno > <RAMA>__VAR del .env > VAR del .env.
Los secretos (N8N_API_KEY, DATAFAST_MONGO_URI) pueden venir del entorno (lo que hace `dfa`) o del .env del
proyecto SOLO si ese .env está ignorado por git; si está versionado y los contiene, se aborta.

Las copias parcheadas se escriben en dataFAST/.deploy/<rama>/. La carpeta se ignora sola: el despliegue deja
dentro un .gitignore con «*», así que el proyecto no tiene que añadir nada a su .gitignore.
Ningún valor secreto se imprime ni se escribe en disco.
"""

import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import patch  # noqa: E402

REPO = Path(__file__).resolve().parents[1]  # raíz de dataFAST (el submódulo)
SECRET_VARS = ("N8N_API_KEY", "DATAFAST_MONGO_URI", "MONGODB_URI")
# Nombres viejos que se aceptan con un aviso (esquema anterior de la simulación y de SUICHE7B)
ALIASES = {"N8N_MONGO_CRED_ID": "N8N_MONGODB_CRED_ID", "N8N_MONGO_CRED_NAME": "N8N_MONGODB_CRED_NAME"}
# La base es del proyecto: MONGODB_URI / MONGODB_DATABASE son los nombres de template-data-flow-automation y
# los normales. DATAFAST_MONGO_* solo hace falta si dataFAST usa otra base distinta de la del proyecto, y gana.
MONGO_NAMES = {"uri": ("DATAFAST_MONGO_URI", "MONGODB_URI"), "db": ("DATAFAST_MONGO_DB", "MONGODB_DATABASE")}
# Proyecto generado por la plantilla: sus secretos llegan solo del llavero, vía dfa, como variables de entorno (T30)
TEMPLATE_MARKER = ".copier-answers.yml"
# n8n 1.89.x no trae respondToWebhook 1.2: con N8N_VERSION <= 1.89 (o en la rama local) se bajan esos nodos.
# Los de dataFAST ya vienen en 1.1 (RESPOND-1.1): la bajada cubre lo del proyecto editado en un n8n nuevo.
COMPAT_MAX_VERSION = (1, 89)
CRED_TYPES = {"mongoDb": "MONGO", "n8nApi": "API", "gmailOAuth2": "GMAIL"}

# Generales = workflows/core/ (se despliegan tal cual, solo parcheados): (archivo, nombre en n8n).
# El ErrorHandler va primero. Las plantillas (workflows/templates/) no se despliegan: se instancian por proceso.
GENERALS = [
    ("workflows/core/dataFAST_ErrorHandler.json", None),
    ("workflows/core/dataFAST.json", None),
    ("workflows/core/dataFAST_ModuleOrchestrator.json", None),
    ("workflows/core/dataFAST_splitter.json", None),
    ("workflows/core/dataFAST_sequential_dates_controller.json", None),
    ("workflows/core/dataFAST_collection_management.json", None),
]

# Ruta del lanzador de cada processType, para la webhookUrl del blueprint. Batch y Little usan por ahora
# las rutas fijas de sus plantillas; tendrán ruta propia por proceso con I4 (fase 2).
LAUNCHER_PATHS = {
    "DailyExecution": "datafast-entry",
    "SequentialDates": "datafast-entry",
    "Batch": "batch-controller",
    "Little": "datafast-little",
    "CollectionManagement": "datafast-collection-management",
}


# Nombres anteriores al renombrado sidis -> dataFAST (D22). Si siguen en ese n8n, el despliegue crearía
# duplicados que escuchan las mismas rutas de webhook: hay que migrar antes (docs/guides/migration-from-sidis.md).
LEGACY_NAME = re.compile(r"^(Sidis_dataFAS|Sidis_dataFast|Sidis_ModuleOrchestrator|template_sidis_)")
# Workflows de un proceso: src/<módulo>/<proceso>/dataFAST/workflows|test/<archivo>.json
PROCESS_SOURCE = re.compile(r"^src/([^/]+)/([^/]+)/dataFAST/(workflows|test)/([^/]+)\.json$")


class DeployError(Exception):
    pass


# ---------------------------------------------------------------- configuración

def read_env_pairs(path):
    env = {}
    if not path.exists():
        return env
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        m = re.match(r"^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)", line)
        if not m:
            continue
        k, v = m.group(1), m.group(2).strip()
        if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
            v = v[1:-1]
        env[k] = v
    return env


def branch_prefix(branch):
    return re.sub(r"[^A-Z0-9]", "_", branch.upper()) + "__"


def env_file_is_ignored(path):
    """True si el .env no se versiona: está ignorado por git, o el proyecto no es un repositorio git."""
    if git(path.parent, "rev-parse", "--is-inside-work-tree") != "true":
        return True
    return subprocess.run(["git", "-C", str(path.parent), "check-ignore", "-q", str(path)]).returncode == 0


def load_env(path, branch):
    """Valores del .env para la rama. Mismo esquema que SUICHE7B: si el .env tiene valores por rama, la
    rama actual debe definir todos los que define cualquier otra (nunca se mezclan ambientes).
    Los secretos solo se aceptan si el .env está ignorado por git."""
    raw = read_env_pairs(path)
    leaked = sorted({k.split("__", 1)[-1] for k in raw} & set(SECRET_VARS))
    if leaked and not env_file_is_ignored(path):
        raise DeployError(f"{path.name} contiene secretos ({', '.join(leaked)}) y NO está ignorado por git: "
                          f"añádelo al .gitignore o pasa esos valores como variables de entorno.")
    prefixed = {}
    for k, v in raw.items():
        m = re.match(r"^([A-Z0-9_]+?)__([A-Za-z][A-Za-z0-9_]*)$", k)
        if m:
            prefixed.setdefault(m.group(1) + "__", {})[m.group(2)] = v
    env = {k: v for k, v in raw.items() if not any(k.startswith(p) for p in prefixed)}
    if prefixed:
        prefix = branch_prefix(branch)
        mine = prefixed.get(prefix)
        if not mine:
            known = ", ".join(sorted(p[:-2] for p in prefixed))
            raise DeployError(f"el .env no tiene valores para la rama '{branch}' (prefijo {prefix}; hay: {known}).")
        # Los secretos quedan fuera: pueden llegar como variable de entorno (dfa los toma del llavero).
        missing = sorted(set().union(*prefixed.values()) - set(mine) - set(SECRET_VARS))
        if missing:
            raise DeployError(f"faltan en el .env para la rama '{branch}': " + ", ".join(prefix + k for k in missing))
        env.update(mine)
    return env


def version_at_most(text, limit):
    """True si la versión declarada (p. ej. 1.89.0) es <= limit (major, minor). Vacía o ilegible: False."""
    m = re.match(r"^\s*(\d+)\.(\d+)", text or "")
    return bool(m) and (int(m.group(1)), int(m.group(2))) <= limit


def git(cwd, *args):
    try:
        return subprocess.run(["git", "-C", str(cwd), *args], capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


class Config:
    def __init__(self, project, branch, dry_run, env_file=None):
        self.project = project
        self.branch = branch or git(project, "rev-parse", "--abbrev-ref", "HEAD")
        if not self.branch or self.branch == "HEAD":
            raise DeployError("no se pudo saber la rama del proyecto: pásala con --branch.")
        self.dry_run = dry_run
        self.env_file = Path(env_file).resolve() if env_file else project / ".env"
        file_env = load_env(self.env_file, self.branch)
        self.alias_warnings = []
        # En un proyecto de la plantilla los secretos nunca se leen del archivo de variables (T30)
        self.from_template = (project / TEMPLATE_MARKER).exists()
        ignored = sorted(k for k in SECRET_VARS if file_env.get(k))
        if ignored and self.from_template:
            for k in SECRET_VARS:
                file_env.pop(k, None)
            self.alias_warnings.append(
                f"{self.env_file.name}: se ignoran {', '.join(ignored)} (proyecto de la plantilla: los secretos llegan "
                f"solo como variables de entorno, desde dfa). Quítalos de ese archivo.")
        file_secrets = [k for k in ignored if not os.environ.get(k)] if not self.from_template else []

        def get(k, default=""):
            v = os.environ.get(k) or file_env.get(k)
            old = ALIASES.get(k)
            if not v and old and (os.environ.get(old) or file_env.get(old)):
                v = os.environ.get(old) or file_env.get(old)
                self.alias_warnings.append(f"{old} es un nombre antiguo: renómbralo a {k}")
            return v or default
        self.get = get
        self.api_url = self.get("N8N_API_URL").rstrip("/")
        self.base_url = self.get("N8N_BASE_URL").rstrip("/")
        self.api_key = self.get("N8N_API_KEY")
        self.mongo_uri = next((v for v in map(self.get, MONGO_NAMES["uri"]) if v), "")
        self.mongo_db = next((v for v in map(self.get, MONGO_NAMES["db"]) if v), "")
        used_secrets = {"N8N_API_KEY"} | {n for n in MONGO_NAMES["uri"] if self.get(n) == self.mongo_uri and self.mongo_uri}
        read_from_file = sorted(set(file_secrets) & used_secrets)
        if read_from_file:
            self.alias_warnings.append(
                f"{', '.join(read_from_file)} se leyó de {self.env_file.name}: mejor como variable de entorno.")
        self.n8n_version = self.get("N8N_VERSION")
        self.local = self.branch == "local" or version_at_most(self.n8n_version, COMPAT_MAX_VERSION)
        self.out_dir = project / "dataFAST" / ".deploy" / self.branch

    def require(self, *names):
        missing = [n for n in names if not getattr(self, n)]
        labels = {"api_url": "N8N_API_URL", "base_url": "N8N_BASE_URL", "api_key": "N8N_API_KEY",
                  "mongo_uri": "MONGODB_URI (o DATAFAST_MONGO_URI)"}
        if missing:
            secret = any(n in ("api_key", "mongo_uri") for n in missing)
            hint = (" — proyecto de la plantilla: los secretos van como variables de entorno (dfa)"
                    if secret and self.from_template else "")
            raise DeployError("faltan: " + ", ".join(labels[n] for n in missing) + hint
                              + " (ver docs/guides/environment-configuration.md)")
        if "base_url" in names and not re.match(r"^https?://[^\s]+[^/\s]$", self.base_url):
            raise DeployError(f"N8N_BASE_URL debe ser una URL http(s) sin barra final: {self.base_url}")


# ---------------------------------------------------------------- n8n

class N8nApi:
    def __init__(self, api_url, api_key):
        self.base = api_url + "/api/v1"
        self.key = api_key

    def call(self, method, path, body=None):
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(self.base + path, data=data, method=method,
                                     headers={"X-N8N-API-KEY": self.key, "Content-Type": "application/json",
                                              "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                raw = resp.read()
                return resp.status, (json.loads(raw) if raw else {})
        except urllib.error.HTTPError as e:
            raw = e.read()
            try:
                return e.code, json.loads(raw)
            except ValueError:
                return e.code, {"message": raw.decode(errors="replace")[:300]}
        except urllib.error.URLError as e:
            raise DeployError(f"no se pudo conectar con {self.base}: {e.reason}")

    def list_all(self, path):
        items, cursor = [], None
        while True:
            q = "?limit=250" + (f"&cursor={urllib.parse.quote(cursor)}" if cursor else "")
            status, body = self.call("GET", path + q)
            if status != 200:
                return status, items
            items += body.get("data", [])
            cursor = body.get("nextCursor")
            if not cursor:
                return 200, items


def resolve_credentials(cfg, api, needed, warnings):
    """Referencias {tipo: {id, name}} por nombre en ese n8n (D11); si la API no lista credenciales, el ID del .env."""
    names = {t: cfg.get(f"N8N_{CRED_TYPES[t]}_CRED_NAME") for t in needed if t in CRED_TYPES}
    status, creds = api.list_all("/credentials") if api else (0, [])
    listed = status == 200
    if api and not listed:
        warnings.append(f"la API de este n8n no lista credenciales (HTTP {status}): se usan los N8N_<TIPO>_CRED_ID del .env")
    refs, missing = {}, []
    for ctype, name in names.items():
        var = CRED_TYPES[ctype]
        if not name:
            if ctype == "gmailOAuth2":
                warnings.append("sin N8N_GMAIL_CRED_NAME: los nodos de correo quedan con la credencial de ejemplo")
                continue
            missing.append(f"N8N_{var}_CRED_NAME")
            continue
        if listed:
            match = [c for c in creds if c.get("name") == name and c.get("type") == ctype]
            if len(match) == 1:
                refs[ctype] = {"id": match[0]["id"], "name": name}
                continue
            if len(match) > 1:
                raise DeployError(f"hay {len(match)} credenciales '{name}' de tipo {ctype} en ese n8n: deja una.")
        cid = cfg.get(f"N8N_{var}_CRED_ID")
        if cid:
            refs[ctype] = {"id": cid, "name": name}
        elif api is None:  # dry-run sin API: se muestra el nombre, el ID se resuelve al desplegar
            refs[ctype] = {"id": "<por resolver>", "name": name}
        else:
            missing.append(f"la credencial '{name}' ({ctype}) no existe en ese n8n" if listed else f"N8N_{var}_CRED_ID")
    if missing:
        raise DeployError("credenciales sin resolver: " + "; ".join(missing))
    return refs


# ---------------------------------------------------------------- artefactos

def load_json(path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError) as e:
        raise DeployError(f"no se pudo leer {path}: {e}")


def process_dirs(cfg):
    """Carpetas src/<módulo>/<proceso>/ con artefactos de dataFAST."""
    return sorted(d.parent for d in (cfg.project / "src").glob("*/*/dataFAST") if d.is_dir())


def select_processes(cfg, processes, modules):
    """Procesos pedidos con --process (nombre, <módulo>/<proceso> o src/<módulo>/<proceso>) y --module.
    None si no se pidió ninguno (se despliega todo)."""
    if not processes and not modules:
        return None
    dirs = process_dirs(cfg)
    chosen, unknown = [], []
    for m in modules or []:
        found = [d for d in dirs if d.parent.name == m]
        chosen += found
        if not found:
            unknown.append(f"módulo '{m}'")
    for p in processes or []:
        key = p.strip("/")
        key = key[4:] if key.startswith("src/") else key
        found = [d for d in dirs if key in (d.name, f"{d.parent.name}/{d.name}")]
        chosen += found
        if not found:
            unknown.append(f"proceso '{p}'")
    if unknown:
        known = ", ".join(f"{d.parent.name}/{d.name}" for d in dirs) or "ninguno"
        raise DeployError("no existe(n) en src/: " + ", ".join(unknown) + f". Procesos del proyecto: {known}.")
    return sorted(set(chosen))


def collect_workflows(cfg, only):
    """[(origen relativo, nombre, workflow)] en orden de despliegue."""
    items = []
    selection = getattr(cfg, "selection", None)
    if selection is not None:
        if only == "general":
            raise DeployError("--only general no se combina con --process ni --module.")
        sub = "test" if only == "test" else "workflows"
        for d in selection:
            for f in sorted((d / "dataFAST" / sub).glob("*.json")):
                wf = load_json(f)
                wf["name"] = wf.get("name") or f.stem
                items.append((str(f.relative_to(cfg.project)), wf["name"], wf))
        return items
    if only == "test":
        for f in sorted((cfg.project / "src").glob("*/*/dataFAST/test/*.json")):
            wf = load_json(f)
            wf["name"] = wf.get("name") or f.stem
            items.append((str(f.relative_to(cfg.project)), wf["name"], wf))
        return items
    if only in (None, "general"):
        for rel, name in GENERALS:
            wf = load_json(REPO / rel)
            wf["name"] = name or wf.get("name")
            items.append((f"dataFAST/{rel}", wf["name"], wf))
    if only in (None, "process"):
        for f in sorted((cfg.project / "src").glob("*/*/dataFAST/workflows/*.json")):
            wf = load_json(f)
            wf["name"] = wf.get("name") or f.stem
            items.append((str(f.relative_to(cfg.project)), wf["name"], wf))
        control = cfg.project / "dataFAST" / "control.json"
        if control.exists():
            wf = load_json(control)
            wf["name"] = wf.get("name") or f"{cfg.project.name}_control"
            items.append(("dataFAST/control.json", wf["name"], wf))
        # Workflows del proyecto entero (p. ej. copias de workflows/templates/marketing/): se despliegan
        # con el mismo parcheo que el resto (credenciales, errorWorkflow, URL interna)
        for f in sorted((cfg.project / "dataFAST" / "workflows").glob("*.json")):
            wf = load_json(f)
            wf["name"] = wf.get("name") or f.stem
            items.append((str(f.relative_to(cfg.project)), wf["name"], wf))
    names = [n for _, n, _ in items]
    dup = sorted({n for n in names if names.count(n) > 1})
    if dup:
        raise DeployError("nombres de workflow repetidos (el despliegue es por nombre exacto): " + ", ".join(dup))
    return items


def pre_t51_names(items):
    """{nombre anterior a T51: (nombre nuevo, es de prueba)}: <módulo>_<proceso> y <módulo>_<proceso>_test_<op>."""
    out = {}
    for source, name, _ in items:
        m = PROCESS_SOURCE.match(source.replace(os.sep, "/"))
        if not m:
            continue
        is_test = m.group(3) == "test"
        old = f"{m.group(1)}_{m.group(2)}" + (f"_test_{m.group(4)}" if is_test else "")
        if old != name:
            out[old] = (name, is_test)
    return out


def seed_documents(cfg):
    docs = []
    selection = getattr(cfg, "selection", None)
    files = sorted((cfg.project / "src").glob("*/*/dataFAST/Datafastprocess.json")) if selection is None else \
        [d / "dataFAST" / "Datafastprocess.json" for d in selection if (d / "dataFAST" / "Datafastprocess.json").exists()]
    for f in files:
        for doc in load_json(f):
            route = LAUNCHER_PATHS.get(doc.get("processType"), LAUNCHER_PATHS["DailyExecution"])
            doc["webhookUrl"] = f"{cfg.base_url}/webhook/{route}"
            docs.append(doc)
    return docs


DEPLOY_GITIGNORE = "*\n"


def ensure_deploy_dir(cfg):
    """Crea dataFAST/.deploy/<rama>/ y deja en dataFAST/.deploy/ un .gitignore con «*»: la carpeta se ignora
    sola en cualquier proyecto, sin tocar el .gitignore del proyecto. Un .gitignore que ya exista no se toca."""
    root = cfg.project / "dataFAST" / ".deploy"
    root.mkdir(parents=True, exist_ok=True)
    marker = root / ".gitignore"
    if not marker.exists():
        marker.write_text(DEPLOY_GITIGNORE)
    cfg.out_dir.mkdir(parents=True, exist_ok=True)


def ensure_ignored(cfg):
    """Las copias llevan IDs del ambiente: dataFAST/.deploy/ no se versiona. Se comprueba aunque
    ensure_deploy_dir la deje ignorada, por si alguien cambió ese .gitignore o versionó copias antes."""
    if git(cfg.project, "rev-parse", "--is-inside-work-tree") != "true":
        return
    probe = cfg.out_dir / "deploy-result.json"
    if subprocess.run(["git", "-C", str(cfg.project), "check-ignore", "-q", str(probe)]).returncode != 0:
        rel = probe.parent.relative_to(cfg.project)
        raise DeployError(f"{rel} no está ignorada por git. dataFAST/.deploy/.gitignore debe contener solo «*» "
                          f"(bórralo y el despliegue lo vuelve a crear); si hay copias versionadas, sácalas del "
                          f"índice con 'git rm -r --cached dataFAST/.deploy'.")


# ---------------------------------------------------------------- MongoDB

def mongosh(cfg, script, extra_eval=""):
    db_eval = f"db = db.getSiblingDB({json.dumps(cfg.mongo_db)}); " if cfg.mongo_db else ""
    cmd = ["mongosh", cfg.mongo_uri, "--quiet", "--eval", db_eval + extra_eval + "void 0", "--file", str(script)]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True)
    except OSError:
        raise DeployError("mongosh no está instalado o no está en el PATH.")
    out = (r.stdout + r.stderr).replace(cfg.mongo_uri, "<DATAFAST_MONGO_URI>")
    if r.returncode != 0:
        raise DeployError(f"mongosh falló con {script.name}:\n{out[-2000:]}")
    return out


def deploy_mongo(cfg, result):
    docs = seed_documents(cfg)
    result["mongo"] = {"validators": "apply_validators.js", "datafastprocess": [d["processName"] for d in docs]}
    print(f"\n--- MongoDB {'(dry-run) ' if cfg.dry_run else ''}---")
    print("  colecciones: apply_validators.js (crea las que faltan, nunca drop())")
    for d in docs:
        print(f"  Datafastprocess upsert: {d['processName']}  webhookUrl={d['webhookUrl']}")
    if cfg.dry_run:
        return
    cfg.require("mongo_uri")
    print(mongosh(cfg, REPO / "collections" / "scripts" / "apply_validators.js").strip())
    with tempfile.NamedTemporaryFile("w", suffix=".json", dir=cfg.out_dir, delete=False) as tmp:
        json.dump(docs, tmp)
    try:
        out = mongosh(cfg, Path(__file__).with_name("seed_datafastprocess.js"), f"const SEED_FILE = {json.dumps(tmp.name)}; ")
    finally:
        os.unlink(tmp.name)
    print(out.strip())


# ---------------------------------------------------------------- workflows

def deploy_workflows(cfg, only, result, warnings):
    items = collect_workflows(cfg, only)
    api = None if cfg.dry_run else N8nApi(cfg.api_url, cfg.api_key)
    ids_by_name = {}
    if api:
        status, existing = api.list_all("/workflows")
        if status != 200:
            raise DeployError(f"la API de n8n respondió HTTP {status} al listar workflows: revisa N8N_API_URL y N8N_API_KEY.")
        for w in existing:
            if w.get("name") in ids_by_name:
                raise DeployError(f"hay dos workflows '{w['name']}' en ese n8n: deja uno antes de desplegar.")
            ids_by_name[w.get("name")] = w.get("id")
        legacy = sorted(n for n in ids_by_name if n and LEGACY_NAME.match(n))
        if legacy and not cfg.allow_legacy:
            raise DeployError("ese n8n tiene workflows con los nombres anteriores a dataFAST: " + ", ".join(legacy)
                              + ". Desplegar crearía duplicados en las mismas rutas de webhook. Migra primero "
                              "(docs/guides/migration-from-sidis.md) o, si ya están inactivos y lo has comprobado, "
                              "repite con --allow-legacy.")
        if legacy:
            warnings.append("siguen en ese n8n workflows con nombre anterior (--allow-legacy): " + ", ".join(legacy))
        # Nombres anteriores al código del proyecto (T51): el despliegue es por nombre, así que no los reemplaza
        renamed = {old: v for old, v in pre_t51_names(items).items() if old in ids_by_name}
        old_exec = sorted(f"{old} (ahora {new})" for old, (new, is_test) in renamed.items() if not is_test)
        old_test = sorted(old for old, (_, is_test) in renamed.items() if is_test)
        if old_exec and not cfg.allow_legacy:
            raise DeployError("ese n8n tiene ejecutores con el nombre anterior al código del proyecto (T51): "
                              + ", ".join(old_exec) + ". El nuevo tiene la misma ruta de webhook y no podría activarse. "
                              "Bórralos en n8n antes de desplegar (deploy/README.md); si ya están inactivos y lo has "
                              "comprobado, repite con --allow-legacy.")
        if old_exec:
            warnings.append("siguen en ese n8n ejecutores con el nombre anterior a T51 (--allow-legacy): " + ", ".join(old_exec))
        if old_test:
            warnings.append("siguen en ese n8n workflows de prueba con el nombre anterior a T51: " + ", ".join(old_test)
                            + ". No tienen webhook y no estorban; bórralos en n8n cuando quieras.")

    needed = sorted({t for _, _, wf in items for t in patch.credential_types(wf)})
    credentials = resolve_credentials(cfg, api, needed, warnings)
    error_id = ids_by_name.get(patch.ERROR_HANDLER_NAME)

    wf_dir = cfg.out_dir / "workflows"
    wf_dir.mkdir(parents=True, exist_ok=True)
    print(f"\n--- n8n {'(dry-run) ' if cfg.dry_run else ''}{cfg.api_url} ---")

    def patched(wf):
        return patch.patch_for_environment(
            wf, base_url=cfg.base_url, credentials=credentials,
            error_workflow_id=error_id or "<ID del ErrorHandler>", ids_by_name=ids_by_name, local=cfg.local)

    def send(name, copy_, existing_id):
        method, path = ("PUT", f"/workflows/{existing_id}") if existing_id else ("POST", "/workflows")
        status, body = api.call(method, path, patch.for_api(copy_))
        if status not in (200, 201) or not body.get("id"):
            raise DeployError(f"{name}: {method} devolvió HTTP {status}: {body.get('message', body)}")
        # Un PUT deja el workflow inactivo: se reactiva siempre que tenga disparadores
        active, err = False, None
        if patch.needs_activation(copy_):
            st, ab = api.call("POST", f"/workflows/{body['id']}/activate")
            active = st == 200 and bool(ab.get("active", True))
            err = None if active else f"HTTP {st}: {ab.get('message', '')}"[:300]
        return body["id"], active, err

    pending = []  # workflows que llaman a otro que todavía no estaba en ese n8n
    for source, name, wf in items:
        if not cfg.dry_run and not error_id and name != patch.ERROR_HANDLER_NAME and "errorWorkflow" in wf.get("settings", {}):
            raise DeployError(f"{name}: el ErrorHandler no está en ese n8n. Despliega primero los generales (sin --only process).")
        copy_, changes, warns = patched(wf)
        missing = [w for w in warns if "no está en ese n8n" in w]
        warnings += [w for w in warns if w not in missing]
        (wf_dir / f"{name}.json").write_text(json.dumps(copy_, indent=2, ensure_ascii=False) + "\n")
        entry = {"name": name, "source": source, "changes": len(changes)}
        if cfg.dry_run:
            entry.update(action="dry-run", id=ids_by_name.get(name), activate=patch.needs_activation(copy_))
            print(f"  [dry-run] {name}  ({len(changes)} cambios, {'PUT' if name in ids_by_name else 'POST'}, activar={entry['activate']})")
            result["workflows"].append(entry)
            continue
        existing_id = ids_by_name.get(name)
        wid, active, err = send(name, copy_, existing_id)
        ids_by_name[name] = wid
        if name == patch.ERROR_HANDLER_NAME:
            error_id = wid
        entry.update(action="actualizado" if existing_id else "creado", id=wid, active=active)
        if err:
            entry["activationError"] = err
            warnings.append(f"{name}: no se pudo activar ({err})")
        if missing:
            pending.append((name, wf, entry))
        print(f"  [OK] {name} → {entry['action']}  id={wid}  activo={active}")
        result["workflows"].append(entry)

    # Segunda pasada: los que llamaban a un workflow creado después en esta misma ejecución
    for name, wf, entry in pending:
        copy_, _, warns = patched(wf)
        warnings += warns
        (wf_dir / f"{name}.json").write_text(json.dumps(copy_, indent=2, ensure_ascii=False) + "\n")
        _, entry["active"], _ = send(name, copy_, ids_by_name[name])
        print(f"  [OK] {name} → referencias resueltas")
    if cfg.dry_run:
        warnings += [w for _, _, wf in items for w in patched(wf)[2] if "no está en ese n8n" in w and not
                     any(n == w.split("'")[1] for _, n, _ in items)]


def update_workflow_index(cfg, result):
    """workflow-ids.json: ID de cada workflow desplegado en ese n8n, acumulado entre despliegues (un despliegue
    parcial, --only o --process, no borra los IDs de lo que no tocó). deploy-result.json es solo el último."""
    path = cfg.out_dir / "workflow-ids.json"
    index = {}
    if path.exists():
        try:
            index = json.loads(path.read_text()).get("workflows", {})
        except ValueError:
            index = {}
    for w in result["workflows"]:
        if w.get("id"):
            index[w["name"]] = {"id": w["id"], "source": w["source"], "deployedAt": result["finishedAt"],
                                "datafastCommit": result["datafastCommit"][:12], "active": w.get("active")}
    path.write_text(json.dumps({"tool": "dataFAST", "branch": cfg.branch, "n8nApiUrl": cfg.api_url,
                                "workflows": dict(sorted(index.items()))}, indent=2, ensure_ascii=False) + "\n")


# ---------------------------------------------------------------- principal

def main(argv=None):
    ap = argparse.ArgumentParser(description="Despliega dataFAST en el ambiente de la rama del proyecto.")
    ap.add_argument("--project", default=".", help="raíz del proyecto (por defecto, la carpeta actual)")
    ap.add_argument("--branch", help="rama/ambiente (por defecto, la rama actual del proyecto)")
    ap.add_argument("--env-file", help="archivo de variables (por defecto, <proyecto>/.env)")
    ap.add_argument("--dry-run", action="store_true", help="muestra lo que haría; no llama a n8n ni a MongoDB")
    ap.add_argument("--only", choices=["general", "process", "mongo", "test"])
    ap.add_argument("--process", action="append", metavar="NOMBRE",
                    help="solo este proceso: su nombre, <módulo>/<proceso> o src/<módulo>/<proceso> (repetible)")
    ap.add_argument("--module", action="append", metavar="NOMBRE", help="solo los procesos de este módulo (repetible)")
    ap.add_argument("--skip-mongo", action="store_true", help="no toca MongoDB (pasos 1 y 2)")
    ap.add_argument("--allow-legacy", action="store_true",
                    help="despliega aunque ese n8n tenga workflows Sidis_* anteriores al renombrado, o ejecutores con "
                         "el nombre anterior al código del proyecto (T51), ya inactivos")
    ap.add_argument("--skip-check", action="store_true", help="no comprueba que lo generado esté al día")
    ap.add_argument("--result", help="copia del registro del despliegue en esta ruta")
    args = ap.parse_args(argv)

    started = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    try:
        cfg = Config(Path(args.project).resolve(), args.branch, args.dry_run, args.env_file)
        cfg.require("base_url") if args.dry_run else cfg.require("api_url", "base_url", "api_key")
        cfg.allow_legacy = args.allow_legacy
        cfg.selection = select_processes(cfg, args.process, args.module)
        if cfg.selection is not None and args.only == "general":
            raise DeployError("--only general no se combina con --process ni --module.")
        ensure_deploy_dir(cfg)
        ensure_ignored(cfg)
        commit = git(REPO, "rev-parse", "HEAD")
        dirty = bool(git(REPO, "status", "--porcelain"))
        print("==================================================")
        compat = "  (nodos para n8n 1.89)" if cfg.local else ""
        print(f"  dataFAST — despliegue  rama={cfg.branch}{compat}")
        print(f"  n8n: {cfg.api_url or '-'}   URL interna: {cfg.base_url}")
        print(f"  dataFAST {commit[:12] or '?'}{' (con cambios sin commit)' if dirty else ''}")
        if cfg.dry_run:
            print("  MODO DRY-RUN: no se llama a n8n ni a MongoDB")
        if cfg.selection is not None:
            print("  SOLO: " + ", ".join(f"{d.parent.name}/{d.name}" for d in cfg.selection))
        print("==================================================")

        if not args.skip_check:
            # Con una selección se comprueban solo esos procesos: otro a medio editar no la bloquea
            targets = [None] if cfg.selection is None else [str(d.relative_to(cfg.project)) for d in cfg.selection]
            # El código del proyecto que resuelve el despliegue (también con --env-file): build_project.js lo exige
            check_env = dict(os.environ)
            if cfg.get("PROJECT_CODE"):
                check_env["PROJECT_CODE"] = cfg.get("PROJECT_CODE")
            for target in targets:
                cmd = ["node", str(REPO / "deploy" / "build" / "build_project.js"), "--project", str(cfg.project), "--check"]
                r = subprocess.run(cmd + (["--process", target] if target else []), capture_output=True, text=True,
                                   env=check_env)
                print((r.stdout + r.stderr).strip())
                if r.returncode != 0:
                    raise DeployError("lo generado no está al día con sus blueprints (ver arriba).")

        result = {"tool": "dataFAST", "datafastCommit": commit, "datafastDirty": dirty, "branch": cfg.branch,
                  "n8nApiUrl": cfg.api_url, "baseUrl": cfg.base_url, "dryRun": cfg.dry_run,
                  "startedAt": started, "workflows": [], "warnings": [],
                  "selection": None if cfg.selection is None else
                  [f"{d.parent.name}/{d.name}" for d in cfg.selection]}
        warnings = result["warnings"]
        if args.only in (None, "mongo") and not args.skip_mongo:
            deploy_mongo(cfg, result)
        if args.only != "mongo":
            deploy_workflows(cfg, args.only, result, warnings)
        warnings += sorted(set(cfg.alias_warnings))
        result["finishedAt"] = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    except DeployError as e:
        print(f"\nERROR: {e}", file=sys.stderr)
        return 1

    text = json.dumps(result, indent=2, ensure_ascii=False) + "\n"
    (cfg.out_dir / "deploy-result.json").write_text(text)
    if not cfg.dry_run and result["workflows"]:
        update_workflow_index(cfg, result)
    if args.result:
        Path(args.result).write_text(text)
    for w in warnings:
        print(f"  AVISO: {w}")
    print(f"\nRegistro: {(cfg.out_dir / 'deploy-result.json').relative_to(cfg.project)}"
          + ("" if cfg.dry_run else f"  ·  IDs acumulados: {(cfg.out_dir / 'workflow-ids.json').relative_to(cfg.project)}"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
