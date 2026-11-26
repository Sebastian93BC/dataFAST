# Plan: pruebas de punta a punta de todos los workflows (`PRUEBAS-WORKFLOWS`)

Estado: `En Progreso` (pendiente de aprobación del usuario). Creado el 2026-11-26. Continúa el paso E8 de `ENTORNOS-PRUEBAS` y lo amplía a todos los workflows; al cerrar ese plan (2026-11-26) recoge también E1, E2 y E9.

## 1. Objetivo

Probar cada workflow de `workflows/core/` y de `workflows/templates/` en el n8n local (Docker, 1.89) contra la base `DataFAST` del clúster dummy, con **procesos de prueba generados y desplegados por la misma vía que un proyecto real** (`build_project.js` + `deploy.py`), y dejar una batería repetible con un solo comando que diga PASA/FALLA por escenario.

## 2. Punto de partida (verificado el 2026-11-26)

| Qué | Resultado |
| :--- | :--- |
| Proceso de humo (`escenarios.js smoke`) | `SUCCESS` en 10 s: el n8n local lee la misma base que el banco |
| `01_base_demo` (2 operaciones, la 2ª depende de la 1ª) | `SUCCESS` en 47 s; logs `COMPLETED` en orden de dependencia, métrica al día; 7 ejecuciones de n8n correctas (orquestador, splitter y ejecutor ×2) |
| ErrorHandler desplegado **inactivo**, `Schedule_Reconcile` desactivado | Se ejecuta igual ante un fallo (modo `error`): lee la ejecución caída por la credencial `n8nApi`, busca registros que sellar y llega a `NoOp_Notify_AnalyzeExecution`. Probado con un workflow temporal que falla a propósito (borrado después) |
| Banco de simulación `tests/simulation` | 29 escenarios (S01–S29) y 14 procesos `zz_sim_*` en 3 módulos, pero apuntando a la instancia vieja (IDs de `n8n_targets.json`, subida con `n8n_api.js`) |
| `tests/simulation/lib.js` | Alineado con `deploy.py`: usa los valores `<RAMA>__VAR` y, sin nombre de base, la base de la URI |

**Hallazgo:** la URI del archivo de variables apunta a la base `bdv`; la credencial de n8n y los blueprints desplegados están en `DataFAST`. Falta `MONGODB_DATABASE=DataFAST` en ese archivo (lo añade el usuario); hasta entonces los comandos pasan `MONGODB_DATABASE=DataFAST` como variable de entorno. Sin ella, `deploy --only mongo` escribiría en `bdv`. Queda en `bdv` una colección `Datafastprocess` vacía creada por error (no se borra: regla de no borrar colecciones).

## 3. Diseño

1. **Proyecto de pruebas `tests/proyecto_pruebas/`** con la estructura de la plantilla (`src/<módulo>/<proceso>/{operations/mongo, dataFAST/blueprint.csv}`), procesos `zz_*`. Se construye con `build_project.js` y se despliega con `deploy.py` (selectivo con `--process`/`--module`). Así la batería prueba también el generador y el despliegue, y desaparecen `build_n8n_workflows.js`, `n8n_api.js` y los IDs fijos.
2. **Comportamientos como operaciones Mongo reales** (en lugar de reemplazar `NoOp` en el ejecutor):
   - `ok`: agregación sobre `zz_data_*` con `$merge` a otra colección `zz_data_*`;
   - `falla`: etapa inválida (error de MongoDB en el nodo, el ejecutor cae y entra el ErrorHandler);
   - `lenta`: agregación sobre suficientes documentos para durar unos segundos (para concurrencia y reintentos con el proceso en marcha);
   - `sin ruta`: blueprint con `webhookUrl` a un ejecutor que no existe (404 en el splitter).
3. **Plantillas que el generador aún no instancia** (`batch`, `little`, `control`, `marketing/*`): se copian adaptadas en la carpeta del proceso (`dataFAST/workflows/`), como haría un proyecto. Paso B1 comprueba si `deploy.py` despliega esas copias; si no, se añade (con pruebas sin conexión).
4. **Datos:** colecciones `zz_data_*` en `DataFAST`, sembradas por el lanzador; la limpieza borra **documentos** con prefijo `zz_` (`deleteMany`), nunca colecciones.
5. **Lanzador:** `tests/e2e/run.js` (nivel `e2e` de `ENTORNOS-PRUEBAS` E1), migrado de `escenarios.js`: `seed`, `smoke`, `run <escenarios|--all>`, `cleanup`; escribe `tests/e2e/RESULTADOS.md`. Se niega si la base no es la de pruebas (`DataFAST` del dummy marcado como de pruebas).

## 4. Matriz de cobertura

| Workflow | Escenarios (IDs del banco actual) | Qué se comprueba |
| :--- | :--- | :--- |
| `dataFAST` | S01, S01b, S01c (normal, dependencias, paralelismo), S04 (re-ejecución), S02/S03 (fallo y `RETRY`), S21 (`RETRY_FULL` con el proceso en marcha), S19 (entradas rechazadas), S07 (URL del splitter rota) | ACK, logs `PENDING→…→COMPLETED/FAILED/SKIPPED`, orden de etapas, métrica y duraciones BSON `date`, trazabilidad |
| `dataFAST_splitter` | S08 (lote vacío 400), S23 (lote reenviado), S24 (fallo de despacho de una operación), S06 (sin ejecutor, 404) | `QUEUED` antes del ACK, despacho 1×1, liberación del orquestador |
| Ejecutor (`template_datafast_operations`, generado) | S01, S05 (operación que falla), S09 (ejecutor con `{}`) | ACK con `n8nExecutionId` antes del trabajo, `RUNNING→COMPLETED` |
| `dataFAST_ErrorHandler` | S05, S25 (la API de n8n como fuente de verdad), S28 (reconciliador, sembrado), sonda de fallo ajeno | Capa deducida, sello `FAILED`, ejecución estando inactivo |
| `dataFAST_ModuleOrchestrator` | S14 (3 etapas), S15 (con batch y collection_management), S16 (una etapa falla y la siguiente no se lanza), S22 (fallo de red al despachar) | Orden de etapas, fail-fast del módulo |
| `dataFAST_sequential_dates_controller` | S10/S10b (PROCESS, fail-fast), S17 (MODULE), S26 (PROCESS sobre plantillas), S27 (fechas→módulo→proceso) | Una fecha a la vez, corte en el primer fallo, aviso al ErrorHandler |
| `dataFAST_collection_management` | S12 (con `MongoDB_ExecutePhysicalDelete` desactivado) | Orquestación y conteos sin borrar |
| `template_datafast_batch` | S11, S20 (caída del controlador), S29 (un worker falla) | Marcado atómico con `$merge`, cierre `FAILED` correcto |
| `template_datafast_little` | S18 | ACK inmediato y cierre |
| `template_datafast_control` | **Nuevo S30:** lanzar por el panel un proceso y un módulo | Que el panel llama a las entradas correctas con `Config.baseUrl` parcheado |
| `marketing/*` (MKT_01, MKT_02) | S02/S03 y S11 los usan como topología; **nuevo S31** con las plantillas reales | Que las plantillas de marketing corren con el ejecutor de dataFAST |
| Trazabilidad (S10 del validador estático) | **Nuevo S32:** tras S12 y S18, leer los logs que insertan `MongoDB_InsertPendingLogs` (`collection_management`) y `MongoDB_InsertOperationLogRunning` (`little`) | Si llevan `createdAtDate`, `updatedAtDate` y `updatedBy` (tipo BSON `date` y texto): si los llevan, el aviso del validador es un falso positivo y se ajusta el validador; si no, se corrigen los nodos |
| Parada manual desde la interfaz (`Schedule_Reconcile`) | **Nuevo S33:** lanzar un proceso con una operación `lenta`, pararla desde la interfaz de n8n (la API 1.89 no tiene endpoint para parar; paso manual del usuario), habilitar a mano `Schedule_Reconcile` y esperar su ciclo de 10 min | Una ejecución parada a mano no dispara el ErrorHandler: sin el reconciliador sus logs quedarían `RUNNING` para siempre. Se comprueba que el reconciliador los sella `FAILED` y cierra la métrica. Como el despliegue desactiva ese cron en todos los ambientes, el resultado decide si hay que documentar que el operador lo habilite |
| Modos y selección (`MODOS-SELECCION`) | Se añaden cuando F1 esté implementado | `selectionMode` ALL/ONLY, `executionMode` test con límite |
| Carga (opcional) | S13 (`--carga`) | Paralelismo a escala real |

## 5. Pasos

| Paso | Qué | Quién |
| :--- | :--- | :--- |
| A0 | Añadir `MONGODB_DATABASE=DataFAST` al archivo de variables (rama de trabajo) | Usuario |
| A1 | `tests/proyecto_pruebas/`: procesos `zz_*` de los escenarios de dataFAST, splitter, ejecutor, ErrorHandler, módulos y fechas (desde `sim_config.json` y `fixtures/`), operaciones `ok`/`falla`/`lenta` | Agente |
| A2 | Desplegar con `tests/deploy_local.py --project tests/proyecto_pruebas`; regresión del humo y S01 | Agente |
| A3 | Migrar `escenarios.js` a `tests/e2e/run.js` sin `n8n_api.js` ni IDs fijos; S01–S10b, S19, S21–S25, S28 | Agente |
| B1 | Plantillas `batch`, `little`, `collection_management` y `marketing` como copias por proceso; ¿las despliega `deploy.py`? (y pruebas sin conexión si hay que añadirlo) | Agente |
| B2 | S11, S12, S14–S18, S20, S26, S27, S29; nuevos S30 (panel de control) y S31 (marketing real) | Agente |
| C0 | (E2 de `ENTORNOS-PRUEBAS`) Mover a `tests/db/` lo que toca la base (`test_errorhandler_metricas.js`, `tests/collection_management`, `tests/duration_metrics`) y actualizar los README (`tests/offline/README.md` aún dice «el agente escribe, tú ejecutas») | Agente |
| C1 | (E1 de `ENTORNOS-PRUEBAS`) `tests/run.sh [offline\|db\|e2e]`: ejecuta el nivel, resume y sale con error si algo falla; `db` y `e2e` muestran el destino y se niegan si no es la base de pruebas. Documentación: `tests/e2e/README.md`, `docs/knowledge/`, `CHANGELOG.md`; retirar `tests/simulation` cuando todo pase | Agente |
| C3 | (E9 de `ENTORNOS-PRUEBAS`) CI del nivel `offline` en GitHub Actions (el repo ya está en GitHub); `.gitignore`: `.github/*` con `!.github/workflows/` | Agente |
| C2 | Modos y selección en la batería cuando `MODOS-SELECCION` F1 esté hecho | Agente |

## 6. Verificación

- `node tests/e2e/run.js run --all` termina con todos los escenarios en PASA y `RESULTADOS.md` actualizado.
- La batería es repetible: `cleanup` y una segunda corrida dan el mismo resultado.
- Ningún escenario deja logs `QUEUED`/`RUNNING` colgados ni toca documentos sin prefijo `zz_`.
- Las pruebas sin conexión siguen pasando.

## 7. Reglas

- Solo la base `DataFAST` del clúster dummy y solo documentos `zz_*`; nunca `drop()`.
- Solo el n8n local; se crean y actualizan workflows `zz_*` y los generales con `deploy.py`; un workflow temporal de sonda se borra al terminar.
- El archivo de variables no se lee ni se nombra en comandos: los scripts lo usan sin imprimir secretos.

## Traspaso

### 2026-11-26 · Claude Code
Dónde quedó: plan escrito y registrado, **sin aprobar**: el usuario pidió dejarlo solo como plan; no hay nada implementado de A1–C3. Verificado hoy en el n8n local: humo `SUCCESS`, `01_base_demo` `SUCCESS` (47 s), ErrorHandler inactivo ejecutado ante un fallo (sonda `zz_test_errorhandler`, ya borrada). `tests/simulation/lib.js` resuelve las variables como `deploy.py`. El repo está en GitHub (`origin` = `git@github.com:Sebastian93BC/dataFAST.git`; `development`, `quality` y `production` subidas; un clon nuevo pasa las pruebas sin conexión). `MONGODB_DATABASE` ya está definido en el archivo de variables (comprobado solo el nombre).
Decidido: el usuario deja de usar el remoto de GitLab (todas las ramas van a GitHub); las ramas `legacy-*` quedan solo en local, sin upstream, y en el bundle. Se cerraron `INTEGRACION-DFA` (fase 2 al `backlog.md`) y `ENTORNOS-PRUEBAS` (E1, E2 y E9 pasan aquí como C1, C0 y C3); `F2.1-PAUSED` queda `Sustituido`. Los nombres de cliente en la documentación no se tocan ahora («estamos trabajando en el módulo, después en despliegue lo resolvemos»).
Siguiente paso: que el usuario apruebe este plan; luego A1 (`tests/proyecto_pruebas/` con procesos `zz_*`) y A2 (desplegar con `tests/deploy_local.py --project tests/proyecto_pruebas` y repetir el humo y S01).
Abierto: aprobación del plan (incluye los nuevos S32, trazabilidad, y S33, parada manual, añadidos con las respuestas del usuario a `PREGUNTAS.md`; gitlab.com lo gestiona el usuario); rama por defecto de GitHub (quedó `development`; los PR van a `production`); colección `Datafastprocess` vacía en la base `bdv`, que puede borrar el usuario.
