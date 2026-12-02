#!/usr/bin/env python3
"""
test_dfa_deploy.py — prueba local del despliegue de dataFAST (plan INTEGRACION-DFA, fase 1).

Levanta un n8n FALSO en memoria (http.server en 127.0.0.1, API v1 mínima: listar/crear/actualizar/activar
workflows y listar credenciales) y corre deploy/deploy.py contra una copia de tests/proyecto_dfa en un
directorio temporal. No toca n8n real ni MongoDB (--skip-mongo; la siembra se prueba aparte con mongosh).

Uso: python3 -I tests/offline/test_dfa_deploy.py
"""

import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEPLOY = ROOT / "deploy" / "deploy.py"
FIXTURE = ROOT / "tests" / "proyecto_dfa"
API_KEY = "clave-de-prueba-NO-DEBE-APARECER-1234"
total = fails = 0


def check(label, cond, detail=""):
    global total, fails
    total += 1
    if cond:
        print(f"  ✔ {label}")
    else:
        fails += 1
        print(f"  ✘ {label} {detail}")


class FakeN8n:
    def __init__(self, list_credentials=True):
        self.workflows = {}      # id -> workflow
        self.active = set()
        self.calls = []
        self.list_credentials = list_credentials
        self.credentials = [
            {"id": "MONGO-ID-9", "name": "Mongo dummy", "type": "mongoDb"},
            {"id": "API-ID-7", "name": "n8n API local", "type": "n8nApi"},
        ]
        self.next = 100
        fake = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def reply(self, code, body):
                raw = json.dumps(body).encode()
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def handle_any(self, method):
                path = self.path.split("?")[0]
                fake.calls.append((method, path))
                if self.headers.get("X-N8N-API-KEY") != API_KEY:
                    return self.reply(401, {"message": "unauthorized"})
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n)) if n else None
                if method == "GET" and path == "/api/v1/workflows":
                    return self.reply(200, {"data": [{"id": i, "name": w["name"]} for i, w in fake.workflows.items()], "nextCursor": None})
                if method == "GET" and path == "/api/v1/credentials":
                    if not fake.list_credentials:
                        return self.reply(405, {"message": "GET method not allowed"})
                    return self.reply(200, {"data": fake.credentials, "nextCursor": None})
                if method == "POST" and path == "/api/v1/workflows":
                    bad = [k for k in ("id", "active", "meta", "pinData", "versionId") if k in body]
                    if bad or "callerPolicy" in body.get("settings", {}):
                        return self.reply(400, {"message": f"campos no admitidos: {bad}"})
                    wid = f"WF{fake.next}"
                    fake.next += 1
                    fake.workflows[wid] = body
                    return self.reply(200, {"id": wid, **body})
                if path.startswith("/api/v1/workflows/"):
                    parts = path.split("/")
                    wid = parts[4]
                    if wid not in fake.workflows:
                        return self.reply(404, {"message": "not found"})
                    if method == "PUT" and len(parts) == 5:
                        fake.workflows[wid] = body
                        fake.active.discard(wid)   # como n8n: un PUT deja el workflow inactivo
                        return self.reply(200, {"id": wid, **body})
                    if method == "POST" and parts[-1] == "activate":
                        fake.active.add(wid)
                        return self.reply(200, {"id": wid, "active": True})
                return self.reply(404, {"message": f"ruta no simulada {method} {path}"})

            def do_GET(self):
                self.handle_any("GET")

            def do_POST(self):
                self.handle_any("POST")

            def do_PUT(self):
                self.handle_any("PUT")

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.url = f"http://127.0.0.1:{self.server.server_port}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def by_name(self, name):
        return next(((i, w) for i, w in self.workflows.items() if w["name"] == name), (None, None))

    def stop(self):
        self.server.shutdown()


def make_project(tmp, env_text):
    proj = Path(tmp) / "proyecto"
    shutil.copytree(FIXTURE, proj, ignore=shutil.ignore_patterns(".deploy"))
    (proj / ".env").write_text(env_text)
    return proj


def add_control_v12(proj):
    """Panel de control del proyecto con su Respond en 1.2, como si se hubiera editado en un n8n nuevo: el núcleo
    y los generados ya traen 1.1 (RESPOND-1.1), así que este es el caso que la bajada de versión todavía cubre."""
    ctl = json.loads((ROOT / "workflows" / "templates" / "template_datafast_control.json").read_text())
    for n in ctl["nodes"]:
        if n["type"] == "n8n-nodes-base.respondToWebhook":
            n["typeVersion"] = 1.2
    (proj / "dataFAST").mkdir(exist_ok=True)
    (proj / "dataFAST" / "control.json").write_text(json.dumps(ctl))


def run(proj, *args, api_key=API_KEY):
    env = {k: v for k, v in os.environ.items() if not k.startswith(("N8N_", "DATAFAST_", "MONGODB_", "PROJECT_CODE"))}
    if api_key:
        env["N8N_API_KEY"] = api_key
    r = subprocess.run([sys.executable, "-I", str(DEPLOY), "--project", str(proj), "--skip-mongo", *args],
                       capture_output=True, text=True, env=env)
    return r.returncode, r.stdout + r.stderr


def repo_hashes():
    files = sorted((ROOT / "workflows").rglob("*.json")) + sorted(FIXTURE.rglob("*.json"))
    return {str(f): hashlib.sha256(f.read_bytes()).hexdigest() for f in files if ".deploy" not in f.parts}


ENV = """# no secretos, con prefijo por rama; PROJECT_CODE sin prefijo, como lo pone la plantilla (T51)
PROJECT_CODE=DEMO
LOCAL__N8N_API_URL={url}
LOCAL__N8N_BASE_URL=http://localhost:5678
LOCAL__N8N_MONGO_CRED_NAME=Mongo dummy
LOCAL__N8N_API_CRED_NAME=n8n API local
DEVELOPMENT__N8N_API_URL={url}
DEVELOPMENT__N8N_BASE_URL=http://n8n-dev.svc.cluster.local:5678
DEVELOPMENT__N8N_MONGO_CRED_NAME=Mongo dummy
DEVELOPMENT__N8N_API_CRED_NAME=n8n API local
"""

before = repo_hashes()

print("A. Rama development: primer despliegue (todo POST)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    code, out = run(proj, "--branch", "development")
    check("termina sin error", code == 0, out[-1500:])
    eh_id, eh = fake.by_name("dataFAST_ErrorHandler")
    posts = [p for m, p in fake.calls if m == "POST" and p == "/api/v1/workflows"]
    check("despliega los 6 de core + 2 ejecutores (las plantillas no)", len(fake.workflows) == 8, sorted(w["name"] for w in fake.workflows.values()))
    check("el ErrorHandler es el primero", next(iter(fake.workflows.values()))["name"] == "dataFAST_ErrorHandler")
    check("collection_management con nombre propio", fake.by_name("dataFAST_collection_management")[0] is not None)
    others = [w for w in fake.workflows.values() if "errorWorkflow" in w.get("settings", {})]
    check("errorWorkflow = ID real del ErrorHandler en todos los que lo declaran",
          others and all(w["settings"]["errorWorkflow"] == eh_id for w in others), [w["settings"]["errorWorkflow"] for w in others])
    blob = json.dumps(fake.workflows)
    check("sin el ID fijo AbgAI4dfkto9XyCU", "AbgAI4dfkto9XyCU" not in blob)
    seq = fake.by_name("dataFAST_sequential_dates_controller")[1]
    refs = [n["parameters"]["workflowId"]["value"] for n in seq["nodes"] if n["type"] == "n8n-nodes-base.executeWorkflow"]
    check("executeWorkflow apunta al ErrorHandler desplegado (D11)", refs == [eh_id], refs)
    check("URL interna del ambiente en las llamadas entre workflows", "n8n-dev.svc.cluster.local:5678/webhook/webhook-splitter" in blob)
    check("no queda la URL interna de ejemplo", "localhost:5678" not in blob)
    mongo_ids = {c["id"] for w in fake.workflows.values() for n in w["nodes"] for t, c in n.get("credentials", {}).items() if t == "mongoDb"}
    check("credencial MongoDB resuelta por nombre", mongo_ids == {"MONGO-ID-9"}, mongo_ids)
    api_ids = {c["id"] for w in fake.workflows.values() for n in w["nodes"] for t, c in n.get("credentials", {}).items() if t == "n8nApi"}
    check("credencial n8nApi resuelta por nombre", api_ids == {"API-ID-7"}, api_ids)
    eh_sched = [n for n in eh["nodes"] if n["type"].endswith(("scheduleTrigger", "gmail"))]
    check("cron desactivado también en development (decisión 2026-11-26)",
          eh_sched and all(n.get("disabled") for n in eh_sched))
    check("sin nodos de correo en los generales (el aviso espera canal en NoOp_Notify)",
          not any(n["type"].endswith("gmail") for w in fake.workflows.values() for n in w["nodes"]))
    check("activa los que tienen webhook o disparador", len(fake.active) >= 7, len(fake.active))
    result = json.loads((proj / "dataFAST" / ".deploy" / "development" / "deploy-result.json").read_text())
    check("registro con commit de dataFAST, rama y workflows",
          len(result["datafastCommit"]) == 40 and result["branch"] == "development" and len(result["workflows"]) == 8)
    check("registro con id y acción por workflow", all(w.get("id") and w["action"] == "creado" for w in result["workflows"]))
    copies = list((proj / "dataFAST" / ".deploy" / "development" / "workflows").glob("*.json"))
    check("copias parcheadas en dataFAST/.deploy/<rama>/", len(copies) == 8)
    leaked = [str(p) for p in (proj / "dataFAST" / ".deploy").rglob("*") if p.is_file() and API_KEY in p.read_text()]
    check("la API key no está en la salida ni en disco", API_KEY not in out and not leaked)

    print("B. Segundo despliegue: idempotente (PUT y reactivación)")
    n_before = len(fake.workflows)
    code, out = run(proj, "--branch", "development")
    check("termina sin error", code == 0, out[-800:])
    check("no crea workflows nuevos", len(fake.workflows) == n_before)
    check("todo por PUT", sum(1 for m, p in fake.calls[-40:] if m == "PUT") >= 8)
    check("vuelve a activarlos tras el PUT", len(fake.active) >= 7)
    fake.stop()

print("C. Rama local: además, nodos ajustados al n8n 1.89")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    add_control_v12(proj)
    code, out = run(proj, "--branch", "local")
    check("termina sin error", code == 0, out[-1500:])
    eh = fake.by_name("dataFAST_ErrorHandler")[1]
    sched = [n for w in fake.workflows.values() for n in w["nodes"] if n["type"].endswith(("scheduleTrigger", "gmail"))]
    check("schedule desactivado", sched and all(n.get("disabled") for n in sched))
    rtw = [n["typeVersion"] for w in fake.workflows.values() for n in w["nodes"] if n["type"] == "n8n-nodes-base.respondToWebhook"]
    check("respondToWebhook en 1.1 (el 1.2 del panel, bajado)", rtw and set(rtw) == {1.1}, set(rtw))
    check("URL interna local", "http://localhost:5678/webhook/webhook-splitter" in json.dumps(fake.workflows))
    fake.stop()

print("D. n8n que no lista credenciales: IDs del .env (D11)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n(list_credentials=False)
    proj = make_project(tmp, ENV.format(url=fake.url))
    code, out = run(proj, "--branch", "development")
    check("sin N8N_*_CRED_ID aborta con un mensaje claro", code == 1 and "N8N_MONGO_CRED_ID" in out, out[-400:])
    check("y no despliega nada", len(fake.workflows) == 0)
    (proj / ".env").write_text(ENV.format(url=fake.url) + "LOCAL__N8N_MONGO_CRED_ID=M1\nLOCAL__N8N_API_CRED_ID=A1\n"
                               "DEVELOPMENT__N8N_MONGO_CRED_ID=M1\nDEVELOPMENT__N8N_API_CRED_ID=A1\n")
    code, out = run(proj, "--branch", "development")
    check("con los IDs del .env despliega", code == 0 and len(fake.workflows) == 8, out[-600:])
    check("y avisa de que la API no lista credenciales", "no lista credenciales" in out)
    fake.stop()

print("E. Secretos en el .env: solo si está ignorado por git")
def git_init(proj, ignore_env):
    subprocess.run(["git", "init", "-q", str(proj)], check=True)
    (proj / ".gitignore").write_text("dataFAST/.deploy/\n" + (".env\n" if ignore_env else ""))

with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url) + f"DEVELOPMENT__N8N_API_KEY={API_KEY}\n")
    git_init(proj, ignore_env=False)
    code, out = run(proj, "--branch", "development", api_key="")
    check(".env versionado con secretos: aborta", code == 1 and "NO está ignorado por git" in out and API_KEY not in out, out[-300:])
    check("y no despliega nada", len(fake.workflows) == 0)
    (proj / ".gitignore").write_text("dataFAST/.deploy/\n.env\n")
    code, out = run(proj, "--branch", "development", api_key="")
    check(".env ignorado con la API key: despliega con ella", code == 0 and len(fake.workflows) == 8, out[-400:])
    check("y no la imprime", API_KEY not in out)
    fake.stop()

with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url) + "DEVELOPMENT__N8N_API_KEY=clave-vieja-del-env\n")
    code, out = run(proj, "--branch", "development")
    check("la variable de entorno gana al .env", code == 0 and len(fake.workflows) == 8, out[-300:])
    (proj / ".env").write_text(ENV.format(url=fake.url).replace("N8N_MONGO_CRED_NAME", "N8N_MONGODB_CRED_NAME"))
    code, out = run(proj, "--branch", "development")
    check("nombre antiguo aceptado con aviso de renombrar", code == 0 and "N8N_MONGODB_CRED_NAME es un nombre antiguo" in out, out[-300:])
    fake.stop()

print("E2. Protecciones")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    code, out = run(proj, "--branch", "quality")
    check("rama sin valores en el .env aborta", code == 1 and "QUALITY__" in out)
    code, out = run(proj, "--branch", "development", api_key="")
    check("sin N8N_API_KEY aborta", code == 1 and "N8N_API_KEY" in out)
    wf = proj / "src" / "DMS" / "01_base_demo" / "dataFAST" / "workflows" / "DEMO_DMS_01_base_demo.json"
    original = wf.read_text()
    wf.write_text(original.replace('"Code_PrepareRunning"', '"Code_PrepareRunning_editado"', 1))
    code, out = run(proj, "--branch", "development")
    check("un generado editado a mano aborta (--check)", code == 1 and "no está al día" in out, out[-400:])
    check("y no despliega nada", len(fake.workflows) == 0)
    code, out = run(proj, "--branch", "development", "--only", "process", "--skip-check")
    check("--only process sin ErrorHandler en n8n aborta", code == 1 and "ErrorHandler no está" in out, out[-300:])
    wf.write_text(original)
    fake.stop()

print("E3. Workflows del proyecto entero (dataFAST/workflows/): una plantilla de marketing")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    (proj / "dataFAST" / "workflows").mkdir(parents=True)
    shutil.copy(ROOT / "workflows" / "templates" / "marketing" / "MKT_01_processwebhook.json", proj / "dataFAST" / "workflows")
    code, out = run(proj, "--branch", "development")
    mkt = fake.by_name("MKT_01_processwebhook")[1]
    eh_id = fake.by_name("dataFAST_ErrorHandler")[0]
    check("se despliega", code == 0 and mkt is not None, out[-400:])
    blob = json.dumps(mkt or {})
    check("sin marcadores CONFIGURAR_* ni URL de ejemplo", "CONFIGURAR_" not in blob and "localhost:5678" not in blob)
    check("con el ErrorHandler real", (mkt or {}).get("settings", {}).get("errorWorkflow") == eh_id)
    fake.stop()

print("F. Dry-run: no llama a nada")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    code, out = run(proj, "--branch", "development", "--dry-run", api_key="")
    check("termina sin error y sin API key", code == 0, out[-600:])
    check("no llama a n8n", fake.calls == [])
    fake.stop()

print("G. Selección: --process / --module (un proceso o un grupo)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    code, out = run(proj, "--branch", "development")
    check("primero todo", code == 0 and len(fake.workflows) == 8, out[-400:])
    fake.calls.clear()
    code, out = run(proj, "--branch", "development", "--process", "01_base_demo")
    sent = [p for m, p in fake.calls if m in ("PUT", "POST") and "/activate" not in p]
    check("--process por nombre: termina sin error", code == 0, out[-600:])
    check("solo envía el ejecutor de ese proceso", len(sent) == 1 and fake.workflows[sent[0].rsplit("/", 1)[1]]["name"] == "DEMO_DMS_01_base_demo", sent)
    result = json.loads((proj / "dataFAST" / ".deploy" / "development" / "deploy-result.json").read_text())
    check("el registro anota la selección", result.get("selection") == ["DMS/01_base_demo"], result.get("selection"))
    fake.calls.clear()
    code, out = run(proj, "--branch", "development", "--module", "DMS")
    sent = [p for m, p in fake.calls if m in ("PUT", "POST") and "/activate" not in p]
    check("--module: los dos procesos del módulo, sin generales", code == 0 and len(sent) == 2, (sent, out[-300:]))
    code, out = run(proj, "--branch", "development", "--process", "no_existe")
    check("proceso inexistente: aborta y lista los que hay", code == 1 and "no_existe" in out and "DMS/02_resumen_demo" in out, out[-300:])
    code, out = run(proj, "--branch", "development", "--process", "01_base_demo", "--only", "general")
    check("--only general con selección: aborta", code == 1 and "no se combina" in out, out[-300:])
    wf2 = proj / "src" / "DMS" / "02_resumen_demo" / "dataFAST" / "workflows" / "DEMO_DMS_02_resumen_demo.json"
    wf2.write_text(wf2.read_text().replace('"Code_PrepareRunning"', '"Code_PrepareRunning_editado"', 1))
    code, out = run(proj, "--branch", "development", "--process", "src/DMS/01_base_demo")
    check("otro proceso desactualizado no bloquea la selección", code == 0, out[-500:])
    code, out = run(proj, "--branch", "development", "--process", "DMS/02_resumen_demo")
    check("pero el seleccionado sí se comprueba", code == 1 and "no está al día" in out, out[-300:])
    env = {k: v for k, v in os.environ.items() if not k.startswith(("N8N_", "DATAFAST_", "MONGODB_", "PROJECT_CODE"))}
    r = subprocess.run([sys.executable, "-I", str(DEPLOY), "--project", str(proj), "--branch", "development", "--dry-run",
                        "--only", "mongo", "--process", "01_base_demo"], capture_output=True, text=True, env=env)
    seeded = [l for l in r.stdout.splitlines() if "Datafastprocess upsert" in l]
    check("--only mongo con selección: siembra solo ese blueprint", r.returncode == 0 and len(seeded) == 1 and "01_base_demo" in seeded[0], r.stdout[-400:] + r.stderr[-300:])
    fake.stop()

print("H. .env con la forma de la plantilla: la URI solo en local")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url) + "LOCAL__MONGODB_URI=mongodb://localhost:27017\n")
    code, out = run(proj, "--branch", "development")
    check("un secreto definido solo en local no exige el de las demás ramas", code == 0, out[-400:])
    (proj / ".env").write_text(ENV.format(url=fake.url).replace("DEVELOPMENT__N8N_API_CRED_NAME=n8n API local\n", ""))
    code, out = run(proj, "--branch", "development")
    check("si falta una variable no secreta en la rama, aborta", code == 1 and "DEVELOPMENT__N8N_API_CRED_NAME" in out, out[-300:])
    fake.stop()

print("I. n8n con workflows anteriores al renombrado (Sidis_*)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    fake.workflows["OLD-1"] = {"name": "Sidis_dataFAS_splitter", "nodes": [], "connections": {}}
    proj = make_project(tmp, ENV.format(url=fake.url))
    code, out = run(proj, "--branch", "development")
    check("aborta y nombra los workflows viejos", code == 1 and "Sidis_dataFAS_splitter" in out and "migration-from-sidis.md" in out, out[-400:])
    check("y no despliega nada", len(fake.workflows) == 1)
    code, out = run(proj, "--branch", "development", "--allow-legacy")
    check("con --allow-legacy despliega y avisa", code == 0 and len(fake.workflows) == 9 and "nombre anterior" in out, out[-400:])
    fake.stop()

print("J. Proyecto de la plantilla (.copier-answers.yml): secretos solo del entorno (T30)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url) + f"DEVELOPMENT__N8N_API_KEY={API_KEY}\n")
    (proj / ".copier-answers.yml").write_text("_src_path: template-data-flow-automation\n")
    code, out = run(proj, "--branch", "development", api_key="")
    check("no lee la API key del archivo: aborta pidiéndola al entorno",
          code == 1 and "N8N_API_KEY" in out and "variables de entorno" in out and API_KEY not in out, out[-400:])
    check("y no despliega nada", len(fake.workflows) == 0)
    code, out = run(proj, "--branch", "development")
    check("con la API key en el entorno despliega", code == 0 and len(fake.workflows) == 8, out[-400:])
    check("y avisa de que ignora el secreto del archivo", "se ignoran N8N_API_KEY" in out, out[-400:])
    fake.stop()

print("K. Fuera de la plantilla: secreto del archivo aceptado con aviso")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url) + f"DEVELOPMENT__N8N_API_KEY={API_KEY}\n")
    code, out = run(proj, "--branch", "development", api_key="")
    check("despliega con la clave del archivo", code == 0 and len(fake.workflows) == 8, out[-400:])
    check("avisa de que mejor como variable de entorno", "mejor como variable de entorno" in out and API_KEY not in out, out[-300:])
    fake.stop()

print("L. MONGODB_URI / MONGODB_DATABASE son nombres normales (sin aviso)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url) + "LOCAL__MONGODB_DATABASE=demo\nDEVELOPMENT__MONGODB_DATABASE=demo\n")
    code, out = run(proj, "--branch", "development")
    check("sin aviso de nombre antiguo", code == 0 and "nombre antiguo" not in out, out[-300:])
    fake.stop()
sys.path.insert(0, str(ROOT / "deploy"))
import deploy as _d  # noqa: E402
with tempfile.TemporaryDirectory() as tmp:
    proj = Path(tmp)
    (proj / ".env").write_text("MONGODB_DATABASE=proyecto\nN8N_BASE_URL=http://x:1\n")
    os.environ.pop("DATAFAST_MONGO_DB", None)
    check("la base del proyecto sale de MONGODB_DATABASE", _d.Config(proj, "development", True).mongo_db == "proyecto")
    (proj / ".env").write_text("MONGODB_DATABASE=proyecto\nDATAFAST_MONGO_DB=otra\n")
    check("DATAFAST_MONGO_DB gana si dataFAST usa otra base", _d.Config(proj, "development", True).mongo_db == "otra")

print("M. N8N_VERSION <= 1.89: nodos ajustados aunque la rama no sea local")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url) + "LOCAL__N8N_VERSION=1.89.0\nDEVELOPMENT__N8N_VERSION=1.89.0\n")
    add_control_v12(proj)
    code, out = run(proj, "--branch", "development")
    rtw = {n["typeVersion"] for w in fake.workflows.values() for n in w["nodes"] if n["type"] == "n8n-nodes-base.respondToWebhook"}
    check("development contra n8n 1.89: respondToWebhook 1.1", code == 0 and rtw == {1.1}, (rtw, out[-300:]))
    fake.stop()
    fake = FakeN8n()
    proj2 = make_project(tmp + "/b", ENV.format(url=fake.url) + "LOCAL__N8N_VERSION=1.95.1\nDEVELOPMENT__N8N_VERSION=1.95.1\n")
    add_control_v12(proj2)
    code, out = run(proj2, "--branch", "development")
    rtw = {n["typeVersion"] for w in fake.workflows.values() for n in w["nodes"] if n["type"] == "n8n-nodes-base.respondToWebhook"}
    check("versión posterior: no toca versiones (núcleo 1.1, panel 1.2)", code == 0 and rtw == {1.1, 1.2}, (rtw, out[-300:]))
    fake.stop()

print("N. Panel de control: Config.baseUrl de ejemplo -> URL del ambiente")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    (proj / "dataFAST").mkdir(exist_ok=True)
    shutil.copy(ROOT / "workflows" / "templates" / "template_datafast_control.json", proj / "dataFAST" / "control.json")
    code, out = run(proj, "--branch", "development")
    ctl = next((w for w in fake.workflows.values() if any(n["name"] == "Config" for n in w["nodes"])), None)
    base = next((a["value"] for n in (ctl or {}).get("nodes", []) if n["name"] == "Config"
                 for a in n["parameters"]["assignments"]["assignments"] if a["name"] == "baseUrl"), None)
    check("baseUrl = N8N_BASE_URL/webhook", code == 0 and base == "http://n8n-dev.svc.cluster.local:5678/webhook", (base, out[-300:]))
    fake.stop()

print("P. dataFAST/.deploy/ se ignora sola (sin tocar el .gitignore del proyecto)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    subprocess.run(["git", "init", "-q", str(proj)], check=True)
    (proj / ".gitignore").write_text(".env\n")  # sin la línea dataFAST/.deploy/
    code, out = run(proj, "--branch", "development", "--dry-run", api_key="")
    check("proyecto sin la línea en su .gitignore: --dry-run pasa", code == 0, out[-400:])
    marker = proj / "dataFAST" / ".deploy" / ".gitignore"
    check("deja dataFAST/.deploy/.gitignore con una sola línea, '*'", marker.exists() and marker.read_text() == "*\n")
    st = subprocess.run(["git", "-C", str(proj), "status", "--porcelain", "--untracked-files=all"],
                        capture_output=True, text=True).stdout
    check("git status no muestra nada de dataFAST/.deploy/", "dataFAST/.deploy" not in st and "dataFAST/" in st, st)
    code, out = run(proj, "--branch", "development")
    st = subprocess.run(["git", "-C", str(proj), "status", "--porcelain", "--untracked-files=all"],
                        capture_output=True, text=True).stdout
    check("y tras un despliegue real con copias, tampoco", code == 0 and "dataFAST/.deploy" not in st, (st, out[-300:]))
    marker.write_text("# vaciado a mano\n")
    code, out = run(proj, "--branch", "development", "--dry-run", api_key="")
    check("si alguien vacía ese .gitignore, aborta (la comprobación sigue)", code == 1 and "no está ignorada por git" in out, out[-300:])
    check("y no lo reescribe", marker.read_text() == "# vaciado a mano\n")
    fake.stop()

print("Q. --only test: workflows de prueba de cada operación (OPERACIONES-N8N)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    code, out = run(proj, "--branch", "development")
    check("un despliegue completo no incluye los workflows de prueba", code == 0 and len(fake.workflows) == 8
          and not any("_test_" in w["name"] for w in fake.workflows.values()), (len(fake.workflows), out[-300:]))
    code, out = run(proj, "--branch", "development", "--only", "test")
    tests = {w["name"]: w for w in fake.workflows.values() if "_test_" in w["name"]}
    check("--only test despliega uno por operación", code == 0 and sorted(tests) == [
        "DEMO_DMS_01_base_demo_test_01_normaliza", "DEMO_DMS_01_base_demo_test_02_enriquece", "DEMO_DMS_02_resumen_demo_test_01_resume"],
          (sorted(tests), out[-300:]))
    check("y no los activa (disparador manual)", not any(i in fake.active for i, w in fake.workflows.items() if "_test_" in w["name"]))
    ex = fake.by_name("DEMO_DMS_01_base_demo")[1]
    strip = lambda n: {k: v for k, v in n.items() if k not in ("id", "position")}
    same = all(strip(next(n for n in ex["nodes"] if n["name"] == f"MongoDB_{op}"))
               == strip(next(n for n in tests[f"DEMO_DMS_01_base_demo_test_{op}"]["nodes"] if n["name"] == f"MongoDB_{op}"))
               for op in ("01_normaliza", "02_enriquece"))
    check("el nodo desplegado en la prueba es idéntico al del ejecutor, credencial incluida", same)
    code, out = run(proj, "--branch", "development", "--only", "test", "--process", "02_resumen_demo")
    check("--only test respeta --process", code == 0 and "DEMO_DMS_02_resumen_demo_test_01_resume" in out
          and "DMS_01_base_demo_test" not in out, out[-300:])
    fake.stop()

print("R. El código del proyecto delante de sus workflows (PROJECT_CODE, T51)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    code, out = run(proj, "--branch", "development", "--dry-run", api_key="")
    check("--dry-run lista el ejecutor con el código", code == 0 and "[dry-run] DEMO_DMS_01_base_demo " in out
          and "[dry-run] DEMO_DMS_02_resumen_demo " in out, out[-600:])
    code, out = run(proj, "--branch", "development", "--dry-run", "--only", "test", api_key="")
    check("--dry-run --only test lista las pruebas con el código", code == 0
          and "[dry-run] DEMO_DMS_01_base_demo_test_01_normaliza " in out, out[-600:])
    (proj / ".env").write_text(ENV.format(url=fake.url).replace("PROJECT_CODE=DEMO\n", ""))
    code, out = run(proj, "--branch", "development", "--dry-run", api_key="")
    check("sin PROJECT_CODE aborta en la comprobación (paso 0)", code == 1 and "falta PROJECT_CODE" in out, out[-400:])
    other = Path(tmp) / "variables-aparte"
    other.write_text(ENV.format(url=fake.url))
    code, out = run(proj, "--branch", "development", "--dry-run", "--env-file", str(other), api_key="")
    check("con --env-file el código sale de ese archivo", code == 0 and "[dry-run] DEMO_DMS_01_base_demo " in out, out[-400:])
    (proj / ".env").write_text(ENV.format(url=fake.url))

    fake.workflows["OLD-EX"] = {"name": "DMS_01_base_demo", "nodes": [], "connections": {}}
    fake.workflows["OLD-T"] = {"name": "DMS_01_base_demo_test_01_normaliza", "nodes": [], "connections": {}}
    code, out = run(proj, "--branch", "development")
    check("n8n con el ejecutor de nombre anterior: aborta y lo nombra", code == 1
          and "DMS_01_base_demo (ahora DEMO_DMS_01_base_demo)" in out and "--allow-legacy" in out, out[-500:])
    check("y no despliega nada", len(fake.workflows) == 2)
    code, out = run(proj, "--branch", "development", "--only", "test")
    check("--only test: la prueba de nombre anterior solo da un aviso", code == 0
          and "DMS_01_base_demo_test_01_normaliza. No tienen webhook" in out, out[-500:])
    del fake.workflows["OLD-T"]
    code, out = run(proj, "--branch", "development", "--allow-legacy")
    check("con --allow-legacy despliega y avisa", code == 0 and fake.by_name("DEMO_DMS_01_base_demo")[0]
          and "nombre anterior a T51 (--allow-legacy)" in out, out[-500:])
    fake.stop()

print("O. workflow-ids.json: IDs acumulados entre despliegues parciales")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    run(proj, "--branch", "development", "--only", "general")
    code, out = run(proj, "--branch", "development", "--only", "process")
    idx = json.loads((proj / "dataFAST" / ".deploy" / "development" / "workflow-ids.json").read_text())["workflows"]
    eh_id = fake.by_name("dataFAST_ErrorHandler")[0]
    check("tras --only process conserva el ID del ErrorHandler", code == 0 and idx.get("dataFAST_ErrorHandler", {}).get("id") == eh_id, sorted(idx))
    check("y tiene los 8", len(idx) == 8, sorted(idx))
    r = subprocess.run([sys.executable, "-I", str(DEPLOY), "--project", str(proj), "--branch", "development", "--dry-run", "--skip-mongo"],
                       capture_output=True, text=True, env={k: v for k, v in os.environ.items() if not k.startswith(("N8N_", "DATAFAST_", "MONGODB_", "PROJECT_CODE"))})
    idx2 = json.loads((proj / "dataFAST" / ".deploy" / "development" / "workflow-ids.json").read_text())["workflows"]
    check("un dry-run no lo toca", idx2 == idx)
    fake.stop()

check("los JSON versionados no cambian (repo y proyecto de prueba)", repo_hashes() == before)

print(f"\n{total - fails}/{total} comprobaciones correctas")
sys.exit(1 if fails else 0)
