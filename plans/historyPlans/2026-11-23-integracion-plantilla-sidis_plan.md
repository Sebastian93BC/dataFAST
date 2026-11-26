# Plan: `dataFAST` como módulo de la plantilla SIDIS

`ID: INTEGRACION-SIDIS` | `Estado: Sustituido (no se ejecutó)` | `Creado: 2026-11-23` | `Archivado: 2026-11-25`

> **Sustituido el 2026-11-25 por [`INTEGRACION-DFA`](../2026-11-25-integracion-template-dfa_plan.md).** La plantilla destino, `0_plantilla_sidis_cookiecutter`, se deprecó el 2026-11-24 en favor de `template-data-flow-automation`. Lo que seguía valiendo de este plan (punto de partida, I1 e I3 a I9, preguntas 3 y 4) se copió al plan nuevo; I2 (marcadores canónicos) se descartó en favor del despliegue por la API. Se conserva como registro.

## 1. Objetivo

Preparar `dataFAST` para trabajarse como módulo de `0_plantilla_sidis_cookiecutter` (submódulo de solo lectura `.modules/dataFAST` en cada proyecto SIDIS) y resolver los puntos de `notas.txt` del 2026-11-23, recogidos en la §7 de [`backlog.md`](backlog.md).

Los prerrequisitos que pide el [plan maestro del ecosistema SIDIS](../../0_plantilla_sidis_cookiecutter/plans/2026-11-21-plan-maestro-ecosistema-sidis_plan.md) (§3.2) son `EXT-DF-2`, `EXT-DF-3` y `EXT-DF-4`. Este plan los cubre del lado de `dataFAST`; la herramienta que los usa (`sidis_tool.py`) vive en la plantilla SIDIS y queda fuera.

## 2. Punto de partida

- **Invariante del ErrorHandler:** clasifica cada fallo por el nombre exacto del nodo de entrada (`Webhook_ReceiveSingleOp`, `Webhook_BatchController`, `Webhook_BatchWorker`, `Webhook_CollectionMgmtController`…). Al instanciar por proceso se cambia la ruta del webhook, nunca el nombre del nodo.
- **Rutas fijas:** `template_datafast_batch` (`batch-controller`, `batch-worker`) y `template_datafast_little` (`datafast-little`) chocan si un proyecto tiene dos procesos del mismo tipo. `template_datafast_collection_management` es un workflow compartido por instancia (lección de marketing): sus rutas fijas son correctas.
- **Constantes fijas en los JSON:** la URL base ya se deriva de `$execution.resumeUrl` (G5). Siguen fijos `errorWorkflow` (`AbgAI4dfkto9XyCU`), las credenciales `mongoDb`, `n8nApi` y `gmailOAuth2`. `templates_marketing` usa marcadores propios (`CONFIGURAR_*`).
- **Generadores:** `build_executor.js` solo genera ejecutores DailyExecution; `build_marketing_templates.js` ya rehace una plantilla padre con las piezas propias de un proceso (spec declarativo `marketing.spec.json`).
- **`workflows/dataFAST_operations.json`** es un ejecutor de demostración, no una plantilla.
- **Validador estático:** `tests/validacion_repo/check_workflows_static.js`, hoy solo invocable dentro de este repo.

## 3. Pasos propuestos

| Paso | Qué | Resultado |
| :--- | :--- | :--- |
| I1 | **Catálogo declarativo** `workflows/catalog.json` (`EXT-DF-2`): workflows core, control, cada `processType` con su plantilla o generador, rutas por defecto, nodo de entrada (invariante del ErrorHandler), slots de negocio y si es compartido por instancia | La plantilla SIDIS descubre tipos nuevos sin código fijo. Prueba que comprueba el catálogo contra los archivos reales |
| I2 | **Marcadores canónicos**: tabla de qué valor fijo de cada workflow corresponde a qué marcador (`{{N8N_BASE_URL}}`, `{{N8N_API_BASE_URL}}`, `{{N8N_INSTANCE_DOMAIN}}`, `{{N8N_MONGO_CREDENTIAL_ID}}`/`_NAME`, `{{N8N_API_CREDENTIAL_ID}}`/`_NAME`, `{{N8N_ERROR_WORKFLOW_ID}}`, `{{N8N_NOTIFY_*}}`), dentro del catálogo; `templates_marketing` pasa a esos nombres | La normalización de `sidis_tool.py` se apoya en datos del módulo, no en una lista suya |
| I3 | **Plantilla del ejecutor** (`notas`): llevar `dataFAST_operations.json` a `workflows/templates/` como `template_datafast_operations.json`, alineada con lo que produce `build_executor.js` | Una plantilla por cada `processType` en `templates/` |
| I4 | **Generador para todos los `processType`** (`EXT-DF-3`): instanciar Batch y Little por proceso con rutas propias (`<processName>-batch-controller` / `-batch-worker`, `<processName>-little`) y la URL interna controlador → worker, sin tocar nombres de nodos; CollectionManagement como compartido; DailyExecution como hoy. Reutiliza la lógica de `build_marketing_templates.js` (rehacer sobre el padre conservando los slots) | Esqueletos por proceso y actualización limpia desde la plantilla padre |
| I5 | **Parámetros externos** en `generate_process_json.js` (`EXT-DF-2`): `--input`, `--out`, `--workflows-dir`, `--placeholders` | Cada proyecto guarda sus blueprints y workflows en su propio repo |
| I6 | **Contrato de slots** (`EXT-DF-4`): cómo se inyectan operaciones `.mongodb` / `.js` en los slots de cada `processType`, y `check_workflows_static.js` invocable desde otro proyecto (ruta de entrada por argumento) | Base de `build-workflow --mode full` y `n8n validate` en la plantilla SIDIS |
| I7 | **Modos de ejecución** (`notas`): dry run, prueba con límite de documentos y normal | Ver pregunta 3 |
| I8 | **Limpieza** (`notas`): borrar `archivos_temporales/` (versionado; sus muestras ya están en `templates_marketing`) y la carpeta vacía `scratch/`, con confirmación | Repo sin restos |
| I9 | Documentación y pruebas: docs de cada plantilla, `CHANGELOG.md`, `CLAUDE.md` (sección de plantillas y catálogo) | — |

## 4. Preguntas abiertas

1. **`EXT-DF-1`** (promover `Development` a la rama de producción, nuevo remoto en GitHub y retirar el de GitLab) no está en `notas.txt`. ¿Entra en este plan o lo haces tú aparte? Son acciones sobre remotos, siempre con tu confirmación.
2. **Marcadores en el repo:** hoy los JSON de `workflows/` se suben tal cual a la instancia de desarrollo (banco de simulación). ¿Se quedan importables y el catálogo solo declara qué normalizar (propuesta), o pasan a llevar los marcadores ya puestos?
3. **Modos de ejecución:** ¿en qué workflows (ejecutores, batch, `little`, `collection_management`)? ¿«Dry run» es ejecutar las agregaciones sin escribir (sin `$merge`/`$out`, devolviendo el conteo) y «prueba con límite» es procesar solo N documentos? ¿Se elige en el payload (`executionMode`, `testLimit`)?
4. **`dataFAST_operations.json`:** ¿la plantilla es el JSON (y `build_executor.js` lo usa como base) o el generador sigue siendo la fuente y el JSON solo la referencia?
5. **`proyectos/`:** llevarlo a cada proyecto y borrarlo depende de que existan los repos de proyecto SIDIS. ¿Lo dejo para cuando estén (queda en el backlog) o entra aquí?

## 5. Fuera de alcance

- Cambios en `0_plantilla_sidis_cookiecutter` (`sidis_tool.py`, manifiestos, `.rendered/`).
- C2 (avisos por la API de notificaciones), en el backlog a la espera de Tyson.
- Acciones en n8n o en bases de clientes sin confirmación.
