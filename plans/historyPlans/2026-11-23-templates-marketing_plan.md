# Plan: plantillas del módulo de marketing (`templates_marketing`)

`ID: TEMPLATES-MARKETING` | `Estado: Completado (2026-11-23; probado en seniat)` | Walkthrough: [2026-11-23-templates-marketing_walkthrough.md](../walkthroughs/2026-11-23-templates-marketing_walkthrough.md) | `Creado: 2026-11-23` | Fase E del plan `ROBUSTEZ-PENDIENTES`

## 1. Objetivo

El módulo de marketing tiene tres procesos y es igual en todos los proyectos: sus colecciones tienen esquemas normalizados y el proceso ya está definido. Se quieren sus tres workflows listos en el repo, de modo que en cada proyecto solo haya que configurar las credenciales. Cada uno debe recibir las actualizaciones de su plantilla padre.

## 2. Punto de partida (comparación con las muestras de `archivos_temporales/`)

| Proceso | Plantilla padre | Versión de partida | Piezas propias de marketing |
| :--- | :--- | :--- | :--- |
| `MKT_01_processwebhook_Batch` | `workflows/templates/template_datafast_batch.json` | `37e9e41` (2026-10-23) | Lanzador (consulta de `MongoDB_AtomicServerSideLock`, operación `01_tag_webhook_process_id`); 6 nodos operativos `MKT_01_02` a `MKT_01_07` en lugar de `Code_BusinessLogicPlaceholder`; rutas de los webhooks; `processName` por defecto |
| `MKT_02_updateEmailResult` | Generador de ejecutores (`collections/scripts/build_executor.js`) | Actual (los 9 nodos de infraestructura salen idénticos) | 4 nodos de agregación `MongoDB_01` a `MongoDB_04` en lugar de los `NoOp_<operación>` |
| `MKT_03_gestion` | `workflows/templates/template_datafast_collection_management.json` | `eff4936` (2026-10-23) | Ninguna en el workflow: lo de marketing está en los datos (blueprint `03_gestion_MKT` y retención de cada colección) |

Lo que difiere por proyecto (no es de marketing): credencial de Mongo, ID del `errorWorkflow` y host del despacho al worker (la muestra usa el interno del clúster).

Lo que les falta de sus padres: en MKT_01, 13 nodos de la versión de octubre (métricas de duración, trazabilidad, A6, R-NET1, G y la espera de workers de R-BATCH2) y los `settings`; en MKT_03, 11 nodos (trazabilidad, A9 a A13, R-NET1, G), los `settings` y los nodos de prueba manual que la plantilla quitó en G3; en MKT_02, solo los `settings`.

## 3. Decisiones ya tomadas con el usuario

- **Cada worker de MKT_01 procesa solo su lote**, el que le pasa `HTTP_DispatchBatchWorkerAsync`. Un `processCustomId` es único por corrida del controlador y se repite en todos sus lotes; el lote lo distingue `batchIndex`. Por eso:
  - los 6 nodos operativos añaden `batchIndex` a su `$match` inicial, leído del mismo nodo que `processCustomId` (`$('MongoDB_InsertWorkerRunningLog').item.json.batchIndex`, con la convención `// DEVELOPMENT` / `// PRODUCTION`);
  - `MKT_01_05` copia `batchIndex` a `Message`: `batchIndex: { $first: "$batchIndex" }` en el `$group` y `batchIndex: 1` en sus dos `$project`. `MKT_01_02` ya lo copia a `Webhookmessage` al mezclar el documento original (`$$ROOT`).
- **Hay que actualizar la indexación** de las colecciones de marketing (ver §4, paso E5).

### 3.1 Nombres y rutas normalizados (propuesta)

Mismo patrón que ya usa el generador de ejecutores (`<moduleName>_<processName>`); las rutas propias evitan chocar con las de las plantillas en la misma instancia.

| Proceso (`processName`) | Workflow en n8n | Archivo en `templates_marketing/` | Webhooks | `webhookUrl` del blueprint |
| :--- | :--- | :--- | :--- | :--- |
| `01_processwebhook` (Batch) | `MKT_01_processwebhook` | `MKT_01_processwebhook.json` | controlador `MKT_01_processwebhook`, worker `MKT_01_processwebhook-worker` | `<base>/webhook/MKT_01_processwebhook` |
| `02_updateEmailResult` (DailyExecution) | `MKT_02_updateEmailResult` | `MKT_02_updateEmailResult.json` | `02_updateEmailResult` (la llama el splitter: `<base>/webhook/<processName>`) | `<base>/webhook/datafast-entry` |
| `03_gestion` (CollectionManagement) | (workflow compartido de la instancia) | — | `datafast-collection-management`, `datafast-collection-management-worker` | `<base>/webhook/datafast-collection-management` |

Hoy no está normalizado: en las muestras el batch se llama `MKT_01_processwebhook_Batch` y escucha en `MKT_01_processwebhook_Batch` / `batch-worker-MKT_01_processwebhook_Batch`, mientras el blueprint de seniat apunta a `/webhook/batch-controller`; el ejecutor se llama `MKT_operations_02_updateEmailResult_v1`; y el de gestión se llama `Sidis_collection_management` y usa las rutas de la plantilla. Al instalar la versión normalizada en un proyecto hay que actualizar el `webhookUrl` de su blueprint.

## 4. Pasos

| Paso | Qué | Resultado |
| :--- | :--- | :--- |
| E1 | Carpeta `workflows/templates_marketing/` con los tres workflows y su documentación de uso, con los nombres y rutas normalizados de §3.1 | Sin datos de cliente: credencial, `errorWorkflow` y URL base como marcadores a configurar |
| E2 | **MKT_01** sobre la `template_datafast_batch` actual: se toma la plantilla entera y se ponen el lanzador, los 6 nodos operativos (con `batchIndex`) y las rutas | Lleva la espera de workers (R-BATCH2) y el resto de mejoras |
| E3 | **MKT_02** generado con `build_executor.js` y los 4 nodos de agregación en lugar de los `NoOp` | Mismo resultado que hoy produce el generador, más las agregaciones |
| E4 | **MKT_03** = `template_datafast_collection_management` actual, sin los nodos de prueba sueltos | Lo de marketing queda en el blueprint y en `Databasecollection` |
| E5 | **Índices de marketing**: tabla en la documentación de `templates_marketing` con los índices que necesita cada colección y su nombre sugerido. El usuario los crea en cada proyecto | Ver la tabla de índices abajo |
| E6 | **Actualización desde los padres**: script que, para cada plantilla de marketing, toma su padre actual y vuelve a poner sus piezas de marketing; prueba local que falla si una plantilla de marketing quedó detrás de su padre | Un cambio en una plantilla padre llega a marketing al ejecutar el script |
| E7 | **Configuración por proyecto**: credencial desde `proyectos/<proyecto>/credentials.json`, `errorWorkflow` y **URL base del proyecto** (un ajuste por proyecto). Cada URL que llama a un webhook se compone de esa base y de una ruta que fijamos nosotros (§3.1) | JSON listo para importar en la instancia del cliente |
| E9 | **Primera prueba en seniat** (pedido del usuario): importar allí las tres plantillas de marketing configuradas y correr el módulo `MKT` antes de llevarlo a otros proyectos | Lo ejecuta el usuario en su instancia; el plan deja la guía y la lista de comprobaciones |
| E8 | Pruebas locales (estructura, `batchIndex` en los 6 nodos, piezas conservadas tras la actualización) y documentación (`CHANGELOG.md`, doc de cada plantilla) | — |

### Índices necesarios (E5)

Nombres con la convención del repo (`ix_` normal, `ux_` único, campos en orden). El usuario los crea en cada proyecto.

| Colección | Nombre sugerido | Índice | Para qué |
| :--- | :--- | :--- | :--- |
| `Webhook` | `ix_processCustomId_batchIndex_batchStatus` | `{ processCustomId: 1, batchIndex: 1, batchStatus: 1 }` | Filtro por lote de `MKT_01_02`, `MongoDB_CountClaimedForBatch` y `MongoDB_ExecuteBatchBusinessPipeline` |
| `Webhook` | `ix_processCustomId_batchStatus` | `{ processCustomId: 1, batchStatus: 1 }` | Búsqueda de documentos nuevos del lanzador y de `MongoDB_CheckRemainingPending` (`processCustomId` ausente, `batchStatus` no reclamado) |
| `Webhookmessage` | `ix_processCustomId_batchIndex` | `{ processCustomId: 1, batchIndex: 1 }` | Filtro por lote de `MKT_01_03`, `04` y `05` |
| `Webhookmessage` | `ux_messageId_email_event_timestamp` | único `{ messageId: 1, email: 1, event: 1, timestamp: 1 }` | Lo exige el `$merge` de `MKT_01_02` |
| `Message` | `ix_processCustomId_batchIndex` | `{ processCustomId: 1, batchIndex: 1 }` | Filtro por lote de `MKT_01_06` y `07` |
| `Message` | `ux_email_messageId` | único `{ email: 1, messageId: 1 }` | Lo exige el `$merge` de `MKT_01_05` |
| `Emailblacklist` | `ux_email` | único `{ email: 1 }` | Lo exige el `$merge` de `MKT_01_03` |
| `Emailgraylist` | `ux_email` | único `{ email: 1 }` | Lo exige el `$merge` de `MKT_01_04` |
| `Emailgraylist` | `ix_timestamp` | `{ timestamp: 1 }` | Filtro por fecha de `MKT_02` 01 y 02 (`timestamp` de hace más de 30 días) |
| `Emailblacklist` | `ix_updatedAtDate` | `{ updatedAtDate: 1 }` | Filtro por fecha de `MKT_02` 03 y 04 (últimos 30 días) |
| `People` | `ux_vat` | único `{ vat: 1 }` | Lo exigen los `$merge` de `MKT_01_06` y de `MKT_02` 01 y 03 |
| `Company` | `ux_vat` | único `{ vat: 1 }` | Lo exigen los `$merge` de `MKT_01_07` y de `MKT_02` 02 y 04 |

Los únicos que exige `$merge` probablemente ya existen en los proyectos (sin ellos las operaciones fallarían); si ya están con otro nombre, no hace falta duplicarlos.

## 5. Respuestas del usuario (2026-11-23)

1. **Ubicación**: a criterio de Claude → `workflows/templates_marketing/`.
2. **URLs**: se componen de una **base que es un ajuste por proyecto** y de una **ruta que fijamos nosotros**, que no debe chocar con las de las plantillas (`batch-controller`, `batch-worker`, `datafast-collection-management`…). Ver §3.1.
3. **Índices**: basta con indicar los que necesita cada colección y su nombre; el usuario los crea en cada proyecto (sin script).
4. **Nombres**: normalizar entre proyectos y con lo que hay en las plantillas. Ver §3.1.
5. **Recordatorio**: probar marketing primero en seniat (paso E9).

## 6. Fuera de alcance

- Cambiar la lógica de negocio de las operaciones, aparte de añadir `batchIndex`.
- Subir algo a instancias de clientes: los JSON se importan a mano.
- Las pruebas en n8n con datos de marketing reales; si se quieren en la instancia de desarrollo, se plantean aparte y con confirmación.

## 7. Estado (2026-11-23)

| Paso | Estado |
| :--- | :--- |
| E1 carpeta y documentación | ✅ `workflows/templates_marketing/` (`README.md`, `marketing.spec.json`) |
| E2 MKT_01 | ✅ `MKT_01_processwebhook.json` (46 nodos): plantilla batch actual con R-BATCH2, lanzador y 6 operaciones con `batchIndex` |
| E3 MKT_02 | ✅ `MKT_02_updateEmailResult.json` (13 nodos): generador de ejecutores con las 4 agregaciones |
| E4 MKT_03 | ✅ **cambiado tras la prueba en seniat**: el proceso `03_gestion` no lleva workflow propio. Cada instancia tiene un único workflow de gestión de colecciones (rutas estándar `datafast-collection-management`) que comparten todos los procesos de gestión y que trabaja con las colecciones que indica cada uno. El spec lo declara como `shared` y `configure` solo indica su `webhookUrl` |
| E5 índices | ✅ tabla en `README.md` con nombre sugerido por colección |
| E6 actualización desde los padres | ✅ `collections/scripts/build_marketing_templates.js update [--check]` |
| E7 configuración por proyecto | ✅ `configure <proyecto>` con `credentials.json` y `settings.json` (`n8nBaseUrl`, `errorWorkflowId`; en `.gitignore`, ejemplo en `proyectos/_ejemplo/settings.example.json`) |
| E8 pruebas y documentación | ✅ `test_templates_marketing.js` 39/39; `CHANGELOG.md`; `proyectos/README.md` |
| E9 primera prueba en seniat | ✅ 2026-11-23: el usuario importó y probó `MKT_01` y `MKT_02` en seniat; funciona. Configuración generada con `configure seniat` (`settings.json` con la URL base interna de `workflows/config.md`) |

Las plantillas se sembraron una sola vez desde las muestras de `archivos_temporales/` (que siguen siendo solo ejemplos); desde ahora la fuente de las operaciones de marketing son los JSON de `templates_marketing/`.
