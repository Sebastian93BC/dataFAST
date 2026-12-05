# Plan: lo que salió de las cinco tareas del piloto (`AJUSTES-PILOTO`)

`ID: AJUSTES-PILOTO` | `Estado: Completado (2026-12-04; aprobado el mismo día con las tres recomendaciones y seis puntos más, P7–P12)` | `Creado: 2026-12-03`

## 1. Contexto

El agente de la plantilla generó el piloto (`piloto-suiche7b`) desde cero e hizo cinco tareas con dataFAST en `d624ad8`. En el n8n local del piloto desplegó tres procesos de dos módulos (`DMS/01_transactions`, `DMS/02_reconciliation` y `REP/01_reconciliation_summary`), y los tres llegaron a `COMPLETED`.

Funcionó: la base de control con `projectCode`, la migración sin borrar, el despliegue general aparte del de procesos, la credencial por base con su aviso, y la cadencia (`SKIPPED` con `skipReason`, y la etapa 2 del módulo corre igual).

Este plan recoge los seis puntos que el usuario trajo de esas tareas (P1–P6) y seis más que añadió al aprobarlo (P7–P12).

**Corrección del usuario (2026-12-04):** `REP/01_reconciliation_summary` se deshizo. Declaraba `database: suiche7b` y escribía en la base `reportes` con un `$merge` a `{ db, coll }`, y eso va contra la regla de la plantilla de que un módulo trabaja con una sola base (ahora en su `naming-and-structure.md`). La pregunta de traducir por rama el `db` de un `$merge` se retiró. En su lugar el piloto tiene el módulo `MER` con su propia base, `comercios`, y con él se probó en el n8n local: la parada cuando falta la credencial de una base, la parada con documentos de otro proyecto en la base de control, dos `collection_management` (uno por base), cada nodo con la credencial de su base, el despliegue de proceso sin tocar los generales y un fallo por validador con su relanzamiento. Todo funcionó.

## 2. Los puntos

### P1. El despliegue general falla en un proyecto sin procesos

**Hoy:** en un proyecto recién generado, `deploy.py --general --dry-run` da dos errores, «No hay procesos de dataFAST» y «lo generado no está al día». El primero sale de `build_project.js:386`, que lanza un error si no hay procesos. El segundo es `deploy.py`, que antes de desplegar ejecuta `build_project.js --check` y para si falla.

**Propuesta:**
- **`build_project.js`:** sin procesos, da un aviso («ningún proceso de dataFAST en `src/`: nada que generar») y sale con 0, con y sin `--check`. Un `--process` que no existe sigue siendo error.
- **`deploy.py --general`:** sin procesos, no ejecuta `--check` y lo dice. Despliega los generales, el panel y los workflows del proyecto entero, y crea las colecciones de control. No hay `collection_management`, porque ningún módulo declara base: ya avisa de eso.
- **`deploy.py` sin `--general`:** sin procesos que desplegar, se detiene con un mensaje claro: no hay nada que hacer.

**Pruebas:** `test_dfa_deploy.py` y `test_dfa_build_project.js`, con un proyecto sin procesos.

### P2. El orden entre el general y la migración

`--migrate-control` exige que la base de control ya tenga sus colecciones, así que el general va antes. Lo dicen el error de la migración y el paso 3 de la guía. Pero se contradicen con eso:
- **§5 del plan `N8N-MULTIPROYECTO`:** pone la migración antes del general.
- **La guía `migracion-base-de-control.md`, línea 40:** manda migrar antes de repetir el general.
- **«Lo que queda fuera» del walkthrough:** dice «el despliegue general, la migración y la regeneración», con la regeneración al final.

**Hay un caso sin salida.** La base de control tiene documentos sin `projectCode` y le falta alguna de las tres colecciones. El general se detiene por esos documentos, y la migración se detiene porque falta una colección.

**Propuesta (decisión 2):** que `--migrate-control --yes` cree antes las colecciones de control que falten, con `apply_validators.js`. Es lo mismo que hace el general: crea con validador e índices y nunca hace `drop()`. Sin `--yes`, cuenta contra las que existen y dice cuáles crearía. Así el orden deja de importar. Las docs dirán un orden, que también es el natural:
1. regenerar con `build_project.js`;
2. general;
3. migración;
4. despliegue de procesos.

El otro orden también funcionará.

**Docs:**
- §5 del plan, en `historyPlans/`, con una nota de corrección fechada;
- la guía de migración (pasos y sección del piloto);
- el walkthrough de `N8N-MULTIPROYECTO`;
- `deploy/README.md` y `CHANGELOG.md`.

**Pruebas:** M9 repetido sobre una base de control vacía: la migración con `--yes` antes del general.

### P3. Operaciones compuestas en el generador (I6 y D4 del backlog)

**Hoy:**
- **El nodo queda vacío:** `adapt_operation.js:417` deja vacía la operación entera si es una carpeta.
- **El piloto la compone con un script propio:** la tarea la compuso con `src/DMS/02_reconciliation/dataFAST/compose_00_switch_reconciliation.js`, que usa funciones de dataFAST, y funcionó en n8n.
- **`--check` la da siempre por desactualizada,** y su mensaje dice que se regenere todo el proyecto. Hacerlo deja el ejecutor con el nodo vacío y borra el workflow de prueba («sobra»).
- **Hay que desplegar con `--skip-check`.**

**Especificación: ese script, generalizado.** Lo hará `build_project.js` (con `adapt_operation.js` y `build_executor.js`) para toda carpeta `operations/mongo/NN_<nombre>/` con piezas `a_<nombre>.mongodb`, `b_<nombre>.mongodb`…:

1. **Piezas en orden de letra.** Cada una se adapta sola con `adaptOperation`: `D` desde `Set_RunDate`, `Infinity`, `TOOL`, `RUN_ID`, `MODE` y el blame de n8n. Una pieza que no se adapta deja la operación entera con el nodo vacío y su motivo, como hoy.
2. **Nombres de los nodos:** la última pieza es `MongoDB_<operación>`, el nombre de siempre de la operación, así que el ErrorHandler y las pruebas no cambian. Las demás se llaman `MongoDB_<operación>_<pieza>`, por ejemplo `MongoDB_00_switch_reconciliation_a_rates`, los mismos nombres que el script del piloto.
3. **`X <- pieza <letra>_<nombre>`** (línea `Parámetros` de la pieza que recibe):
   - Se toma el valor de ejemplo de `const X = …;` del cuerpo.
   - Tiene que aparecer **exactamente una vez** en el query adaptado, como `{ $literal: X }` (la forma del piloto).
   - Se sustituye por lo que devuelve el nodo de esa pieza: `$('<nodo>').first().json` si el ejemplo es un objeto, o `$('<nodo>').all().map(i => i.json)` si es un array.
   - Si aparece cero veces o más de una, o la pieza nombrada no existe o va después, es un error de `build_project.js`.
4. **Una pieza que se lee no escribe.** Si otra pieza la nombra con `<- pieza` y termina en `$merge` u `$out`, es un error: ese nodo no devolvería documentos. El aviso «no termina en `$merge`» se quita en las piezas que no son la última.
5. **Pieza que no devuelve nada (decisión 3).** Los nodos llevan `alwaysOutputData`, así que la pieza siguiente recibiría `{}` y escribiría con un valor vacío. En su lugar, la expresión falla con un mensaje que nombra la pieza vacía («la pieza a_rates de 00_switch_reconciliation no devolvió documentos»): la siguiente no corre, el ejecutor cae y el ErrorHandler sella el log como `FAILED`, como cualquier otro fallo de una operación. Nada de pasar `{}`.
6. **La cabecera es de la operación:**
   - **`Cadencia`:** la de todas las piezas, que deben declarar la misma; si no coinciden, es un error.
   - **`D` de ejemplo:** la misma en todas (lo comprueba el script).
   - **`Borrado previo`:** el de cada pieza va como nodo delante de ella. `build_executor.js` pasa de un nodo previo por operación a una **cadena** de nodos por operación.
7. **El ejecutor:** `Switch → [borrado] → a → … → última → cierre del log`. **La prueba:** `Trigger_Manual → Set_RunDate → la misma cadena`.
8. **`--check` compara la composición.** Su mensaje deja de mandar a regenerar todo el proyecto: nombra cada proceso desactualizado con su comando (`build_project.js --project . --process src/<módulo>/<proceso>`).

**Criterio de aceptación:**
- `build_project.js`, sobre una copia del piloto en el scratchpad (el piloto solo se lee), genera para `00_switch_reconciliation` los mismos nodos y conexiones que su script, salvo los IDs y la línea de comentario del autor.
- Después, el piloto puede borrar su script y desplegar sin `--skip-check`. Eso lo hace la plantilla o el usuario, no dataFAST.

**Pruebas:**
- **Un proceso compuesto de ejemplo** en `tests/proyecto_dfa`, con piezas sintéticas: `DMS/03_compuesta_demo`, cuya pieza `a_` devuelve unas tasas y la `b_` las aplica.
- **`test_adapt_operation.js` y `test_dfa_build_project.js`:** la composición, los errores del punto 3, el punto 4, la cadencia distinta y `--check`.
- **Una corrida en un n8n 1.89.0 y un MongoDB desechables,** con `docker run --rm`, sobre bases propias.

**Docs:**
- `n8n-adaptation.md`: §1.4 sin «compuesta» y §2.4 con la regla, y §3 deja de decir que `pieza …` queda fuera del generador;
- I6 y D4 en el backlog;
- `CHANGELOG.md`.

### P4. `n8n-adaptation.md:134` cita `00_bcv_rates` como cabecera vieja

Ya trae la cabecera del estándar (`Cadencia: semanal (lunes)`, `Parámetros` con `<-`). Se quita el ejemplo y queda la descripción de qué es una cabecera vieja. El mismo cambio en §3, que dice lo mismo.

### P5. El aviso de la comprobación cruzada no se quita al renombrar la credencial

**Hoy:** la persona renombra la credencial en n8n, y el aviso sigue. Los workflows ya desplegados guardan en cada nodo el nombre viejo, y la comprobación lee esos nodos (`deploy.py:454`).

**Propuesta:** el aviso dice qué hacer y qué lo quita: «renómbrala en n8n a «…» y repite el despliegue general; el aviso se va cuando ningún workflow de ese n8n guarde el nombre viejo». Además nombra los workflows que lo guardan, que el despliegue ya conoce. Si alguno es un ejecutor, dice que ese se arregla con el despliegue de su proceso, porque el general no toca los ejecutores.

**Pruebas:** `test_dfa_deploy.py` §D: el texto del aviso y la lista de workflows.

### P6. `build_project.js --check` sin `.env`, en un clon recién hecho

**Hoy:** pide `PROJECT_CODE`. La plantilla va a decir que el `.env` se crea desde `.env.example` antes.

**Decisión 1, a elegir de dónde se toma `PROJECT_CODE` si falta.** Recomendación: **de `.copier-answers.yml` (`project_code`)**, no de `.env.example`.
- **`.copier-answers.yml`** es la respuesta que dio la plantilla al generar el proyecto. Está versionado, no se edita a mano («lo usa `copier update`») y es el mismo en todos los clones.
- **`.env.example`** es un ejemplo. En dataFAST mismo dice `PROJECT_CODE=DEMO`, y un proyecto que no viene de la plantilla puede tener ahí un valor de relleno. Leer un archivo de ejemplo como configuración haría pasar ese valor por bueno.

Orden propuesto: la variable de entorno, después `PROJECT_CODE` del `.env` y después `project_code` de `.copier-answers.yml`.
- **Si `.env` y `.copier-answers.yml` existen y no coinciden:** error, porque uno de los dos está mal.
- **La misma regla en `deploy.py`**, para que el `--check` del despliegue y el generador resuelvan el mismo código.
- **Sin ninguno de los tres:** el error de hoy, que ahora nombra también `.copier-answers.yml`.

**Pruebas:** `test_dfa_build_project.js` §G y `test_dfa_deploy.py` §R: el código sale de `.copier-answers.yml`, el entorno manda y la discrepancia da error.

### P7. Una operación que nombra otra base (punto 4 del usuario)

La regla de la plantilla: un módulo trabaja con una sola base, la de su `module.yaml`. Hoy solo depende de que el agente la recuerde.

**Propuesta:** `adapt_operation.js` da un **error** del contrato (y `build_project.js`, también con `--check`, no genera nada) si una etapa nombra una base:
- `$merge: { into: { db, coll } }`, `$out: { db, coll }`;
- `$lookup` y `$graphLookup` con `from: { db, coll }`;
- `$unionWith: { db, coll }`;

también dentro de los sub-pipelines (`$lookup.pipeline`, `$facet`, `$unionWith.pipeline`, `whenMatched`). El mensaje cita la regla y dice qué hacer: la colección va en la base del módulo, o la operación va en un módulo cuya base sea esa. En n8n el nodo trabaja en la base de su credencial, así que un `db` fijo además se saltaría el prefijo de `local`.

**Pruebas:** `test_adapt_operation.js`: cada forma da error; una operación sin `db` sigue igual.

### P8. El bloque de variables de un clon (punto 5 del usuario)

**Hoy:** `.env.example` del proyecto no trae las variables de dataFAST (`N8N_*`, `N8N_MONGO_CRED_ID_<BASE>`), y en un clon hubo que escribirlas a mano.

**Propuesta:** un comando que imprime el bloque **sin valores**, con los nombres de las bases que declaran los módulos:

```bash
python3 .modules/dataFAST/deploy/deploy.py --project . --env-template [--branch local]
```

- Lee los `module.yaml`/`process.yaml` de los procesos de dataFAST (no hace falta haber generado), nunca el `.env` ni secretos.
- Imprime, con el prefijo de la rama: `N8N_API_URL`, `N8N_BASE_URL`, `N8N_VERSION`, `N8N_API_CRED_NAME`/`_ID`, `N8N_MONGO_CRED_ID_DATAFAST` y uno `N8N_MONGO_CRED_ID_<BASE>` por base; en `local`, `LOCAL__DATABASE_PREFIX`. Los secretos (`N8N_API_KEY`, `MONGODB_URI`) solo como comentario: van como variables de entorno.
- Sin `--branch`, las cuatro ramas (`local`, `development`, `quality`, `production`).
- La plantilla puede llamarlo al generar `.env.example`; la guía de configuración lo cita y deja el bloque general para copiar.

Por qué un comando y no solo un bloque en la guía: las `N8N_MONGO_CRED_ID_<BASE>` dependen de los módulos de cada proyecto; un bloque fijo tendría que adivinarlas.

**Pruebas:** `test_dfa_deploy.py`: el bloque con las bases de `tests/proyecto_dfa`, sin ningún valor, sin leer el `.env`.

### P9. El contrato de `Databasecollection` (punto 6 del usuario)

`Databasecollection` es de la plantilla: su catálogo por base, definido en `data/` con conteos, tamaños e índices, y la plantilla construirá quién lo puebla. dataFAST solo documenta qué lee y escribe su `collection_management`: qué campos son obligatorios, cuáles opcionales con su valor por defecto (y el riesgo de cada uno: sin `retentionManagement.days` toma 731 días) y qué escribe (`retentionManagement.lastRunAt`, `deletionHistory`). Va en `docs/workflows/dataFAST_collection_management_doc.md`, con un ejemplo mínimo (el que se usó en el piloto, `retentionManagement` con 3650 días). Sin cambio de código.

### P10. La base en los logs y métricas de cada `collection_management` (punto 7 del usuario)

**Hoy:** las dos copias escriben `processName: collection_management` y ningún campo con la base. Además las métricas van una por `processName` (`$merge on: processName`), así que las dos copias **comparten un solo documento de métricas**: el contador y el estado de una pisan los de la otra.

**Propuesta:**
- El JSON versionado lleva `const DATABASE = null;` en `Code_ValidateAndInit`; `patch.collection_management_for` lo cambia por la base lógica de la copia (`"comercios"`).
- `database` va en el log del controller, en los logs `delete_*` y en las métricas.
- El `processName` por defecto de una copia pasa a `collection_management_<base>`: cada base tiene su documento de métricas. Si lo llama un blueprint `CollectionManagement`, sigue mandando el `processName` del blueprint (que es de un módulo, y por tanto de una base).
- `database` (opcional) en los esquemas de `Datafastoperationlogs` y `Datafastprocessmetrics`, con su descripción, muestras y diccionario. El validador no cambia (D17).

**Pruebas:** `test_n8n_multiproyecto.js`: la copia lleva su base y su `processName`; el JSON versionado, `null` y `collection_management`.

### P11. El detalle del fallo por validador (punto 8 del usuario)

**Hoy:** el log dice «Operacion caida en su ejecutor: PlanExecutor error during aggregation :: caused by :: Document failed validation», sin documento ni regla.

**Propuesta:** primero, comprobar en n8n 1.89 y MongoDB 7 desechables qué guarda n8n del error (`errInfo` de MongoDB: `failingDocumentId` y `details` con la regla). Si n8n lo conserva en la ejecución, el ErrorHandler lo lleva al log: el `errorMessage` añade el `_id` del documento y la regla que falló en una línea, y el detalle entero va en un campo nuevo `errorDetails` (opcional en el esquema). Si n8n no lo conserva, se dice así y se propone la alternativa, sin inventar el detalle.

**Pruebas:** la corrida desechable con un `$merge` que viola el validador; `test_c1_errorhandler_api.js` con una ejecución simulada que trae `errInfo`.

### P12. El aviso de una compuesta en `--check` (punto 9 del usuario)

Con P3 la compuesta deja de quedar vacía y el aviso «todavía no se adapta sola» desaparece. Los errores que quedan para una compuesta (pieza que no se adapta, `<- pieza` sin su `$literal`, pieza leída que escribe, cadencias distintas) dicen qué hacer, con la forma de la guía (§2.4). Va con A3.

## 3. Pasos

| Paso | Qué | Pruebas |
| :--- | :--- | :--- |
| A1 | P1: proyecto sin procesos (`build_project.js` y `deploy.py`) | Sin conexión |
| A2 | P2: `--migrate-control --yes` crea las colecciones que faltan; docs del orden | Sin conexión y desechable |
| A3 | P3: composición en el generador, cadena de nodos en `build_executor.js`, mensaje de `--check`, proceso compuesto de ejemplo | Sin conexión, comparación con el script del piloto (copia de lectura) y corrida desechable |
| A4 | P4: `n8n-adaptation.md` | — |
| A5 | P5: texto y lista del aviso | Sin conexión |
| A6 | P6: `PROJECT_CODE` de `.copier-answers.yml` | Sin conexión |
| A7 | P7: el generador se detiene si una operación nombra otra base | Sin conexión |
| A8 | P8: `deploy.py --env-template` | Sin conexión |
| A9 | P9: contrato de `Databasecollection` en la doc de `collection_management` | — |
| A10 | P10: `database` y `processName` por base en `collection_management` | Sin conexión y desechable |
| A11 | P11: `errInfo` del validador en el log | Desechable y sin conexión |
| A12 | Docs (`deploy/README.md`, guías, `CHANGELOG.md`, backlog), walkthrough y cierre | Batería completa |

Un commit por paso en `main` (Conventional Commits). La verificación, en mi n8n y mi base desechables, nunca en la base de un proyecto. Al piloto solo se le lee.

## 4. Lo que decidió el usuario (2026-12-04)

Aprobado el plan con las tres recomendaciones:
1. **`PROJECT_CODE` (P6):** de `.copier-answers.yml` (`project_code`), en el orden variable de entorno, `.env`, `.copier-answers.yml`; es error si `.env` y `.copier-answers.yml` no coinciden. En el piloto la clave está y vale `SB7`.
2. **Orden (P2):** la migración crea las colecciones de control que falten, con `apply_validators.js` y nunca `drop()`. Las docs dicen: regenerar, general, migración, procesos.
3. **Pieza vacía (P3):** la siguiente no corre y el log queda `FAILED`, como cualquier otro fallo de una operación, con un mensaje que nombre la pieza vacía. Nada de pasar `{}`: es el fallo silencioso que el script del piloto ya evitaba a mano.

Y seis puntos más (P7–P12). Para P8 el usuario preguntó cómo se daría el bloque de variables: un bloque en la guía o un comando que lo imprima; la respuesta es el comando (P8), con el bloque general en la guía.

## 5. Fuera de este plan

- **El script `compose_00_switch_reconciliation.js` del piloto:** borrarlo y quitar `--skip-check` le toca al piloto, cuando A3 esté en una versión de dataFAST.
- **`operación <NN>_<nombre>`** (el valor sale de lo que escribió otra operación) sigue fuera del generador, con su aviso.

## 6. Resultado (2026-12-04)

Hechos los doce pasos, un commit cada uno en `main`. La lista de commits, las desviaciones y la verificación están en el [walkthrough](../walkthroughs/2026-12-04-ajustes-piloto_walkthrough.md). Lo principal:
- **P3:** la pieza vacía se comprueba con un nodo Code detrás de la pieza leída, no dentro de la expresión. n8n 1.89 se traga el error de una expresión y parte el de un nodo Code en su primer `: ` (D28).
- **P11:** n8n 1.89 sí conserva el `errInfo`. Va resumido en `errorMessage` y entero en `errorDetails`, como texto JSON (D29).
- **P12:** queda dentro de A3: los nodos vacíos de una compuesta dicen cómo se compone, y `--check` da el `--process` de cada proceso.
- **Verificado en un n8n 1.89.0 y un MongoDB 7 desechables:** A2, A3 (con y sin tasas), A10 y A11 (fallo y reintento). Nunca en la base de un proyecto; al piloto solo se le leyó.
