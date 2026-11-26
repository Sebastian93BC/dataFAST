# Control Room: Planes de Desarrollo

Este directorio centraliza la planificación de las tareas de desarrollo, los reportes de ejecución y la base de conocimiento técnico del proyecto. Funciona como la ruta de trabajo y el origen único de la verdad (**single source of truth**) tanto para desarrolladores como para agentes de IA (Google Antigravity, Claude Code, Copilot).

## Estructura del Directorio

El directorio `plans/` está organizado de la siguiente manera:

### Archivos
*   **[README.md](file:///Users/sebastian93/Desktop/Proyectos/universal-ide-agents/plans/README.md)**: Este archivo de documentación e introducción.
*   **[registry.md](file:///Users/sebastian93/Desktop/Proyectos/universal-ide-agents/plans/registry.md)**: El registro y control de estado de todas las tareas y planes. Mantiene el índice de tareas activas (`En Progreso`) y completadas (`Completado`).
*   **[backlog.md](backlog.md)**: Pendientes e ideas que todavía no tienen plan propio, con su estado. Cuando uno se ejecuta, pasa a un plan registrado en `registry.md`.

### Carpetas
*   **[knowledge/](file:///Users/sebastian93/Desktop/Proyectos/universal-ide-agents/docs/knowledge/)**: Base de datos de conocimiento, decisiones arquitectónicas y datos de importancia descubiertos por los agentes de IA (ej: [knowledge_base.md](file:///Users/sebastian93/Desktop/Proyectos/universal-ide-agents/docs/knowledge/knowledge_base.md)).
*   **[reports/](file:///Users/sebastian93/Desktop/Proyectos/universal-ide-agents/plans/reports/)**: Reportes de revisión y evaluación (por ejemplo, la revisión del agente `Workflow Reviewer`). No son planes ni se registran en `registry.md`; el plan que los origina o los usa los enlaza. Nombre: `YYYY-MM-DD-<tema>_report.md`.
*   **[walkthroughs/](file:///Users/sebastian93/Desktop/Proyectos/universal-ide-agents/plans/walkthroughs/)**: Repositorio de los reportes de ejecución (`walkthrough.md`) de planes completados, enlazados al plan original.
*   **[historyPlans/](file:///Users/sebastian93/Desktop/Proyectos/universal-ide-agents/plans/historyPlans/)**: Repositorio donde se almacenan todos los planes de desarrollo históricos una vez completados.

---

## Flujo de Trabajo para Agentes de IA

Cualquier agente que trabaje en este repositorio (incluyendo Google Antigravity, Claude Code y Copilot) debe seguir este ciclo de vida en la carpeta `plans/`:

1.  **Descubrimiento**:
    *   Leer [plans/registry.md](file:///Users/sebastian93/Desktop/Proyectos/universal-ide-agents/plans/registry.md) y consultar los archivos de [docs/knowledge/](file:///Users/sebastian93/Desktop/Proyectos/universal-ide-agents/docs/knowledge/) para entender decisiones previas y límites técnicos.
2.  **Registro y Planificación**:
    *   Generar un identificador de tarea (`slug`) en formato `YYYY-MM-DD-{kebab-task-name}`.
    *   Registrar la nueva entrada en [plans/registry.md](file:///Users/sebastian93/Desktop/Proyectos/universal-ide-agents/plans/registry.md) con estado `En Progreso`.
    *   Escribir el plan de desarrollo activo en `plans/{slug}_plan.md` y esperar la aprobación del usuario antes de implementar cambios.
3.  **Ejecución e Implementación**:
    *   El agente utiliza `plans/` como su espacio de trabajo y genera allí sus salidas y reportes temporales (ej: `plans/{slug}_review.md`, `plans/{slug}_walkthrough.md`).
4.  **Finalización y Archivado**:
    *   Una vez que el cambio ha sido implementado y verificado, se ejecuta el flujo de archivado:
        *   Mover `plans/{slug}_plan.md` a `plans/historyPlans/{slug}_plan.md`.
        *   Mover `plans/{slug}_walkthrough.md` a `plans/walkthroughs/{slug}_walkthrough.md`.
        *   Eliminar archivos temporales de revisión de la raíz de `plans/`.
        *   Actualizar el estado del plan a `Completado` en [plans/registry.md](file:///Users/sebastian93/Desktop/Proyectos/universal-ide-agents/plans/registry.md) y añadir los enlaces a los archivos archivados.
