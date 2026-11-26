# Plan: evaluar el reporte de revisión, calibrar docs/agente y validar el repo manualmente

- **ID:** `REVIEW-EVAL-VALIDATION`
- **Estado:** Completado el 2026-11-13 (fases 2 a 4: reporte, docs, agente y herramientas). La ejecución de las pruebas, que nunca se hizo, pasa al plan [`VALIDACION-SIMULACION`](../2026-11-13-validacion-y-simulacion_plan.md); allí también se marcan como obsoletas la Fase 1 y el caso C01.
- **Reporte base:** [2026-10-12-workflow-review_report.md](../reports/2026-10-12-workflow-review_report.md)

## Contexto

El reporte `plans/reports/2026-10-12-workflow-review_report.md` (4 workflows, ~60 hallazgos) mezcla defectos reales con comportamiento intencional y falsos positivos. La evaluación previa mostró, por ejemplo:

- **Falso positivo:** Wait sin `unit`. En `typeVersion 1.1` el default es `seconds` (amount 5).
- **Contradicho por el repo:** "PENDING→FAILED fuera del diagrama" (sí está en `architecture.md` l.53-54).
- **Intencional:** retry que hace `FAILED/RUNNING/COMPLETED → PENDING`; ACK del splitter tras el update a QUEUED; webhooks sin auth.
- **Defectos reales:**
  - `errorWorkflow` perdido en `dataFAST.json` (estaba en el commit inicial, se quitó en `30c814e`).
  - Typo `"$NOW"` en 4 pipelines (el ErrorHandler usa `$$NOW` bien).
  - `MetricsSuccess` pierde `createdAt` y `createdAtDate`.
  - `UpdateMetricsFailed` del ErrorHandler borra los campos de módulo y de retry.
  - `errorMessage` sin escapar en un pipeline.
  - Nodo `error` (`"adgfg"`) conectado en `operations` (demo).
- **Dependen del validator real de la BD (sin verificar):** los `null` y tipos de C2/C3.

El propio agente `Workflow Reviewer` codifica varias reglas que generan esos falsos positivos:
- exige `{_id, status}` como filtro;
- declara inválidos `RUNNING→PENDING` y `FAILED→QUEUED`;
- espera el doc `dataFAST_doc.md`, cuando el real es `dataFAST_doc.md`.

Resultado buscado: un reporte confiable, docs y agente que distingan defecto de decisión de diseño, y un plan de pruebas que el usuario ejecuta para cerrar lo que sigue abierto.

Reglas del repo que aplican:
- docs en español;
- el plan va en `plans/YYYY-MM-DD-<nombre>_plan.md`, registrado como `En Progreso` en `plans/registry.md`;
- no tocar `TO_DO.md`;
- no se modifican los JSON de workflows (corregir defectos es otro plan).

## Fase 1: consultas a la BD que ejecuta el usuario (yo no toco la BD)

**Restricción del usuario:** no ejecuto nada contra la base de datos, ni siquiera `db.sh inspect` (que además escribe `collections/snapshots/`). No leo el `.env`.

Tras la aprobación entrego el bloque de consultas de solo lectura de abajo. El usuario las corre en `mongosh` y pega la salida, y con eso reclasifico los hallazgos CONDICIONAL.

```js
// 1. Validators reales (validationAction / validationLevel / jsonSchema)
db.getCollectionInfos({ name: { $in: ["Datafastoperationlogs", "Datafastprocessmetrics"] } },
  { nameOnly: false }).map(c => ({ name: c.name, options: c.options }))

// 2. Índices reales
db.Datafastoperationlogs.getIndexes()
db.Datafastprocessmetrics.getIndexes()

// 3. Métricas: ¿ya hay documentos que violen lo que escribe el orquestador?
db.Datafastprocessmetrics.countDocuments({})
db.Datafastprocessmetrics.countDocuments({ updatedAt: { $exists: false } })
db.Datafastprocessmetrics.countDocuments({ createdAt: { $exists: false } })
db.Datafastprocessmetrics.countDocuments({ endTimestamp: null })
db.Datafastprocessmetrics.countDocuments({ lastSuccessfulExecution: null })
db.Datafastprocessmetrics.countDocuments({ totalDurationSecondsSum: { $type: "int" } })
db.Datafastprocessmetrics.find({}, { processName: 1, currentStatus: 1, createdAt: 1, updatedAt: 1,
  endTimestamp: 1, moduleExecutionId: 1 }).sort({ _id: -1 }).limit(5)

// 4. Logs: ¿hay nulls o tipos fuera de schema (retry / ApplyReset)?
db.Datafastoperationlogs.countDocuments({ errorMessage: null })
db.Datafastoperationlogs.countDocuments({ startTimestamp: null })
db.Datafastoperationlogs.countDocuments({ retryCount: { $gt: 0 } })
db.Datafastoperationlogs.countDocuments({ durationSeconds: { $type: "int" } })
db.Datafastoperationlogs.find({ retryCount: { $gt: 0 } },
  { operationName: 1, status: 1, errorHistory: 1, errorMessage: 1, startTimestamp: 1 }).limit(3)
```

Cómo se interpreta:
- **Validator con `validationAction: "error"`:** C2 y C3 pasan de CONDICIONAL a DEFECTO si el `$merge` o el reset ya fallaron. Para confirmar, mirar las ejecuciones fallidas en n8n.
- **Validator ausente o `warn`:** C2 y C3 bajan a "datos sucios sin fallo", es decir, ENDURECIMIENTO.
- **Métricas sin `updatedAt` o `createdAt`:** confirman el typo `$NOW` y la pérdida del `createdAt`, aun sin validator.
- **Índices:** la ausencia de `ix_n8nExecutionId`, `ix_n8nParentExecutionId` o `ix_metrics_moduleExecutionId` abre un hallazgo nuevo.
- El script `validator_probe.js` de la Fase 4 también lo ejecuta el usuario. Yo solo lo escribo.

## Fase 2: reescribir el reporte

Archivo: `plans/reports/2026-10-12-workflow-review_report.md`, reescrito en sitio. Está sin versionar, y se conserva un anexo con el contenido original por trazabilidad.

Estructura nueva:
1. Metodología y limitaciones, incluyendo qué se verificó y con qué evidencia (grep, git, fuente de n8n, snapshot).
2. Taxonomía de cada hallazgo:
   - **DEFECTO**: confirmado.
   - **CONDICIONAL**: depende del validator o de la instancia; se resuelve con el snapshot o las pruebas.
   - **ENDURECIMIENTO**: carrera posible, sin fallo observado.
   - **INTENCIONAL**: decisión de diseño documentada.
   - **FALSO POSITIVO**: refutado.
   - **POR VERIFICAR**: pendiente de las pruebas manuales.
3. Tabla maestra (ID, workflow, hallazgo, clasificación, evidencia, prueba que lo cierra).
4. Detalle por workflow, solo DEFECTO / CONDICIONAL / ENDURECIMIENTO, con severidad recalibrada.
5. Sección "Descartados": falsos positivos e intencionales, con el motivo y la fuente.
6. Orden de corrección propuesto, para un plan posterior de arreglos.
7. Los resultados que pegue el usuario (Fase 1) reclasifican los CONDICIONAL. Hasta tenerlos, quedan marcados como CONDICIONAL.

## Fase 3: documentación y conocimiento

**Fuente única:** nuevo `docs/knowledge/design-decisions.md`, en español. Contiene:
- Una tabla "Comportamientos intencionales" con campos: decisión, dónde, por qué y cómo no confundirla con un bug. Incluye:
  - Wait v1.1 (default `seconds`);
  - ACK tras QUEUED en el splitter;
  - transiciones del retry (`FAILED/RUNNING/QUEUED/COMPLETED/SKIPPED → PENDING`) y del Sanador (`PENDING/QUEUED/RUNNING → FAILED`);
  - webhooks sin auth por convención;
  - polling sin timeout;
  - defaults de prueba;
  - extras no listados en schema (permitidos);
  - `n8nDomain` con `/workflow`;
  - nombres de doc `dataFAST_*_doc.md`;
  - el nodo `update` de n8n filtra solo por `_id`.
- Una sección "Defectos conocidos abiertos" que apunta al reporte.

**Docs de workflows** (`workflows/docs/`, solo texto; los JSON no se tocan):
- Añadir `lastUpdated` y una sección "Comportamientos intencionales" a los 4 docs.
- Corregir lo verificable que el reporte confirmó:
  - nombres de nodo inexistentes;
  - `dataFAST_ErrorHandler` → `dataFAST_ErrorHandler`;
  - nodos sin documentar;
  - estados QUEUED/RUNNING en el §5 del doc del orquestador;
  - enlace de `sequential_dates_controller`;
  - afirmación de `errorWorkflow` en el orquestador (l.206): anotar el estado real hasta que se corrija el JSON.
- `CHANGELOG.md`: entrada en `## [Unreleased]`.
- `CLAUDE.md`: una línea que apunte a `docs/knowledge/design-decisions.md` y a `plans/reports/`.
- `plans/README.md`: documentar la carpeta `reports/`.
- `plans/registry.md`: registrar este plan.

**Agente y skills** (`.claude/agents/Workflow Reviewer.agent.md`, `.claude/skills/11-workflow-lifecycle.md`, `.claude/skills/02-error-handling.md`):
- Frontmatter:
  - añadir `Bash` limitado a lectura (`git log`);
  - dejar `ReportFindings` como opcional, con **fallback a tabla en texto** cuando no esté disponible;
  - quitar el paso "ToolSearch" obligatorio.
- Nueva sección "Antes de reportar":
  - leer `docs/knowledge/design-decisions.md`;
  - no reportar lo catalogado como intencional.
- Reglas recalibradas:
  - Wait `typeVersion ≥ 1.1`: el default es `seconds`.
  - Estados: validar contra el diagrama completo, incluido el retry y el Sanador.
  - Guardas de estado: severidad **ENDURECIMIENTO/MEDIO**, no ALTO.
  - `_id` frente a clave única: aceptable en updates por id de log.
  - Nombre de doc: `dataFAST_*_doc.md`.
  - Docs obsoletos: comparar con `git log` y no con el changelog.
- Cada hallazgo debe llevar clasificación (DEFECTO / CONDICIONAL / ENDURECIMIENTO) y evidencia (verificado / inferido).
- Reglas anti-falso-positivo:
  - verificar contra el schema antes de afirmar una violación de validator;
  - no afirmar el default de un parámetro de n8n sin comprobar la `typeVersion`.
- Mantener el aviso del propio agente: "no valida ejecución".

## Fase 4: plan de validación manual del repo (yo escribo, el usuario ejecuta)

Siguiendo el patrón de `tests/collection_management/`:

**Plan registrado:** `plans/2026-10-13-validacion-manual-repo_plan.md`.

**Carpeta nueva `tests/validacion_repo/`:**
- `PLAN_DE_PRUEBAS.md`: casos con
  - ID, hallazgo que cierra, objetivo, precondiciones, pasos exactos;
  - consulta `mongosh` de verificación;
  - resultado esperado frente a observado;
  - casilla PASA / FALLA / N/A.
- `README.md`: cómo ejecutar y cómo reportar resultados.
- `RESULTADOS.md`: plantilla que rellena el usuario; yo la analizo después.
- Scripts de solo lectura o sobre colecciones temporales:
  - `check_workflows_static.js` (`node`): recorre `workflows/*.json` y reporta
    - `errorWorkflow` ausente,
    - `"$NOW"` sin doble `$` en pipelines,
    - nodos deshabilitados conectados y `pinData`,
    - Wait sin `unit` con su `typeVersion`,
    - credenciales con `id: "1"`.
  - `check_docs_sync.js` (`node`): compara nombres de nodo del JSON con los de su doc, y comprueba `lastUpdated`.
  - `validator_probe.js` (`mongosh`): crea colecciones **temporales** `zz_probe_*` con los validators de `collections/schemas/`. Inserta documentos candidatos (con `null`, sin `updatedAt`, `failedAt` como string, `durationSeconds` int) y reporta cuáles rechaza. Después las elimina. No toca datos reales.
  - `seed_test_process.js`: crea un proceso de prueba `TEST_VALIDACION_*` en `Datafastprocess` y un script de limpieza. Mismo estilo que `seed_test_data.js`.

**Bloques de casos:**
- **A. Estático (sin n8n):** scripts anteriores; cubren C1, `$NOW`, nodos deshabilitados, docs.
- **B. Validators (BD):** `validator_probe.js` cierra los CONDICIONAL de C2 y C3, y `durationSeconds` entero. Se contrasta con el snapshot de la Fase 1.
- **C. Instancia n8n:**
  - C1: ver Settings → Error workflow de cada uno de los 4 workflows.
  - Wait: cronometrar una ejecución del polling (15 s) y del splitter (5 s).
- **D. Funcionales con el proceso de prueba:**
  1. Corrida completa → SUCCESS. Verificar que `Datafastprocessmetrics` conserve `createdAt`, `updatedAt` y los campos de módulo.
  2. Fallo lógico (dependencia rota) → `Failed_Logical`.
  3. Retry FULL y retry GROUP. Verificar sin `DocumentValidationFailure` y que `failedAt` sea Date.
  4. ErrorHandler: provocar los niveles 1 a 3 (matar un ejecutor, el splitter, el orquestador). Verificar sellado a FAILED y métricas. Verificar el `errorMessage` con comillas en el nivel 1.
  5. Splitter con lote vacío (ACK).
  6. `operations`: ruta `op3` (nodo `error`).
- **E. Regresión del agente:** correr `Workflow Reviewer` sobre los 4 workflows con las reglas nuevas. Los falsos positivos conocidos no deben reaparecer y los defectos reales sí.

## Archivos críticos

| Acción | Ruta |
|---|---|
| Reescribir | `plans/reports/2026-10-12-workflow-review_report.md` |
| Crear | `docs/knowledge/design-decisions.md` |
| Crear | `plans/2026-10-13-validacion-manual-repo_plan.md` |
| Editar | `plans/registry.md`, `plans/README.md`, `CLAUDE.md`, `CHANGELOG.md` |
| Editar | `workflows/docs/dataFAST_doc.md`, `dataFAST_splitter_doc.md`, `dataFAST_operations_doc.md`, `dataFAST_ErrorHandler_doc.md` |
| Editar | `.claude/agents/Workflow Reviewer.agent.md`, `.claude/skills/11-workflow-lifecycle.md`, `.claude/skills/02-error-handling.md` |
| Crear | `tests/validacion_repo/` (`PLAN_DE_PRUEBAS.md`, `README.md`, `RESULTADOS.md`, `check_workflows_static.js`, `check_docs_sync.js`, `validator_probe.js`, `seed_test_process.js`) |

Se reutilizan:
- `collections/schemas/*.json` para el `validator_probe.js`;
- la estructura de `tests/collection_management/`.

## Verificación

1. Fase 1: el usuario devuelve la salida de las consultas y cada CONDICIONAL queda reclasificado con esa evidencia.
2. Fase 2: cada ID del reporte original aparece en la tabla maestra con clasificación y evidencia, sin perder ninguno.
3. Fase 3:
   - `node tests/validacion_repo/check_docs_sync.js` no reporta nodos inexistentes en los 4 docs;
   - grep confirma que `design-decisions.md` se referencia desde `CLAUDE.md` y desde el agente.
4. Fase 4: `check_workflows_static.js` y `validator_probe.js` corren en seco, y los resultados se contrastan con la clasificación del reporte.
5. Tras las pruebas del usuario, analizo `RESULTADOS.md` y reclasifico en el reporte.

## Decisiones tomadas

- Reescribir el reporte en sitio, con anexo del original.
- El agente conserva `ReportFindings` como opcional, con fallback a texto.
- Nada se ejecuta contra la BD desde mi lado. Las consultas y los scripts de BD los corre el usuario, y los de validators usan colecciones temporales, no datos reales.
- No se corrigen los JSON de workflows. Los defectos reales irán a un plan aparte, después de las pruebas.
