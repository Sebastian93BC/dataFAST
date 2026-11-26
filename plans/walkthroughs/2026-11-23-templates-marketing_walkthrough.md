# Walkthrough: plantillas del módulo de marketing

Plan: [2026-11-23-templates-marketing_plan.md](../historyPlans/2026-11-23-templates-marketing_plan.md) (`TEMPLATES-MARKETING`, Fase E de `ROBUSTEZ-PENDIENTES`)

## Qué se hizo

El módulo de marketing (`MKT`) es igual en todos los proyectos. Sus workflows quedan en `workflows/templates_marketing/`, listos para configurar por proyecto y actualizables desde sus plantillas padre.

| Proceso | Resultado | Padre |
| :--- | :--- | :--- |
| `01_processwebhook` | `MKT_01_processwebhook.json` (46 nodos): plantilla batch actual (con la espera de workers de R-BATCH2) + lanzador `01_tag_webhook_process_id` + operaciones `MKT_01_02` a `MKT_01_07` | `template_datafast_batch.json` |
| `02_updateEmailResult` | `MKT_02_updateEmailResult.json` (13 nodos): ejecutor del generador + 4 agregaciones | `collections/scripts/build_executor.js` |
| `03_gestion` | Sin workflow propio: usa el único workflow de gestión de colecciones de la instancia, que trabaja con las colecciones que indica cada proceso | `template_datafast_collection_management.json` |

**Cambio de lógica en `MKT_01`:** cada worker procesa solo su lote. Las seis operaciones filtran por `processCustomId` **y** `batchIndex` (antes solo por `processCustomId`, que es único por corrida y se repite en todos sus lotes), y `MKT_01_05` copia `batchIndex` a `Message` para que `06` y `07` puedan filtrar.

**Herramientas:**

- `collections/scripts/build_marketing_templates.js update [--check]`: rehace cada plantilla de marketing sobre su padre actual y le devuelve sus piezas (declaradas en `marketing.spec.json`); `--check` falla si alguna quedó atrás.
- `configure <proyecto>`: aplica la credencial de `credentials.json` y, si existe, `settings.json` (`n8nBaseUrl`, `errorWorkflowId`; no versionado, ejemplo en `proyectos/_ejemplo/`), y escribe `proyectos/<proyecto>/workflows/marketing/`. Indica el `webhookUrl` de cada blueprint.

**Normalización:** nombres `<moduleName>_<processName>` y rutas propias (`MKT_01_processwebhook`, `MKT_01_processwebhook-worker`) que no chocan con las de las plantillas genéricas.

**Índices:** tabla con los que necesita cada colección y su nombre sugerido en `workflows/templates_marketing/README.md`; los crea el usuario en cada proyecto.

## Verificación

- `tests/validacion_repo/test_templates_marketing.js` 38/38: al día con los padres, un cambio en el padre se detecta y llega sin tocar las piezas de marketing, las seis consultas se evalúan y filtran por lote, cadena del worker, lanzador, rutas, infraestructura de `MKT_02` igual a la del generador, sin datos de cliente, configuración por proyecto.
- Las demás pruebas de `tests/validacion_repo/` en verde.
- **Prueba real en seniat (2026-11-23, usuario):** importó `MKT_01` y `MKT_02` generados con `configure seniat` (`settings.json` con la URL base interna de `workflows/config.md`); funciona. De esa prueba salió el ajuste del proceso 3 (sin workflow propio).

## Pendiente fuera de este plan

- El workflow compartido de gestión de colecciones de seniat (`proyectos/seniat/workflows/MKT_03_gestion.json`) es de octubre (versión `eff4936` de la plantilla); se puede actualizar aparte desde `template_datafast_collection_management`.
- `settings.json` de seniat sin `errorWorkflowId`: el ErrorHandler se asigna en n8n al importar.
