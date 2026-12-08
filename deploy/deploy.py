#!/usr/bin/env python3
"""
deploy.py — despliega dataFAST en el ambiente de la rama actual de un proyecto (planes INTEGRACION-DFA y N8N-MULTIPROYECTO).

Lo llama `dfa deploy` desde la raíz del proyecto, con el submódulo en .modules/dataFAST:

    python3 .modules/dataFAST/deploy/deploy.py --project . [--branch RAMA] [--dry-run]
        [--general] [--only process|mongo|test] [--process NOMBRE ...] [--module NOMBRE ...]
        [--skip-mongo] [--skip-check] [--allow-legacy] [--result ARCHIVO] [--secrets-fd N]
    python3 .modules/dataFAST/deploy/deploy.py --project . --migrate-control --from BASE [--yes]
    python3 .modules/dataFAST/deploy/deploy.py --project . --redact-error-values [--yes]
    python3 .modules/dataFAST/deploy/deploy.py --project . --find-rejected --process P --operation OP --date AAAA-MM-DD [--fields A,B]
    python3 .modules/dataFAST/deploy/deploy.py --project . --check-n8n

Un proyecto usa un n8n por ambiente y tres clases de base (N8N-MULTIPROYECTO):
  - la base de control, `dataFAST`: Datafastprocess, los logs y las métricas, con el projectCode de cada documento;
  - una base operativa por módulo, la `database` de su module.yaml (o process.yaml), que build_project.js copia a
    Datafastprocess.json;
  - en la rama local el clúster dummy es compartido: cada base lleva delante LOCAL__DATABASE_PREFIX
    (<proyecto>_dataFAST, <proyecto>_<base>). En las demás ramas no hay prefijo: cambia el clúster (MONGODB_URI).

Cada nodo mongoDb lleva la credencial de su base: la de control en los nodos de Datafast*, la del módulo en los de
sus operaciones (deploy/patch.py). Las credenciales las crea una persona en cada n8n, con el nombre
`<PROJECT_CODE> · MongoDB · <base real>`, y su ID va en N8N_MONGO_CRED_ID_<BASE> (con el prefijo de la rama). Si el
n8n sabe listar credenciales (después de 1.89), basta el nombre. Si falta alguna, el despliegue se detiene antes de
tocar nada y dice cuál crear.

Dos despliegues:
  --general  los workflows generales (workflows/core/), una copia de collection_management por base operativa, el panel
             de control (dataFAST/control.json) y los workflows del proyecto entero (dataFAST/workflows/*.json, p. ej.
             copias de templates/marketing/, con su base en dataFAST/workflows.yaml si tienen nodos operativos); en
             MongoDB, validadores e índices de las colecciones de control. Solo cuando se pide: al configurar el
             proyecto o al subir de versión de dataFAST.
  (sin él)   los ejecutores de los procesos (todos, o los de --process/--module) y sus blueprints en Datafastprocess.
             Nunca toca los generales; se detiene si ese n8n o esa base de control todavía no los tiene.
Con --only mongo, solo la parte de MongoDB; con --only process, solo los ejecutores; con --only test, solo los
workflows de prueba de las operaciones (dataFAST/test/<operación>.json), sin activar.

Antes de escribir nada, el despliegue comprueba la base de control: si tiene documentos de otro proyecto, o sin
projectCode (datos anteriores sin migrar), se detiene. --migrate-control --from <base> copia a la base de control los
Datafast* de la base vieja del proyecto (por defecto solo cuenta; escribe con --yes; nunca borra). Con --yes crea antes
las colecciones de control que falten, como el general: no importa cuál de los dos vaya primero.

Los workflows de un proceso se llaman <PROJECT_CODE>_<módulo>_<proceso> (y ..._test_<operación> los de prueba,
decisión T51 de la plantilla). Si ese n8n tiene todavía el ejecutor con el nombre anterior, el despliegue aborta.

Orden: 0. lo generado está al día (build_project.js --check); 1. comprobaciones (n8n, credenciales, base de control);
2. MongoDB; 3. workflows (el ErrorHandler primero) y su activación; 4. registro en dataFAST/.deploy/<rama>/
(deploy-result.json, el último despliegue, y workflow-ids.json, los IDs acumulados).

Variables: docs/guides/environment-configuration.md (plantilla copiable: .env.example del módulo). Precedencia:
variable de entorno > <RAMA>__VAR del .env > VAR del .env. Los secretos (N8N_API_KEY, MONGODB_URI) pueden venir de un
descriptor heredado (--secrets-fd N: un objeto JSON, SECRETOS-FD; gana a los demás), del entorno o del .env del proyecto
SOLO si ese .env está ignorado por git; si está versionado y los contiene, se aborta. En un proyecto de la plantilla,
nunca del .env (T30).

Las copias parcheadas se escriben en dataFAST/.deploy/<rama>/, que se ignora sola (un .gitignore con «*»).
Ningún valor secreto se imprime ni se escribe en disco. Tampoco va en los argumentos ni en el entorno de un proceso
hijo (SECRETOS-FD, D31): mongosh recibe la URI por una tubería y los hijos (mongosh, node, git) arrancan sin secretos.
"""

import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import patch  # noqa: E402

REPO = Path(__file__).resolve().parents[1]  # raíz de dataFAST (el submódulo)
SECRET_VARS = ("N8N_API_KEY", "MONGODB_URI", "DATAFAST_MONGO_URI")
# Nombres viejos que se aceptan con un aviso: {nombre actual: nombre anterior}
ALIASES = {"MONGODB_URI": "DATAFAST_MONGO_URI"}
# Variables que dejaron de usarse con N8N-MULTIPROYECTO: si están, se avisa y se ignoran
RETIRED = {
    "MONGODB_DATABASE": "la base de control es [prefijo]dataFAST y las operativas salen de la línea database de cada module.yaml",
    "DATAFAST_MONGO_DB": "la base de control es [prefijo]dataFAST y las operativas salen de la línea database de cada module.yaml",
    "N8N_MONGO_CRED_NAME": "el nombre de cada credencial lo fija dataFAST: <PROJECT_CODE> · MongoDB · <base>",
    "N8N_MONGODB_CRED_NAME": "el nombre de cada credencial lo fija dataFAST: <PROJECT_CODE> · MongoDB · <base>",
    "N8N_MONGO_CRED_ID": "hay una credencial por base: N8N_MONGO_CRED_ID_<BASE>",
    "N8N_MONGODB_CRED_ID": "hay una credencial por base: N8N_MONGO_CRED_ID_<BASE>",
}
# Bases (N8N-MULTIPROYECTO): la de control y las reglas de nombre de las operativas, del prefijo y del código
CONTROL_DATABASE = "dataFAST"
DATABASE_RULE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$")
PREFIX_RULE = re.compile(r"^[A-Za-z0-9_-]{1,30}$")
PROJECT_CODE_RULE = re.compile(r"^[A-Z][A-Z0-9]{1,9}$")
# Nombre de una credencial de base de dataFAST, de este u otro proyecto (comprobación cruzada de IDs)
DATAFAST_CRED_NAME = re.compile(r"^[A-Z][A-Z0-9]{1,9} · MongoDB · ")
# Base operativa de los workflows del proyecto entero con nodos operativos: <archivo sin .json>: <base>, y control: <base>
WORKFLOWS_YAML = Path("dataFAST") / "workflows.yaml"
# Proyecto generado por la plantilla: sus secretos llegan solo del llavero, vía dfa, como variables de entorno (T30)
TEMPLATE_MARKER = ".copier-answers.yml"
# n8n 1.89.x no trae respondToWebhook 1.2: con N8N_VERSION <= 1.89 (o en la rama local) se bajan esos nodos.
# Los de dataFAST ya vienen en 1.1 (RESPOND-1.1): la bajada cubre lo del proyecto editado en un n8n nuevo.
COMPAT_MAX_VERSION = (1, 89)
CRED_TYPES = {"n8nApi": "API", "gmailOAuth2": "GMAIL"}  # mongoDb: una credencial por base (resolve_mongo_credentials)

# Generales = workflows/core/ (se despliegan tal cual, solo parcheados): (archivo, nombre en n8n).
# El ErrorHandler va primero. collection_management va una vez por base operativa (patch.collection_management_for).
# Las plantillas (workflows/templates/) no se despliegan: se instancian por proceso.
GENERALS = [
    ("workflows/core/dataFAST_ErrorHandler.json", None),
    ("workflows/core/dataFAST.json", None),
    ("workflows/core/dataFAST_ModuleOrchestrator.json", None),
    ("workflows/core/dataFAST_splitter.json", None),
    ("workflows/core/dataFAST_sequential_dates_controller.json", None),
    ("workflows/core/dataFAST_collection_management.json", None),
    ("workflows/core/dataFAST_check.json", None),  # AVISOS-DESPLIEGUE P2: lo llama el general al terminar
]

# Ruta del lanzador de cada processType, para la webhookUrl del blueprint. Batch y Little usan por ahora
# las rutas fijas de sus plantillas; tendrán ruta propia por proceso con I4 (fase 2).
GENERAL_NAMES = [Path(rel).stem for rel, _ in GENERALS if Path(rel).stem != "dataFAST_collection_management"]
LAUNCHER_PATHS = {
    "DailyExecution": "datafast-entry",
    "SequentialDates": "datafast-entry",
    "Batch": "batch-controller",
    "Little": "datafast-little",
    "CollectionManagement": "datafast-collection-management",  # + -<base>: la copia de su base operativa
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


def is_secret_name(name):
    """N8N_API_KEY, MONGODB_URI, DATAFAST_MONGO_URI y sus formas con rama (LOCAL__MONGODB_URI…)."""
    return name in SECRET_VARS or any(name.endswith("__" + s) for s in SECRET_VARS)


def child_env(base=None):
    """El entorno de un proceso hijo, sin secretos (SECRETOS-FD): ninguno los necesita, y otro proceso del mismo usuario
    puede leer el entorno de arranque de un hijo. mongosh recibe la URI por una tubería (mongosh())."""
    return {k: v for k, v in (os.environ if base is None else base).items() if not is_secret_name(k)}


def run_child(cmd, **kw):
    """subprocess.run con el entorno sin secretos."""
    kw["env"] = child_env(kw.get("env"))
    return subprocess.run(cmd, **kw)


# Lo que acepta --secrets-fd (SECRETOS-FD): los nombres actuales, no el antiguo DATAFAST_MONGO_URI
FD_SECRETS = ("N8N_API_KEY", "MONGODB_URI")


def read_secrets_fd(fd):
    """Los secretos de un descriptor heredado (SECRETOS-FD, D31): un objeto JSON con N8N_API_KEY y/o MONGODB_URI. Se lee
    una vez y se cierra. Ni el entorno ni los argumentos de deploy.py los llevan, así que otro proceso del mismo usuario
    no los ve con ps ni en el entorno de arranque. Los errores nombran la clave, nunca el valor."""
    where = f"--secrets-fd {fd}"
    if fd in (1, 2):
        raise DeployError(f"{where}: 1 y 2 son la salida del proceso; pasa los secretos por otro descriptor (0, la "
                          f"entrada estándar, o uno heredado como el 3).")
    chunks = []
    try:
        while True:
            chunk = os.read(fd, 65536)
            if not chunk:
                break
            chunks.append(chunk)
    except OSError:
        raise DeployError(f"{where}: ese descriptor no está abierto en deploy.py. Quien lo lanza tiene que heredárselo "
                          f"(pass_fds en Python, o 3<… en el shell).")
    finally:
        try:
            os.close(fd)
        except OSError:
            pass
    try:
        data = json.loads(b"".join(chunks).decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        data = None
    if not isinstance(data, dict):
        raise DeployError(f'{where}: no es un objeto JSON (se espera {{"N8N_API_KEY": …, "MONGODB_URI": …}}); su '
                          f"contenido no se muestra.")
    unknown = [k for k in data if k not in FD_SECRETS]
    if unknown:
        # Solo se nombra lo que parece un nombre de variable: una clave mal formada podría ser un valor pegado
        named = sorted(k for k in unknown if re.match(r"^[A-Z][A-Z0-9_]{0,63}$", k))
        others = len(unknown) - len(named)
        parts = named + ([f"{others} que no {'es un nombre' if others == 1 else 'son nombres'} de variable"] if others else [])
        raise DeployError(f"{where}: no se aceptan estas claves: {', '.join(parts)}. Solo {' y '.join(FD_SECRETS)}.")
    bad = sorted(k for k, v in data.items() if not isinstance(v, str) or not v)
    if bad:
        raise DeployError(f"{where}: {', '.join(bad)} tiene que ser un texto no vacío.")
    return data


def env_file_is_ignored(path):
    """True si el .env no se versiona: está ignorado por git, o el proyecto no es un repositorio git."""
    if git(path.parent, "rev-parse", "--is-inside-work-tree") != "true":
        return True
    return run_child(["git", "-C", str(path.parent), "check-ignore", "-q", str(path)]).returncode == 0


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
        # El prefijo de las bases es solo de local (N8N-MULTIPROYECTO): las demás ramas no lo llevan
        missing = sorted(set().union(*prefixed.values()) - set(mine) - set(SECRET_VARS) - {"DATABASE_PREFIX"})
        if missing:
            raise DeployError(f"faltan en el .env para la rama '{branch}': " + ", ".join(prefix + k for k in missing))
        env.update(mine)
    return env


def read_copier_project_code(project):
    """project_code de .copier-answers.yml (la respuesta de la plantilla al generar el proyecto), o "" si no hay."""
    f = project / TEMPLATE_MARKER
    return read_flat_yaml(f).get("project_code", "").strip() if f.exists() else ""


def version_at_most(text, limit):
    """True si la versión declarada (p. ej. 1.89.0) es <= limit (major, minor). Vacía o ilegible: False."""
    m = re.match(r"^\s*(\d+)\.(\d+)", text or "")
    return bool(m) and (int(m.group(1)), int(m.group(2))) <= limit


def git(cwd, *args):
    try:
        return run_child(["git", "-C", str(cwd), *args], capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


class Config:
    def __init__(self, project, branch, dry_run, env_file=None, fd_secrets=None):
        self.project = project
        fd_secrets = fd_secrets or {}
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
        file_secrets = ([k for k in ignored if not os.environ.get(k) and k not in fd_secrets]
                        if not self.from_template else [])
        # Un secreto que llega por --secrets-fd gana al entorno y al archivo; si también está ahí, se avisa por su nombre
        for k in sorted(fd_secrets):
            also = [w for w, src in (("como variable de entorno", os.environ), (f"en {self.env_file.name}", file_env))
                    if src.get(k) or (ALIASES.get(k) and src.get(ALIASES[k]))]
            if also:
                self.alias_warnings.append(f"{k} llega por --secrets-fd y también {' y '.join(also)}: se usa el del descriptor.")

        def get(k, default=""):
            if fd_secrets.get(k):
                return fd_secrets[k]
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
        self.mongo_uri = self.get("MONGODB_URI")
        used_secrets = {"N8N_API_KEY"} | ({"MONGODB_URI", "DATAFAST_MONGO_URI"} if self.mongo_uri else set())
        both = os.environ.get("DATAFAST_MONGO_URI") or file_env.get("DATAFAST_MONGO_URI")
        if both and (fd_secrets.get("MONGODB_URI") or os.environ.get("MONGODB_URI") or file_env.get("MONGODB_URI")):
            self.alias_warnings.append("DATAFAST_MONGO_URI ya no se usa y se ignora: la base de control está en el clúster de MONGODB_URI")
        for old, why in RETIRED.items():
            if os.environ.get(old) or file_env.get(old):
                self.alias_warnings.append(f"{old} ya no se usa y se ignora: {why} (N8N-MULTIPROYECTO)")
        # Código del proyecto y bases (N8N-MULTIPROYECTO). El prefijo es solo de local: el clúster dummy es compartido
        self.project_code = self.get("PROJECT_CODE")
        # Sin PROJECT_CODE en el entorno ni en el archivo de variables (un clon recién hecho), el de .copier-answers.yml;
        # si el archivo y .copier-answers.yml no coinciden, error (AJUSTES-PILOTO, P6: la regla de build_project.js)
        copier = read_copier_project_code(project)
        in_file = file_env.get("PROJECT_CODE")
        if copier and in_file and not os.environ.get("PROJECT_CODE") and in_file != copier:
            raise DeployError(f"{self.env_file.name} dice PROJECT_CODE={in_file} y {TEMPLATE_MARKER} dice project_code: "
                              f"{copier}: uno de los dos está mal. Es el código con el que la plantilla generó el proyecto; "
                              f"corrige {self.env_file.name}.")
        if not self.project_code and copier:
            self.project_code = copier
        prefix = self.get("DATABASE_PREFIX")
        self.db_prefix = prefix if self.branch == "local" else ""
        if prefix and self.branch != "local":
            self.alias_warnings.append(f"DATABASE_PREFIX se ignora en la rama '{self.branch}': el prefijo de las bases es solo de local")
        self.control_db = self.db_prefix + CONTROL_DATABASE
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
                  "mongo_uri": "MONGODB_URI"}
        if missing:
            secret = any(n in ("api_key", "mongo_uri") for n in missing)
            hint = (" — proyecto de la plantilla: los secretos llegan de dfa, por --secrets-fd o como variables de entorno"
                    if secret and self.from_template else "")
            raise DeployError("faltan: " + ", ".join(labels[n] for n in missing) + hint
                              + " (ver docs/guides/environment-configuration.md)")
        if "base_url" in names and not re.match(r"^https?://[^\s]+[^/\s]$", self.base_url):
            raise DeployError(f"N8N_BASE_URL debe ser una URL http(s) sin barra final: {self.base_url}")

    def check_databases(self):
        """PROJECT_CODE y, en local, el prefijo de las bases (N8N-MULTIPROYECTO)."""
        if not self.project_code:
            raise DeployError("falta PROJECT_CODE, el código del proyecto: va en el nombre de sus workflows y en cada documento "
                              "de la base de control. La plantilla lo pone en el .env sin prefijo de rama (PROJECT_CODE=SB7) y "
                              "en .copier-answers.yml (project_code).")
        if not PROJECT_CODE_RULE.match(self.project_code):
            raise DeployError(f"PROJECT_CODE \"{self.project_code}\" no vale: mayúsculas y números, de 2 a 10, empezando por letra.")
        if self.branch == "local":
            if not self.db_prefix:
                raise DeployError("falta LOCAL__DATABASE_PREFIX: en local el clúster dummy es de todos los proyectos y cada base "
                                  "lleva delante el del proyecto (LOCAL__DATABASE_PREFIX=<proyecto>_ da <proyecto>_dataFAST).")
            if not PREFIX_RULE.match(self.db_prefix):
                raise DeployError(f"LOCAL__DATABASE_PREFIX \"{self.db_prefix}\" no vale: letras, números, _ y -, hasta 30.")

    def real_db(self, logical):
        """Nombre real de una base en esta rama: el lógico, con el prefijo en local."""
        name = self.db_prefix + logical
        if len(name.encode()) > 63:
            raise DeployError(f"la base {name} pasa de 63 bytes, el límite de MongoDB: acorta el prefijo o la database del módulo.")
        return name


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


def list_credentials(api, warnings):
    """(se pueden listar, credenciales de ese n8n). n8n 1.89 no las lista (HTTP 405): entonces van los IDs del .env."""
    if not api:
        return False, []
    status, creds = api.list_all("/credentials")
    if status != 200:
        warnings.append(f"la API de este n8n no lista credenciales (HTTP {status}): se usan los IDs del .env "
                        f"(N8N_MONGO_CRED_ID_<BASE> y N8N_<TIPO>_CRED_ID)")
        return False, []
    return True, creds


def resolve_credentials(cfg, api, needed, warnings, listed, creds):
    """Referencias {tipo: {id, name}} de las credenciales que no son de MongoDB (n8nApi, gmailOAuth2): por nombre en
    ese n8n (D11); si la API no lista credenciales, el ID del .env."""
    names = {t: cfg.get(f"N8N_{CRED_TYPES[t]}_CRED_NAME") for t in needed if t in CRED_TYPES}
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


def mongo_cred_var(base):
    """Variable con el ID de la credencial de una base: N8N_MONGO_CRED_ID_<BASE> (nombre lógico en mayúsculas)."""
    return "N8N_MONGO_CRED_ID_" + re.sub(r"[^A-Z0-9]", "_", base.upper())


def mongo_cred_name(cfg, base):
    """Nombre de la credencial de una base en ese n8n: <PROJECT_CODE> · MongoDB · <base real> (decisión 2)."""
    return f"{cfg.project_code} · MongoDB · {cfg.real_db(base)}"


def credentials_in_workflows(existing):
    """{id: {nombre: {workflows}}} de las credenciales mongoDb que usan los workflows que ya están en ese n8n. Cada nodo
    guarda el nombre que tenía la credencial cuando se guardó el workflow: renombrarla en n8n no lo cambia."""
    seen = {}
    for w in existing:
        for node in w.get("nodes") or []:
            c = (node.get("credentials") or {}).get("mongoDb")
            if isinstance(c, dict) and c.get("id"):
                seen.setdefault(str(c["id"]), {}).setdefault(c.get("name") or "", set()).add(w.get("name") or "?")
    return seen


def workflow_owners(cfg):
    """{nombre de workflow: despliegue que lo escribe}: "general" (generales, copias de collection_management, panel y
    workflows del proyecto entero) o "src/<módulo>/<proceso>" (su ejecutor y sus pruebas). Para decir qué despliegue
    quita un nombre viejo de credencial (AJUSTES-PILOTO, P5). Lo que no está aquí no es de dataFAST."""
    owners = {n: "general" for n in GENERAL_NAMES}
    for f in [cfg.project / "dataFAST" / "control.json", *sorted((cfg.project / "dataFAST" / "workflows").glob("*.json"))]:
        if f.exists():
            try:
                owners[json.loads(f.read_text()).get("name") or f.stem] = "general"
            except ValueError:
                pass
    for d in process_dirs(cfg):
        for f in sorted((d / "dataFAST" / "workflows").glob("*.json")) + sorted((d / "dataFAST" / "test").glob("*.json")):
            try:
                owners[json.loads(f.read_text()).get("name") or f.stem] = str(d.relative_to(cfg.project))
            except ValueError:
                pass
    return owners


def stale_name_hint(cfg, workflows, deploying):
    """Qué despliegue quita el nombre viejo de cada workflow que lo guarda (AJUSTES-PILOTO, P5)."""
    owners = workflow_owners(cfg)
    now = sorted(w for w in workflows if w in deploying)
    rest = sorted(w for w in workflows if w not in deploying)
    general = [w for w in rest if owners.get(w) == "general" or w.startswith(patch.COLLECTION_MANAGEMENT_NAME)]
    procs = {}
    for w in rest:
        o = owners.get(w)
        if o and o != "general" and w not in general:
            procs.setdefault(o, []).append(w)
    other = [w for w in rest if w not in general and not any(w in v for v in procs.values())]
    parts = []
    if now:
        parts.append("este despliegue ya lo cambia en " + ", ".join(now))
    if general:
        parts.append("el despliegue general (--general) lo cambia en " + ", ".join(general))
    for proc, ws in sorted(procs.items()):
        parts.append(f"el despliegue de su proceso (--process {proc}) lo cambia en " + ", ".join(sorted(ws))
                     + "; el general no toca los ejecutores")
    if other:
        parts.append("no son de dataFAST y lo guardan hasta que se abran y guarden en n8n: " + ", ".join(other))
    return "; ".join(parts)


def resolve_mongo_credentials(cfg, api, bases, existing, warnings, listed, creds, deploying=()):
    """{base lógica: {id, name}}: una credencial por base (N8N-MULTIPROYECTO, decisión 1). El nombre lo fija dataFAST;
    el ID sale de la lista de credenciales si ese n8n la da, y si no de N8N_MONGO_CRED_ID_<BASE>. Comprobación cruzada:
    si los workflows de ese n8n usan ese ID con el nombre de otra base de dataFAST, se detiene. Si falta alguna, dice
    cuál crear. Nunca crea credenciales."""
    prefix = branch_prefix(cfg.branch)
    var_of = {}
    for b in sorted(bases):
        v = mongo_cred_var(b)
        clash = [o for o, x in var_of.items() if x == v]
        if clash:
            raise DeployError(f"las bases {clash[0]} y {b} comparten la variable {v}: cambia la database de uno de los módulos.")
        var_of[b] = v
    by_id = {str(c.get("id")): c for c in creds} if listed else {}
    refs, missing = {}, []
    for b in sorted(bases):
        name, var = mongo_cred_name(cfg, b), var_of[b]
        if listed:
            match = [c for c in creds if c.get("name") == name and c.get("type") == "mongoDb"]
            if len(match) > 1:
                raise DeployError(f"hay {len(match)} credenciales «{name}» en ese n8n: deja una.")
            if match:
                refs[b] = {"id": str(match[0]["id"]), "name": name}
                continue
        cid = cfg.get(var)
        if cid:
            if listed and cid not in by_id:
                raise DeployError(f"{var}={cid}: ese n8n no tiene ninguna credencial con ese ID.")
            if listed and by_id[cid].get("name") != name:
                raise DeployError(f"{var}={cid} es, en ese n8n, la credencial «{by_id[cid].get('name')}»: renómbrala a «{name}» "
                                  f"si es la de la base {cfg.real_db(b)}, o corrige el ID.")
            refs[b] = {"id": cid, "name": name}
        elif api is None:  # dry-run: se muestra el nombre; el ID se resuelve al desplegar
            refs[b] = {"id": "<por resolver>", "name": name}
        else:
            missing.append(f"falta la credencial de la base {cfg.real_db(b)}: créala en n8n con el nombre «{name}» y pon su ID "
                           f"en {prefix}{var}")
    if missing:
        raise DeployError("credenciales de MongoDB sin resolver (una por base, N8N-MULTIPROYECTO):\n  - " + "\n  - ".join(missing))
    owner = {}
    for b, r in refs.items():
        if r["id"] in owner and not r["id"].startswith("<"):
            raise DeployError(f"{var_of[owner[r['id']]]} y {var_of[b]} tienen el mismo ID ({r['id']}): cada base necesita su credencial.")
        owner[r["id"]] = b
    seen = credentials_in_workflows(existing)
    for b, r in sorted(refs.items()):
        names = seen.get(r["id"], {})
        for other in sorted(set(names) - {r["name"]}):
            if DATAFAST_CRED_NAME.match(other):
                raise DeployError(f"{var_of[b]}={r['id']} es, en los workflows de ese n8n, la credencial «{other}», no «{r['name']}»: "
                                  f"ese ID es el de otra base. Revisa {prefix}{var_of[b]}.")
            # Renombrar la credencial en n8n no cambia el nombre que guarda cada nodo: el aviso sigue hasta que se
            # vuelvan a desplegar los workflows que lo guardan (AJUSTES-PILOTO, P5)
            warnings.append(f"el ID {r['id']} ({var_of[b]}) aparece en workflows de ese n8n con el nombre «{other}». Si es la "
                            f"credencial de {cfg.real_db(b)} con un nombre anterior, renómbrala en n8n a «{r['name']}» (si no lo has "
                            f"hecho) y repite el despliegue general. Cada nodo guarda el nombre que tenía la credencial al "
                            f"guardarse, así que el aviso se va cuando ningún workflow de ese n8n guarde el nombre viejo: "
                            + stale_name_hint(cfg, names[other], deploying))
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


def has_processes(cfg):
    """True si el proyecto tiene algún proceso de dataFAST (src/<módulo>/<proceso>/dataFAST/blueprint.csv). Un proyecto
    recién generado no tiene ninguno, y su despliegue general no depende de ellos (AJUSTES-PILOTO, P1)."""
    return any((d / "dataFAST" / "blueprint.csv").exists() for d in process_dirs(cfg))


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


def read_flat_yaml(path):
    """Claves de primer nivel con valor escalar de un YAML sencillo (module.yaml, dataFAST/workflows.yaml)."""
    out = {}
    for raw in path.read_text().splitlines():
        m = re.match(r"^([A-Za-z_][\w.-]*)\s*:\s*(.*)$", raw)
        if not m:
            continue
        value, quote = m.group(2), None
        for i, ch in enumerate(value):
            if quote:
                quote = None if ch == quote else quote
            elif ch in "\"'":
                quote = ch
            elif ch == "#" and (i == 0 or value[i - 1].isspace()):
                value = value[:i]
                break
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        out[m.group(1)] = value
    return out


def process_database(cfg, proc_dir):
    """Base operativa (nombre lógico) de un proceso: la database de su Datafastprocess.json, que build_project.js toma
    de su module.yaml o process.yaml (N8N-MULTIPROYECTO)."""
    cache = cfg.__dict__.setdefault("_databases", {})
    if proc_dir in cache:
        return cache[proc_dir]
    f = proc_dir / "dataFAST" / "Datafastprocess.json"
    rel = f.relative_to(cfg.project)
    docs = load_json(f) if f.exists() else []
    dbs = {d.get("database") or "" for d in docs}
    if not docs or "" in dbs:
        raise DeployError(f"{rel} no tiene database (N8N-MULTIPROYECTO): declara la base del módulo en su module.yaml "
                          f"(database: <base>) y regenera con build_project.js.")
    if len(dbs) > 1:
        raise DeployError(f"{rel}: más de una database ({', '.join(sorted(dbs))}).")
    base = dbs.pop()
    if not DATABASE_RULE.match(base) or base.lower() == CONTROL_DATABASE.lower():
        raise DeployError(f"{rel}: database \"{base}\" no vale (letras, números, _ y -; no puede ser {CONTROL_DATABASE}).")
    cache[proc_dir] = base
    return base


def project_databases(cfg):
    """Bases operativas (lógicas) que declaran los procesos del proyecto."""
    return sorted({process_database(cfg, d) for d in process_dirs(cfg)})


def load_workflow(path, default_name):
    wf = load_json(path)
    wf["name"] = wf.get("name") or default_name
    return wf


def project_workflows(cfg):
    """Panel de control y workflows del proyecto entero: [(origen, workflow, base operativa o None)]. Los que tienen nodos
    operativos declaran su base en dataFAST/workflows.yaml (<archivo sin .json>: <base>; el panel, control: <base>);
    mientras no la declaren, el despliegue se detiene (decisión 4)."""
    path = cfg.project / WORKFLOWS_YAML
    declared = read_flat_yaml(path) if path.exists() else {}
    entries = []
    control = cfg.project / "dataFAST" / "control.json"
    if control.exists():
        entries.append(("dataFAST/control.json", "control", load_workflow(control, f"{cfg.project.name}_control")))
    for f in sorted((cfg.project / "dataFAST" / "workflows").glob("*.json")):
        entries.append((str(f.relative_to(cfg.project)), f.stem, load_workflow(f, f.stem)))
    found, errors = [], []
    for source, key, wf in entries:
        operational = patch.mongo_classes(wf)["operational"]
        base = None
        if operational:
            base = declared.get(key)
            shown = ", ".join(operational[:3]) + ("…" if len(operational) > 3 else "")
            if not base:
                errors.append(f"{source} tiene nodos de una base operativa ({shown}): declara su base en {WORKFLOWS_YAML} "
                              f"(una línea «{key}: <base>»)")
            elif not DATABASE_RULE.match(base) or base.lower() == CONTROL_DATABASE.lower():
                errors.append(f"{WORKFLOWS_YAML}: «{key}: {base}» no es un nombre de base válido")
        found.append((source, wf, base))
    if errors:
        raise DeployError("workflows del proyecto sin base operativa (N8N-MULTIPROYECTO):\n  - " + "\n  - ".join(errors))
    return found


def collect_workflows(cfg, mode, only):
    """[(origen relativo, nombre, workflow, base operativa lógica o None)] en orden de despliegue.
    mode "general": generales, un collection_management por base, panel de control y workflows del proyecto entero.
    mode "process": los ejecutores (o con only "test", los workflows de prueba) de la selección o de todos los procesos."""
    items = []
    if mode == "general":
        bases = project_databases(cfg)
        if not bases:
            cfg.alias_warnings.append("ningún proceso declara base operativa: no se despliega ningún collection_management")
        for rel, name in GENERALS:
            wf = load_json(REPO / rel)
            wf["name"] = name or wf.get("name")
            if wf["name"] == patch.COLLECTION_MANAGEMENT_NAME:
                for b in bases:
                    copy_ = patch.collection_management_for(wf, b)
                    items.append((f"dataFAST/{rel}", copy_["name"], copy_, b))
                continue
            items.append((f"dataFAST/{rel}", wf["name"], wf, None))
        for source, wf, base in project_workflows(cfg):
            items.append((source, wf["name"], wf, base))
    else:
        sub = "test" if only == "test" else "workflows"
        for d in (cfg.selection if cfg.selection is not None else process_dirs(cfg)):
            base = process_database(cfg, d)
            for f in sorted((d / "dataFAST" / sub).glob("*.json")):
                wf = load_workflow(f, f.stem)
                items.append((str(f.relative_to(cfg.project)), wf["name"], wf, base))
    names = [n for _, n, _, _ in items]
    dup = sorted({n for n in names if names.count(n) > 1})
    if dup:
        raise DeployError("nombres de workflow repetidos (el despliegue es por nombre exacto): " + ", ".join(dup))
    errors = []
    for source, name, wf, base in items:
        cls = patch.mongo_classes(wf)
        if cls["mixed"]:
            errors.append(f"{name}: {', '.join(cls['mixed'])} mezcla colecciones de control y de una base operativa; "
                          f"un nodo trabaja en una sola base")
        if cls["operational"] and not base:
            errors.append(f"{name} ({source}) tiene nodos de una base operativa ({', '.join(cls['operational'][:3])}) y "
                          f"no es de ninguna")
    if errors:
        raise DeployError("nodos MongoDB sin base clara:\n  - " + "\n  - ".join(errors))
    return items


def pre_t51_names(items):
    """{nombre anterior a T51: (nombre nuevo, es de prueba)}: <módulo>_<proceso> y <módulo>_<proceso>_test_<op>."""
    out = {}
    for source, name, *_ in items:
        m = PROCESS_SOURCE.match(source.replace(os.sep, "/"))
        if not m:
            continue
        is_test = m.group(3) == "test"
        old = f"{m.group(1)}_{m.group(2)}" + (f"_test_{m.group(4)}" if is_test else "")
        if old != name:
            out[old] = (name, is_test)
    return out


def seed_documents(cfg):
    """Blueprints de la selección (o de todos los procesos) con la webhookUrl del ambiente. Un CollectionManagement
    llama a la copia de collection_management de su base operativa."""
    docs = []
    for d in (cfg.selection if cfg.selection is not None else process_dirs(cfg)):
        f = d / "dataFAST" / "Datafastprocess.json"
        if not f.exists():
            continue
        base = process_database(cfg, d)
        for doc in load_json(f):
            if doc.get("projectCode") != cfg.project_code:
                raise DeployError(f"{f.relative_to(cfg.project)}: projectCode {doc.get('projectCode')!r} no es el PROJECT_CODE "
                                  f"de la rama ({cfg.project_code}): regenera con build_project.js.")
            route = LAUNCHER_PATHS.get(doc.get("processType"), LAUNCHER_PATHS["DailyExecution"])
            if doc.get("processType") == "CollectionManagement":
                route = f"{route}-{base}"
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
    if run_child(["git", "-C", str(cfg.project), "check-ignore", "-q", str(probe)]).returncode != 0:
        rel = probe.parent.relative_to(cfg.project)
        raise DeployError(f"{rel} no está ignorada por git. dataFAST/.deploy/.gitignore debe contener solo «*» "
                          f"(bórralo y el despliegue lo vuelve a crear); si hay copias versionadas, sácalas del "
                          f"índice con 'git rm -r --cached dataFAST/.deploy'.")


# ---------------------------------------------------------------- MongoDB

def mongosh(cfg, script, extra_eval="", database=None):
    """Ejecuta un script de mongosh en una base del clúster de la rama (por defecto, la de control).

    La URI no va en los argumentos ni en el entorno de mongosh, que otro proceso del mismo usuario puede leer
    (SECRETOS-FD, D31): se escribe en una tubería, mongosh arranca sin conexión (--nodb), hereda el descriptor de lectura
    y su --eval la lee, lo cierra y conecta. El --file corre después, con db ya en la base pedida."""
    read_fd, write_fd = os.pipe()

    def feed():
        # Desde un hilo: si la URI no cupiera en el búfer de la tubería, escribirla antes de arrancar se bloquearía
        try:
            data = cfg.mongo_uri.encode()
            while data:
                data = data[os.write(write_fd, data):]
        except OSError:
            pass  # mongosh terminó sin leerla; su salida dice por qué
        finally:
            os.close(write_fd)

    writer = threading.Thread(target=feed, daemon=True)
    writer.start()
    db_eval = (f'const __dfaFs = require("fs"); db = connect(__dfaFs.readFileSync({read_fd}, "utf8"))'
               f'.getSiblingDB({json.dumps(database or cfg.control_db)}); __dfaFs.closeSync({read_fd}); ')
    cmd = ["mongosh", "--nodb", "--quiet", "--eval", db_eval + extra_eval + "void 0", "--file", str(script)]
    try:
        r = run_child(cmd, capture_output=True, text=True, pass_fds=(read_fd,))
    except OSError:
        raise DeployError("mongosh no está instalado o no está en el PATH.")
    finally:
        os.close(read_fd)
        writer.join(timeout=5)
    out = (r.stdout + r.stderr).replace(cfg.mongo_uri, "<MONGODB_URI>")
    if r.returncode != 0:
        raise DeployError(f"mongosh falló con {script.name}:\n{out[-2000:]}")
    return out


def tagged_json(out, tag, script):
    line = next((ln for ln in out.splitlines() if ln.startswith(tag + " ")), None)
    if not line:
        raise DeployError(f"{script}: no devolvió su resultado:\n{out[-800:]}")
    return json.loads(line[len(tag) + 1:])


def check_control_base(cfg, need_collections, mode="process"):
    """Antes de escribir (N8N-MULTIPROYECTO): la base de control es de un solo proyecto. Se detiene si tiene documentos
    de otro, o sin projectCode (datos anteriores sin migrar, decisión 5); en un despliegue de procesos, también si
    todavía no tiene las colecciones (falta el general)."""
    script = Path(__file__).with_name("check_control_base.js")
    info = tagged_json(mongosh(cfg, script, f"const PROJECT_CODE = {json.dumps(cfg.project_code)}; "), "CONTROL_BASE", script.name)
    foreign, unmarked = {}, {}
    for coll, v in info.items():
        for o in v.get("others", []):
            if o.get("projectCode") in (None, ""):
                unmarked[coll] = unmarked.get(coll, 0) + o["n"]
            else:
                foreign[str(o["projectCode"])] = foreign.get(str(o["projectCode"]), 0) + o["n"]
    if foreign:
        raise DeployError(f"la base de control {cfg.control_db} tiene documentos de otro proyecto ("
                          + ", ".join(f"{c}: {n}" for c, n in sorted(foreign.items()))
                          + f"); es la de {cfg.project_code} y no se mezcla. Revisa MONGODB_URI"
                          + (" y LOCAL__DATABASE_PREFIX." if cfg.branch == "local" else "."))
    if unmarked:
        raise DeployError(f"la base de control {cfg.control_db} tiene documentos sin projectCode ("
                          + ", ".join(f"{c}: {n}" for c, n in sorted(unmarked.items()))
                          + "): datos anteriores a N8N-MULTIPROYECTO. Cópialos con la migración, que les pone el código "
                          "(deploy.py --migrate-control --from <base vieja>; docs/guides/migracion-base-de-control.md).")
    if need_collections and not info.get("Datafastprocess", {}).get("exists"):
        raise DeployError(f"la base de control {cfg.control_db} todavía no tiene las colecciones de dataFAST: falta el despliegue "
                          f"general. Hazlo antes con --general (deploy/README.md).")
    print(f"  base de control {cfg.control_db}: de {cfg.project_code}, sin documentos de otros proyectos")
    # FILAS-Y-HUERFANOS P3: blueprints de procesos que ya no están en src/. El orquestador de módulos lee todos los de su
    # moduleName y los despacha a su webhookUrl: si se lanza ese módulo, esa etapa falla. Solo se avisa
    known = project_process_names(cfg)
    orphan_bp = [b for b in info.get("Datafastprocess", {}).get("blueprints", []) if b.get("processName") not in known]
    if orphan_bp and known:
        cfg.alias_warnings.append(
            f"Datafastprocess de {cfg.control_db} tiene blueprints de procesos que ya no están en src/: "
            + ", ".join(f"{b.get('processName')} (módulo {b.get('moduleName')}, etapa {_plain_int(b.get('moduleStage'))})"
                        for b in orphan_bp)
            + ". Si se lanza su módulo, el orquestador de módulos también los lanza: su ejecutor ya no se despliega "
              "(inactivo o borrado), el despacho recibe un 404, el proceso queda FAILED y esa etapa falla. dataFAST no "
              "los toca: bórralos a mano de Datafastprocess")
    # AVISOS-DESPLIEGUE P1: métricas que ya nadie escribe (sin blueprint y sin ser la copia de collection_management de
    # una base vigente), como el collection_management de antes de AJUSTES-PILOTO. Solo informa, en el general
    if mode == "general":
        current = {f"collection_management_{b}" for b in project_databases(cfg)}
        stale = {n for n in info.get("Datafastprocessmetrics", {}).get("withoutBlueprint", []) if n not in current}
        # FILAS-Y-HUERFANOS P3: las de un proceso borrado tienen blueprint (el que queda), pero tampoco las escribe nadie
        gone = {b.get("processName") for b in orphan_bp} if known else set()
        stale |= {n for n in info.get("Datafastprocessmetrics", {}).get("processNames", []) if n in gone}
        stale = sorted(stale)
        if stale:
            cfg.alias_warnings.append(
                f"Datafastprocessmetrics de {cfg.control_db} tiene documentos que ya no escribe nadie (sin blueprint, de un "
                f"proceso que ya no está en src/, o sin copia de collection_management vigente): {', '.join(stale)}. No estorban: déjalos o bórralos a mano"
                + (". collection_management es el de antes de AJUSTES-PILOTO (ahora collection_management_<base>)"
                   if "collection_management" in stale else ""))


def deploy_mongo(cfg, mode, result):
    print(f"\n--- MongoDB {'(dry-run) ' if cfg.dry_run else ''}---")
    if mode == "general":
        result["mongo"] = {"database": cfg.control_db, "validators": "apply_validators.js"}
        print(f"  base de control {cfg.control_db}: apply_validators.js (crea las colecciones que faltan, nunca drop())")
        if not cfg.dry_run:
            print(mongosh(cfg, REPO / "collections" / "scripts" / "apply_validators.js").strip("\n"))
        return
    docs = seed_documents(cfg)
    result["mongo"] = {"database": cfg.control_db, "datafastprocess": [d["processName"] for d in docs]}
    for d in docs:
        print(f"  Datafastprocess upsert: {d['processName']}  database={d.get('database')}  webhookUrl={d['webhookUrl']}")
    if cfg.dry_run:
        return
    with tempfile.NamedTemporaryFile("w", suffix=".json", dir=cfg.out_dir, delete=False) as tmp:
        json.dump(docs, tmp)
    try:
        out = mongosh(cfg, Path(__file__).with_name("seed_datafastprocess.js"), f"const SEED_FILE = {json.dumps(tmp.name)}; ")
    finally:
        os.unlink(tmp.name)
    print(out.strip("\n"))


def migrate_control(cfg, from_db, apply):
    """--migrate-control: copia a la base de control los Datafast* de la base vieja del proyecto, con su projectCode, y
    Databasecollection a las bases operativas que no lo tienen. Por defecto solo cuenta; con --yes escribe. Nunca borra."""
    if not from_db:
        raise DeployError("--migrate-control necesita --from <base>: la base vieja del proyecto, con su nombre real "
                          "(p. ej. piloto_suiche7b_dummy).")
    if not re.match(r"^[A-Za-z0-9_-]{1,63}$", from_db):
        raise DeployError(f"--from \"{from_db}\" no es un nombre de base válido.")
    operational = [cfg.real_db(b) for b in project_databases(cfg)]
    print("==================================================")
    print(f"  dataFAST — migración a la base de control  rama={cfg.branch}  proyecto={cfg.project_code}")
    if from_db == cfg.control_db:
        print(f"  {from_db} es la propia base de control: solo marca con {cfg.project_code} sus documentos sin projectCode")
    else:
        print(f"  de {from_db} a {cfg.control_db} (y marca con {cfg.project_code} los que allí ya no tengan projectCode)")
    print(f"  Databasecollection a: {', '.join(operational) or '(ningún módulo declara base)'}")
    print(f"  {'ESCRIBE (--yes)' if apply else 'SOLO CUENTA: repite con --yes para copiar'}; nunca borra nada")
    if apply:
        print(f"  antes, las colecciones de control que falten en {cfg.control_db}: apply_validators.js (nunca drop())")
    print("==================================================")
    if cfg.dry_run:
        print("  dry-run: no se conecta a MongoDB")
        return {"dryRun": True}
    cfg.require("mongo_uri")
    if apply:
        # La migración no depende del general (AJUSTES-PILOTO, P2): crea antes las colecciones de control que falten,
        # con su validador e índices, como el general. Así no queda sin salida una base de control con documentos sin
        # projectCode (el general se detiene) y sin alguna colección (la migración se detendría)
        check = Path(__file__).with_name("check_control_base.js")
        info = tagged_json(mongosh(cfg, check, f"const PROJECT_CODE = {json.dumps(cfg.project_code)}; "), "CONTROL_BASE", check.name)
        missing = [c for c, v in info.items() if not v.get("exists")]
        if missing:
            print(f"  {cfg.control_db} no tiene {', '.join(missing)}: se crean con apply_validators.js (nunca drop())")
            print(mongosh(cfg, REPO / "collections" / "scripts" / "apply_validators.js").strip("\n"))
    script = REPO / "collections" / "scripts" / "migrate_control_base.js"
    consts = (f"const FROM_DB = {json.dumps(from_db)}; const TO_DB = {json.dumps(cfg.control_db)}; "
              f"const PROJECT_CODE = {json.dumps(cfg.project_code)}; const OPERATIONAL_DBS = {json.dumps(operational)}; "
              f"const APPLY = {json.dumps(bool(apply))}; ")
    out = mongosh(cfg, script, consts, database=from_db)
    print("\n".join(ln for ln in out.splitlines() if not ln.startswith("MIGRATION_REPORT ")).strip("\n"))
    report = tagged_json(out, "MIGRATION_REPORT", script.name)
    invalid = {c: v["invalid"] for c, v in report.get("collections", {}).items() if v.get("invalid")}
    if invalid:
        cfg.alias_warnings.append("no se copiaron documentos que no cumplen el validador de la base de control ("
                                  + ", ".join(f"{c}: {n}" for c, n in sorted(invalid.items()))
                                  + f"): siguen en {from_db}; corrígelos allí y repite, o déjalos si ya no hacen falta")
    return report


def redact_error_values(cfg, apply):
    """--redact-error-values (FILAS-Y-HUERFANOS, P2): quita de la base de control del proyecto los valores rechazados
    que el ErrorHandler guardaba antes de la decisión D30, en los logs y en errorsHistory de las métricas. Por defecto
    solo cuenta; con --yes escribe. Solo documentos con el projectCode del proyecto; nunca borra un documento."""
    print("==================================================")
    print(f"  dataFAST — valores rechazados en la base de control  rama={cfg.branch}  proyecto={cfg.project_code}")
    print(f"  {cfg.control_db}: Datafastoperationlogs (errorMessage, errorDetails, errorHistory) y "
          f"Datafastprocessmetrics (errorsHistory)")
    print(f"  {'ESCRIBE (--yes)' if apply else 'SOLO CUENTA: repite con --yes para limpiar'}; nunca imprime un valor "
          f"ni borra un documento")
    print("==================================================")
    if cfg.dry_run:
        print("  dry-run: no se conecta a MongoDB")
        return {"dryRun": True}
    cfg.require("mongo_uri")
    script = Path(__file__).with_name("redact_error_values.js")
    consts = f"const PROJECT_CODE = {json.dumps(cfg.project_code)}; const APPLY = {json.dumps(bool(apply))}; "
    out = mongosh(cfg, script, consts)
    print("\n".join(ln for ln in out.splitlines() if not ln.startswith("REDACT_REPORT ")).strip("\n"))
    report = tagged_json(out, "REDACT_REPORT", script.name)
    pending = sum(c.get("toChange", 0) for c in report.get("collections", {}).values())
    skipped = sum(c.get("skippedConcurrent", 0) for c in report.get("collections", {}).values())
    if not apply:
        print("\n" + (f"{pending} documentos con valores: repite con --yes para limpiarlos." if pending
                      else "Ningún documento con valores: no hay nada que limpiar."))
    elif skipped:
        cfg.alias_warnings.append(f"{skipped} documentos cambiaron mientras se limpiaban y no se tocaron: repite "
                                  f"--redact-error-values --yes")
    return report


def find_rejected(cfg, processes, operation, date, fields, limit):
    """--find-rejected (FILAS-Y-HUERFANOS, P1): las filas que el validador del destino rechaza en una operación, para
    una fecha. deploy/build/find_rejected.js repite la operación como el ejecutor, sin $merge/$out y filtrando con
    $nor: [<validador>]; aquí se ejecuta en la base operativa del proceso. Solo lee. Imprime datos de esa base en la
    terminal (lo corre una persona) y no los guarda en ningún registro."""
    if not processes or len(processes) != 1 or not operation or not date:
        raise DeployError("--find-rejected necesita --process P, --operation OP y --date AAAA-MM-DD: los del log que falló "
                          "(processName, operationName y operationSpecificDate). Su errorMessage ya trae la orden.")
    proc = select_processes(cfg, processes, None)[0]
    base = process_database(cfg, proc)
    if not base:
        raise DeployError(f"{proc.relative_to(cfg.project)}: el proceso no declara base operativa (module.yaml), así que no "
                          f"se sabe dónde correr la operación.")
    real = cfg.real_db(base)
    print("==================================================")
    print(f"  dataFAST — filas rechazadas  rama={cfg.branch}  {proc.relative_to(cfg.project / 'src')} · {operation} · D={date}")
    print(f"  base operativa: {real}. Solo lee; imprime filas de esa base en la terminal y no las guarda")
    print("==================================================")
    cmd = ["node", str(REPO / "deploy" / "build" / "find_rejected.js"), "--process-dir", str(proc), "--operation", operation,
           "--date", date, "--limit", str(limit)] + (["--fields", ",".join(fields)] if fields else [])
    try:
        r = run_child(cmd, capture_output=True, text=True)
    except OSError:
        raise DeployError("node no está instalado o no está en el PATH.")
    if r.returncode != 0:
        raise DeployError((r.stderr or r.stdout).strip().removeprefix("ERROR: "))
    if cfg.dry_run:
        print("  dry-run: no se conecta a MongoDB. El script que correría:\n")
        print(r.stdout)
        return 0
    cfg.require("mongo_uri")
    with tempfile.TemporaryDirectory() as tmp:
        script = Path(tmp) / "find_rejected.mongodb.js"
        script.write_text(r.stdout)
        print(mongosh(cfg, script, database=real).rstrip("\n"))
    return 0


# ---------------------------------------------------------------- workflows

def obsolete_generals(existing, generated):
    """Workflows dataFAST* de ese n8n que el despliegue general ya no genera (AVISOS-DESPLIEGUE, P1): [(nombre, activo,
    por qué sobra)]. `generated`: los nombres que genera ahora (generales, una copia de collection_management por base,
    panel y workflows del proyecto). Solo se avisa: desactivar o borrar es decisión de la persona."""
    cm = patch.COLLECTION_MANAGEMENT_NAME
    out = []
    for w in existing:
        name = w.get("name") or ""
        if name in generated or not (name == "dataFAST" or name.startswith("dataFAST_")):
            continue
        if name == cm:
            why = ("sin sufijo de base, anterior a N8N-MULTIPROYECTO: cada base tiene su copia "
                   f"{cm}_<base> y nada de dataFAST llama a este")
        elif name.startswith(cm + "_"):
            why = f"copia de la base {name[len(cm) + 1:]}, que ya no declara ningún módulo"
        else:
            why = "dataFAST ya no lo genera"
        out.append((name, bool(w.get("active")), why))
    return sorted(out)


CHECK_NAME = "dataFAST_check"
CHECK_PATH = "datafast-check"


def webhook_base(cfg):
    """URL pública de los webhooks: N8N_WEBHOOK_URL o, si no está, la de la API con /webhook."""
    return (cfg.get("N8N_WEBHOOK_URL") or (cfg.api_url + "/webhook")).rstrip("/")


def call_check_workflow(cfg, tries=5):
    """Llama a dataFAST_check (AVISOS-DESPLIEGUE, P2). Devuelve (respuesta o None, error o None). Un 404 justo después de
    activarlo se reintenta: n8n tarda un momento en registrar el webhook."""
    url = f"{webhook_base(cfg)}/{CHECK_PATH}"
    last = None
    for attempt in range(tries):
        req = urllib.request.Request(url, data=b"{}", method="POST", headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                return json.loads(resp.read() or b"{}"), None
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code}"
            if e.code != 404:
                break
        except (urllib.error.URLError, OSError, ValueError) as e:
            last = str(getattr(e, "reason", e))
            break
        time.sleep(1 + attempt)
    return None, f"{url}: {last}"


def check_messages(cfg, cred_name):
    """Lo que dice dataFAST_check, como (bien, texto). bien=False es un aviso: algo de n8n no funcionará."""
    cred = f"«{cred_name}»" if cred_name else "n8n API"
    reply, err = call_check_workflow(cfg)
    if reply is None:
        return False, (f"no se pudo llamar a {CHECK_NAME} ({err}): no se comprobó la credencial {cred} de la API de n8n "
                       f"ni N8N_BASE_URL. Repite la comprobación con --check-n8n")
    status = reply.get("apiStatus")
    if status == 200:
        return True, (f"n8n: la credencial {cred} autoriza en la API de n8n y N8N_BASE_URL ({cfg.base_url}) llega desde "
                      f"n8n ({CHECK_NAME})")
    if status in (401, 403):
        return False, (f"la credencial {cred} no autoriza en la API de n8n (HTTP {status}): el ErrorHandler trabajará en "
                       f"modo degradado, sin leer las ejecuciones caídas. Pon una API key vigente en esa credencial, en n8n")
    if status is None:
        return False, (f"N8N_BASE_URL ({cfg.base_url}) no se alcanza desde dentro de n8n ({reply.get('error') or 'sin respuesta'}): "
                       f"fallarán las llamadas entre workflows y la lectura del ErrorHandler. Pon la URL con la que ese n8n "
                       f"se llama a sí mismo")
    return False, (f"la API de n8n respondió HTTP {status} a {CHECK_NAME} por N8N_BASE_URL ({cfg.base_url}): revisa que "
                   f"N8N_BASE_URL sea la URL interna de ese n8n")


def check_n8n(cfg):
    """deploy.py --check-n8n: solo comprueba, no sube nada. La API desde fuera, los generales que ya no se generan y,
    con dataFAST_check, la credencial de la API y N8N_BASE_URL desde dentro de n8n. 1 si algo no funcionará."""
    print("==================================================")
    print(f"  dataFAST — comprobación de n8n  rama={cfg.branch}  (no sube nada)")
    print(f"  n8n: {cfg.api_url}   URL interna: {cfg.base_url}")
    print("==================================================")
    api = N8nApi(cfg.api_url, cfg.api_key)
    status, existing = api.list_all("/workflows")
    if status != 200:
        print(f"\nERROR: la API de n8n respondió HTTP {status} al listar workflows: revisa N8N_API_URL y N8N_API_KEY.",
              file=sys.stderr)
        return 1
    print(f"  API de n8n desde fuera: autoriza ({len(existing)} workflows)")
    warnings = []
    generated = {n for _, n, _, _ in collect_workflows(cfg, "general", None)}
    obsolete = obsolete_generals(existing, generated)
    if obsolete:
        warnings.append(obsolete_warning(obsolete))
    missing = sorted(n for n in generated if n not in {w.get("name") for w in existing})
    if missing:
        warnings.append("faltan en ese n8n workflows del despliegue general: " + ", ".join(missing) + ". Salen con --general")
    orphans = orphan_project_workflows(existing, cfg.project_code, project_workflow_names(cfg) | generated)
    if orphans:
        warnings.append(orphan_workflows_warning(orphans))
    ok = True
    check_wf = next((w for w in existing if w.get("name") == CHECK_NAME), None)
    if check_wf is None:
        ok = False
        warnings.append(f"ese n8n no tiene {CHECK_NAME}: no se pudo comprobar la credencial de la API ni N8N_BASE_URL desde "
                        f"dentro de n8n. Sale con el próximo --general")
    else:
        cred = next((c.get("name") for n in check_wf.get("nodes", []) for c in (n.get("credentials") or {}).values()), None)
        good, text = check_messages(cfg, cred)
        ok = ok and good
        if good:
            print(f"  {text}")
        else:
            warnings.append(text)
    for w in warnings + sorted(set(cfg.alias_warnings)):
        print(f"  AVISO: {w}")
    print("\n" + ("Todo en orden." if ok else "Hay algo que no funcionará (ver los avisos)."))
    return 0 if ok else 1


def project_workflow_names(cfg):
    """Nombres de todos los workflows que salen del proyecto: ejecutores y pruebas de cada proceso de src/, los de
    dataFAST/workflows/ y el panel. Del proyecto entero, también con --process o --module (FILAS-Y-HUERFANOS, P3)."""
    names = set()
    files = [f for d in process_dirs(cfg) for sub in ("workflows", "test") for f in (d / "dataFAST" / sub).glob("*.json")]
    files += list((cfg.project / "dataFAST" / "workflows").glob("*.json"))
    for f in files:
        try:
            names.add(load_workflow(f, f.stem)["name"])
        except Exception:  # noqa: BLE001 — un archivo roto lo señala el despliegue; aquí solo se buscan nombres
            names.add(f.stem)
    control = cfg.project / "dataFAST" / "control.json"
    if control.exists():
        names.add(load_workflow(control, f"{cfg.project.name}_control")["name"])
    return names


def orphan_project_workflows(existing, project_code, known, skip=()):
    """Workflows <PROJECT_CODE>_* de ese n8n que no salen del proyecto: los de un proceso que ya no está en src/.
    [(nombre, activo)]. Solo se avisa: no se desactivan ni se borran (FILAS-Y-HUERFANOS, P3)."""
    prefix = f"{project_code}_"
    return sorted((w.get("name"), bool(w.get("active"))) for w in existing
                  if str(w.get("name", "")).startswith(prefix) and w.get("name") not in known and w.get("name") not in skip)


def orphan_workflows_warning(orphans):
    return ("ese n8n tiene workflows del proyecto que ya no salen de ningún proceso de src/ ni de dataFAST/workflows/ "
            "(su proceso se borró o se renombró). No se tocan: desactívalos en n8n y bórralos cuando quieras: "
            + ", ".join(f"{n} ({'activo' if a else 'inactivo'})" for n, a in orphans))


def project_process_names(cfg):
    """processName de los procesos de src/ (su dataFAST/Datafastprocess.json, que build_project.js genera)."""
    names = set()
    for d in process_dirs(cfg):
        f = d / "dataFAST" / "Datafastprocess.json"
        if not f.exists():
            continue
        try:
            data = json.loads(f.read_text())
        except ValueError:
            continue
        for doc in data if isinstance(data, list) else [data]:
            if isinstance(doc, dict) and doc.get("processName"):
                names.add(doc["processName"])
    return names


def _plain_int(v):
    return v.get("$numberInt", v) if isinstance(v, dict) else v


def obsolete_warning(obsolete):
    return ("ese n8n tiene workflows de dataFAST que el despliegue general ya no genera. No se tocan: desactívalos en n8n "
            "si nada ajeno a dataFAST los llama, y bórralos cuando quieras: "
            + "; ".join(f"{n} ({'activo' if a else 'inactivo'}): {why}" for n, a, why in obsolete))



def prepare_n8n(cfg, mode, only, items, warnings):
    """Lo que se comprueba en n8n antes de escribir nada: workflows con nombre anterior, que estén los generales (en
    un despliegue de procesos) y las credenciales de cada base. Devuelve el contexto para send_workflows."""
    api = None if cfg.dry_run else N8nApi(cfg.api_url, cfg.api_key)
    ids_by_name, existing = {}, []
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
        if mode == "general":
            obsolete = obsolete_generals(existing, {n for _, n, _, _ in items})
            if obsolete:
                warnings.append(obsolete_warning(obsolete))
        if mode == "process":
            orphans = orphan_project_workflows(existing, cfg.project_code, project_workflow_names(cfg),
                                               skip=set(old_exec) | set(old_test))
            if orphans:
                warnings.append(orphan_workflows_warning(orphans))
        if mode == "process" and only != "test":
            missing = [n for n in GENERAL_NAMES if n not in ids_by_name]
            if missing:
                raise DeployError("ese n8n no tiene los workflows generales (" + ", ".join(missing) + "): falta el despliegue "
                                  "general. Hazlo antes con --general (deploy/README.md).")
        if mode == "process":
            for b in sorted({b for *_, b in items if b}):
                if f"{patch.COLLECTION_MANAGEMENT_NAME}_{b}" not in ids_by_name:
                    warnings.append(f"ese n8n no tiene {patch.COLLECTION_MANAGEMENT_NAME}_{b}, el de la base {cfg.real_db(b)}: "
                                    f"sale en el próximo despliegue general (--general)")

    needed = sorted({t for _, _, wf, _ in items for t in patch.credential_types(wf)})
    listed, creds = list_credentials(api, warnings)
    credentials = resolve_credentials(cfg, api, [t for t in needed if t != "mongoDb"], warnings, listed, creds)
    mongo_refs = {}
    if "mongoDb" in needed:
        bases = set()
        for _, _, wf, base in items:
            cls = patch.mongo_classes(wf)
            if cls["control"]:
                bases.add(CONTROL_DATABASE)
            if cls["operational"]:
                bases.add(base)
        mongo_refs = resolve_mongo_credentials(cfg, api, bases, existing, warnings, listed, creds,
                                               deploying={n for _, n, _, _ in items})
        for b in sorted(mongo_refs):
            print(f"  credencial de {cfg.real_db(b)}: «{mongo_refs[b]['name']}» id={mongo_refs[b]['id']}")
    return {"api": api, "ids_by_name": ids_by_name, "credentials": credentials, "mongo": mongo_refs}


def canonical_workflow(wf):
    """Lo que decide si un workflow cambió (AVISOS-DESPLIEGUE, P4): nombre, nodos por nombre (todos sus campos),
    conexiones y ajustes, sin los que la API no acepta. n8n 1.89.0 devuelve con GET exactamente lo que recibió en el
    PUT o el POST (comprobado en un n8n desechable, 2026-12-05), así que se comparan tal cual."""
    return {"name": wf.get("name"), "nodes": {n.get("name"): n for n in wf.get("nodes") or []},
            "connections": wf.get("connections") or {},
            "settings": {k: v for k, v in (wf.get("settings") or {}).items() if k not in patch.API_DROP_SETTINGS}}


def send_workflows(cfg, items, ctx, result, warnings):
    api, ids_by_name, credentials, mongo_refs = ctx["api"], ctx["ids_by_name"], ctx["credentials"], ctx["mongo"]
    error_id = ids_by_name.get(patch.ERROR_HANDLER_NAME)
    wf_dir = cfg.out_dir / "workflows"
    wf_dir.mkdir(parents=True, exist_ok=True)
    print(f"\n--- n8n {'(dry-run) ' if cfg.dry_run else ''}{cfg.api_url} ---")

    def patched(wf, base):
        mongo = None
        if mongo_refs:
            mongo = {"control": mongo_refs.get(CONTROL_DATABASE), "operational": mongo_refs.get(base) if base else None}
        try:
            return patch.patch_for_environment(
                wf, base_url=cfg.base_url, credentials=credentials, mongo_credentials=mongo,
                error_workflow_id=error_id or "<ID del ErrorHandler>", ids_by_name=ids_by_name, local=cfg.local)
        except patch.PatchError as e:
            raise DeployError(str(e))

    def activate(wid):
        st, ab = api.call("POST", f"/workflows/{wid}/activate")
        active = st == 200 and bool(ab.get("active", True))
        return active, (None if active else f"HTTP {st}: {ab.get('message', '')}"[:300])

    def send(name, copy_, existing_id):
        """(id, activo, error de activación, sin cambios). Un workflow igual al de ese n8n no se sube: un PUT le da un
        versionId nuevo y lo desactiva. Si tiene que estar activo y no lo está, solo se activa. --force sube igual."""
        body_api = patch.for_api(copy_)
        if existing_id and not cfg.force:
            st, current = api.call("GET", f"/workflows/{existing_id}")
            if st == 200 and canonical_workflow(current) == canonical_workflow(body_api):
                active, err = bool(current.get("active")), None
                if patch.needs_activation(copy_) and not active:
                    active, err = activate(existing_id)
                return existing_id, active, err, True
        method, path = ("PUT", f"/workflows/{existing_id}") if existing_id else ("POST", "/workflows")
        status, body = api.call(method, path, body_api)
        if status not in (200, 201) or not body.get("id"):
            raise DeployError(f"{name}: {method} devolvió HTTP {status}: {body.get('message', body)}")
        # Un PUT deja el workflow inactivo: se reactiva siempre que tenga disparadores
        active, err = False, None
        if patch.needs_activation(copy_):
            active, err = activate(body["id"])
        return body["id"], active, err, False

    # Antes de enviar nada: que todos se puedan parchear (credencial de su base)
    for _, _, wf, base in items:
        patched(wf, base)

    pending = []  # workflows que llaman a otro que todavía no estaba en ese n8n
    for source, name, wf, base in items:
        if not cfg.dry_run and not error_id and name != patch.ERROR_HANDLER_NAME and "errorWorkflow" in wf.get("settings", {}):
            raise DeployError(f"{name}: el ErrorHandler no está en ese n8n. Despliega primero los generales (--general).")
        copy_, changes, warns = patched(wf, base)
        missing = [w for w in warns if "no está en ese n8n" in w]
        warnings += [w for w in warns if w not in missing]
        (wf_dir / f"{name}.json").write_text(json.dumps(copy_, indent=2, ensure_ascii=False) + "\n")
        entry = {"name": name, "source": source, "changes": len(changes), "database": cfg.real_db(base) if base else None}
        if cfg.dry_run:
            entry.update(action="dry-run", id=ids_by_name.get(name), activate=patch.needs_activation(copy_))
            print(f"  [dry-run] {name}  ({len(changes)} cambios, {'PUT' if name in ids_by_name else 'POST'}, activar={entry['activate']})")
            result["workflows"].append(entry)
            continue
        existing_id = ids_by_name.get(name)
        wid, active, err, unchanged = send(name, copy_, existing_id)
        ids_by_name[name] = wid
        if name == patch.ERROR_HANDLER_NAME:
            error_id = wid
        entry.update(action="sin cambios" if unchanged else ("actualizado" if existing_id else "creado"), id=wid, active=active)
        if err:
            entry["activationError"] = err
            warnings.append(f"{name}: no se pudo activar ({err})")
        if missing:
            pending.append((name, wf, base, entry))
        print(f"  [OK] {name} → {entry['action']}  id={wid}  activo={active}")
        result["workflows"].append(entry)

    # Segunda pasada: los que llamaban a un workflow creado después en esta misma ejecución
    for name, wf, base, entry in pending:
        copy_, _, warns = patched(wf, base)
        warnings += warns
        (wf_dir / f"{name}.json").write_text(json.dumps(copy_, indent=2, ensure_ascii=False) + "\n")
        _, entry["active"], _, _ = send(name, copy_, ids_by_name[name])
        print(f"  [OK] {name} → referencias resueltas")
    if cfg.dry_run:
        warnings += [w for _, _, wf, base in items for w in patched(wf, base)[2] if "no está en ese n8n" in w and not
                     any(n == w.split("'")[1] for _, n, _, _ in items)]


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

ENV_BRANCHES = ("local", "development", "quality", "production")


def declared_databases(project):
    """Bases operativas que declara el proyecto, sin generar nada: la database de cada src/<módulo>/module.yaml con
    tool: dataFAST, la del process.yaml (o, si no tiene, la del module.yaml) de cada proceso con dataFAST/blueprint.csv y
    las de dataFAST/workflows.yaml. Devuelve ({base: [de dónde sale]}, avisos)."""
    found, warnings = {}, []

    def add(base, where):
        if not base:
            return
        if not DATABASE_RULE.match(base) or base.lower() == CONTROL_DATABASE.lower():
            warnings.append(f"{where}: database \"{base}\" no vale (letras, números, _ y -; no puede ser {CONTROL_DATABASE}); se omite")
            return
        found.setdefault(base, []).append(where)

    src = project / "src"
    for module_yaml in sorted(src.glob("*/module.yaml")):
        cfg = read_flat_yaml(module_yaml)
        if cfg.get("tool") == "dataFAST":
            add(cfg.get("database", ""), str(module_yaml.relative_to(project)))
    for blueprint in sorted(src.glob("*/*/dataFAST/blueprint.csv")):
        proc = blueprint.parent.parent
        for y in (proc / "process.yaml", proc.parent / "module.yaml"):
            if y.exists():
                base = read_flat_yaml(y).get("database", "")
                if not base:
                    warnings.append(f"{y.relative_to(project)} no declara database (el proceso {proc.parent.name}/{proc.name} la necesita)")
                elif str(y.relative_to(project)) not in found.get(base, []):
                    add(base, str(y.relative_to(project)))
                break
        else:
            warnings.append(f"{proc.relative_to(project)}: sin module.yaml ni process.yaml con database")
    wf_yaml = project / WORKFLOWS_YAML
    if wf_yaml.exists():
        for key, base in read_flat_yaml(wf_yaml).items():
            add(base, f"{WORKFLOWS_YAML} ({key})")
    return found, warnings


def env_template(project, branch=None):
    """El bloque de variables de dataFAST para el archivo de variables del proyecto, sin valores (AJUSTES-PILOTO, P8).
    Nunca lee el archivo de variables ni un secreto: solo los module.yaml/process.yaml y dataFAST/workflows.yaml."""
    bases, warnings = declared_databases(project)
    branches = [branch] if branch else list(ENV_BRANCHES)
    lines = [
        "# --- dataFAST: variables del despliegue (deploy.py --env-template). Referencia:",
        "#     .modules/dataFAST/docs/guides/environment-configuration.md",
        "# Precedencia: variable de entorno > <RAMA>__VAR > VAR. Cada rama define las mismas claves.",
        "# Secretos: nunca aquí; llegan como variables de entorno (dfa los toma del llavero):",
        "#   N8N_API_KEY   la API key del n8n de la rama",
        "#   MONGODB_URI   la cadena de conexión del clúster de la rama",
        "# PROJECT_CODE sale de .copier-answers.yml (project_code); si el proyecto no lo tiene, ponlo aquí sin prefijo.",
    ]
    if not (project / TEMPLATE_MARKER).exists():
        lines.append("PROJECT_CODE=")
    names = ", ".join(f"{b} ({', '.join(w)})" for b, w in sorted(bases.items())) or "ninguna todavía"
    lines.append(f"# Bases operativas que declaran los módulos: {names}.")
    lines.append(f"# Una credencial MongoDB por base en cada n8n, llamada «<PROJECT_CODE> · MongoDB · <base real>»; su ID solo "
                 f"hace falta si ese n8n no lista credenciales.")
    for b in branches:
        pre = branch_prefix(b)
        lines += ["", f"# {b}"]
        lines += [f"{pre}N8N_API_URL=", f"{pre}N8N_BASE_URL=", f"{pre}N8N_VERSION=", f"{pre}N8N_API_CRED_NAME=",
                  f"{pre}N8N_API_CRED_ID=", f"{pre}{mongo_cred_var(CONTROL_DATABASE)}="]
        lines += [f"{pre}{mongo_cred_var(base)}=" for base in sorted(bases)]
        if b == "local":
            lines.append(f"{pre}DATABASE_PREFIX=")
    return "\n".join(lines) + "\n", warnings


def main(argv=None):
    ap = argparse.ArgumentParser(description="Despliega dataFAST en el ambiente de la rama del proyecto.")
    ap.add_argument("--project", default=".", help="raíz del proyecto (por defecto, la carpeta actual)")
    ap.add_argument("--branch", help="rama/ambiente (por defecto, la rama actual del proyecto)")
    ap.add_argument("--env-file", help="archivo de variables (por defecto, <proyecto>/.env)")
    ap.add_argument("--dry-run", action="store_true", help="muestra lo que haría; no llama a n8n ni a MongoDB")
    ap.add_argument("--general", action="store_true",
                    help="el despliegue general: workflows generales, collection_management por base, panel de control, "
                         "workflows del proyecto entero y colecciones de control. Solo al configurar el proyecto o al "
                         "subir de versión de dataFAST")
    ap.add_argument("--only", choices=["general", "process", "mongo", "test"],
                    help="process: solo ejecutores; mongo: solo MongoDB; test: workflows de prueba (general = --general)")
    ap.add_argument("--process", action="append", metavar="NOMBRE",
                    help="solo este proceso: su nombre, <módulo>/<proceso> o src/<módulo>/<proceso> (repetible)")
    ap.add_argument("--module", action="append", metavar="NOMBRE", help="solo los procesos de este módulo (repetible)")
    ap.add_argument("--skip-mongo", action="store_true", help="no toca MongoDB (ni su comprobación)")
    ap.add_argument("--allow-legacy", action="store_true",
                    help="despliega aunque ese n8n tenga workflows Sidis_* anteriores al renombrado, o ejecutores con "
                         "el nombre anterior al código del proyecto (T51), ya inactivos")
    ap.add_argument("--skip-check", action="store_true", help="no comprueba que lo generado esté al día")
    ap.add_argument("--result", help="copia del registro del despliegue en esta ruta")
    ap.add_argument("--migrate-control", action="store_true",
                    help="copia a la base de control los Datafast* de la base vieja (--from); solo cuenta sin --yes; nunca borra")
    ap.add_argument("--from", dest="from_db", metavar="BASE", help="--migrate-control: la base vieja, con su nombre real")
    ap.add_argument("--yes", action="store_true", help="--migrate-control y --redact-error-values: escribe de verdad")
    ap.add_argument("--find-rejected", action="store_true",
                    help="muestra las filas que el validador del destino rechaza en una operación (con --process, "
                         "--operation y --date, los del log que falló). Solo lee; imprime datos de la base operativa: "
                         "lo ejecuta una persona")
    ap.add_argument("--operation", metavar="OP", help="--find-rejected: la operación (operationName del log)")
    ap.add_argument("--date", metavar="AAAA-MM-DD", help="--find-rejected: la fecha de la corrida (operationSpecificDate)")
    ap.add_argument("--fields", metavar="A,B", help="--find-rejected: solo estos campos de cada fila (y _id)")
    ap.add_argument("--limit", type=int, default=20, help="--find-rejected: cuántas filas como mucho (20)")
    ap.add_argument("--redact-error-values", action="store_true",
                    help="quita de la base de control los valores rechazados que el ErrorHandler guardaba antes (logs y "
                         "métricas del proyecto); sin --yes solo cuenta. Lo ejecuta una persona")
    ap.add_argument("--force", action="store_true",
                    help="sube cada workflow aunque sea igual al de ese n8n (por defecto, lo que no cambió no se sube)")
    ap.add_argument("--check-n8n", action="store_true",
                    help="solo comprueba ese n8n, sin subir nada: la API, los generales que ya no se generan y, con "
                         "dataFAST_check, la credencial de la API de n8n y N8N_BASE_URL desde dentro de n8n")
    ap.add_argument("--secrets-fd", type=int, metavar="N",
                    help="lee N8N_API_KEY y/o MONGODB_URI de este descriptor heredado, como un objeto JSON, y lo cierra; "
                         "gana al entorno y al archivo de variables (lo usa dfa: así no van en el entorno de deploy.py)")
    ap.add_argument("--env-template", action="store_true",
                    help="imprime el bloque de variables de dataFAST sin valores, con las bases que declaran los módulos "
                         "(sin --branch, las cuatro ramas); no lee el archivo de variables ni secretos")
    args = ap.parse_args(argv)
    fd_secrets = {}
    if args.secrets_fd is not None:
        # Se lee y se cierra antes que nada, también si la orden no los usa: el descriptor no queda abierto
        try:
            fd_secrets = read_secrets_fd(args.secrets_fd)
        except DeployError as e:
            print(f"ERROR: {e}", file=sys.stderr)
            return 1

    if args.env_template:
        project = Path(args.project).resolve()
        if not (project / "src").is_dir():
            print(f"ERROR: {project} no tiene src/: --project es la raíz del proyecto.", file=sys.stderr)
            return 1
        block, warnings = env_template(project, args.branch)
        sys.stdout.write(block)
        for w in warnings:
            print(f"AVISO: {w}", file=sys.stderr)
        return 0

    started = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    try:
        cfg = Config(Path(args.project).resolve(), args.branch, args.dry_run, args.env_file, fd_secrets)
        cfg.check_databases()
        cfg.allow_legacy = args.allow_legacy
        cfg.force = args.force
        if args.migrate_control:
            ensure_deploy_dir(cfg)
            ensure_ignored(cfg)
            report = migrate_control(cfg, args.from_db, args.yes)
            (cfg.out_dir / "migrate-control.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
            for w in sorted(set(cfg.alias_warnings)):
                print(f"  AVISO: {w}")
            print(f"\nRegistro: {(cfg.out_dir / 'migrate-control.json').relative_to(cfg.project)}")
            return 0
        if args.find_rejected:
            return find_rejected(cfg, args.process, args.operation, args.date,
                                 [f.strip() for f in (args.fields or "").split(",") if f.strip()], args.limit)
        if args.redact_error_values:
            ensure_deploy_dir(cfg)
            ensure_ignored(cfg)
            report = redact_error_values(cfg, args.yes)
            (cfg.out_dir / "redact-error-values.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
            for w in sorted(set(cfg.alias_warnings)):
                print(f"  AVISO: {w}")
            print(f"\nRegistro: {(cfg.out_dir / 'redact-error-values.json').relative_to(cfg.project)}")
            return 0
        if args.check_n8n:
            cfg.require("api_url", "base_url", "api_key")
            return check_n8n(cfg)
        cfg.require("base_url") if args.dry_run else cfg.require("api_url", "base_url", "api_key")
        general = args.general or args.only == "general"
        if args.only == "general":
            cfg.alias_warnings.append("--only general es el nombre anterior de --general")
        only = None if args.only == "general" else args.only
        cfg.selection = select_processes(cfg, args.process, args.module)
        if general and cfg.selection is not None:
            raise DeployError("--general no se combina con --process ni --module: el despliegue general no toca procesos.")
        if general and only in ("process", "test"):
            raise DeployError(f"--general no se combina con --only {only}: los procesos van en un despliegue sin --general.")
        mode = "general" if general else "process"
        processes = has_processes(cfg)
        if mode == "process" and not processes:
            raise DeployError("el proyecto no tiene procesos de dataFAST (ninguna carpeta src/<módulo>/<proceso>/dataFAST/"
                              "blueprint.csv): no hay ejecutores ni blueprints que desplegar. Lo general (workflows "
                              "generales, panel y colecciones de control) va con --general.")
        ensure_deploy_dir(cfg)
        ensure_ignored(cfg)
        commit = git(REPO, "rev-parse", "HEAD")
        dirty = bool(git(REPO, "status", "--porcelain"))
        print("==================================================")
        compat = "  (nodos para n8n 1.89)" if cfg.local else ""
        print(f"  dataFAST — despliegue {'GENERAL' if general else 'de procesos'}  rama={cfg.branch}{compat}")
        print(f"  n8n: {cfg.api_url or '-'}   URL interna: {cfg.base_url}")
        print(f"  proyecto {cfg.project_code}   base de control: {cfg.control_db}")
        print(f"  dataFAST {commit[:12] or '?'}{' (con cambios sin commit)' if dirty else ''}")
        if cfg.dry_run:
            print("  MODO DRY-RUN: no se llama a n8n ni a MongoDB")
        if cfg.selection is not None:
            print("  SOLO: " + ", ".join(f"{d.parent.name}/{d.name}" for d in cfg.selection))
        print("==================================================")

        if not args.skip_check and not processes:
            print("  sin procesos de dataFAST: no hay generados que comprobar (build_project.js --check)")
        elif not args.skip_check:
            # Con una selección se comprueban solo esos procesos: otro a medio editar no la bloquea
            targets = [None] if cfg.selection is None else [str(d.relative_to(cfg.project)) for d in cfg.selection]
            # El código del proyecto que resuelve el despliegue (también con --env-file): build_project.js lo exige
            check_env = child_env()
            check_env["PROJECT_CODE"] = cfg.project_code
            for target in targets:
                cmd = ["node", str(REPO / "deploy" / "build" / "build_project.js"), "--project", str(cfg.project), "--check"]
                r = run_child(cmd + (["--process", target] if target else []), capture_output=True, text=True,
                              env=check_env)
                print((r.stdout + r.stderr).strip())
                if r.returncode != 0:
                    raise DeployError("lo generado no está al día con sus blueprints (ver arriba).")

        result = {"tool": "dataFAST", "datafastCommit": commit, "datafastDirty": dirty, "branch": cfg.branch,
                  "mode": mode, "projectCode": cfg.project_code, "controlDatabase": cfg.control_db,
                  "n8nApiUrl": cfg.api_url, "baseUrl": cfg.base_url, "dryRun": cfg.dry_run,
                  "startedAt": started, "workflows": [], "warnings": [],
                  "selection": None if cfg.selection is None else
                  [f"{d.parent.name}/{d.name}" for d in cfg.selection]}
        warnings = result["warnings"]
        # 1. Comprobaciones, antes de escribir nada
        items = [] if only == "mongo" else collect_workflows(cfg, mode, only)
        result["databases"] = {b: cfg.real_db(b) for b in sorted({b for *_, b in items if b})}
        ctx = prepare_n8n(cfg, mode, only, items, warnings) if items else None
        do_mongo = only in (None, "mongo") and not args.skip_mongo
        if do_mongo and not cfg.dry_run:
            cfg.require("mongo_uri")
            check_control_base(cfg, need_collections=(mode == "process"), mode=mode)
        # 2. MongoDB y 3. workflows
        if do_mongo:
            deploy_mongo(cfg, mode, result)
        if items:
            send_workflows(cfg, items, ctx, result, warnings)
        # AVISOS-DESPLIEGUE P2: al terminar el general, dataFAST_check prueba la credencial de la API y N8N_BASE_URL
        if mode == "general" and items and ctx and not cfg.dry_run and any(n == CHECK_NAME for _, n, _, _ in items):
            good, text = check_messages(cfg, (ctx["credentials"].get("n8nApi") or {}).get("name"))
            result["n8nCheck"] = {"ok": good, "message": text}
            if good:
                print(f"  {text}")
            else:
                warnings.append(text)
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
