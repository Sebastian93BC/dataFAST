# Plan: los secretos no van en los argumentos ni en el entorno de un proceso (`SECRETOS-FD`)

`ID: SECRETOS-FD` | `Estado: Completado (aprobado el 2026-12-08 con las decisiones del §4; walkthrough en ../walkthroughs/2026-12-08-secretos-por-descriptor_walkthrough.md)` | `Creado: 2026-12-08`

## 1. Contexto

En el paso 4 de la plantilla, `dfa deploy` corrió `deploy.py` con los secretos del llavero en el entorno, como pide nuestro contrato (decisión T30 de la plantilla). La plantilla encontró dos cosas en `deploy/deploy.py` (`a71cf9f`, el del piloto) que van contra «usar sin leer»:

1. **La URI va como argumento de `mongosh`.** Mientras corre, cualquier proceso del mismo usuario la ve con `ps -ww`, también una sesión de agente.
2. **Los secretos llegan a `deploy.py` por su entorno.** La plantilla comprobó, con una variable inventada, que otro proceso del mismo usuario lee el entorno de arranque de un `python3` o un `mongosh` (`sysctl KERN_PROCARGS2`), aunque el proceso la borre después.

No es urgente para el piloto: la plantilla solo probó `--dry-run`, que no usa secretos. El despliegue real con el llavero será en la sesión con la persona, al final del paso 4. Si este plan no llega antes, esa prueba se anota con esta limitación.

## 2. Lo que hay hoy [VERIFICADO]

- **Un solo sitio llama a `mongosh`:** la función `mongosh()` (`deploy/deploy.py:773`), con `cmd = ["mongosh", cfg.mongo_uri, "--quiet", "--eval", …, "--file", …]`. Pasan por ella:
  - el despliegue (`check_control_base`, validadores, semillas);
  - `--migrate-control`;
  - `--redact-error-values`;
  - `--find-rejected`.
- **Los hijos heredan el entorno entero, con `N8N_API_KEY` y `MONGODB_URI`:**
  - `mongosh`;
  - `node build_project.js --check`: `check_env = dict(os.environ)`, en `deploy.py:1558`;
  - `node find_rejected.js`;
  - los `git`.

  Ninguno de ellos usa los secretos, salvo `mongosh`, que usa la URI.
- **La API key de n8n no sale del proceso:** va en la cabecera de `urllib`, dentro de `deploy.py`.
- **`collections/scripts/db.sh`** (la herramienta de base de este repo, la que corren los agentes) hace lo mismo en sus 4 llamadas: `mongosh "$mongo_uri" …` (líneas 173, 193, 205 y 226).
- **`mongosh` 2.8.2 de esta máquina** lee la URI por un descriptor heredado, sin servidor. Lo probé con un texto inventado:
  - `--nodb --eval 'var u = require("fs").readFileSync(<fd>, "utf8")'` y `pass_fds` desde Python;
  - lo que se define en `--eval` lo ve el `--file`;
  - por la entrada estándar (`readFileSync(0)`) también funciona.

## 3. Los pasos

### S1. `mongosh()` recibe la URI por una tubería y arranca sin secretos en el entorno

Como `dfa mongo` (plantilla, `ced7505`):

1. `os.pipe()`; se escribe la URI en el extremo de escritura y se cierra.
2. `subprocess.run([... "mongosh", "--nodb", "--quiet", "--eval", ..., "--file", ...], pass_fds=(r,), env=child_env())`.
3. El `--eval` empieza con:

   ```js
   const __fs = require("fs");
   db = connect(__fs.readFileSync(<r>, "utf8")).getSiblingDB(<base>);
   __fs.closeSync(<r>);
   ```

   Después siguen las constantes de siempre (`PROJECT_CODE`, `APPLY`…). El `--file` no cambia.
4. Si `mongosh` falla al conectar, el error se sigue mostrando con la URI cambiada por `<MONGODB_URI>`, como hoy.

`child_env()` es una copia de `os.environ` sin los secretos: `N8N_API_KEY`, `MONGODB_URI`, `DATAFAST_MONGO_URI` y sus formas con rama (`<RAMA>__MONGODB_URI`…). La usan **todos** los hijos de `deploy.py` (`mongosh`, `node`, `git`), no solo `mongosh`: ninguno necesita los secretos.

La URI (unos cientos de bytes) cabe de sobra en el búfer de la tubería, así que escribirla antes de arrancar no se bloquea. Si alguna vez no cupiera, se escribe desde un hilo.

### S2. `deploy.py --secrets-fd N`

`deploy.py` acepta también los secretos por un descriptor heredado. Lee un JSON una vez al arrancar y cierra el descriptor. Por ejemplo, el `dfa` de la plantilla:

```text
exec 3< <(printf '%s' "$json")
python3 .modules/dataFAST/deploy/deploy.py --secrets-fd 3 ...
```

O con `pass_fds` desde Python.

- **Forma:** un objeto con `N8N_API_KEY` y/o `MONGODB_URI`, con valores de texto.
  - Una clave desconocida o un valor que no es texto: error que nombra la clave, nunca el valor.
  - Si no es JSON: error sin el contenido.
  - Un descriptor que no está abierto: error claro.
  - El nombre antiguo `DATAFAST_MONGO_URI` no se acepta por aquí: es una interfaz nueva.
- **Precedencia:** descriptor > variable de entorno > archivo de variables (este último nunca en un proyecto de la plantilla, T30). Si un secreto llega por el descriptor y también por el entorno, gana el descriptor y se avisa.
- **El entorno sigue valiendo** para quien no use `dfa`. Cuando la plantilla lo adopte, `dfa deploy` pasa a usar `--secrets-fd`: eso es trabajo de la plantilla, no de este repo.
- **En un proyecto de la plantilla,** el mensaje de «faltan: MONGODB_URI» nombra las dos vías: el entorno y `--secrets-fd`.
- **Con S1:** el secreto que llega por el descriptor nunca pasa a un entorno. `deploy.py` lo guarda en memoria y se lo da a `mongosh` por su propia tubería.

### S3. `db.sh`, igual

Las 4 llamadas de `collections/scripts/db.sh` pasan a `mongosh --nodb`, con la URI por la entrada estándar:

```sh
printf '%s' "$mongo_uri" | mongosh --nodb --quiet --eval '<lee fd 0 y conecta>' …
```

`printf` es interno del shell, así que la URI no aparece en ningún argumento.
- El `mongosh` de `db.sh` arranca con un entorno sin la URI: `env -u MONGODB_URI -u DATAFAST_MONGO_URI`.
- `db.sh inspect` sigue mandando la salida a `node sync_snapshot.js`, y ese `node` tampoco necesita la URI.

### S4. Pruebas, documentación y decisión

- **`test_dfa_deploy.py`:**
  - Los `mongosh` falsos de §M, §T, §X y §Y leen la URI del descriptor que nombra el `--eval`, como el real, y apuntan sus argumentos y su entorno.
  - Comprobaciones nuevas:
    - la URI no está en ningún argumento ni en el entorno de `mongosh`;
    - `N8N_API_KEY` tampoco está en el entorno de `mongosh` ni del `node` de `--check`;
    - el falso recibe la URI por el descriptor.
  - `--secrets-fd`: secretos solo por el descriptor (con el entorno vacío de secretos, también en un proyecto de la plantilla); la precedencia con su aviso; JSON mal formado, clave desconocida y valor no texto sin mostrar el valor; descriptor cerrado; el descriptor queda cerrado después.
- **`test_db_sh.py`:** el `mongosh` falso comprueba que la URI le llega por la entrada estándar y no por los argumentos ni por el entorno.
- **`docs/knowledge/design-decisions.md`:** D31, «los secretos no van en argumentos ni en el entorno de un hijo», con los límites de §5.
- **Documentación:**
  - `docs/guides/environment-configuration.md` y `deploy/README.md` documentan `--secrets-fd` (el contrato con `dfa`);
  - `AGENTS.md`: una línea;
  - `CHANGELOG.md`;
  - `plans/backlog.md`: el banco de simulación y los ejemplos de `tests/offline/` (decisión 3).

### S5. Verificación en el n8n y MongoDB desechables

- **El montaje:**
  - `aj-mongo` arranca con un usuario y una contraseña inventados, para que la URI lleve un secreto reconocible;
  - el n8n 1.89.0 de siempre, con `--rm` y puertos propios;
  - un `mongosh` envoltorio en el `PATH` apunta sus argumentos y su entorno de arranque y después ejecuta el real.
- **Qué se corre:**
  - `--general` y el despliegue de procesos;
  - `--migrate-control` (con `--yes`, sobre una base vieja inventada en ese MongoDB);
  - `--redact-error-values`;
  - `--find-rejected`.

  Todo con los secretos llegando por `--secrets-fd`, desde un lanzador que hace de `dfa` y deja el entorno sin secretos. Un despliegue más con los secretos en el entorno, para la vía de siempre.
- **Qué se comprueba:**
  - todo termina como hoy;
  - la contraseña inventada no aparece en ningún argumento ni entorno apuntado;
  - tampoco en `ps -ww -E` tomado durante la corrida;
  - tampoco en los registros de `mongosh` de esa corrida (`~/.mongodb/mongosh/`), solo con `grep -l`.
- **`db.sh`:** se comprueba con `inspect` y `apply-validators` contra ese MongoDB.
- **Al terminar:** los volúmenes no se tocan. Antes de apagar Docker Desktop (si lo encendí yo), `docker ps`: si hay algún contenedor que no es mío, se queda encendido. La persona puede tener levantado el n8n local del piloto para la sesión final del paso 4 de la plantilla, y apagar Docker lo tumbaría.

## 4. Decisiones (aprobadas el 2026-12-08, las tres como se recomendaban)

1. **Precedencia si un secreto llega por el descriptor y por el entorno.** **Gana el descriptor y se avisa, nombrando solo la variable.** Lo que se pasa a propósito vale más que lo que se hereda. Con `dfa` no debería pasar: cuando `dfa deploy` adopte `--secrets-fd`, arrancará `deploy.py` con un entorno sin secretos. El aviso queda para quien lo corra a mano.
2. **¿Incluir `db.sh` (S3)?** **Sí.** No la usan los proyectos, pero la corren los agentes en este repo, con la URI del clúster dummy, y la expone igual.
3. **El banco de simulación** (`tests/simulation/lib.js`) y los ejemplos `mongosh "$DATAFAST_MONGO_URI" …` de `tests/offline/*.js` y sus README también pasan la URI como argumento. **Van al backlog** (en S4): no los corre ningún proyecto ni el despliegue.

## 5. Lo que no resuelve (va en D31)

- **Un proceso del mismo usuario con permisos de depuración** puede leer la memoria de `deploy.py` o de `mongosh`. Esto quita la exposición trivial (`ps`, el entorno de arranque), no esa.
- **`pass_fds` y los descriptores heredados** son de macOS y Linux. En Windows no aplica, y el despliegue no se usa allí.
- **Mientras la plantilla no adopte `--secrets-fd`,** `dfa deploy` sigue dando los secretos por el entorno de `deploy.py`: S1 los quita de los hijos, pero no del arranque de `deploy.py`.

## 6. Commits

Un paso, un commit, en `main`: el plan, S1, S2, S3, S4, y el cierre con el walkthrough. Con S5 dentro de los pasos que verifica.
