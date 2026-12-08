#!/usr/bin/env python3
"""
test_dfa_deploy.py — prueba local del despliegue de dataFAST (planes INTEGRACION-DFA y N8N-MULTIPROYECTO).

Levanta un n8n FALSO en memoria (http.server en 127.0.0.1, API v1 mínima: listar/crear/actualizar/activar
workflows y listar credenciales) y corre deploy/deploy.py contra una copia de tests/proyecto_dfa en un
directorio temporal. No toca n8n real ni MongoDB (--skip-mongo; la base de control se prueba aparte con mongosh, M9).

Dos despliegues (N8N-MULTIPROYECTO): --general (generales, un collection_management por base operativa, panel y
workflows del proyecto entero) y el de procesos (sus ejecutores). Una credencial MongoDB por base.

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
ENV_NAME = "." + "env"  # el archivo de variables del proyecto copiado (nunca el del repo)
total = fails = 0
# Credenciales de las bases en el n8n falso: <PROJECT_CODE> · MongoDB · <base real>
CTL, DEMO, LCTL, LDEMO, MKT = "M-CTL", "M-DEMO", "M-LCTL", "M-LDEMO", "M-MKT"
GENERALS = ["dataFAST_ErrorHandler", "dataFAST", "dataFAST_ModuleOrchestrator", "dataFAST_splitter",
            "dataFAST_sequential_dates_controller", "dataFAST_check", "dataFAST_collection_management_demo"]
EXECUTORS = ["DEMO_DMS_01_base_demo", "DEMO_DMS_02_resumen_demo", "DEMO_DMS_03_compuesta_demo"]
ALL = len(GENERALS) + len(EXECUTORS)  # lo que dejan el general y el de procesos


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
            {"id": CTL, "name": "DEMO · MongoDB · dataFAST", "type": "mongoDb"},
            {"id": DEMO, "name": "DEMO · MongoDB · demo", "type": "mongoDb"},
            {"id": LCTL, "name": "DEMO · MongoDB · demo_dataFAST", "type": "mongoDb"},
            {"id": LDEMO, "name": "DEMO · MongoDB · demo_demo", "type": "mongoDb"},
            {"id": MKT, "name": "DEMO · MongoDB · marketing", "type": "mongoDb"},
            {"id": "API-ID-7", "name": "n8n API local", "type": "n8nApi"},
        ]
        self.next = 100
        # Respuesta de dataFAST_check (AVISOS-DESPLIEGUE, P2): lo que vio su HTTP a la API de n8n desde dentro
        self.check_reply = {"check": "dataFAST_check", "reached": True, "apiStatus": 200, "authorized": True, "error": None}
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
                if method == "POST" and path == "/webhook/datafast-check":
                    # Un webhook: sin API key. Solo responde si dataFAST_check está desplegado y activo
                    active = any(w.get("name") == "dataFAST_check" and i in fake.active for i, w in fake.workflows.items())
                    return self.reply(200, fake.check_reply) if active else self.reply(404, {"message": "not registered"})
                if self.headers.get("X-N8N-API-KEY") != API_KEY:
                    return self.reply(401, {"message": "unauthorized"})
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n)) if n else None
                if method == "GET" and path == "/api/v1/workflows":
                    # Como n8n: la lista trae los workflows enteros (nodos incluidos)
                    return self.reply(200, {"data": [{"id": i, **w} for i, w in fake.workflows.items()], "nextCursor": None})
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
                    if method == "GET" and len(parts) == 5:
                        # Como n8n 1.89.0: devuelve lo que recibió en el PUT o el POST (comprobado, AVISOS-DESPLIEGUE P4)
                        return self.reply(200, {"id": wid, **fake.workflows[wid], "active": wid in fake.active})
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

    def names(self):
        return sorted(w["name"] for w in self.workflows.values())

    def stop(self):
        self.server.shutdown()


def make_project(tmp, env_text):
    proj = Path(tmp) / "proyecto"
    shutil.copytree(FIXTURE, proj, ignore=shutil.ignore_patterns(".deploy"))
    (proj / ENV_NAME).write_text(env_text)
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


def clean_env():
    return {k: v for k, v in os.environ.items() if not k.startswith(("N8N_", "DATAFAST_", "MONGODB_", "PROJECT_CODE", "DATABASE_PREFIX"))}


def run(proj, *args, api_key=API_KEY, skip_mongo=True, extra_env=None):
    env = clean_env()
    env.update(extra_env or {})
    if api_key:
        env["N8N_API_KEY"] = api_key
    r = subprocess.run([sys.executable, "-I", str(DEPLOY), "--project", str(proj)] + (["--skip-mongo"] if skip_mongo else []) + list(args),
                       capture_output=True, text=True, env=env)
    return r.returncode, r.stdout + r.stderr


def deploy_all(proj, branch="development", *extra):
    """El despliegue general y después el de procesos: lo que antes hacía un despliegue sin opciones."""
    c1, o1 = run(proj, "--branch", branch, "--general", *extra)
    c2, o2 = run(proj, "--branch", branch, *extra)
    return (c1 or c2), o1 + "\n" + o2


def mongo_ids(wf):
    """{nodo: id de su credencial mongoDb}."""
    return {n["name"]: n["credentials"]["mongoDb"]["id"] for n in wf["nodes"] if "mongoDb" in n.get("credentials", {})}


def repo_hashes():
    files = sorted((ROOT / "workflows").rglob("*.json")) + sorted(FIXTURE.rglob("*.json"))
    return {str(f): hashlib.sha256(f.read_bytes()).hexdigest() for f in files if ".deploy" not in f.parts}


ENV = """# no secretos, con prefijo por rama; PROJECT_CODE sin prefijo, como lo pone la plantilla (T51)
PROJECT_CODE=DEMO
LOCAL__N8N_API_URL={url}
LOCAL__N8N_BASE_URL=http://localhost:5678
LOCAL__DATABASE_PREFIX=demo_
LOCAL__N8N_API_CRED_NAME=n8n API local
DEVELOPMENT__N8N_API_URL={url}
DEVELOPMENT__N8N_BASE_URL=http://n8n-dev.svc.cluster.local:5678
DEVELOPMENT__N8N_API_CRED_NAME=n8n API local
"""

before = repo_hashes()

print("A. Rama development: despliegue general y después el de procesos")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    code, out = run(proj, "--branch", "development", "--general")
    check("--general termina sin error", code == 0, out[-1500:])
    check("despliega los generales (con dataFAST_check) y un collection_management por base (demo)", fake.names() == sorted(GENERALS), fake.names())
    check("el ErrorHandler es el primero", next(iter(fake.workflows.values()))["name"] == "dataFAST_ErrorHandler")
    check("ningún ejecutor de proceso en el general", not any(n.startswith("DEMO_") for n in fake.names()))
    eh_id, eh = fake.by_name("dataFAST_ErrorHandler")
    cm = fake.by_name("dataFAST_collection_management_demo")[1]
    paths = sorted(n["parameters"]["path"] for n in cm["nodes"] if n["type"] == "n8n-nodes-base.webhook")
    check("collection_management de demo: sus rutas llevan la base", paths == ["datafast-collection-management-demo", "datafast-collection-management-demo-worker"], paths)
    check("y el controlador llama a su worker", any("/webhook/datafast-collection-management-demo-worker" in str(n["parameters"].get("url", "")) for n in cm["nodes"]))
    cm_ids = mongo_ids(cm)
    check("collection_management: Databasecollection y el borrado con la credencial de demo; Datafast* con la de control",
          cm_ids["MongoDB_FetchDatabasecollection"] == DEMO and cm_ids["MongoDB_ExecutePhysicalDelete"] == DEMO
          and cm_ids["MongoDB_AppendDeletionHistory"] == DEMO and cm_ids["MongoDB_InsertControllerLog"] == CTL
          and cm_ids["MongoDB_ReadProjectCode"] == CTL, cm_ids)
    gen_ids = {i for n in GENERALS[:5] for i in mongo_ids(fake.by_name(n)[1]).values()}
    check("los generales, solo con la credencial de control", gen_ids == {CTL}, gen_ids)
    check("aviso: la API sí lista credenciales, no se pide ningún ID", "no lista credenciales" not in out)

    code, out = run(proj, "--branch", "development")
    check("el de procesos termina sin error", code == 0, out[-1500:])
    check(f"añade solo los {len(EXECUTORS)} ejecutores", fake.names() == sorted(GENERALS + EXECUTORS), fake.names())
    ex_ids = mongo_ids(fake.by_name("DEMO_DMS_01_base_demo")[1])
    check("ejecutor: nodos de log con la de control, operaciones y borrado previo con la de demo",
          ex_ids == {"MongoDB_UpdateToRunning": CTL, "MongoDB_UpdateToCompleted": CTL, "MongoDB_MarkUnrouted": CTL,
                     "MongoDB_01_normaliza": DEMO, "MongoDB_01_normaliza_BorradoPrevio": DEMO, "MongoDB_02_enriquece": DEMO}, ex_ids)
    names = {n["credentials"]["mongoDb"]["name"] for w in fake.workflows.values() for n in w["nodes"] if "mongoDb" in n.get("credentials", {})}
    check("con el nombre de cada base", names == {"DEMO · MongoDB · dataFAST", "DEMO · MongoDB · demo"}, names)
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
    api_ids = {c["id"] for w in fake.workflows.values() for n in w["nodes"] for t, c in n.get("credentials", {}).items() if t == "n8nApi"}
    check("credencial n8nApi resuelta por nombre", api_ids == {"API-ID-7"}, api_ids)
    eh_sched = [n for n in eh["nodes"] if n["type"].endswith(("scheduleTrigger", "gmail"))]
    check("cron desactivado también en development (decisión 2026-11-26)", eh_sched and all(n.get("disabled") for n in eh_sched))
    check("activa los que tienen webhook o disparador", len(fake.active) >= 7, len(fake.active))
    result = json.loads((proj / "dataFAST" / ".deploy" / "development" / "deploy-result.json").read_text())
    check("registro del último (procesos): modo, código, base de control y bases",
          result["mode"] == "process" and result["projectCode"] == "DEMO" and result["controlDatabase"] == "dataFAST"
          and result["databases"] == {"demo": "demo"} and len(result["workflows"]) == len(EXECUTORS), {k: result.get(k) for k in ("mode", "controlDatabase", "databases")})
    check("registro con id, acción y base por workflow", all(w.get("id") and w["action"] == "creado" and w["database"] == "demo" for w in result["workflows"]))
    copies = list((proj / "dataFAST" / ".deploy" / "development" / "workflows").glob("*.json"))
    check("copias parcheadas en dataFAST/.deploy/<rama>/", len(copies) == ALL, len(copies))
    leaked = [str(p) for p in (proj / "dataFAST" / ".deploy").rglob("*") if p.is_file() and API_KEY in p.read_text()]
    check("la API key no está en la salida ni en disco", API_KEY not in out and not leaked)

    print("B. Segundo despliegue: no sube lo que no cambió (AVISOS-DESPLIEGUE, P4)")
    n_before, active_before = len(fake.workflows), set(fake.active)
    fake.calls.clear()
    code, out = deploy_all(proj)
    res = json.loads((proj / "dataFAST" / ".deploy" / "development" / "deploy-result.json").read_text())
    check("termina sin error", code == 0, out[-800:])
    check("no crea workflows nuevos", len(fake.workflows) == n_before)
    check("nada cambió: ningún PUT ni activación (el versionId no cambiaría)", not any(m == "PUT" or p.endswith("/activate") for m, p in fake.calls)
          and fake.active == active_before, [c for c in fake.calls if c[0] != "GET"])
    check("el registro y la salida dicen sin cambios", all(w["action"] == "sin cambios" for w in res["workflows"])
          and out.count("→ sin cambios") == ALL, out[-600:])
    # Un cambio hecho en n8n (un parámetro editado a mano): solo ese se vuelve a subir, y se reactiva
    wid, wf = fake.by_name("DEMO_DMS_02_resumen_demo")
    wf["nodes"][0]["parameters"]["editado_a_mano"] = True
    fake.calls.clear()
    code, out = deploy_all(proj)
    puts = [p for m, p in fake.calls if m == "PUT"]
    check("un workflow que difiere: solo ese por PUT, y vuelve a estar activo", code == 0 and puts == [f"/api/v1/workflows/{wid}"]
          and wid in fake.active and "editado_a_mano" not in json.dumps(fake.workflows[wid]), (puts, out[-300:]))
    # Igual pero inactivo (alguien lo desactivó): no se sube, solo se activa
    wid = fake.by_name("DEMO_DMS_01_base_demo")[0]
    fake.active.discard(wid)
    fake.calls.clear()
    code, out = deploy_all(proj)
    check("igual pero inactivo: solo se activa", code == 0 and not any(m == "PUT" for m, _ in fake.calls)
          and ("POST", f"/api/v1/workflows/{wid}/activate") in fake.calls and wid in fake.active, [c for c in fake.calls if c[0] != "GET"])
    fake.calls.clear()
    code, out = deploy_all(proj, "development", "--force")
    check("--force sube todo igual y lo reactiva", code == 0 and sum(1 for m, _ in fake.calls if m == "PUT") == ALL
          and all(fake.by_name(n)[0] in fake.active for n in EXECUTORS), out[-400:])
    fake.stop()

print("C. Rama local: bases con el prefijo del proyecto y nodos ajustados al n8n 1.89")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    add_control_v12(proj)
    code, out = deploy_all(proj, "local")
    check("termina sin error", code == 0, out[-1500:])
    ids = {i for w in fake.workflows.values() for i in mongo_ids(w).values()}
    check("credenciales de demo_dataFAST y demo_demo", ids == {LCTL, LDEMO}, ids)
    check("la salida dice la base de control real", "base de control: demo_dataFAST" in out)
    sched = [n for w in fake.workflows.values() for n in w["nodes"] if n["type"].endswith(("scheduleTrigger", "gmail"))]
    check("schedule desactivado", sched and all(n.get("disabled") for n in sched))
    rtw = [n["typeVersion"] for w in fake.workflows.values() for n in w["nodes"] if n["type"] == "n8n-nodes-base.respondToWebhook"]
    check("respondToWebhook en 1.1 (el 1.2 del panel, bajado)", rtw and set(rtw) == {1.1}, set(rtw))
    check("URL interna local", "http://localhost:5678/webhook/webhook-splitter" in json.dumps(fake.workflows))
    (proj / ENV_NAME).write_text(ENV.format(url=fake.url).replace("LOCAL__DATABASE_PREFIX=demo_\n", ""))
    code, out = run(proj, "--branch", "local", "--dry-run", api_key="")
    check("local sin LOCAL__DATABASE_PREFIX: aborta y lo pide", code == 1 and "falta LOCAL__DATABASE_PREFIX" in out, out[-300:])
    fake.stop()

print("D. n8n que no lista credenciales (1.89): N8N_MONGO_CRED_ID_<BASE> y comprobación cruzada")
IDS = ("LOCAL__N8N_MONGO_CRED_ID_DATAFAST=L1\nLOCAL__N8N_MONGO_CRED_ID_DEMO=L2\nLOCAL__N8N_API_CRED_ID=A1\n"
       "DEVELOPMENT__N8N_MONGO_CRED_ID_DATAFAST=M1\nDEVELOPMENT__N8N_MONGO_CRED_ID_DEMO=M2\nDEVELOPMENT__N8N_API_CRED_ID=A1\n")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n(list_credentials=False)
    proj = make_project(tmp, ENV.format(url=fake.url) + "LOCAL__N8N_API_CRED_ID=A1\nDEVELOPMENT__N8N_API_CRED_ID=A1\n")
    code, out = run(proj, "--branch", "development", "--general")
    check("sin los IDs aborta y dice qué credencial crear y qué variable rellenar", code == 1
          and "falta la credencial de la base dataFAST: créala en n8n con el nombre «DEMO · MongoDB · dataFAST» y pon su ID en DEVELOPMENT__N8N_MONGO_CRED_ID_DATAFAST" in out
          and "DEVELOPMENT__N8N_MONGO_CRED_ID_DEMO" in out, out[-700:])
    check("y no despliega nada", len(fake.workflows) == 0)
    (proj / ENV_NAME).write_text(ENV.format(url=fake.url) + IDS)
    code, out = deploy_all(proj)
    check("con los IDs del .env despliega", code == 0 and len(fake.workflows) == ALL, out[-600:])
    check("cada base con su ID", {i for w in fake.workflows.values() for i in mongo_ids(w).values()} == {"M1", "M2"})
    check("y avisa de que la API no lista credenciales", "no lista credenciales" in out)
    fake.workflows["OTRO"] = {"name": "otro_del_proyecto", "nodes": [{"name": "Mongo", "type": "n8n-nodes-base.mongoDb",
                              "credentials": {"mongoDb": {"id": "M2", "name": "DEMO · MongoDB · dataFAST"}}}], "connections": {}}
    code, out = run(proj, "--branch", "development")
    check("un ID que ese n8n usa con el nombre de otra base: aborta", code == 1 and "ese ID es el de otra base" in out
          and "DEVELOPMENT__N8N_MONGO_CRED_ID_DEMO" in out, out[-500:])
    fake.workflows["OTRO"]["nodes"][0]["credentials"]["mongoDb"] = {"id": "M2", "name": "Mongo de siempre"}
    code, out = run(proj, "--branch", "development")
    check("con un nombre anterior a N8N-MULTIPROYECTO: despliega y avisa de renombrarla", code == 0
          and "con un nombre anterior, renómbrala en n8n a «DEMO · MongoDB · demo»" in out, out[-500:])
    # AJUSTES-PILOTO, P5: el aviso dice qué despliegue quita el nombre viejo de cada workflow que lo guarda
    for name in ("dataFAST_collection_management_demo", "DEMO_DMS_01_base_demo"):
        for node in fake.by_name(name)[1]["nodes"]:
            if (node.get("credentials") or {}).get("mongoDb", {}).get("id") == "M2":
                node["credentials"]["mongoDb"]["name"] = "Mongo de siempre"
    code, out = run(proj, "--branch", "development", "--process", "02_resumen_demo")
    check("el aviso dice que se repite el general y que se va cuando ningún workflow guarde el nombre viejo", code == 0
          and "y repite el despliegue general" in out and "el aviso se va cuando ningún workflow de ese n8n guarde el nombre viejo" in out, out[-900:])
    check("y nombra qué despliegue lo quita de cada workflow", "el despliegue general (--general) lo cambia en dataFAST_collection_management_demo" in out
          and "(--process src/DMS/01_base_demo) lo cambia en DEMO_DMS_01_base_demo; el general no toca los ejecutores" in out
          and "no son de dataFAST y lo guardan hasta que se abran y guarden en n8n: otro_del_proyecto" in out, out[-900:])
    code, out = run(proj, "--branch", "development")
    check("lo que el despliegue en curso escribe sale como ya cambiado", code == 0
          and "este despliegue ya lo cambia en DEMO_DMS_01_base_demo" in out, out[-900:])
    code, out = run(proj, "--branch", "development", "--general")
    code, out = run(proj, "--branch", "development")
    check("tras el general y los procesos solo queda el workflow ajeno", code == 0 and "lo cambia en" not in out.split("AVISO")[-1]
          and "otro_del_proyecto" in out, out[-600:])
    del fake.workflows["OTRO"]
    code, out = run(proj, "--branch", "development")
    check("sin ningún workflow con el nombre viejo, sin aviso", code == 0 and "nombre anterior" not in out, out[-400:])
    (proj / ENV_NAME).write_text(ENV.format(url=fake.url) + IDS.replace("DEVELOPMENT__N8N_MONGO_CRED_ID_DEMO=M2", "DEVELOPMENT__N8N_MONGO_CRED_ID_DEMO=M1"))
    code, out = run(proj, "--branch", "development")
    check("el mismo ID para dos bases: aborta", code == 1 and "tienen el mismo ID" in out, out[-400:])
    (proj / ENV_NAME).write_text(ENV.format(url=fake.url) + IDS + "DEVELOPMENT__N8N_MONGO_CRED_ID=VIEJO\nLOCAL__N8N_MONGO_CRED_ID=VIEJO\n")
    code, out = run(proj, "--branch", "development")
    check("N8N_MONGO_CRED_ID sin base: se ignora con aviso", code == 0 and "N8N_MONGO_CRED_ID ya no se usa" in out, out[-400:])
    fake.stop()
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url) + IDS.replace("M1", "NO-EXISTE"))
    code, out = run(proj, "--branch", "development", "--general")
    check("n8n que lista: el nombre manda sobre la variable", code == 0 and {i for w in fake.workflows.values() for i in mongo_ids(w).values()} == {CTL, DEMO}, out[-400:])
    fake.credentials = [c for c in fake.credentials if c["id"] != CTL]
    code, out = run(proj, "--branch", "development")
    check("n8n que lista y un ID que no existe: aborta", code == 1 and "ese n8n no tiene ninguna credencial con ese ID" in out, out[-400:])
    fake.stop()

print("E. Secretos en el .env: solo si está ignorado por git")
def git_init(proj, ignore_env):
    subprocess.run(["git", "init", "-q", str(proj)], check=True)
    (proj / ".gitignore").write_text("dataFAST/.deploy/\n" + (ENV_NAME + "\n" if ignore_env else ""))

with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url) + f"DEVELOPMENT__N8N_API_KEY={API_KEY}\n")
    git_init(proj, ignore_env=False)
    code, out = run(proj, "--branch", "development", "--general", api_key="")
    check(".env versionado con secretos: aborta", code == 1 and "NO está ignorado por git" in out and API_KEY not in out, out[-300:])
    check("y no despliega nada", len(fake.workflows) == 0)
    (proj / ".gitignore").write_text("dataFAST/.deploy/\n" + ENV_NAME + "\n")
    code, out = run(proj, "--branch", "development", "--general", api_key="")
    check(".env ignorado con la API key: despliega con ella", code == 0 and len(fake.workflows) == len(GENERALS), out[-400:])
    check("y no la imprime", API_KEY not in out)
    fake.stop()

with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url) + "DEVELOPMENT__N8N_API_KEY=clave-vieja-del-env\n")
    code, out = run(proj, "--branch", "development", "--general")
    check("la variable de entorno gana al .env", code == 0 and len(fake.workflows) == len(GENERALS), out[-300:])
    fake.stop()

print("E2. Protecciones")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    code, out = run(proj, "--branch", "quality")
    check("rama sin valores en el .env aborta", code == 1 and "QUALITY__" in out)
    code, out = run(proj, "--branch", "development", api_key="")
    check("sin N8N_API_KEY aborta", code == 1 and "N8N_API_KEY" in out)
    code, out = run(proj, "--branch", "development")
    check("procesos sin los generales en ese n8n: aborta y pide --general", code == 1 and "falta el despliegue general" in out
          and "--general" in out, out[-400:])
    check("y no despliega nada", len(fake.workflows) == 0)
    wf = proj / "src" / "DMS" / "01_base_demo" / "dataFAST" / "workflows" / "DEMO_DMS_01_base_demo.json"
    original = wf.read_text()
    wf.write_text(original.replace('"Code_PrepareRunning"', '"Code_PrepareRunning_editado"', 1))
    code, out = run(proj, "--branch", "development", "--general")
    check("un generado editado a mano aborta (--check)", code == 1 and "no está al día" in out, out[-400:])
    check("y no despliega nada", len(fake.workflows) == 0)
    wf.write_text(original)
    code, out = run(proj, "--branch", "development", "--general", "--process", "01_base_demo")
    check("--general con --process: aborta", code == 1 and "no se combina" in out, out[-300:])
    code, out = run(proj, "--branch", "development", "--general", "--only", "test")
    check("--general con --only test: aborta", code == 1 and "no se combina" in out, out[-300:])
    fake.stop()

print("E3. Workflows del proyecto entero (dataFAST/workflows/): declaran su base si tienen nodos operativos")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    (proj / "dataFAST" / "workflows").mkdir(parents=True)
    shutil.copy(ROOT / "workflows" / "templates" / "marketing" / "MKT_01_processwebhook.json", proj / "dataFAST" / "workflows")
    code, out = run(proj, "--branch", "development", "--general")
    check("sin declarar su base: aborta y dice qué línea falta", code == 1 and "dataFAST/workflows.yaml" in out
          and "MKT_01_processwebhook: <base>" in out, out[-500:])
    check("y no despliega nada", len(fake.workflows) == 0)
    (proj / "dataFAST" / "workflows.yaml").write_text("# base operativa de cada workflow del proyecto entero\nMKT_01_processwebhook: marketing  # la del módulo de marketing\n")
    code, out = run(proj, "--branch", "development", "--general")
    mkt = fake.by_name("MKT_01_processwebhook")[1]
    eh_id = fake.by_name("dataFAST_ErrorHandler")[0]
    check("declarada: se despliega en el general", code == 0 and mkt is not None, out[-400:])
    ids = mongo_ids(mkt or {"nodes": []})
    check("sus nodos operativos con la credencial de marketing, los de control con la de control",
          set(ids.values()) == {CTL, MKT} and ids.get("MongoDB_InsertControllerLog") == CTL and ids.get("MongoDB_AtomicServerSideLock") == MKT, ids)
    blob = json.dumps(mkt or {})
    check("sin marcadores CONFIGURAR_* ni URL de ejemplo", "CONFIGURAR_" not in blob and "localhost:5678" not in blob)
    check("con el ErrorHandler real", (mkt or {}).get("settings", {}).get("errorWorkflow") == eh_id)
    check("no hay collection_management de marketing (solo los de los módulos)", fake.by_name("dataFAST_collection_management_marketing")[0] is None)
    fake.stop()

print("F. Dry-run: no llama a nada")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    code, out = run(proj, "--branch", "development", "--general", "--dry-run", api_key="")
    check("--general --dry-run termina sin error y sin API key", code == 0 and "[dry-run] dataFAST_collection_management_demo " in out, out[-600:])
    check("muestra la credencial de cada base", "«DEMO · MongoDB · dataFAST» id=<por resolver>" in out and "«DEMO · MongoDB · demo» id=<por resolver>" in out, out[-600:])
    code, out = run(proj, "--branch", "development", "--dry-run", api_key="")
    check("procesos --dry-run termina sin error", code == 0, out[-600:])
    check("no llama a n8n", fake.calls == [])
    fake.stop()

print("G. Selección: --process / --module (un proceso o un grupo)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    code, out = deploy_all(proj)
    check("primero todo", code == 0 and len(fake.workflows) == ALL, out[-400:])
    fake.calls.clear()
    code, out = run(proj, "--branch", "development", "--process", "01_base_demo")
    result = json.loads((proj / "dataFAST" / ".deploy" / "development" / "deploy-result.json").read_text())
    # Lo que tocó cada despliegue, por su registro: lo que no cambió no se sube (AVISOS-DESPLIEGUE, P4)
    sent = [w["name"] for w in result["workflows"]]
    check("--process por nombre: termina sin error", code == 0, out[-600:])
    check("solo despliega el ejecutor de ese proceso", sent == ["DEMO_DMS_01_base_demo"], sent)
    check("el registro anota la selección", result.get("selection") == ["DMS/01_base_demo"], result.get("selection"))
    fake.calls.clear()
    code, out = run(proj, "--branch", "development", "--module", "DMS")
    sent = sorted(w["name"] for w in json.loads((proj / "dataFAST" / ".deploy" / "development" / "deploy-result.json").read_text())["workflows"])
    check("--module: los procesos del módulo, sin generales", code == 0 and sent == EXECUTORS, (sent, out[-300:]))
    code, out = run(proj, "--branch", "development", "--process", "no_existe")
    check("proceso inexistente: aborta y lista los que hay", code == 1 and "no_existe" in out and "DMS/02_resumen_demo" in out, out[-300:])
    code, out = run(proj, "--branch", "development", "--process", "01_base_demo", "--only", "general")
    check("--only general (nombre anterior de --general) con selección: aborta", code == 1 and "no se combina" in out, out[-300:])
    wf2 = proj / "src" / "DMS" / "02_resumen_demo" / "dataFAST" / "workflows" / "DEMO_DMS_02_resumen_demo.json"
    wf2.write_text(wf2.read_text().replace('"Code_PrepareRunning"', '"Code_PrepareRunning_editado"', 1))
    code, out = run(proj, "--branch", "development", "--process", "src/DMS/01_base_demo")
    check("otro proceso desactualizado no bloquea la selección", code == 0, out[-500:])
    code, out = run(proj, "--branch", "development", "--process", "DMS/02_resumen_demo")
    check("pero el seleccionado sí se comprueba", code == 1 and "no está al día" in out, out[-300:])
    code, out = run(proj, "--branch", "development", "--dry-run", "--only", "mongo", "--process", "01_base_demo", skip_mongo=False, api_key="")
    seeded = [ln for ln in out.splitlines() if "Datafastprocess upsert" in ln]
    check("--only mongo con selección: siembra solo ese blueprint, con su base", code == 0 and len(seeded) == 1
          and "01_base_demo" in seeded[0] and "database=demo" in seeded[0], out[-400:])
    fake.stop()

print("H. .env con la forma de la plantilla: la URI solo en local")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url) + "LOCAL__MONGODB_URI=mongodb://localhost:27017\n")
    code, out = run(proj, "--branch", "development", "--general")
    check("un secreto definido solo en local no exige el de las demás ramas", code == 0, out[-400:])
    (proj / ENV_NAME).write_text(ENV.format(url=fake.url).replace("DEVELOPMENT__N8N_API_CRED_NAME=n8n API local\n", ""))
    code, out = run(proj, "--branch", "development", "--general")
    check("si falta una variable no secreta en la rama, aborta", code == 1 and "DEVELOPMENT__N8N_API_CRED_NAME" in out, out[-300:])
    fake.stop()

print("I. n8n con workflows anteriores al renombrado (Sidis_*)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    fake.workflows["OLD-1"] = {"name": "Sidis_dataFAS_splitter", "nodes": [], "connections": {}}
    proj = make_project(tmp, ENV.format(url=fake.url))
    code, out = run(proj, "--branch", "development", "--general")
    check("aborta y nombra los workflows viejos", code == 1 and "Sidis_dataFAS_splitter" in out and "migration-from-sidis.md" in out, out[-400:])
    check("y no despliega nada", len(fake.workflows) == 1)
    code, out = run(proj, "--branch", "development", "--general", "--allow-legacy")
    check("con --allow-legacy despliega y avisa", code == 0 and len(fake.workflows) == len(GENERALS) + 1 and "nombre anterior" in out, out[-400:])
    fake.stop()

print("J. Proyecto de la plantilla (.copier-answers.yml): secretos solo del entorno (T30)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url) + f"DEVELOPMENT__N8N_API_KEY={API_KEY}\n")
    (proj / ".copier-answers.yml").write_text("_src_path: template-data-flow-automation\n")
    code, out = run(proj, "--branch", "development", "--general", api_key="")
    check("no lee la API key del archivo: aborta pidiéndola al entorno",
          code == 1 and "N8N_API_KEY" in out and "variables de entorno" in out and API_KEY not in out, out[-400:])
    check("y no despliega nada", len(fake.workflows) == 0)
    code, out = run(proj, "--branch", "development", "--general")
    check("con la API key en el entorno despliega", code == 0 and len(fake.workflows) == len(GENERALS), out[-400:])
    check("y avisa de que ignora el secreto del archivo", "se ignoran N8N_API_KEY" in out, out[-400:])
    fake.stop()

print("K. Fuera de la plantilla: secreto del archivo aceptado con aviso")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url) + f"DEVELOPMENT__N8N_API_KEY={API_KEY}\n")
    code, out = run(proj, "--branch", "development", "--general", api_key="")
    check("despliega con la clave del archivo", code == 0 and len(fake.workflows) == len(GENERALS), out[-400:])
    check("avisa de que mejor como variable de entorno", "mejor como variable de entorno" in out and API_KEY not in out, out[-300:])
    fake.stop()

print("L. Bases: MONGODB_DATABASE y DATAFAST_MONGO_DB dejan de usarse; prefijo solo en local")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url) + "LOCAL__MONGODB_DATABASE=demo_dummy\nDEVELOPMENT__MONGODB_DATABASE=demo\nDATAFAST_MONGO_DB=otra\n")
    code, out = run(proj, "--branch", "development", "--general")
    check("se ignoran con aviso", code == 0 and "MONGODB_DATABASE ya no se usa" in out and "DATAFAST_MONGO_DB ya no se usa" in out, out[-500:])
    fake.stop()
sys.path.insert(0, str(ROOT / "deploy"))
import deploy as _d  # noqa: E402
with tempfile.TemporaryDirectory() as tmp:
    proj = Path(tmp)
    (proj / ENV_NAME).write_text("PROJECT_CODE=SB7\nLOCAL__N8N_BASE_URL=http://x:1\nLOCAL__DATABASE_PREFIX=piloto_suiche7b_\n"
                                 "DEVELOPMENT__N8N_BASE_URL=http://y:1\n")
    for k in ("DATABASE_PREFIX", "PROJECT_CODE"):
        os.environ.pop(k, None)
    loc, dev = _d.Config(proj, "local", True), _d.Config(proj, "development", True)
    check("local: base de control con el prefijo", loc.control_db == "piloto_suiche7b_dataFAST" and loc.real_db("bdv") == "piloto_suiche7b_bdv")
    check("development: sin prefijo", dev.control_db == "dataFAST" and dev.real_db("bdv") == "bdv")
    check("nombre de la credencial con la base real (decisión 2)", _d.mongo_cred_name(loc, "bdv") == "SB7 · MongoDB · piloto_suiche7b_bdv"
          and _d.mongo_cred_name(dev, "dataFAST") == "SB7 · MongoDB · dataFAST")
    check("variable del ID: nombre lógico en mayúsculas", _d.mongo_cred_var("dataFAST") == "N8N_MONGO_CRED_ID_DATAFAST"
          and _d.mongo_cred_var("pagos-2") == "N8N_MONGO_CRED_ID_PAGOS_2")
    (proj / ENV_NAME).write_text("PROJECT_CODE=SB7\nDATABASE_PREFIX=x_\n")
    cfg = _d.Config(proj, "development", True)
    check("DATABASE_PREFIX fuera de local: se ignora con aviso", cfg.control_db == "dataFAST" and any("solo de local" in w for w in cfg.alias_warnings))
    try:
        _d.Config(proj, "development", True).real_db("x" * 70)
        check("una base de más de 63 bytes: error", False)
    except _d.DeployError:
        check("una base de más de 63 bytes: error", True)

print("M. N8N_VERSION <= 1.89: nodos ajustados aunque la rama no sea local")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url) + "LOCAL__N8N_VERSION=1.89.0\nDEVELOPMENT__N8N_VERSION=1.89.0\n")
    add_control_v12(proj)
    code, out = run(proj, "--branch", "development", "--general")
    rtw = {n["typeVersion"] for w in fake.workflows.values() for n in w["nodes"] if n["type"] == "n8n-nodes-base.respondToWebhook"}
    check("development contra n8n 1.89: respondToWebhook 1.1", code == 0 and rtw == {1.1}, (rtw, out[-300:]))
    fake.stop()
    fake = FakeN8n()
    proj2 = make_project(tmp + "/b", ENV.format(url=fake.url) + "LOCAL__N8N_VERSION=1.95.1\nDEVELOPMENT__N8N_VERSION=1.95.1\n")
    add_control_v12(proj2)
    code, out = run(proj2, "--branch", "development", "--general")
    rtw = {n["typeVersion"] for w in fake.workflows.values() for n in w["nodes"] if n["type"] == "n8n-nodes-base.respondToWebhook"}
    check("versión posterior: no toca versiones (núcleo 1.1, panel 1.2)", code == 0 and rtw == {1.1, 1.2}, (rtw, out[-300:]))
    fake.stop()

print("N. Panel de control: va en el general; Config.baseUrl de ejemplo -> URL del ambiente")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    (proj / "dataFAST").mkdir(exist_ok=True)
    shutil.copy(ROOT / "workflows" / "templates" / "template_datafast_control.json", proj / "dataFAST" / "control.json")
    code, out = run(proj, "--branch", "development", "--general")
    ctl = next((w for w in fake.workflows.values() if any(n["name"] == "Config" for n in w["nodes"])), None)
    base = next((a["value"] for n in (ctl or {}).get("nodes", []) if n["name"] == "Config"
                 for a in n["parameters"]["assignments"]["assignments"] if a["name"] == "baseUrl"), None)
    check("baseUrl = N8N_BASE_URL/webhook", code == 0 and base == "http://n8n-dev.svc.cluster.local:5678/webhook", (base, out[-300:]))
    check("solo nodos de control: no necesita declarar base", set(mongo_ids(ctl or {"nodes": []}).values()) == {CTL})
    code, out = run(proj, "--branch", "development")
    check("el de procesos no lo vuelve a enviar", code == 0 and "control" not in " ".join(l for l in out.splitlines() if "[OK]" in l), out[-300:])
    fake.stop()

print("P. dataFAST/.deploy/ se ignora sola (sin tocar el .gitignore del proyecto)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    subprocess.run(["git", "init", "-q", str(proj)], check=True)
    (proj / ".gitignore").write_text(ENV_NAME + "\n")  # sin la línea dataFAST/.deploy/
    code, out = run(proj, "--branch", "development", "--dry-run", api_key="")
    check("proyecto sin la línea en su .gitignore: --dry-run pasa", code == 0, out[-400:])
    marker = proj / "dataFAST" / ".deploy" / ".gitignore"
    check("deja dataFAST/.deploy/.gitignore con una sola línea, '*'", marker.exists() and marker.read_text() == "*\n")
    st = subprocess.run(["git", "-C", str(proj), "status", "--porcelain", "--untracked-files=all"],
                        capture_output=True, text=True).stdout
    check("git status no muestra nada de dataFAST/.deploy/", "dataFAST/.deploy" not in st and "src/" in st, st)
    code, out = deploy_all(proj)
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
    code, out = run(proj, "--branch", "development", "--only", "test")
    tests = {w["name"]: w for w in fake.workflows.values() if "_test_" in w["name"]}
    check("--only test no necesita los generales y despliega uno por operación", code == 0 and sorted(tests) == [
        "DEMO_DMS_01_base_demo_test_01_normaliza", "DEMO_DMS_01_base_demo_test_02_enriquece", "DEMO_DMS_02_resumen_demo_test_01_resume",
        "DEMO_DMS_03_compuesta_demo_test_01_convierte"],
          (sorted(tests), out[-300:]))
    check("y no los activa (disparador manual)", not any(i in fake.active for i, w in fake.workflows.items() if "_test_" in w["name"]))
    t_ids = mongo_ids(tests["DEMO_DMS_01_base_demo_test_01_normaliza"])
    check("la prueba: operación y borrado previo con la credencial de demo", t_ids == {"MongoDB_01_normaliza": DEMO, "MongoDB_01_normaliza_BorradoPrevio": DEMO}, t_ids)
    code, out = deploy_all(proj)
    check("un despliegue completo no incluye los workflows de prueba", code == 0 and len([n for n in fake.names() if "_test_" not in n]) == ALL, out[-300:])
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
    (proj / ENV_NAME).write_text(ENV.format(url=fake.url).replace("PROJECT_CODE=DEMO\n", ""))
    code, out = run(proj, "--branch", "development", "--dry-run", api_key="")
    check("sin PROJECT_CODE aborta", code == 1 and "falta PROJECT_CODE" in out, out[-400:])
    other = Path(tmp) / "variables-aparte"
    other.write_text(ENV.format(url=fake.url))
    code, out = run(proj, "--branch", "development", "--dry-run", "--env-file", str(other), api_key="")
    check("con --env-file el código sale de ese archivo", code == 0 and "[dry-run] DEMO_DMS_01_base_demo " in out, out[-400:])
    # AJUSTES-PILOTO, P6: sin PROJECT_CODE en el archivo de variables, el de .copier-answers.yml
    (proj / ".copier-answers.yml").write_text("_commit: abc1234\nproject_code: DEMO\n")
    code, out = run(proj, "--branch", "development", "--dry-run", api_key="")
    check("sin PROJECT_CODE en el archivo: lo toma de .copier-answers.yml", code == 0 and "proyecto DEMO" in out
          and "[dry-run] DEMO_DMS_01_base_demo " in out, out[-500:])
    (proj / ENV_NAME).write_text(ENV.format(url=fake.url).replace("PROJECT_CODE=DEMO", "PROJECT_CODE=SB7"))
    code, out = run(proj, "--branch", "development", "--dry-run", api_key="")
    check("el archivo y .copier-answers.yml distintos: aborta y nombra los dos", code == 1
          and "PROJECT_CODE=SB7 y .copier-answers.yml dice project_code: DEMO" in out, out[-400:])
    (proj / ".copier-answers.yml").unlink()
    (proj / ENV_NAME).write_text(ENV.format(url=fake.url))
    run(proj, "--branch", "development", "--general")

    fake.workflows["OLD-EX"] = {"name": "DMS_01_base_demo", "nodes": [], "connections": {}}
    fake.workflows["OLD-T"] = {"name": "DMS_01_base_demo_test_01_normaliza", "nodes": [], "connections": {}}
    n = len(fake.workflows)
    code, out = run(proj, "--branch", "development")
    check("n8n con el ejecutor de nombre anterior: aborta y lo nombra", code == 1
          and "DMS_01_base_demo (ahora DEMO_DMS_01_base_demo)" in out and "--allow-legacy" in out, out[-500:])
    check("y no despliega nada", len(fake.workflows) == n)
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
    run(proj, "--branch", "development", "--general")
    code, out = run(proj, "--branch", "development", "--only", "process")
    idx = json.loads((proj / "dataFAST" / ".deploy" / "development" / "workflow-ids.json").read_text())["workflows"]
    eh_id = fake.by_name("dataFAST_ErrorHandler")[0]
    check("tras --only process conserva el ID del ErrorHandler", code == 0 and idx.get("dataFAST_ErrorHandler", {}).get("id") == eh_id, sorted(idx))
    check(f"y tiene los {ALL}", len(idx) == ALL, sorted(idx))
    run(proj, "--branch", "development", "--dry-run", api_key="")
    idx2 = json.loads((proj / "dataFAST" / ".deploy" / "development" / "workflow-ids.json").read_text())["workflows"]
    check("un dry-run no lo toca", idx2 == idx)
    fake.stop()

print("S. La base operativa de cada proceso (module.yaml)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    dp = proj / "src" / "DMS" / "01_base_demo" / "dataFAST" / "Datafastprocess.json"
    docs = json.loads(dp.read_text())
    docs[0].pop("database")
    dp.write_text(json.dumps(docs))
    code, out = run(proj, "--branch", "development", "--dry-run", "--skip-check", api_key="")
    check("un Datafastprocess.json sin database: aborta y pide declararla y regenerar", code == 1
          and "no tiene database" in out and "module.yaml" in out, out[-400:])
    docs[0]["database"], docs[0]["processType"] = "demo", "CollectionManagement"
    dp.write_text(json.dumps(docs))
    code, out = run(proj, "--branch", "development", "--dry-run", "--skip-check", "--only", "mongo", skip_mongo=False, api_key="")
    check("un CollectionManagement llama a la copia de su base", code == 0
          and "webhookUrl=http://n8n-dev.svc.cluster.local:5678/webhook/datafast-collection-management-demo" in out, out[-400:])
    docs[0]["processType"], docs[0]["projectCode"] = "DailyExecution", "OTRO"
    dp.write_text(json.dumps(docs))
    code, out = run(proj, "--branch", "development", "--dry-run", "--skip-check", "--only", "mongo", skip_mongo=False, api_key="")
    check("un blueprint con otro projectCode: aborta", code == 1 and "no es el PROJECT_CODE" in out, out[-400:])
    fake.stop()

print("T. --migrate-control: copia de la base vieja a la de control")
with tempfile.TemporaryDirectory() as tmp:
    proj = make_project(tmp, ENV.format(url="http://127.0.0.1:9"))
    code, out = run(proj, "--branch", "local", "--migrate-control", api_key="", skip_mongo=False)
    check("sin --from: aborta y explica", code == 1 and "necesita --from" in out, out[-300:])
    code, out = run(proj, "--branch", "local", "--migrate-control", "--from", "demo_dummy", "--dry-run", api_key="", skip_mongo=False)
    check("--dry-run: dice de dónde a dónde y no conecta", code == 0 and "de demo_dummy a demo_dataFAST" in out
          and "Databasecollection a: demo_demo" in out and "no se conecta" in out, out[-400:])
    check("por defecto solo cuenta", "SOLO CUENTA" in out)
    code, out = run(proj, "--branch", "local", "--migrate-control", "--from", "demo_dataFAST", "--dry-run", api_key="", skip_mongo=False)
    check("--from la propia base de control: solo marca sus documentos sin projectCode", code == 0
          and "es la propia base de control: solo marca con DEMO" in out, out[-300:])
    code, out = run(proj, "--branch", "local", "--migrate-control", "--from", "mal.nombre", "--dry-run", api_key="", skip_mongo=False)
    check("--from con un nombre de base no válido: aborta", code == 1 and "no es un nombre de base válido" in out, out[-300:])

    # mongosh falso (AJUSTES-PILOTO, P2): apunta qué script ejecuta y en qué orden; FAKE_MISSING = colecciones que faltan
    bindir = Path(tmp) / "bin"
    bindir.mkdir()
    calls = Path(tmp) / "mongosh-calls.txt"
    (bindir / "mongosh").write_text(
        "#!/usr/bin/env python3\nimport json, os, sys\n"
        "f = sys.argv[sys.argv.index('--file') + 1]\nname = os.path.basename(f)\n"
        f"open({str(calls)!r}, 'a').write(name + '\\n')\n"
        f"open({str(calls)!r} + '.eval', 'a').write(sys.argv[sys.argv.index('--eval') + 1] + '\\n')\n"
        "miss = [c for c in os.environ.get('FAKE_MISSING', '').split(',') if c]\n"
        "if name == 'check_control_base.js':\n"
        "    print('CONTROL_BASE ' + json.dumps({c: {'exists': c not in miss, 'others': []} for c in "
        "['Datafastprocess', 'Datafastoperationlogs', 'Datafastprocessmetrics']}))\n"
        "elif name == 'redact_error_values.js':\n"
        "    print('  Datafastoperationlogs: 4 documentos de DEMO; con valores: 2 (errorMessage: 2)')\n"
        "    print('REDACT_REPORT ' + json.dumps({'collections': {'Datafastoperationlogs': {'toChange': 2, 'changed': 0, 'skippedConcurrent': 0}, "
        "'Datafastprocessmetrics': {'toChange': 1, 'changed': 0, 'skippedConcurrent': int(os.environ.get('FAKE_SKIPPED', '0'))}}}))\n"
        "elif name == 'migrate_control_base.js':\n"
        "    print('  Migración hecha. Nada se borró.')\n    print('MIGRATION_REPORT ' + json.dumps({'collections': {}}))\n"
        "else:\n    print('Aplicando validadores')\n")
    (bindir / "mongosh").chmod(0o755)
    fake_env = {"PATH": f"{bindir}{os.pathsep}{os.environ['PATH']}", "MONGODB_URI": "mongodb://127.0.0.1:9"}
    code, out = run(proj, "--branch", "local", "--migrate-control", "--from", "demo_dummy", "--yes", api_key="", skip_mongo=False,
                    extra_env={**fake_env, "FAKE_MISSING": "Datafastoperationlogs,Datafastprocessmetrics"})
    order = calls.read_text().split()
    check("--yes con colecciones de control que faltan: las crea con apply_validators.js antes de migrar", code == 0
          and order == ["check_control_base.js", "apply_validators.js", "migrate_control_base.js"]
          and "no tiene Datafastoperationlogs, Datafastprocessmetrics: se crean con apply_validators.js" in out, f"{order} {out[-500:]}")
    calls.write_text("")
    code, out = run(proj, "--branch", "local", "--migrate-control", "--from", "demo_dummy", "--yes", api_key="", skip_mongo=False,
                    extra_env=fake_env)
    check("--yes con las tres ya creadas: no toca los validadores", code == 0
          and calls.read_text().split() == ["check_control_base.js", "migrate_control_base.js"], calls.read_text())
    calls.write_text("")
    code, out = run(proj, "--branch", "local", "--migrate-control", "--from", "demo_dummy", api_key="", skip_mongo=False,
                    extra_env={**fake_env, "FAKE_MISSING": "Datafastprocess"})
    check("sin --yes solo cuenta: ni comprueba ni crea nada", code == 0
          and calls.read_text().split() == ["migrate_control_base.js"], calls.read_text())

    # --redact-error-values (FILAS-Y-HUERFANOS, P2): la lógica se prueba en test_redact_error_values.js
    calls.write_text("")
    evals = Path(str(calls) + ".eval")
    evals.write_text("")
    code, out = run(proj, "--branch", "local", "--redact-error-values", api_key="", skip_mongo=False, extra_env=fake_env)
    check("--redact-error-values sin --yes: solo su script, en la base de control, con APPLY false y el projectCode", code == 0
          and calls.read_text().split() == ["redact_error_values.js"] and '.getSiblingDB("demo_dataFAST")' in evals.read_text()
          and "const APPLY = false" in evals.read_text() and 'const PROJECT_CODE = "DEMO"' in evals.read_text()
          and "SOLO CUENTA" in out and "3 documentos con valores: repite con --yes" in out, out[-600:] + evals.read_text())
    check("y deja su registro", (proj / "dataFAST" / ".deploy" / "local" / "redact-error-values.json").exists())
    evals.write_text("")
    code, out = run(proj, "--branch", "local", "--redact-error-values", "--yes", api_key="", skip_mongo=False,
                    extra_env={**fake_env, "FAKE_SKIPPED": "1"})
    check("con --yes: APPLY true, y avisa de los que cambiaron mientras tanto", code == 0 and "const APPLY = true" in evals.read_text()
          and "ESCRIBE (--yes)" in out and "1 documentos cambiaron mientras se limpiaban" in out, out[-500:])
    code, out = run(proj, "--branch", "local", "--redact-error-values", "--dry-run", api_key="", skip_mongo=False, extra_env=fake_env)
    check("--dry-run: no se conecta", code == 0 and "dry-run: no se conecta a MongoDB" in out, out[-300:])

    # --find-rejected (FILAS-Y-HUERFANOS, P1): la generación se prueba en test_find_rejected.js
    calls.write_text("")
    evals.write_text("")
    code, out = run(proj, "--branch", "local", "--find-rejected", "--process", "DMS/03_compuesta_demo", "--operation", "01_convierte",
                    "--date", "2026-03-03", api_key="", skip_mongo=False, extra_env=fake_env)
    check("--find-rejected: un script de mongosh en la base operativa del proceso, no en la de control", code == 0
          and calls.read_text().split() == ["find_rejected.mongodb.js"] and '.getSiblingDB("demo_demo")' in evals.read_text()
          and "base operativa: demo_demo" in out, out[-500:] + evals.read_text())
    check("y no deja registro con las filas", not (proj / "dataFAST" / ".deploy" / "local" / "find-rejected.json").exists())
    code, out = run(proj, "--branch", "local", "--find-rejected", "--process", "03_compuesta_demo", "--operation", "01_convierte",
                    "--date", "2026-03-03", "--dry-run", api_key="", skip_mongo=False, extra_env=fake_env)
    check("--dry-run: enseña el script sin conectarse", code == 0 and "no se conecta a MongoDB" in out and "$nor: [__validator]" in out, out[-300:])
    code, out = run(proj, "--branch", "local", "--find-rejected", "--process", "03_compuesta_demo", api_key="", skip_mongo=False, extra_env=fake_env)
    check("sin --operation ni --date: dice qué falta y de dónde sacarlo", code != 0 and "necesita --process P, --operation OP y --date" in out, out[-300:])
    code, out = run(proj, "--branch", "local", "--find-rejected", "--process", "03_compuesta_demo", "--operation", "99_no", "--date", "2026-03-03",
                    api_key="", skip_mongo=False, extra_env=fake_env)
    check("operación que no existe: el error del generador", code != 0 and "Operaciones: 01_convierte" in out, out[-300:])

print("U. Un proyecto sin procesos (AJUSTES-PILOTO, P1)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    shutil.rmtree(proj / "src" / "DMS")
    code, out = run(proj, "--branch", "development", "--general", "--dry-run", api_key="")
    check("--general --dry-run sin procesos: no comprueba generados y sigue", code == 0
          and "sin procesos de dataFAST: no hay generados que comprobar" in out and "No hay procesos" not in out
          and "lo generado no está al día" not in out, out[-600:])
    code, out = run(proj, "--branch", "development", "--general")
    check("--general sin procesos despliega los generales, sin collection_management", code == 0
          and fake.names() == sorted(GENERALS[:-1]) and "no se despliega ningún collection_management" in out, fake.names())
    n = len(fake.workflows)
    code, out = run(proj, "--branch", "development")
    check("el despliegue de procesos sin procesos se detiene con un mensaje claro", code == 1
          and "no tiene procesos de dataFAST" in out and "--general" in out and len(fake.workflows) == n, out[-400:])
    fake.stop()

print("V. --env-template: el bloque de variables sin valores (AJUSTES-PILOTO, P8)")
with tempfile.TemporaryDirectory() as tmp:
    # Un archivo de variables que el despliegue rechazaría (secreto sin ignorar) y con valores centinela: no se lee
    proj = make_project(tmp, "MONGODB_URI=mongodb://centinela-zz\nDEVELOPMENT__N8N_API_URL=http://centinela-zz\n")
    code, out = run(proj, "--env-template", "--branch", "local", api_key="")
    keys = [l for l in out.splitlines() if l and not l.startswith("#")]
    check("--branch local: las variables de local con la base de control y la del módulo, sin valores", code == 0
          and keys == ["PROJECT_CODE=", "LOCAL__N8N_API_URL=", "LOCAL__N8N_BASE_URL=", "LOCAL__N8N_VERSION=", "LOCAL__N8N_API_CRED_NAME=",
                       "LOCAL__N8N_API_CRED_ID=", "LOCAL__N8N_MONGO_CRED_ID_DATAFAST=", "LOCAL__N8N_MONGO_CRED_ID_DEMO=",
                       "LOCAL__DATABASE_PREFIX="], (code, keys, out[-300:]))
    check("no lee el archivo de variables (ni sus centinelas ni su secreto sin ignorar)", "centinela" not in out and "ERROR" not in out, out[-300:])
    check("los secretos solo como comentario", "#   N8N_API_KEY" in out and "#   MONGODB_URI" in out
          and not any(k.split("=")[0].endswith(("N8N_API_KEY", "MONGODB_URI")) for k in keys))
    check("dice de dónde sale cada base", "demo (src/DMS/module.yaml)" in out, out[:900])
    code, out = run(proj, "--env-template", api_key="")
    keys = [l.split("=")[0] for l in out.splitlines() if l and not l.startswith("#")]
    per = {}
    for k in keys:
        if "__" in k:
            b, v = k.split("__", 1)
            per.setdefault(b, set()).add(v)
    check("sin --branch: las cuatro ramas", sorted(per) == ["DEVELOPMENT", "LOCAL", "PRODUCTION", "QUALITY"], sorted(per))
    check("las mismas claves en cada rama, salvo DATABASE_PREFIX (solo local)", "DATABASE_PREFIX" in per["LOCAL"]
          and all(per[b] == per["LOCAL"] - {"DATABASE_PREFIX"} for b in ("DEVELOPMENT", "QUALITY", "PRODUCTION")), per)
    # Rellenado, el despliegue lo acepta (dry-run de development)
    fill = {"N8N_API_URL": "http://127.0.0.1:9", "N8N_BASE_URL": "http://localhost:5678", "N8N_VERSION": "1.120.0",
            "N8N_API_CRED_NAME": "n8n API", "DATABASE_PREFIX": "zz_", "PROJECT_CODE": "DEMO"}
    filled = "\n".join(l if l.startswith("#") or not l else l + fill.get(l.split("=")[0].split("__")[-1], "id-" + l.split("=")[0]) for l in out.splitlines())
    (proj / ENV_NAME).write_text(filled + "\n")
    code, out2 = run(proj, "--branch", "development", "--dry-run", api_key="")
    check("rellenado, el despliegue lo acepta (dry-run)", code == 0, out2[-500:])
    # Las bases de dataFAST/workflows.yaml también; con .copier-answers.yml no pide PROJECT_CODE
    (proj / "dataFAST").mkdir(exist_ok=True)
    (proj / "dataFAST" / "workflows.yaml").write_text("control: tablero\n")
    (proj / ".copier-answers.yml").write_text("project_code: DEMO\n")
    code, out = run(proj, "--env-template", "--branch", "development", api_key="")
    check("bases de dataFAST/workflows.yaml incluidas; con .copier-answers.yml, sin PROJECT_CODE=", code == 0
          and "DEVELOPMENT__N8N_MONGO_CRED_ID_TABLERO=" in out and "\nPROJECT_CODE=" not in out
          and "DATABASE_PREFIX" not in out.split("# development")[-1], out[-500:])
    code, out = run(Path(tmp), "--env-template", api_key="")
    check("fuera de la raíz del proyecto: error claro", code == 1 and "no tiene src/" in out, out[-200:])

print("W. Generales obsoletos y métricas sin escritor: solo aviso (AVISOS-DESPLIEGUE, P1)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    old = {"nodes": [], "connections": {}, "settings": {}}
    fake.workflows["OLD1"] = {"name": "dataFAST_collection_management", "active": True, **old}
    fake.workflows["OLD2"] = {"name": "dataFAST_collection_management_vieja", "active": False, **old}
    fake.workflows["OLD3"] = {"name": "dataFAST_algo_retirado", "active": False, **old}
    fake.workflows["AJENO"] = {"name": "Otro_workflow_del_cliente", "active": True, **old}
    bindir = Path(tmp) / "bin"
    bindir.mkdir()
    (bindir / "mongosh").write_text(
        "#!/usr/bin/env python3\nimport json, os, sys\n"
        "name = os.path.basename(sys.argv[sys.argv.index('--file') + 1])\n"
        "if name == 'check_control_base.js':\n"
        "    out = {c: {'exists': True, 'others': []} for c in ['Datafastprocess', 'Datafastoperationlogs', 'Datafastprocessmetrics']}\n"
        "    out['Datafastprocessmetrics']['withoutBlueprint'] = ['collection_management', 'collection_management_demo', 'zz_viejo']\n"
        "    print('CONTROL_BASE ' + json.dumps(out))\n"
        "else:\n    print('ok')\n")
    (bindir / "mongosh").chmod(0o755)
    menv = {"PATH": f"{bindir}{os.pathsep}{os.environ['PATH']}", "MONGODB_URI": "mongodb://127.0.0.1:9"}
    code, out = run(proj, "--branch", "development", "--general", skip_mongo=False, extra_env=menv)
    warn = next((l for l in out.splitlines() if "ya no genera" in l), "")
    check("el general avisa de los dataFAST* que ya no genera, con si están activos y por qué", code == 0
          and "dataFAST_collection_management (activo): sin sufijo de base, anterior a N8N-MULTIPROYECTO" in warn
          and "dataFAST_collection_management_vieja (inactivo): copia de la base vieja, que ya no declara ningún módulo" in warn
          and "dataFAST_algo_retirado (inactivo): dataFAST ya no lo genera" in warn, out[-1500:])
    check("ni los generales vigentes ni los workflows ajenos a dataFAST", "dataFAST_collection_management_demo (" not in warn
          and "Otro_workflow_del_cliente" not in warn and "dataFAST_splitter (" not in warn, warn)
    check("no los desactiva, no los borra ni los sube", not any(p.endswith(("/OLD1", "/OLD2", "/OLD3", "/OLD1/deactivate", "/OLD2/deactivate"))
          or m == "DELETE" for m, p in fake.calls) and fake.workflows["OLD1"].get("active") is True, [c for c in fake.calls if "OLD" in c[1]])
    stale = next((l for l in out.splitlines() if "ya no escribe nadie" in l), "")
    check("métricas sin escritor: avisa de collection_management y zz_viejo, no de la copia vigente", "collection_management, zz_viejo" in stale
          and "collection_management_demo" not in stale, stale or out[-800:])
    code, out = run(proj, "--branch", "development", skip_mongo=False, extra_env=menv)
    check("el despliegue de procesos no avisa de obsoletos ni de métricas", code == 0 and "ya no genera" not in out
          and "ya no escribe nadie" not in out, out[-600:])
    fake.stop()

print("X. dataFAST_check y --check-n8n: la credencial de la API y N8N_BASE_URL desde dentro de n8n (AVISOS-DESPLIEGUE, P2)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    code, out = run(proj, "--branch", "development", "--general", "--dry-run", api_key="")
    check("--dry-run no llama a dataFAST_check", code == 0 and not any(p == "/webhook/datafast-check" for _, p in fake.calls), out[-300:])
    code, out = run(proj, "--branch", "development", "--general")
    res = json.loads((proj / "dataFAST" / ".deploy" / "development" / "deploy-result.json").read_text())
    check("el general lo despliega activo y lo llama al terminar (después de subir todo)", code == 0
          and fake.calls[-1] == ("POST", "/webhook/datafast-check") and "dataFAST_check" in fake.names(), fake.calls[-3:])
    check("con 200: lo dice y lo anota en el registro", "la credencial «n8n API local» autoriza en la API de n8n" in out
          and res.get("n8nCheck", {}).get("ok") is True, out[-500:])
    chk = fake.by_name("dataFAST_check")[1]
    http = next(n for n in chk["nodes"] if n["name"] == "HTTP_CheckApi")
    check("su HTTP va por N8N_BASE_URL con la credencial n8n API del ambiente", http["parameters"]["url"].startswith("http://n8n-dev.svc.cluster.local:5678/api/v1/")
          and http["credentials"]["n8nApi"]["name"] == "n8n API local", (http["parameters"]["url"], http.get("credentials")))
    fake.check_reply = {"reached": True, "apiStatus": 401, "authorized": False, "error": None}
    code, out = run(proj, "--branch", "development", "--general")
    check("con 401: aviso que nombra la credencial y el modo degradado, sin fallar el despliegue", code == 0
          and "AVISO: la credencial «n8n API local» no autoriza en la API de n8n (HTTP 401): el ErrorHandler trabajará en modo degradado" in out, out[-600:])
    fake.check_reply = {"reached": False, "apiStatus": None, "authorized": False, "error": "connect ECONNREFUSED ::1:5678"}
    code, out = run(proj, "--branch", "development", "--general")
    check("sin llegar: aviso de N8N_BASE_URL con el motivo", code == 0
          and "N8N_BASE_URL (http://n8n-dev.svc.cluster.local:5678) no se alcanza desde dentro de n8n (connect ECONNREFUSED ::1:5678)" in out, out[-600:])
    n0 = len(fake.calls)
    code, out = run(proj, "--branch", "development")
    check("el despliegue de procesos no lo llama", code == 0 and not any(p == "/webhook/datafast-check" for _, p in fake.calls[n0:]), out[-300:])

    # --check-n8n: solo comprueba
    fake.check_reply = {"reached": True, "apiStatus": 200, "authorized": True, "error": None}
    fake.workflows["OLD1"] = {"name": "dataFAST_collection_management", "active": True, "nodes": [], "connections": {}, "settings": {}}
    n0 = len(fake.calls)
    code, out = run(proj, "--branch", "development", "--check-n8n")
    writes = [c for c in fake.calls[n0:] if c[0] in ("POST", "PUT", "DELETE") and c[1] != "/webhook/datafast-check"]
    check("--check-n8n: no sube, no activa ni borra nada", not writes, writes)
    check("--check-n8n: API, dataFAST_check y obsoletos; todo en orden sale con 0", code == 0 and "API de n8n desde fuera: autoriza" in out
          and "autoriza en la API de n8n y N8N_BASE_URL" in out and "dataFAST_collection_management (activo)" in out and "Todo en orden." in out, out[-900:])
    fake.check_reply = {"reached": True, "apiStatus": 401, "authorized": False, "error": None}
    code, out = run(proj, "--branch", "development", "--check-n8n")
    check("--check-n8n con 401: sale con 1 y lo dice", code == 1 and "no autoriza en la API de n8n (HTTP 401)" in out, out[-500:])
    code, out = run(proj, "--branch", "development", "--check-n8n", api_key="otra-clave")
    check("--check-n8n con una N8N_API_KEY que no vale: error claro", code == 1 and "respondió HTTP 401 al listar workflows" in out, out[-300:])
    del fake.workflows[fake.by_name("dataFAST_check")[0]]
    code, out = run(proj, "--branch", "development", "--check-n8n")
    check("--check-n8n sin dataFAST_check: sale con 1 y dice que viene con --general", code == 1
          and "no tiene dataFAST_check" in out and "faltan en ese n8n workflows del despliegue general: dataFAST_check" in out, out[-600:])
    fake.stop()

print("Y. Lo que queda de un proceso que ya no está en src/: solo aviso (FILAS-Y-HUERFANOS, P3)")
with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    old = {"nodes": [], "connections": {}, "settings": {}}
    fake.workflows["ORF1"] = {"name": "DEMO_REP_01_reconciliation_summary", "active": False, **old}
    fake.workflows["ORF2"] = {"name": "DEMO_REP_01_reconciliation_summary_test_01_resume", "active": True, **old}
    fake.workflows["AJENO"] = {"name": "Otro_workflow_del_cliente", "active": True, **old}
    fake.workflows["OTROPC"] = {"name": "SB7_DMS_01_algo", "active": True, **old}
    bindir = Path(tmp) / "bin"
    bindir.mkdir()
    (bindir / "mongosh").write_text(
        "#!/usr/bin/env python3\nimport json, os, sys\n"
        "name = os.path.basename(sys.argv[sys.argv.index('--file') + 1])\n"
        "if name == 'check_control_base.js':\n"
        "    out = {c: {'exists': True, 'others': []} for c in ['Datafastprocess', 'Datafastoperationlogs', 'Datafastprocessmetrics']}\n"
        "    out['Datafastprocess']['blueprints'] = [{'processName': p, 'moduleName': m, 'moduleStage': s} for p, m, s in "
        "[('01_base_demo', 'DMS', 1), ('02_resumen_demo', 'DMS', 2), ('03_compuesta_demo', 'DMS', 2), ('01_reconciliation_summary', 'REP', {'$numberInt': '1'})]]\n"
        "    out['Datafastprocessmetrics']['withoutBlueprint'] = []\n"
        "    out['Datafastprocessmetrics']['processNames'] = ['01_base_demo', '01_reconciliation_summary']\n"
        "    print('CONTROL_BASE ' + json.dumps(out))\n"
        "else:\n    print('ok')\n")
    (bindir / "mongosh").chmod(0o755)
    menv = {"PATH": f"{bindir}{os.pathsep}{os.environ['PATH']}", "MONGODB_URI": "mongodb://127.0.0.1:9"}
    code, out = run(proj, "--branch", "development", "--general", skip_mongo=False, extra_env=menv)
    bp = next((l for l in out.splitlines() if "blueprints de procesos que ya no están en src/" in l), "")
    check("el general avisa del blueprint sin proceso, con su módulo y etapa, y de que esa etapa falla", code == 0
          and "01_reconciliation_summary (módulo REP, etapa 1)" in bp and "Si se lanza su módulo" in bp and "esa etapa falla" in bp
          and "01_base_demo" not in bp and "bórralos a mano" in bp, bp or out[-1200:])
    stale = next((l for l in out.splitlines() if "ya no escribe nadie" in l), "")
    check("y su métrica entra en las que no escribe nadie (la de un proceso vigente no)", "01_reconciliation_summary" in stale
          and "01_base_demo" not in stale, stale or out[-800:])
    n0 = len(fake.calls)
    code, out = run(proj, "--branch", "development", skip_mongo=False, extra_env=menv)
    orf = next((l for l in out.splitlines() if "ya no salen de ningún proceso" in l), "")
    check("el de procesos avisa de los workflows del proyecto sin proceso, con su estado", code == 0
          and "DEMO_REP_01_reconciliation_summary (inactivo)" in orf and "DEMO_REP_01_reconciliation_summary_test_01_resume (activo)" in orf, orf or out[-1200:])
    check("ni los del proyecto vigentes, ni los ajenos, ni los de otro PROJECT_CODE", "DEMO_DMS_" not in orf
          and "Otro_workflow" not in orf and "SB7_" not in orf, orf)
    check("y también avisa del blueprint", "01_reconciliation_summary (módulo REP, etapa 1)" in out, out[-1200:])
    check("no los toca", not any(p.endswith(("/ORF1", "/ORF2", "/ORF1/activate", "/ORF2/deactivate")) or m == "DELETE" for m, p in fake.calls[n0:])
          and fake.workflows["ORF2"]["active"] is True, [c for c in fake.calls[n0:] if "ORF" in c[1]])
    code, out = run(proj, "--branch", "development", "--process", "01_base_demo", skip_mongo=False, extra_env=menv)
    orf = next((l for l in out.splitlines() if "ya no salen de ningún proceso" in l), "")
    check("con --process compara con el proyecto entero: los otros procesos no salen como huérfanos", code == 0
          and "DEMO_REP_01_reconciliation_summary (inactivo)" in orf and "DEMO_DMS_02" not in orf, orf or out[-800:])
    code, out = run(proj, "--branch", "development", "--check-n8n")
    check("--check-n8n también los lista", "DEMO_REP_01_reconciliation_summary (inactivo)" in out and "DEMO_DMS_01" not in
          next((l for l in out.splitlines() if "ya no salen" in l), ""), out[-800:])
    fake.stop()

print("Z. Los secretos no van en los argumentos ni en el entorno de un proceso (SECRETOS-FD)")
SECRET_PW = "pw-zeta-inventada-9"
SECRET_URI = f"mongodb://dfa-user:{SECRET_PW}@127.0.0.1:9/?authSource=admin"


def run_fd(proj, payload, *args, extra_env=None, fd=None):
    """deploy.py con --secrets-fd: el JSON por una tubería heredada (o por la entrada estándar, con fd=0), como dfa."""
    env = clean_env()
    env.update(extra_env or {})
    cmd = [sys.executable, "-I", str(DEPLOY), "--project", str(proj)]
    if fd == 0:
        r = subprocess.run(cmd + ["--secrets-fd", "0", *args], input=payload, capture_output=True, text=True, env=env)
        return r.returncode, r.stdout + r.stderr
    read_fd, write_fd = os.pipe()
    os.write(write_fd, payload.encode())
    os.close(write_fd)
    try:
        r = subprocess.run(cmd + ["--secrets-fd", str(read_fd if fd is None else fd), *args], capture_output=True, text=True,
                           env=env, pass_fds=(read_fd,))
    finally:
        os.close(read_fd)
    return r.returncode, r.stdout + r.stderr


with tempfile.TemporaryDirectory() as tmp:
    fake = FakeN8n()
    proj = make_project(tmp, ENV.format(url=fake.url))
    bindir = Path(tmp) / "bin"
    bindir.mkdir()
    spy = Path(tmp) / "spy.jsonl"
    # mongosh falso: lee la URI del descriptor que nombra su --eval, como el real, y apunta argumentos, entorno y lo leído
    (bindir / "mongosh").write_text(
        "#!/usr/bin/env python3\nimport json, os, re, sys\n"
        "ev = sys.argv[sys.argv.index('--eval') + 1]\n"
        "m = re.search(r'readFileSync\\((\\d+)', ev)\n"
        "got = os.read(int(m.group(1)), 65536).decode() if m else None\n"
        f"open({str(spy)!r}, 'a').write(json.dumps({{'tool': 'mongosh', 'argv': sys.argv, 'env': dict(os.environ), 'uri': got}}) + '\\n')\n"
        "name = os.path.basename(sys.argv[sys.argv.index('--file') + 1])\n"
        "if name == 'check_control_base.js':\n"
        "    print('CONTROL_BASE ' + json.dumps({c: {'exists': True, 'others': []} for c in "
        "['Datafastprocess', 'Datafastoperationlogs', 'Datafastprocessmetrics']}))\n"
        "else:\n    print('ok')\n")
    # node y git envoltorios: apuntan su entorno y ejecutan el real
    for tool in ("node", "git"):
        real = shutil.which(tool)
        (bindir / tool).write_text(
            "#!/usr/bin/env python3\nimport json, os, sys\n"
            f"open({str(spy)!r}, 'a').write(json.dumps({{'tool': {tool!r}, 'argv': sys.argv, 'env': dict(os.environ)}}) + '\\n')\n"
            f"os.execv({real!r}, [{real!r}] + sys.argv[1:])\n")
    for f in bindir.iterdir():
        f.chmod(0o755)
    path_env = {"PATH": f"{bindir}{os.pathsep}{os.environ['PATH']}"}

    def spied():
        calls = [json.loads(l) for l in spy.read_text().splitlines()] if spy.exists() else []
        spy.write_text("")
        return calls

    def leaks(calls, *secrets):
        """Llamadas cuyo argumento o entorno lleva un secreto (o un nombre de secreto en el entorno)."""
        return [c["tool"] for c in calls if any(s in a for s in secrets for a in c["argv"])
                or any(s in v for s in secrets for v in c["env"].values())
                or any(k in ("N8N_API_KEY", "MONGODB_URI", "DATAFAST_MONGO_URI") or k.endswith("__MONGODB_URI") for k in c["env"])]

    # Los secretos en el entorno de deploy.py (la vía de siempre): no pasan a ningún hijo
    code, out = run(proj, "--branch", "development", "--general", skip_mongo=False,
                    extra_env={**path_env, "MONGODB_URI": SECRET_URI, "LOCAL__MONGODB_URI": SECRET_URI})
    calls = spied()
    mongo = [c for c in calls if c["tool"] == "mongosh"]
    check("con los secretos en el entorno: despliega", code == 0 and len(fake.workflows) == len(GENERALS), out[-400:])
    check("mongosh recibe la URI por el descriptor que lee su --eval, y arranca sin conexión", mongo
          and all(c["uri"] == SECRET_URI and "--nodb" in c["argv"] for c in mongo), [(c["uri"], c["argv"][1:3]) for c in mongo])
    check("ni mongosh, ni node, ni git llevan un secreto en sus argumentos o su entorno",
          not leaks(calls, SECRET_PW, API_KEY) and {"mongosh", "node", "git"} <= {c["tool"] for c in calls},
          (leaks(calls, SECRET_PW, API_KEY), sorted({c["tool"] for c in calls})))
    check("y la salida no los muestra", SECRET_PW not in out and API_KEY not in out)
    code, out = run(proj, "--branch", "development", skip_mongo=False, extra_env={**path_env, "MONGODB_URI": SECRET_URI})
    calls = spied()
    check("el de procesos: tampoco, con el node de build_project.js --check incluido", code == 0
          and any("--check" in c["argv"] for c in calls if c["tool"] == "node") and not leaks(calls, SECRET_PW, API_KEY),
          (code, leaks(calls, SECRET_PW, API_KEY), out[-300:]))

    # --secrets-fd: deploy.py arranca sin secretos en el entorno
    both = json.dumps({"N8N_API_KEY": API_KEY, "MONGODB_URI": SECRET_URI})
    n0 = len(fake.workflows)
    code, out = run_fd(proj, both, "--branch", "development", "--general", "--force", extra_env=path_env)
    calls = spied()
    check("--secrets-fd con el entorno vacío de secretos: despliega con la key y la URI del descriptor", code == 0
          and fake.workflows and all(c["uri"] == SECRET_URI for c in calls if c["tool"] == "mongosh")
          and any(c["tool"] == "mongosh" for c in calls), out[-400:])
    check("y ningún hijo los lleva", not leaks(calls, SECRET_PW, API_KEY) and SECRET_PW not in out and API_KEY not in out)
    code, out = run_fd(proj, both, "--branch", "development", "--general", extra_env={**path_env, "N8N_API_KEY": "otra-clave",
                                                                                         "MONGODB_URI": "mongodb://127.0.0.1:8"})
    calls = spied()
    warn = next((l for l in out.splitlines() if "llega por --secrets-fd" in l), "")
    check("si también están en el entorno, gana el descriptor", code == 0
          and all(c["uri"] == SECRET_URI for c in calls if c["tool"] == "mongosh"), out[-400:])
    check("y avisa nombrando solo la variable", "MONGODB_URI llega por --secrets-fd y también como variable de entorno" in out
          and "N8N_API_KEY llega por --secrets-fd" in out and "otra-clave" not in out and "127.0.0.1:8" not in out, warn or out[-400:])
    code, out = run_fd(proj, json.dumps({"N8N_API_KEY": API_KEY}), "--branch", "development", "--only", "general", "--skip-mongo",
                       extra_env=path_env, fd=0)
    check("también por la entrada estándar (--secrets-fd 0)", code == 0, out[-300:])
    for label, payload, expect in [
        ("no es JSON", f"MONGODB_URI={SECRET_URI}", "no es un objeto JSON"),
        ("una lista", json.dumps([SECRET_URI]), "no es un objeto JSON"),
        ("claves que no se aceptan: nombra la que parece variable, no la que parece un valor",
         json.dumps({"MONGODB_URI": SECRET_URI, "OTRA": "x", SECRET_URI: "y"}), "no se aceptan estas claves: OTRA, 1 que no es un nombre de variable"),
        ("DATAFAST_MONGO_URI no se acepta por aquí", json.dumps({"DATAFAST_MONGO_URI": SECRET_URI}), "DATAFAST_MONGO_URI"),
        ("valor que no es texto", json.dumps({"MONGODB_URI": 5}), "MONGODB_URI tiene que ser un texto no vacío"),
    ]:
        code, out = run_fd(proj, payload, "--branch", "development", "--general", extra_env=path_env)
        check(f"--secrets-fd, {label}: error sin el valor", code == 1 and expect in out and SECRET_PW not in out, out[-300:])
    code, out = run_fd(proj, both, "--branch", "development", "--general", extra_env=path_env, fd=97)
    check("--secrets-fd con un descriptor que no está abierto: error claro", code == 1 and "no está abierto" in out, out[-300:])
    check("y en esos errores no se llamó a nada", not any(c["tool"] == "mongosh" for c in spied()))

    # Proyecto de la plantilla (T30): los secretos nunca del archivo, pero sí del descriptor
    (proj / ".copier-answers.yml").write_text("_src_path: template-data-flow-automation\nproject_code: DEMO\n")
    code, out = run(proj, "--branch", "development", "--general", api_key="", skip_mongo=False, extra_env=path_env)
    check("plantilla sin secretos: el mensaje nombra --secrets-fd", code == 1 and "--secrets-fd" in out, out[-300:])
    code, out = run_fd(proj, both, "--branch", "development", "--general", extra_env=path_env)
    calls = spied()
    check("plantilla con --secrets-fd: despliega", code == 0 and all(c["uri"] == SECRET_URI for c in calls if c["tool"] == "mongosh")
          and not leaks(calls, SECRET_PW, API_KEY), out[-400:])
    fake.stop()

check("los JSON versionados no cambian (repo y proyecto de prueba)", repo_hashes() == before)

print(f"\n{total - fails}/{total} comprobaciones correctas")
sys.exit(1 if fails else 0)
