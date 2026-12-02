# Plan: el generador lee la cabecera de la operación (`CABECERA-GENERADOR`)

`ID: CABECERA-GENERADOR` | `Estado: Completado (2026-12-02)` | `Creado: 2026-12-02`

## 1. Objetivo

La plantilla respondió a las cuatro peticiones de `docs/guides/n8n-adaptation.md` §3 en su commit 650c871 (`operation-development.md` y `traceability-metadata.md`). Las constantes `TOOL`, `RUN_ID` y `MODE`, y una sola `aggregate` por operación, ya las usa el generador. Faltan tres cosas que ahora el estándar hace posibles:

- **Sustituir `D`**, la fecha de la corrida, por la fecha del log, en vez de dejar el nodo vacío.
- **Crear el borrado previo** que declara la cabecera.
- **Crear la condición de calendario** que sale de la línea `Cadencia`.

La §3 de la guía ya está al día con la respuesta de la plantilla. Este plan dice cómo hacer las tres cosas. Se implementa solo lo que apruebe el usuario.

## 2. Lo que dice el estándar (650c871)

```javascript
// CPG-DMS-01-01  01_payments  v1.2.0
// Input: payments_raw (origen) · exchange_rates (cruce)
// Output: payments (destino, $merge por transactionId)
// Parámetros: D <- fecha de la corrida · rates <- pieza a_exchange_rates
// Cadencia: diaria
// Borrado previo: ninguno
// Ficha: operations/docs/01_payments.md
```

- **Parámetros:** cada uno con su origen después de `<-`: `fecha de la corrida`, `pieza <letra>_<nombre>`, `operación <NN>_<nombre>` o `constante`; `ninguno` si no tiene.
- **Cadencia:** `diaria`, `semanal (<día>)`, `fin de mes` o `catálogo` (a demanda, cuando cambian los datos de referencia).
- **Borrado previo:** `ninguno`, o la colección y el filtro que la herramienta borra antes de ejecutarla, p. ej. `payments { day: D }`. Nunca un filtro vacío.
- `const D = new Date("2026-11-01T00:00:00Z");`. Las fechas derivadas se calculan en el pipeline desde `D`, y toda comparación con una fecha va dentro de `$expr`.

## 3. Lo que hay hoy en dataFAST

- `adapt_operation.js` ejecuta la operación con un `db` simulado y toma su única `aggregate`. Una `Date` en el pipeline deja el nodo vacío (`dateError`). Un `deleteMany` en el archivo también.
- El ejecutor (`build_executor.js`) tiene este camino: `Webhook_ReceiveSingleOp` → `Respond_ReturnExecutionId` → `Code_PrepareRunning` → `MongoDB_UpdateToRunning` → `Switch_RouteOperation` → nodo de la operación → `Code_CalculateDuration` → `MongoDB_UpdateToCompleted`. La fecha de la corrida llega en `operationConfig.operationSpecificDate`: el texto de la llamada (`"2026-11-01"`), o la hora en ISO si la llamada no trae fecha (`dataFAST`, `Code_InitParams`).
- El workflow de prueba de cada operación es `Trigger_Manual` → el mismo nodo, sin log.
- `dataFAST` ya marca `SKIPPED` al expandir las operaciones con `isActive: false`, y `SKIPPED` cuenta como hecha para las dependencias.
- La operación real del piloto (`00_bcv_rates`) tiene la cabecera de antes del 650c871: `Parámetros` sin `<-`, y sin las líneas `Cadencia` ni `Borrado previo`.

## 4. Pasos

| Paso | Qué | Decisión |
| :--- | :--- | :--- |
| G1 | **Sustituir `D`.** `adapt_operation.js` reconoce `const D = new Date("…");` y lo cambia por una marca. Dentro de una expresión, la marca se escribe `{ $dateFromString: { dateString: $('Set_RunDate').first().json.D } }`. En un filtro directo es un error con su ruta, como `Infinity` (el estándar exige `$expr`). Cualquier otra `Date` sigue dejando el nodo vacío. **El nodo `Set_RunDate`** existe con ese nombre en los dos workflows, así el nodo de la operación sigue siendo el mismo. En el ejecutor va una vez, entre `MongoDB_UpdateToRunning` y `Switch_RouteOperation`, con `D = operationConfig.operationSpecificDate`. En el de prueba va detrás de `Trigger_Manual`, con la fecha de ejemplo de la operación, que se cambia en n8n antes de *Test workflow* | 1 |
| G2 | **Leer la cabecera.** `Parámetros`, `Cadencia` y `Borrado previo` con la forma del estándar, y comprobarla contra el cuerpo: `D <- fecha de la corrida` sin `const D` es un error, igual que `const D` sin esa línea. Un parámetro con origen `pieza …` u `operación …` da un aviso: el generador no lo crea (§3 de la guía). Una cabecera vieja o sin esas líneas se trata según la decisión 2 | 2 |
| G3 | **Borrado previo.** Un nodo MongoDB *Delete* `MongoDB_<operación>_BorradoPrevio`, con *Always Output Data*, delante del nodo de la operación en su rama del ejecutor. El filtro se evalúa con las constantes de la operación. `campo: D` pasa a `$expr` con `$eq` y `$dateFromString`, y un filtro que no se puede escribir así es un error. Un filtro vacío es un error, como dice el estándar. Un `deleteMany` escrito en el cuerpo sigue dejando el nodo vacío: el borrado va en la cabecera | 3 |
| G4 | **Cadencia.** `build_project.js` lleva la cadencia de cada operación a `Datafastprocess`. `diaria` corre siempre. `semanal (<día>)` corre si `D` cae ese día (lunes … domingo, UTC). `fin de mes` corre si `D` es el último día del mes. `catálogo` según la decisión 5. Dónde se evalúa, según la decisión 4 | 4, 5 |
| G5 | **Pruebas.** `test_adapt_operation.js`: `D` sustituida en `$expr`, `D` en un filtro directo (error), otra `Date` (nodo vacío), las formas de la cabecera, el borrado previo, un filtro vacío (error). `test_dfa_build_project.js`: `Set_RunDate` en el ejecutor y en la prueba, el borrado previo en su rama y la cadencia en `Datafastprocess`. `test_n8n_node_versions.js` cubre los nodos nuevos. Con G4 en el orquestador, una prueba de `Code_PreExpandLogs` con fechas de semana y de fin de mes | — |
| G6 | **Docs.** `n8n-adaptation.md` (§1, §1.4 y §2 pasan a "lo hace el generador"; §3), `blueprint.md` (la cadencia sale de la cabecera, no del blueprint), `docs/workflows/` de lo que cambie, esquema y diccionario si cambia `Datafastprocess`, `CHANGELOG.md` | — |
| G7 | **Verificación en n8n.** Con `tests/proyecto_dfa` en el n8n local de dataFAST y su base de pruebas: una operación con `D`, borrado previo y cadencia semanal, corrida en dos fechas. **Nunca contra la base de un proyecto anfitrión** (aviso del 2026-12-02). El despliegue se pide antes al usuario | — |

## 5. Lo que decide el usuario

**Decidido por el usuario el 2026-12-02:**
1. `D` sale de un nodo `Set_RunDate` con el mismo nombre en el ejecutor y en el workflow de prueba.
2. Cabeceras viejas o sin las líneas nuevas: aviso y valores por defecto (`diaria`, `ninguno`).
3. El borrado previo corre también en el workflow de prueba.
4. La cadencia se evalúa en el orquestador (opción a).
5. No hay cadencia `catálogo`: la plantilla la quita de su estándar. Una operación que carga datos de referencia lleva `diaria`, `semanal (<día>)` o `fin de mes`. Si una cabecera trae `catálogo`, es un valor no válido.

Las opciones que se plantearon:

1. **`D` en n8n:** un nodo `Set_RunDate` con el mismo nombre en el ejecutor y en el workflow de prueba (recomendado), o que el nodo lea directamente del log (`Code_PrepareRunning`). Con esto último el workflow de prueba necesitaría otro nodo y dejaría de ser el mismo.
2. **Cabeceras viejas o sin las líneas nuevas:** aviso y valores por defecto (`diaria`, `ninguno`) mientras los proyectos se ponen al día (recomendado), o error desde ya. Con error, `00_bcv_rates` del piloto no genera hasta que actualice su cabecera.
3. **Borrado previo en el workflow de prueba:** sí, porque es la misma operación y la prueba la lanza una persona a propósito (recomendado), o no, para que la prueba nunca borre.
4. **Dónde se evalúa la cadencia:**
   - **(a) En el orquestador (recomendado).** `dataFAST` marca `SKIPPED` al expandir las operaciones a las que no les toca ese día, como ya hace con `isActive: false`. No se despacha el ejecutor, el estado queda a la vista en logs y métricas, y las dependencias siguen la regla de siempre. Cambia `Datafastprocess` (un campo `cadence` por operación: esquema, validador, diccionario), `Code_PreExpandLogs` de `dataFAST` y su doc.
   - **(b) En el ejecutor.** Un IF delante del nodo; la rama falsa cierra el log. El ejecutor se despacha igual, y el log queda `COMPLETED` aunque no corrió, salvo que se añada un campo que lo diga.
5. **`catálogo`:**
   - Que no corra en las ejecuciones automáticas: `SKIPPED`, salvo que la llamada la pida por su nombre. Se apoya en la selección de operaciones de `MODOS-SELECCION` (recomendado).
   - O tratarla como `diaria` hasta que haya selección.

## 6. Fuera de este plan

- Las operaciones compuestas (`pieza …`) siguen con el nodo vacío (§1.4 de la guía).
- Los parámetros que salen de otra operación (`operación …`) se leen con un nodo hecho a mano (§2.1).
- Las ventanas de varios días ya funcionan si se derivan de `D` dentro del pipeline: con G1 no necesitan nada más.

## 7. Resultado (2026-12-02)

G1–G7 hechos con las cinco decisiones de §5.

| Paso | Hecho |
| :--- | :--- |
| G1 | `adapt_operation.js` reconoce `D` por identidad: es el objeto de `const D` que queda en el contexto de la operación tras ejecutarla. Dentro de una expresión lo cambia por `$dateFromString` de `$('Set_RunDate').first().json.D`; en un filtro directo deja el nodo vacío con su ruta; otra `Date`, o una copia de `D`, también. `build_executor.js` pone `Set_RunDate` (Set 3.4) entre `MongoDB_UpdateToRunning` y el Switch, con el día UTC de `operationSpecificDate` a las 00:00, o vacío si no es una fecha. En el workflow de prueba lo pone con la fecha de ejemplo |
| G2 | `readHeader()`: las tres líneas, con avisos para la cabecera vieja o sin las líneas, y errores para `catálogo`, un valor desconocido, `D` en la cabecera sin `const D` o al revés, la fecha de la corrida con otro nombre y un borrado previo vacío o sin forma. `build_project.js` da los avisos y, con un error, no escribe nada |
| G3 | `MongoDB_<op>_BorradoPrevio` (*Delete*, *Always Output Data*): `campo: D` y `campo: { $gte: D }` pasan a `$expr`; el filtro se evalúa con las constantes de la operación; un filtro que no se puede escribir es un error. Va en la rama del ejecutor y en la prueba |
| G4 | `cadence` en las operaciones de `Datafastprocess` (esquema con `pattern`, modelo, muestra, diccionario). `Code_PreExpandLogs` de `dataFAST` marca `SKIPPED` y rellena `skipReason`, campo nuevo de `Datafastoperationlogs` que es `null` en las operaciones que corren. Una cadencia desconocida se rechaza por `Respond_Rejected_PreExpandLogs` |
| G5 | `test_cabecera_generador.js` (68 comprobaciones), `test_adapt_operation.js` y `test_dfa_build_project.js` al día; `test_templates_marketing.js` (MKT_02 lleva `Set_RunDate`, el lienzo reordenado); `test_n8n_node_versions.js` cubre Set 3.4 y el nodo *Delete*. Batería sin conexión en verde; `test_dfa_deploy.py` 96/96 |
| G6 | `n8n-adaptation.md` (§1.1, §1.3, §1.4, §1.5 nueva, §2, §3), `blueprint.md`, `dataFAST_doc.md` (beta 0.0.18), `template_datafast_operations_doc.md` (beta 0.0.6), `deploy/README.md`, D26, README de las pruebas y de `tests/proyecto_dfa`, `CHANGELOG.md` |
| G7 | `tests/proyecto_dfa` (`01_normaliza` con `D`, `Borrado previo: base_demo { day: D }` y `semanal (lunes)`). Se desplegó en un n8n 1.89.0 y un MongoDB 7 **desechables**, con una base propia (`dfa_g7`): no se usó el despliegue local del repo porque no se pudo confirmar a qué base apunta sin leer su archivo de variables. Lunes 2026-03-02: el borrado previo quitó el documento viejo del día, `D` filtró ese día y `02_enriquece` corrió. Martes 2026-03-03: `01_normaliza` `SKIPPED` con `cadencia semanal (lunes): 2026-03-03 es martes` y `02_enriquece` `COMPLETED`; métricas 2 de 2 en `SUCCESS`. Workflow de prueba: `Set_RunDate` con la fecha de ejemplo, borrado de 3 documentos del día y la operación los rehizo. Contenedores borrados al terminar |

Queda para el piloto: `00_bcv_rates` tiene la cabecera vieja. Genera con un aviso y queda `diaria`, sin borrado previo, hasta que la ponga al día.
