#!/usr/bin/env sh
# db.sh — Toolkit de base de datos para dataFAST.
set -eu

script_root=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
collections_dir="$script_root/collections"
scripts_dir="$collections_dir/scripts"
env_file="$script_root/.env"

usage() {
  cat <<'EOF'
db.sh — Toolkit de base de datos para dataFAST.

Uso:
  db.sh <subcomando> [opciones]

Subcomandos:
  inspect            Fotografia el estado real de la base (validadores, indices,
                     muestras) en collections/snapshots/latest/ y reporta el drift
                     contra collections/schemas/. Nunca sobrescribe schemas/.
  apply-validators   Aplica los validadores $jsonSchema con collMod y asegura los
                     indices. NO destructivo: no borra datos ni colecciones.
  register-models    Re-registra los modelos en la coleccion Model para que la UI
                     del repositorio refleje los campos actuales. Idempotente.
  setup              DESTRUCTIVO: regenera y ejecuta setup_collections.js (drop +
                     create + indices + semillas). Solo greenfield/dev. Exige --yes.
  dict               Regenera collections/DICCIONARIO_DE_DATOS.md.

Opciones:
  --limit N          inspect: documentos de muestra por coleccion (default 5).
  --collection NAME  inspect: limita a una sola coleccion.
  --dry-run          apply-validators/setup: genera e imprime sin ejecutar.
  --yes              setup: confirma el borrado de las colecciones.
  -h, --help         Muestra esta ayuda.

Conexion (.env en la raiz del repo, ver .env.example; plan N8N-MULTIPROYECTO):
  Rama: DFA_BRANCH (por defecto local). Cada variable se busca como variable
        de entorno, despues <RAMA>__VAR y despues VAR en el .env.
  URI:  MONGODB_URI (DATAFAST_MONGO_URI se acepta con aviso si falta).
  Base: siempre la de control, <prefijo>dataFAST. El prefijo es
        LOCAL__DATABASE_PREFIX y solo se usa en la rama local.
        MONGODB_DATABASE y DATAFAST_MONGO_DB ya no se usan.
  Antes de conectar se imprime el host y la base (nunca las credenciales).

Ejemplos:
  db.sh inspect --limit 3
  db.sh apply-validators --dry-run
  db.sh register-models
  db.sh dict
EOF
}

fail() {
  printf '[error] %s\n' "$1" >&2
  exit 1
}

require_mongosh() {
  command -v mongosh >/dev/null 2>&1 || fail \
    "mongosh no esta instalado o no esta en PATH. Instalalo desde https://www.mongodb.com/docs/mongodb-shell/install/"
}

# Lee una variable de .env sin evaluar el archivo: un .env con comillas raras o
# sustituciones no debe poder ejecutar nada.
read_env_var() {
  [ -f "$env_file" ] || return 1
  sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$env_file" | tail -n 1
}

# Lee una variable de .env y le quita las comillas envolventes.
read_env_clean() {
  read_env_var "$1" | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//" || true
}

# Rama de las variables: DFA_BRANCH, o local (la de las pruebas de este repo).
branch=${DFA_BRANCH:-local}
branch_prefix=$(printf '%s' "$branch" | tr '[:lower:]-' '[:upper:]_')__

# Valor de una variable con la precedencia del despliegue: entorno, <RAMA>__VAR
# y VAR del archivo. Deja el valor en $found y el nombre con el que se encontro
# en $found_as (sin subshell, para que las dos lleguen al llamador).
lookup() {
  found=""; found_as=""
  eval "found=\${$1:-}"
  if [ -n "$found" ]; then found_as="$1 (entorno)"; return 0; fi
  found=$(read_env_clean "$branch_prefix$1")
  if [ -n "$found" ]; then found_as="$branch_prefix$1"; return 0; fi
  found=$(read_env_clean "$1")
  [ -z "$found" ] || found_as="$1"
}

# Avisa de las variables que dejaron de usarse con N8N-MULTIPROYECTO.
warn_retired() {
  [ -f "$env_file" ] || return 0
  for var in MONGODB_DATABASE DATAFAST_MONGO_DB; do
    if grep -Eq "^[[:space:]]*([A-Z0-9_]+__)?$var[[:space:]]*=" "$env_file"; then
      printf '[warn] %s ya no se usa: la base es la de control, <prefijo>dataFAST (plan N8N-MULTIPROYECTO).\n' "$var" >&2
    fi
  done
}

# Resuelve mongo_uri y mongo_db_eval. mongo_db_eval es el prefijo de --eval que
# lee la URI de la entrada estandar, conecta y cambia a la base de control
# (run_mongosh); void(...) evita que mongosh imprima nada, para no ensuciar la
# salida JSON de inspect.
require_uri() {
  warn_retired
  lookup MONGODB_URI; mongo_uri=$found; uri_var=$found_as
  if [ -z "$mongo_uri" ]; then
    lookup DATAFAST_MONGO_URI; mongo_uri=$found; uri_var=$found_as
    [ -z "$mongo_uri" ] || printf '[warn] Se usa %s: el nombre normal es MONGODB_URI.\n' "$uri_var" >&2
  fi
  if [ -z "$mongo_uri" ]; then
    fail "Falta MONGODB_URI (como variable de entorno, ${branch_prefix}MONGODB_URI o MONGODB_URI en $env_file). Ver .env.example."
  fi
  case "$mongo_uri" in
    mongodb://*|mongodb+srv://*) ;;
    *) fail "$uri_var no empieza por mongodb:// ni mongodb+srv://." ;;
  esac

  db_prefix=""
  if [ "$branch" = "local" ]; then
    lookup DATABASE_PREFIX; db_prefix=$found
    [ -n "$db_prefix" ] || fail "Falta LOCAL__DATABASE_PREFIX en $env_file: en local las bases llevan el prefijo del proyecto (p. ej. datafast_)."
  fi
  mongo_db="${db_prefix}dataFAST"
  case "$mongo_db" in
    *[!A-Za-z0-9_-]*) fail "Nombre de base invalido: $mongo_db (revisa LOCAL__DATABASE_PREFIX)" ;;
  esac
  mongo_db_eval="void (db = connect(require('fs').readFileSync(0, 'utf8')).getSiblingDB('$mongo_db'));"

  uri_host=$(printf '%s\n' "$mongo_uri" | sed -e 's#^mongodb[^:]*://##' -e 's#^[^@]*@##' -e 's#[/?].*##')
  printf '[info] Conexion: host %s (%s) | rama %s | base de control: %s\n' "$uri_host" "$uri_var" "$branch" "$mongo_db" >&2
}

# mongosh con la URI por la entrada estandar (SECRETOS-FD, D31): ni sus
# argumentos ni su entorno la llevan, porque otro proceso del mismo usuario los
# puede leer. printf es interno del shell, asi que la URI tampoco va en los
# argumentos de otro proceso. mongosh arranca sin conexion (--nodb) y el
# --eval de mongo_db_eval, que va primero, la lee y conecta.
run_mongosh() {
  printf '%s' "$mongo_uri" | env -u MONGODB_URI -u DATAFAST_MONGO_URI -u N8N_API_KEY \
    -u "${branch_prefix}MONGODB_URI" -u "${branch_prefix}DATAFAST_MONGO_URI" -u "${branch_prefix}N8N_API_KEY" \
    mongosh --nodb --quiet "$@"
}

# --- parseo de argumentos --------------------------------------------------
subcommand=""
sample_limit=5
only_collection=""
dry_run=0
assume_yes=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --limit)
      [ "$#" -ge 2 ] || fail "--limit requiere un valor."
      sample_limit="$2"; shift ;;
    --collection)
      [ "$#" -ge 2 ] || fail "--collection requiere un valor."
      only_collection="$2"; shift ;;
    --dry-run) dry_run=1 ;;
    --yes) assume_yes=1 ;;
    -*) printf '[error] Opcion desconocida: %s\n\n' "$1" >&2; usage >&2; exit 1 ;;
    *)
      if [ -z "$subcommand" ]; then subcommand="$1"
      else fail "Argumento inesperado: $1"; fi ;;
  esac
  shift
done

[ -n "$subcommand" ] || { usage >&2; exit 1; }

case "$sample_limit" in
  ''|*[!0-9]*) fail "--limit debe ser un entero, recibido: $sample_limit" ;;
esac

# --- subcomandos -----------------------------------------------------------
cmd_inspect() {
  require_mongosh
  require_uri
  snapshot_dir="$collections_dir/snapshots/latest"
  printf '[info] Inspeccionando la base y escribiendo en %s\n' "${snapshot_dir#"$script_root"/}"
  run_mongosh \
    --eval "$mongo_db_eval var SAMPLE_LIMIT=$sample_limit; var ONLY_COLLECTION='$only_collection';" \
    --file "$scripts_dir/inspect_collections.js" \
    | node "$scripts_dir/sync_snapshot.js" "$collections_dir"
}

cmd_apply_validators() {
  generated="$scripts_dir/apply_validators.js"
  printf '[info] Regenerando %s desde collections/schemas/\n' "${generated#"$script_root"/}"
  node "$scripts_dir/generate_validators.js" "$collections_dir"

  if [ "$dry_run" -eq 1 ]; then
    printf '[dry-run] No se ejecuta nada. Script generado:\n\n'
    cat "$generated"
    return 0
  fi

  require_mongosh
  require_uri
  printf '[info] Aplicando validadores e indices (collMod, no destructivo)\n'
  run_mongosh --eval "$mongo_db_eval" --file "$generated"
  printf '[ok] Validadores e indices aplicados.\n'
}

cmd_register_models() {
  require_mongosh
  require_uri
  found=0
  for model in "$collections_dir"/models/*.model.js; do
    [ -f "$model" ] || continue
    found=$((found + 1))
    printf '[info] Registrando %s\n' "$(basename "$model")"
    run_mongosh --eval "$mongo_db_eval" --file "$model"
  done
  [ "$found" -gt 0 ] || fail "No se encontro ningun *.model.js en $collections_dir/models/"
  printf '[ok] %s modelo(s) registrado(s).\n' "$found"
}

cmd_setup() {
  generated="$scripts_dir/setup_collections.js"
  printf '[info] Regenerando %s desde collections/schemas/\n' "${generated#"$script_root"/}"
  node "$scripts_dir/generate_setup.js" "$collections_dir"

  if [ "$dry_run" -eq 1 ]; then
    printf '[dry-run] No se ejecuta nada. Script generado:\n\n'
    cat "$generated"
    return 0
  fi

  [ "$assume_yes" -eq 1 ] || fail "setup hace DROP de las colecciones. Repite con --yes para confirmar."
  require_mongosh
  require_uri
  printf '[warn] Ejecutando setup DESTRUCTIVO contra la base del .env\n'
  run_mongosh --eval "$mongo_db_eval" --file "$generated"
  printf '[ok] Base inicializada.\n'
}

cmd_dict() {
  printf '[info] Generando el diccionario de datos\n'
  node "$scripts_dir/generate_data_dictionary.js" "$collections_dir"
}

case "$subcommand" in
  inspect)           cmd_inspect ;;
  apply-validators)  cmd_apply_validators ;;
  register-models)   cmd_register_models ;;
  setup)             cmd_setup ;;
  dict)              cmd_dict ;;
  *) printf '[error] Subcomando desconocido: %s\n\n' "$subcommand" >&2; usage >&2; exit 1 ;;
esac
