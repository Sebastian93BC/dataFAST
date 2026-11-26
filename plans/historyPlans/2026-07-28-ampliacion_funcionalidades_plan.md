# Índice de Planes: Ampliación de Funcionalidades Sidis

`ID:` `F4-EXT-AMPLIACION` | `Estado:` Completado | `Fecha:` 2026-10-12

Este documento centraliza e indiza las especificaciones técnicas individuales desarrolladas para las tres mejoras en el proyecto. Cada mejora cuenta con su propio plan detallado y rama de Git independiente.

---

## Planes de Ejecución

1. **[Plan 1: Procesamiento Secuencial por Fechas](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/plans/historyPlans/2026-07-28-secuencia_fechas_plan.md)**
   - **ID Tarea:** `F4-EXT-FECHAS`
   - **Rama Git:** `feature/sidis-sequential-dates`
   - **Descripción:** Controlador en n8n que recibe `[startDate, endDate]`, rastrea atómicamente la finalización de cada fecha mediante `n8nProcessExecutionId` / `processCustomId` (o `moduleExecutionId`), y aplica comportamiento *Fail-Fast* notificando ante cualquier error.

2. **[Plan 2: dataFAST little](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/plans/historyPlans/2026-07-28-sidis_datafast_little_plan.md)**
   - **ID Tarea:** `F4-EXT-LITTLE`
   - **Rama Git:** `feature/sidis-datafast-little`
   - **Descripción:** Patrón de trazabilidad para workflows autocontenidos. Registra una sola operación en `Datafastprocess` y gestiona `Datafastoperationlogs` y `Datafastprocessmetrics` con snippets embebidos en la plantilla base.

3. **[Plan 3: dataFAST_batch](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/plans/historyPlans/2026-07-28-sidis_datafast_batch_plan.md)**
   - **ID Tarea:** `F4-EXT-BATCH`
   - **Rama Git:** `feature/sidis-datafast-batch`
   - **Descripción:** Arquitectura batch desacoplada de MongoDB para marcado atómico de $X$ documentos con `processCustomId` y disparo asíncrono/paralelo de lotes.

---

## Control de Cambios y Registro
Consulte [registry.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/plans/registry.md) para ver el estado de cada tarea.
