"""
patch.py — parcheo de los workflows de dataFAST para un ambiente (plan INTEGRACION-DFA, D1, D2, D3 y D11).

Funciones puras sobre el dict de un workflow: no leen archivos, no llaman a n8n y no conocen secretos.
deploy.py las aplica a una COPIA de cada JSON; los JSON versionados nunca se modifican.

Vienen de SUICHE7B/sidis_dataFAST/deploy/patch_credentials.py y deploy_n8n.sh (2026-11-24), generalizadas.

N8N-MULTIPROYECTO: cada nodo mongoDb lleva la credencial de su base. La decide la colección del nodo: las de
control (Datafastprocess, Datafastoperationlogs, Datafastprocessmetrics) van con la de la base de control; las demás,
también Databasecollection o una colección por expresión, con la de la base operativa del workflow. Un nodo no puede
mezclar las dos (un aggregate trabaja en una sola base, la de su credencial). collection_management tiene una copia
por base operativa, con su nombre y sus rutas.
"""

import copy
import json
import re
import uuid

ERROR_HANDLER_NAME = "dataFAST_ErrorHandler"
COLLECTION_MANAGEMENT_NAME = "dataFAST_collection_management"
# Rutas de collection_management (controlador y worker); cada copia lleva delante -<base>
CM_ROUTE = "datafast-collection-management"
CM_WORKER_ROUTE = CM_ROUTE + "-worker"

# Colecciones de la base de control (N8N-MULTIPROYECTO)
CONTROL_COLLECTIONS = ("Datafastprocess", "Datafastoperationlogs", "Datafastprocessmetrics")
# Colecciones nombradas dentro de un pipeline: $lookup/$graphLookup from, $merge into, $unionWith y $out
PIPELINE_REF_RE = re.compile(r"""(?:\bfrom|\binto|\bcoll|\$out|\$unionWith)['"]?\s*:\s*['"]([A-Za-z_][\w.-]*)['"]""")
# Un destino con base explícita ({ db: ..., coll: ... }) no depende de la credencial: no cuenta para la clase
EXPLICIT_DB_RE = re.compile(r"""\bdb['"]?\s*:""")

# URL interna de ejemplo de los JSON versionados (R-URL1): nodos HTTP a /webhook/ y /api/v1/ ...
INTERNAL_URL_RE = re.compile(r"^(=?)https?://[^/\s{}\"']+(?=/(?:webhook|api/v1)/)")
# ... y la línea `const base = "..."; // N8N_BASE_URL` de los nodos Code
# Valor de un nodo Set que es la URL interna de ejemplo seguida de /webhook (Config.baseUrl del panel de control)
SET_URL_RE = re.compile(r"^(=?)http://localhost:5678(?=/webhook(?:/|$))")
CODE_BASE_RE = re.compile(r"""(const base = )(["'])[^"'\n]*\2(?=; // N8N_BASE_URL)""")

# Campos que la API pública v1 no acepta en POST/PUT /workflows
API_DROP_FIELDS = ("id", "versionId", "meta", "pinData", "active", "updatedAt", "createdAt",
                   "triggerCount", "hash", "tags", "staticData", "shared", "isArchived")
API_DROP_SETTINGS = ("callerPolicy",)

# En TODOS los ambientes el despliegue deja cron y correo desactivados (decisión del usuario, 2026-11-26):
# quien opera el ambiente los habilita en n8n a propósito. Incluye el reconciliador del ErrorHandler
# (Schedule_Reconcile, cada 10 min): sin él, una ejecución muerta no se sella sola.
DISABLE_TYPES = {"scheduleTrigger", "cron", "gmail", "gmailTrigger"}
# n8n 1.89.0 no trae algunas versiones de nodo: su editor pinta el nodo con "?" ("Install this node to use it"),
# aunque en ejecución funcione. Los JSON de dataFAST ya traen 1.1 (RESPOND-1.1; lo vigila
# tests/offline/test_n8n_node_versions.js); esto queda para lo del proyecto editado en un n8n nuevo (control.json).
# Se bajan solo si el nodo no usa parámetros de la nueva.
LOCAL_DOWNGRADE = {"n8n-nodes-base.respondToWebhook": (1.2, 1.1, {"respondWith", "responseBody", "options"})}

# Nodos que n8n necesita activos para escuchar (webhook o disparador por tiempo)
ACTIVATING_TYPES = {"n8n-nodes-base.webhook", "n8n-nodes-base.scheduleTrigger", "n8n-nodes-base.cron"}


def patch_base_url(wf, base_url):
    """Reemplaza la URL interna de ejemplo por la del ambiente. Devuelve la lista de cambios."""
    changes = []
    base_url = base_url.rstrip("/")
    for node in wf.get("nodes", []):
        params = node.get("parameters", {})
        url = params.get("url")
        if isinstance(url, str):
            new = INTERNAL_URL_RE.sub(lambda m: m.group(1) + base_url, url)
            if new != url:
                params["url"] = new
                changes.append(f"url {node.get('name')}")
        # Nodos Set (p. ej. Config.baseUrl del panel de control): una asignación con la URL interna de ejemplo
        for a in (params.get("assignments") or {}).get("assignments", []) if isinstance(params.get("assignments"), dict) else []:
            v = a.get("value")
            if isinstance(v, str) and SET_URL_RE.match(v):
                a["value"] = SET_URL_RE.sub(lambda m: m.group(1) + base_url, v)
                changes.append(f"{a.get('name')} {node.get('name')}")
        code = params.get("jsCode")
        if isinstance(code, str):
            new = CODE_BASE_RE.sub(lambda m: m.group(1) + m.group(2) + base_url + m.group(2), code)
            if new != code:
                params["jsCode"] = new
                changes.append(f"base {node.get('name')}")
    return changes


class PatchError(Exception):
    pass


def mongo_node_class(node):
    """'control', 'operational' o 'mixed' para un nodo mongoDb: por su colección y las que nombra su pipeline."""
    params = node.get("parameters", {})
    col = str(params.get("collection", ""))
    classes = {"control" if col in CONTROL_COLLECTIONS else "operational"}
    query = str(params.get("query", ""))
    if not EXPLICIT_DB_RE.search(query):
        classes |= {"control" if r in CONTROL_COLLECTIONS else "operational" for r in PIPELINE_REF_RE.findall(query)}
    return classes.pop() if len(classes) == 1 else "mixed"


def mongo_classes(wf):
    """{"control": [nodos], "operational": [nodos], "mixed": [nodos]} de los nodos mongoDb con credencial."""
    out = {"control": [], "operational": [], "mixed": []}
    for node in wf.get("nodes", []):
        if node.get("type") == "n8n-nodes-base.mongoDb" or "mongoDb" in node.get("credentials", {}):
            out[mongo_node_class(node)].append(node.get("name"))
    return out


CM_INIT_NODE = "Code_ValidateAndInit"
CM_DATABASE_LINE = "const DATABASE = null;"


def collection_management_for(wf, base):
    """Copia de collection_management para la base operativa `base`: nombre dataFAST_collection_management_<base>,
    rutas datafast-collection-management-<base> y ...-<base>-worker (webhookId incluido) y la llamada del controlador
    a su worker, y la base en `const DATABASE` de Code_ValidateAndInit. El JSON versionado no cambia."""
    out = copy.deepcopy(wf)
    out["name"] = f"{COLLECTION_MANAGEMENT_NAME}_{base}"
    routes = {CM_ROUTE: f"{CM_ROUTE}-{base}", CM_WORKER_ROUTE: f"{CM_ROUTE}-{base}-worker"}
    url_re = re.compile(r"/webhook/(" + re.escape(CM_WORKER_ROUTE) + "|" + re.escape(CM_ROUTE) + r")(?![\w-])")
    for node in out.get("nodes", []):
        params = node.get("parameters", {})
        if node.get("type") == "n8n-nodes-base.webhook" and params.get("path") in routes:
            new = routes[params["path"]]
            params["path"] = new
            if node.get("webhookId"):
                node["webhookId"] = new if node["webhookId"] in routes else str(uuid.uuid5(uuid.NAMESPACE_URL, f"{node['webhookId']}:{base}"))
        for key in ("url", "jsCode"):
            if isinstance(params.get(key), str):
                params[key] = url_re.sub(lambda m: "/webhook/" + routes[m.group(1)], params[key])
    # La base de la copia (AJUSTES-PILOTO P10): va en sus logs y métricas, y da su processName por defecto
    init = next((n for n in out.get("nodes", []) if n.get("name") == CM_INIT_NODE), None)
    code = (init or {}).get("parameters", {}).get("jsCode", "")
    if code.count(CM_DATABASE_LINE) != 1:
        raise PatchError(f"{COLLECTION_MANAGEMENT_NAME}: {CM_INIT_NODE} no lleva una vez «{CM_DATABASE_LINE}»; "
                         f"sin ella la copia de {base} no sabría su base")
    init["parameters"]["jsCode"] = code.replace(CM_DATABASE_LINE, f"const DATABASE = {json.dumps(base)};")
    return out


def credential_types(wf):
    """Tipos de credencial que usa el workflow (mongoDb, n8nApi, gmailOAuth2...)."""
    return sorted({ctype for node in wf.get("nodes", []) for ctype in node.get("credentials", {})})


def patch_credentials(wf, refs, mongo=None):
    """refs: {tipo: {"id": ..., "name": ...}}. Los tipos sin ref se dejan como están.
    mongo (N8N-MULTIPROYECTO): {"control": ref, "operational": ref o None}; cada nodo mongoDb lleva la de su clase. Un
    nodo operativo sin base operativa, o un nodo que mezcla las dos, es un error (PatchError)."""
    changes = []
    for node in wf.get("nodes", []):
        for ctype, cv in node.get("credentials", {}).items():
            ref = refs.get(ctype)
            if ctype == "mongoDb" and mongo is not None:
                cls = mongo_node_class(node)
                if cls == "mixed":
                    raise PatchError(f"{wf.get('name')}: el nodo {node.get('name')} mezcla colecciones de la base de control "
                                     f"y de una base operativa; un nodo trabaja en una sola base")
                ref = mongo.get(cls)
                if ref is None:
                    raise PatchError(f"{wf.get('name')}: el nodo {node.get('name')} trabaja en una base operativa y el "
                                     f"workflow no tiene ninguna declarada")
            if ref and (cv.get("id"), cv.get("name")) != (ref["id"], ref["name"]):
                cv["id"], cv["name"] = ref["id"], ref["name"]
                changes.append(f"{ctype} {node.get('name')}")
    return changes


def patch_error_workflow(wf, error_workflow_id):
    """settings.errorWorkflow = ID real del ErrorHandler en ese n8n, solo en los workflows que lo declaran.
    El propio ErrorHandler no lo declara, y little tampoco: captura sus propios errores (D21)."""
    settings = wf.get("settings", {})
    if wf.get("name") == ERROR_HANDLER_NAME or "errorWorkflow" not in settings:
        return []
    if settings.get("errorWorkflow") != error_workflow_id:
        settings["errorWorkflow"] = error_workflow_id
        return ["errorWorkflow"]
    return []


def workflow_references(wf):
    """Nombres de workflow a los que llama por ID (nodos executeWorkflow con cachedResultName)."""
    names = []
    for node in wf.get("nodes", []):
        if node.get("type") != "n8n-nodes-base.executeWorkflow":
            continue
        ref = node.get("parameters", {}).get("workflowId")
        if isinstance(ref, dict) and ref.get("cachedResultName"):
            names.append(ref["cachedResultName"])
    return names


def patch_workflow_references(wf, ids_by_name):
    """Los executeWorkflow apuntan al ID que tiene en ese n8n el workflow del mismo nombre (D11).
    Devuelve (cambios, nombres sin resolver)."""
    changes, missing = [], []
    for node in wf.get("nodes", []):
        if node.get("type") != "n8n-nodes-base.executeWorkflow":
            continue
        ref = node.get("parameters", {}).get("workflowId")
        if not isinstance(ref, dict) or not ref.get("cachedResultName"):
            continue
        target = ids_by_name.get(ref["cachedResultName"])
        if target is None:
            missing.append(ref["cachedResultName"])
        elif ref.get("value") != target:
            ref["value"] = target
            changes.append(f"workflowId {node.get('name')} -> {ref['cachedResultName']}")
    return changes, missing


def disable_schedule_and_mail(wf):
    changes = []
    for node in wf.get("nodes", []):
        if node.get("type", "").split(".")[-1] in DISABLE_TYPES and not node.get("disabled"):
            node["disabled"] = True
            changes.append(f"desactivado {node.get('name')}")
    return changes


def downgrade_local_nodes(wf):
    changes = []
    for node in wf.get("nodes", []):
        rule = LOCAL_DOWNGRADE.get(node.get("type"))
        if rule and node.get("typeVersion") == rule[0]:
            extra = set(node.get("parameters", {})) - rule[2]
            if extra:
                changes.append(f"AVISO {node.get('name')}: no se baja de versión (usa {sorted(extra)})")
                continue
            node["typeVersion"] = rule[1]
            changes.append(f"{node.get('name')} typeVersion {rule[0]} -> {rule[1]}")
    return changes


def needs_activation(wf):
    """True si tiene un webhook o disparador por tiempo habilitado."""
    return any(n.get("type") in ACTIVATING_TYPES and not n.get("disabled") for n in wf.get("nodes", []))


def for_api(wf):
    """Copia del workflow con solo lo que acepta la API v1 en POST/PUT."""
    body = copy.deepcopy(wf)
    for k in API_DROP_FIELDS:
        body.pop(k, None)
    for k in API_DROP_SETTINGS:
        body.get("settings", {}).pop(k, None)
    return body


def patch_for_environment(wf, *, base_url, credentials, error_workflow_id, ids_by_name, local, mongo_credentials=None):
    """Aplica todo el parcheo a una copia. Devuelve (copia, cambios, avisos).
    mongo_credentials: {"control": ref, "operational": ref o None} (N8N-MULTIPROYECTO); sin él, la de credentials."""
    out = copy.deepcopy(wf)
    changes, warnings = [], []
    changes += patch_base_url(out, base_url)
    changes += patch_credentials(out, credentials, mongo_credentials)
    if error_workflow_id:
        changes += patch_error_workflow(out, error_workflow_id)
    ref_changes, missing = patch_workflow_references(out, ids_by_name)
    changes += ref_changes
    warnings += [f"{out.get('name')}: llama a '{m}', que no está en ese n8n" for m in missing]
    changes += disable_schedule_and_mail(out)
    if local:
        for c in downgrade_local_nodes(out):
            (warnings if c.startswith("AVISO") else changes).append(c)
    return out, changes, warnings
