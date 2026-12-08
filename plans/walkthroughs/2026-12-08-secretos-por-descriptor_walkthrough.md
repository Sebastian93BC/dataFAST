# Walkthrough: los secretos no van en los argumentos ni en el entorno de un proceso

Plan: [2026-12-08-secretos-por-descriptor_plan.md](../historyPlans/2026-12-08-secretos-por-descriptor_plan.md) (`SECRETOS-FD`). Aprobado el 2026-12-08 con las tres decisiones como se recomendaban:
- si un secreto llega por el descriptor y por el entorno, gana el descriptor y se avisa nombrando solo la variable;
- `db.sh` entra (S3);
- el banco de simulación y los ejemplos de `tests/offline/` van al backlog.

Lo encontró la plantilla en su paso 4, al correr `dfa deploy` y `dfa mongo` con los secretos del llavero (T30, «usar sin leer»).

## Commits (un paso, un commit; en `main`)

| Paso | Commit | Qué |
| :--- | :--- | :--- |
| plan | `ad0f35f` | Plan aprobado, con las decisiones |
| S1 | `3014b84` | La URI llega a `mongosh` por una tubería y los hijos de `deploy.py` arrancan sin secretos |
| S2 | `2e1d9db` | `deploy.py --secrets-fd N` |
| S3 | `89f2f9b` | `db.sh` pasa la URI a `mongosh` por la entrada estándar |
| S4 | `1998110` | Pruebas, D31, el contrato con `dfa` y el backlog |
| cierre | este commit | Walkthrough y registro |

## Qué cambió

| Antes | Ahora |
| :--- | :--- |
| `mongosh <URI> --quiet …`: cualquier proceso del mismo usuario veía la URI con `ps -ww` mientras corría el despliegue, `--migrate-control`, `--redact-error-values` o `--find-rejected` | `mongosh --nodb --quiet --eval 'db = connect(<lee el descriptor>).getSiblingDB(<base>); …'`, con la URI por una tubería heredada (`pass_fds`) |
| `mongosh`, el `node` de `build_project.js --check` y de `find_rejected.js` y los `git` heredaban `N8N_API_KEY` y `MONGODB_URI` | Arrancan sin `N8N_API_KEY`, `MONGODB_URI`, `DATAFAST_MONGO_URI` ni sus formas con rama (`child_env`, `run_child`) |
| Los secretos solo podían llegar a `deploy.py` por su entorno, que otro proceso del mismo usuario lee (`KERN_PROCARGS2`) | `--secrets-fd N`: un objeto JSON por un descriptor heredado, leído y cerrado al arrancar. Gana al entorno y al archivo de variables. El entorno sigue valiendo |
| `db.sh` pasaba la URI como argumento a `mongosh` en sus cuatro órdenes | `run_mongosh`: `printf` (interno del shell) por la entrada estándar a un `mongosh --nodb`, que arranca sin secretos en el entorno |

## El contrato para `dfa deploy`

`dfa deploy` arranca `deploy.py` con un entorno sin secretos, le hereda un descriptor con `{"N8N_API_KEY": "…", "MONGODB_URI": "…"}` y le pasa su número con `--secrets-fd N`. Por ejemplo:

```text
python3 .modules/dataFAST/deploy/deploy.py --project . --secrets-fd 3 … 3< <(printf '%s' "$json")
```

Desde Python, con `os.pipe()` y `pass_fds`.

- **Claves:** una o las dos, ninguna otra. `DATAFAST_MONGO_URI` no se acepta por aquí.
- **Lectura:** `deploy.py` lee el descriptor hasta el final y lo cierra antes de nada, también con `--dry-run` y `--env-template`.
- **Errores:** no es un objeto JSON, una clave que no se acepta, un valor que no es texto, un descriptor que no está abierto, o 1 o 2. Terminan con código 1 sin mostrar ningún valor. Una clave que no parece un nombre de variable ni siquiera se nombra.
- **`--secrets-fd 0`** lee la entrada estándar.

Está en `deploy/README.md` («Parámetros de cada ambiente») y en `docs/guides/environment-configuration.md`.

## Lo que se apartó del plan

- **Las comprobaciones nuevas van juntas en `test_dfa_deploy.py` §Z, no repartidas por los `mongosh` falsos de §M, §T, §X y §Y.** Esos solo cambiaron lo que esperan del `--eval` (`.getSiblingDB(…)`). §Z tiene un `mongosh` falso que lee la URI del descriptor que nombra su `--eval`, como el real, y envoltorios de `node` y `git` que apuntan su entorno. Cubre el general, el de procesos (con el `node` de `--check`), `--secrets-fd` y un proyecto de la plantilla.
- **`--secrets-fd 0` (la entrada estándar) se acepta. 1 y 2 no:** son la salida.
- **El aviso de precedencia también nombra el archivo de variables** si el secreto está ahí («… y también en .env: se usa el del descriptor»).
- **Las mutaciones:**
  - devolver a los hijos el entorno entero: fallan 2 comprobaciones de §Z;
  - volver a pasar la URI como argumento: fallan 4;
  - que el entorno gane al descriptor: fallan 2;
  - el `db.sh` anterior: fallan 3 de `test_db_sh.py`.

## Verificación

- **Sin conexión:**
  - todos los `tests/offline/test_*.js` y `test_*.py` pasan, salvo `test_errorhandler_metricas.js`, que escribe en una base y no se corre;
  - `test_dfa_deploy.py`: 214/214 (§Z nuevo, 19 comprobaciones);
  - `test_db_sh.py`: 12/12;
  - `check_workflows_static.js`: 0 defectos; los 4 avisos ya estaban.
- **`mongosh` 2.8.2, n8n 1.89.0 y MongoDB 7 desechables.** Contenedores `--rm` con puertos propios; el MongoDB arranca con un usuario y una contraseña inventados, así que la URI lleva un secreto reconocible. Las credenciales de n8n llevan esa contraseña.
- **Cómo se miró:**
  - un `mongosh` envoltorio en el `PATH` apuntó los argumentos y el entorno de cada llamada;
  - mientras corría cada orden, un hilo tomó `ps -ww -E -x -o pid=,command=` cada 0,1 s, con argumentos y entorno de todos los procesos del usuario;
  - solo se contó si aparecía la contraseña o la API key; nunca se imprimieron.
- **Las órdenes, con los secretos por `--secrets-fd`** desde un lanzador que hace de `dfa` y deja el entorno sin secretos:
  - `--general` y el de procesos;
  - una corrida real de `01_base_demo` (SUCCESS: las credenciales de n8n con contraseña funcionan);
  - `--migrate-control` desde una base vieja inventada (cuenta y `--yes`: 1 copiado);
  - `--redact-error-values` (cuenta y `--yes`);
  - `--find-rejected`.

  Todas terminaron con código 0. En todas:
  - los `mongosh` leyeron la URI por el descriptor;
  - la contraseña y la key no aparecieron en ningún argumento ni entorno de `mongosh`;
  - no aparecieron en ninguna toma de `ps`, aunque `mongosh` sí aparecía en 2 a 7 tomas de cada orden;
  - no aparecieron en la salida.
- **El control, con los secretos en el entorno de `deploy.py`:** el despliegue de procesos termina igual, y `mongosh` tampoco los lleva. `ps` los ve en 11 tomas, todas en el `python3` de `deploy.py`. Es el límite que queda hasta que `dfa` use `--secrets-fd` (D31).

  El control sirvió también para el muestreo: la primera vez pedía la columna `comm`, que en macOS no lleva el entorno, y no vio nada. Con `command` sí lo ve.
- **Los registros de `mongosh`** de la corrida (`~/.mongodb/mongosh/`, 24 archivos) no tienen la contraseña.
- **`db.sh`** contra el mismo MongoDB:
  - `apply-validators`, `inspect` y `register-models`, con la URI en el archivo de variables y en el entorno, terminan con código 0;
  - la contraseña no aparece en ningún argumento ni entorno de `mongosh`, ni en `ps`, ni en la salida.
- **Al terminar:**
  - mis dos contenedores parados (`--rm`) y la red `dfa-aj` quitada;
  - los volúmenes, igual que antes;
  - Docker Desktop sigue encendido: ya lo estaba, con el n8n del piloto (`datafast-piloto-suiche7b-n8n-1`) corriendo.

## Para la plantilla y el piloto (fuera de este repo)

- **`dfa deploy` puede adoptar `--secrets-fd`** desde el último commit de esta lista. Mientras no lo haga, el despliegue funciona igual: los hijos ya no llevan los secretos, pero el arranque de `deploy.py` sí (D31).
- **Este plan no cambia ningún workflow.** El primer `--general` con esta versión dirá «sin cambios» en los ocho generales.
- **`dfa mongo` (plantilla, `ced7505`) y `db.sh`** usan ya la misma forma: `mongosh --nodb` y la URI por un descriptor.
