#!/usr/bin/env python3
"""
test_db_sh.py — collections/scripts/db.sh trabaja sobre la base de control (plan N8N-MULTIPROYECTO, M7).

Copia db.sh a un directorio temporal con un archivo de variables sintético y un mongosh falso en el PATH que solo
dice a qué base cambiaría. No conecta a nada. El falso apunta aparte lo que recibe por la entrada estándar, sus
argumentos y su entorno: la URI le llega por la entrada estándar y por ningún otro sitio (SECRETOS-FD, S3).

Uso: python3 -I tests/offline/test_db_sh.py
"""
import json, os, shutil, subprocess, tempfile, pathlib
REPO = pathlib.Path(__file__).resolve().parents[2]
ok = fail = 0
def check(label, cond, detail=""):
    global ok, fail
    if cond: ok += 1; print("  ok ", label)
    else: fail += 1; print("  MAL", label, detail)

with tempfile.TemporaryDirectory() as tmp:
    root = pathlib.Path(tmp)
    (root / "collections" / "scripts").mkdir(parents=True)
    (root / "collections" / "models").mkdir()
    shutil.copy(REPO / "collections/scripts/db.sh", root / "collections/scripts/db.sh")
    (root / "collections/models/X.model.js").write_text("// x\n")
    bindir = root / "bin"; bindir.mkdir()
    spy = root / "spy.jsonl"
    (bindir / "mongosh").write_text(
        "#!/usr/bin/env python3\nimport json, os, sys\n"
        "[print('EVAL ' + a) for a in sys.argv[1:] if 'getSiblingDB' in a]\n"
        f"open({str(spy)!r}, 'a').write(json.dumps({{'argv': sys.argv, 'env': dict(os.environ), 'stdin': sys.stdin.read()}}) + '\\n')\n")
    (bindir / "mongosh").chmod(0o755)
    envf = root / ("." + "env")
    base_env = {k: v for k, v in os.environ.items() if k not in ("MONGODB_URI", "DATAFAST_MONGO_URI", "DATABASE_PREFIX", "DFA_BRANCH")}
    base_env["PATH"] = f"{bindir}:{base_env['PATH']}"
    def run(env_text, **extra):
        envf.write_text(env_text)
        r = subprocess.run(["sh", str(root / "collections/scripts/db.sh"), "register-models"], capture_output=True, text=True, env={**base_env, **extra})
        return r.returncode, r.stdout + r.stderr

    code, out = run("LOCAL__MONGODB_URI=mongodb://u:secreto@h1:27017/x\nLOCAL__DATABASE_PREFIX=datafast_\nMONGODB_DATABASE=vieja\n")
    check("local: base de control con prefijo", code == 0 and "getSiblingDB('datafast_dataFAST')" in out, out)
    check("no imprime la contraseña", "secreto" not in out, out)
    check("avisa de MONGODB_DATABASE", "MONGODB_DATABASE ya no se usa" in out, out)
    calls = [json.loads(l) for l in spy.read_text().splitlines()]
    check("la URI llega a mongosh por la entrada estándar, que lee su --eval, y arranca sin conexión", calls
          and all(c["stdin"] == "mongodb://u:secreto@h1:27017/x" and "--nodb" in c["argv"]
                  and any("readFileSync(0" in a for a in c["argv"]) for c in calls), calls)
    check("ni en sus argumentos ni en su entorno", not any("secreto" in a for c in calls for a in c["argv"])
          and not any("secreto" in v for c in calls for v in c["env"].values()), calls)
    spy.write_text("")
    code, out = run("LOCAL__DATABASE_PREFIX=p_\n", MONGODB_URI="mongodb://u:secreto2@h9:1", N8N_API_KEY="clave-inventada",
                    LOCAL__MONGODB_URI="mongodb://u:secreto3@h9:1")
    calls = [json.loads(l) for l in spy.read_text().splitlines()]
    check("con la URI en el entorno de db.sh, mongosh arranca sin ella ni la API key", code == 0 and calls
          and all(c["stdin"] == "mongodb://u:secreto2@h9:1" for c in calls)
          and not any(k in c["env"] for c in calls for k in ("MONGODB_URI", "N8N_API_KEY", "LOCAL__MONGODB_URI")), (code, out, calls))
    code, out = run("MONGODB_URI=mongodb://h1:27017\n")
    check("local sin prefijo: error", code == 1 and "LOCAL__DATABASE_PREFIX" in out, out)
    code, out = run("DEVELOPMENT__MONGODB_URI=mongodb://h2:27017\nLOCAL__DATABASE_PREFIX=datafast_\n", DFA_BRANCH="development")
    check("development: dataFAST sin prefijo", code == 0 and "getSiblingDB('dataFAST')" in out and "h2:27017" in out, out)
    code, out = run("DATAFAST_MONGO_URI=mongodb://h3:27017\nLOCAL__DATABASE_PREFIX=p_\n")
    check("DATAFAST_MONGO_URI como respaldo, con aviso", code == 0 and "h3:27017" in out and "el nombre normal es MONGODB_URI" in out, out)
    code, out = run("LOCAL__DATABASE_PREFIX=p_\nMONGODB_URI=mongodb://archivo:1\n", MONGODB_URI="mongodb://entorno:1")
    check("la variable de entorno gana", code == 0 and "entorno:1" in out and "(entorno)" in out, out)
    code, out = run("LOCAL__DATABASE_PREFIX=mal.prefijo\nMONGODB_URI=mongodb://h:1\n")
    check("prefijo con punto: error", code == 1 and "invalido" in out, out)
    code, out = run("LOCAL__DATABASE_PREFIX=p_\n")
    check("sin URI: error", code == 1 and "Falta MONGODB_URI" in out, out)
print(f"\n{ok}/{ok+fail} comprobaciones correctas")
raise SystemExit(1 if fail else 0)
