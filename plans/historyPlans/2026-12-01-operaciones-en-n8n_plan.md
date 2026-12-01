# Plan: operaciones de `operations/mongo/` en n8n, con workflow de prueba (`OPERACIONES-N8N`)

`ID: OPERACIONES-N8N` | `Estado: Completado (2026-12-01)` | `Creado: 2026-12-01`

## 1. Objetivo

Pedido desde `template-data-flow-automation` (2026-12-01). El usuario quiere desarrollar en n8n en este orden: primero se prueba la operación en un nodo de n8n, y después ese nodo pasa al workflow del proceso. Hoy `build_project.js` pone un nodo vacío (`NoOp_<operación>_aggregation`) en el lugar de cada operación, porque la inyección de `operations/mongo/` (I6, fase F3 de `MODOS-SELECCION`) está pendiente. Se pide:

1. Adelantar I6: el workflow del proceso lleva el nodo de cada operación, generado desde `operations/mongo/`.
2. Por cada operación, un workflow de prueba (disparador manual + ese mismo nodo). Lo probado debe ser exactamente lo que se despliega.
3. Decir dónde vive en el proyecto la forma n8n de una operación.
4. Que la adaptación avise de los valores que `JSON.stringify` no conserva (caso real: `{ $lt: ["$rate", Infinity] }` → `null`, el filtro nunca pasa y el nodo termina en verde sin escribir), en la guía y en el generador.

Comprobación pedida: la operación `00_bcv_rates` del piloto (`src/DMS/01_transactions/operations/mongo/00_bcv_rates.mongodb`, solo lectura). El workflow de prueba deja en `bcv_rates` los 8 documentos actualizados por n8n con los campos de creación intactos, y el workflow del proceso, al lanzarlo, lo mismo.

## 2. Punto de partida (verificado el 2026-12-01)

- La forma de desarrollo la define la plantilla (T21; `docs/standards/operation-development.md`). Tiene una cabecera fija, los parámetros arriba como constantes con valores de ejemplo («así la herramienta sabe qué sustituir»), escribe con `$merge` y corre tal cual en `mongosh`. `00_bcv_rates` sigue ese contrato:
  - constantes `DB_NAME`, `SOURCE`, `TARGET`, `CURRENCIES`, `OP_ID`, `OP_NAME`, `OP_VERSION`, `TOOL`, `RUN_ID` y `MODE`;
  - `PIPELINE` y `MERGE` (ya en la forma T47);
  - una parte de ejecución con `db.getSiblingDB(DB_NAME).getCollection(SOURCE).aggregate([...PIPELINE, MERGE])`.
- T21 dice dónde va lo derivado para una herramienta: «vive junto a donde se declara la herramienta, en el módulo o proceso, en una carpeta con su nombre». Para dataFAST, `src/<módulo>/<proceso>/dataFAST/`.
- `build_executor.js` crea un `NoOp_<operación>_<tipo>` por operación. Ningún código depende de ese nombre, salvo `test_templates_marketing.js`, que lo usa para reconocer los nodos del generador.
- `deploy.py` despliega de cada proceso `dataFAST/workflows/*.json`.
- `n8n-traceability.md` exige en cada `blame_<operación>` un subobjeto `n8n` (`workflow`, `workflowName`, `executionId`). La forma de desarrollo no lo trae.

## 3. Diseño propuesto

**Del archivo al nodo (sin reescribir texto de la operación):**
1. El generador ejecuta el archivo `.mongodb` en un entorno aislado de Node (`vm`), con un `db` simulado que captura la colección y el pipeline del `aggregate` en modo `run`. No conecta a ninguna base.
2. Antes de ejecutarlo, sustituye solo las constantes de un contrato fijo:

   | Constante | Valor en n8n |
   | :--- | :--- |
   | `TOOL` | `"dataFAST"` |
   | `RUN_ID` | `$execution.id` |
   | `MODE` | `"run"` |
   | `DB_NAME` | se ignora: la base es la de la credencial de n8n |

   El resto (`CURRENCIES`, `OP_ID`…) queda con su valor, que es el de la operación.
3. Con el pipeline capturado como valores de JavaScript, el generador:
   - añade el subobjeto `n8n` a cada `blame_*`;
   - revisa los valores que `JSON.stringify` no conserva (punto 4);
   - escribe el nodo: MongoDB, *Aggregate*, `collection` = la capturada, `query` = `={{ JSON.stringify([...]) }}` (con `$execution.id`, `$workflow.id` y `$workflow.name` como expresiones) y *Always Output Data*.

**Valores que `JSON.stringify` no conserva (punto 4):**

| Valor | Dentro de una expresión de agregación (`$expr`, `$set`, `$project`…) | Dentro de un filtro de consulta (`$match` sin `$expr`) |
| :--- | :--- | :--- |
| `Infinity`, `-Infinity`, `NaN` | Se convierte en `{ $toDouble: "Infinity" }` (o `"-Infinity"`, `"NaN"`) | Error con la ubicación |
| `Date` | Se convierte en `{ $toDate: "<ISO>" }` | Error: usar `$expr` (guía §1.3) |
| `undefined`, función, `RegExp`, `BigInt`, `ObjectId`/`Decimal128` de mongosh | Error con la ubicación | Error con la ubicación |

Además, la guía §1 gana una regla «1.8 Valores que `JSON.stringify` no conserva», con el caso de `Infinity`.

**Lo que el generador todavía no adapta.** Estos casos quedan con el nodo vacío de hoy y un aviso, porque necesitan la cabecera `Params:` de la guía §2:
- parámetros que vienen de n8n en cada corrida, como la fecha `D`;
- operaciones compuestas (carpeta);
- operaciones `.js` o `.json`;
- borrado previo;
- IF de calendario.

Un aviso no rompe la construcción del proyecto. Ver la pregunta 3.

**Mismo nodo en los dos workflows.** Una sola función construye el nodo, y el ejecutor y el workflow de prueba lo copian. Una prueba comprueba que el nodo es idéntico en ambos (parámetros, tipo, versión, nombre, *Always Output Data*). El despliegue parchea los dos con la misma credencial.

## 4. Preguntas al usuario

1. **¿Dónde vive la forma n8n de una operación?** Propuesta: solo en lo generado de `src/<módulo>/<proceso>/dataFAST/` (T21), sin un archivo propio. El ejecutor va en `workflows/<módulo>_<proceso>.json`, como hoy, y el de prueba en `test/<operación>.json`. `build_project.js --check` garantiza que están al día con `operations/mongo/`.
2. **¿Cómo llega el workflow de prueba a n8n?** Propuesta: `deploy.py --only test`, que despliega solo los workflows de prueba de los procesos elegidos, parcheados como el resto y sin activar (disparador manual). La alternativa es importarlo a mano, eligiendo la credencial en n8n.
3. **¿Qué pasa con una operación que el generador aún no adapta?** Propuesta: nodo vacío y aviso, como hoy. La alternativa es un error que impide construir el proceso.
4. **Comprobación contra la base.** El generador no conecta a nada. Para comprobar los 8 documentos sin esperar al piloto, propongo ejecutar con `mongosh` el pipeline del nodo generado, tal como lo evalúa n8n, contra la base dummy del piloto (`piloto_suiche7b_dummy`). Antes y después se miran `createdAt` y `updatedAt` de `bcv_rates`. La comprobación en n8n (workflow de prueba y lanzamiento del proceso) la hace la segunda prueba del piloto.

## 5. Pasos

| Paso | Qué |
| :--- | :--- |
| P1 | `deploy/build/adapt_operation.js`: ejecución aislada, contrato de constantes, subobjeto `n8n` del blame, revisión y conversión de valores, construcción del nodo |
| P2 | `build_executor.js`: la rama de cada operación usa el nodo de P1, o el `NoOp` con aviso. `build_project.js`: genera también `dataFAST/test/<operación>.json` y lo incluye en `--check` |
| P3 | `deploy.py --only test` (según la pregunta 2), con su prueba en `test_dfa_deploy.py` |
| P4 | Guía `n8n-adaptation.md`: §1.8 (valores que se pierden), contrato de constantes, qué hace el generador y qué no, dónde vive la forma n8n. `deploy/README.md`, `CHANGELOG.md` |
| P5 | Pruebas sin conexión: `tests/offline/test_adapt_operation.js`, con una operación de ejemplo con las mismas construcciones que `00_bcv_rates` (`Infinity` en `$expr`, `$top`, `$lookup`, T47), escrita en `tests/` sin datos del cliente. Comprueba: pipeline del nodo = pipeline de la forma de desarrollo (salvo conversiones); `Infinity` en un filtro de consulta → error; nodo idéntico en ejecutor y prueba. Regenerar `tests/proyecto_dfa` |
| P6 | Comprobación con `00_bcv_rates` del piloto: generar en una carpeta temporal fuera de los repositorios (el piloto no se toca), revisar el nodo y, si se aprueba la pregunta 4, ejecutarlo contra la base dummy del piloto |
| P7 | `MODOS-SELECCION`: F3 queda en parte adelantada (la inyección); la plantilla JSON del ejecutor y el envoltorio de modo siguen allí |

## 6. Verificación

- `00_bcv_rates`: el nodo generado pide el `Infinity` como `{ $toDouble: "Infinity" }`. Al ejecutarlo deja 8 documentos en `bcv_rates`, con `createdAt` igual que antes y `updatedAt` nuevo.
- `build_project.js --check` en `tests/proyecto_dfa`; batería sin conexión en verde.

## 7. Resultado (2026-12-01)

**Respuesta al punto 3:** la forma n8n de una operación no se guarda aparte. Vive solo en dos generados de `src/<módulo>/<proceso>/dataFAST/` (T21), que llevan el mismo nodo:
- `workflows/<módulo>_<proceso>.json`, con `MongoDB_<operación>` en la rama de la operación;
- `test/<operación>.json`, con un disparador manual y el mismo nodo.

`build_project.js --check` vigila que estén al día con `operations/mongo/`.

- P1: `deploy/build/adapt_operation.js`, según el §3.
- P2:
  - `build_executor.js` acepta `operationNodes` y añade `buildOperationTestWorkflow`;
  - `build_project.js` genera `test/` y lo comprueba en `--check`, avisando de los sobrantes;
  - `tests/proyecto_dfa` está regenerado: sus 3 operaciones se adaptan.
- P3: `deploy.py --only test`, con o sin `--process`. Despliega solo esos workflows y sin activarlos; un despliegue sin `--only test` no los incluye. Sección Q de `test_dfa_deploy.py`, que comprueba que el nodo desplegado en la prueba es idéntico al del ejecutor, credencial incluida: 88/88.
- P4:
  - guía `n8n-adaptation.md`: introducción (dónde vive la forma n8n y el orden de trabajo), §1.8 (valores que se pierden) y §1.9 (constantes del contrato y lo que todavía no se adapta);
  - `deploy/README.md`, `CHANGELOG.md`.
- P5: `tests/offline/test_adapt_operation.js`, 25/25, con el fixture `fixtures/operations/00_tasas_demo.mongodb`. Batería sin conexión en verde.
- P6: comprobación con `00_bcv_rates` del piloto, que solo se leyó:
  - el adaptador lo convierte sin avisos, con una conversión (`pipeline[1].$match.$expr.$and[5].$lt[1]`: `Infinity` → `{ $toDouble: "Infinity" }`);
  - contra `piloto_suiche7b_dummy`, el pipeline del nodo, evaluado como lo hace n8n, deja los **8 documentos** de `bcv_rates` con el mismo `_id`, los campos de creación intactos (`createdAt`, `createdAtDate`, `createdBy`, `userId`, `userName`), `updatedAt` nuevo, `lastUserId` `dataFAST` y el blame con `tool` `dataFAST`, `runId` y el subobjeto `n8n`;
  - control: la versión ingenua (`Infinity` → `null`) no deja pasar ningún documento del filtro.
- La prueba dentro de n8n no se hizo aquí: el n8n local estaba apagado (Docker). La hace la segunda prueba del piloto: workflow de prueba con `--only test` y lanzamiento del proceso.
- P7: nota en `MODOS-SELECCION`. La plantilla JSON del ejecutor y el envoltorio de modo siguen en F3.
