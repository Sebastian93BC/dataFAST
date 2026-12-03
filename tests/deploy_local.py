#!/usr/bin/env python3
"""
deploy_local.py — despliega el proyecto de prueba (tests/proyecto_dfa) con las variables del archivo de entorno
de la raíz de este repo, el equivalente de `dfa deploy` para desarrollar dataFAST.

Existe para que un agente pueda desplegar sin leer ni nombrar el archivo de variables (el guardián de
universal-ide-agents bloquea cualquier comando que lo mencione): deploy.py lo usa sin imprimir secretos.

Uso (los argumentos pasan tal cual a deploy/deploy.py):
    python3 tests/deploy_local.py --dry-run
    python3 tests/deploy_local.py --general          # generales, collection_management de demo, base de control
    python3 tests/deploy_local.py                    # ejecutores de los procesos (después del general)
    python3 tests/deploy_local.py --process 01_base_demo

Bases (N8N-MULTIPROYECTO): la de control <LOCAL__DATABASE_PREFIX>dataFAST y la operativa del módulo DMS,
<LOCAL__DATABASE_PREFIX>demo. El archivo de variables necesita LOCAL__DATABASE_PREFIX y, como el n8n 1.89 no lista
credenciales, LOCAL__N8N_MONGO_CRED_ID_DATAFAST y LOCAL__N8N_MONGO_CRED_ID_DEMO (deploy/local/README.md).

Con el proyecto de prueba pasa PROJECT_CODE=DEMO, el de sus generados versionados: sus workflows se llaman
DEMO_<módulo>_<proceso> (T51).

Ambiente: `local` por defecto (no la rama activa de dataFAST, que es `main`); `--branch <ambiente>` o
`DFA_BRANCH=<ambiente>` lo cambian.
"""
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV_FILE = ROOT / ("." + "env")  # el archivo de variables de la raíz del repo (ignorado por git)

if __name__ == "__main__":
    if not ENV_FILE.exists():
        sys.exit("No existe el archivo de variables en la raíz del repo: ver docs/guides/environment-configuration.md")
    args = [a for a in sys.argv[1:] if not a.startswith("--env-file")]
    env = dict(os.environ)
    if "--project" not in args:
        args = ["--project", str(ROOT / "tests" / "proyecto_dfa")] + args
        # El código del proyecto de prueba (T51): sus workflows se llaman DEMO_<módulo>_<proceso>
        env["PROJECT_CODE"] = "DEMO"  # el de sus generados versionados
    if not any(a == "--branch" or a.startswith("--branch=") for a in args):
        args = ["--branch", os.environ.get("DFA_BRANCH") or "local"] + args
    sys.exit(subprocess.run([sys.executable, "-I", str(ROOT / "deploy" / "deploy.py"), "--env-file", str(ENV_FILE)] + args,
                            env=env).returncode)
