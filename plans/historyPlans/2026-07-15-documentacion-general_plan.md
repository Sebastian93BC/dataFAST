# Plan de Documentación General del Proyecto

El objetivo de este plan es diseñar e implementar la documentación global del proyecto **dataFAST** para centralizar la información arquitectónica, el historial de cambios y la guía de inicio rápido en el directorio raíz.

---

## User Review Required

> [!NOTE]
> *   **Nomenclatura y Ubicación del Documento de Arquitectura:** Se propone crear el documento de arquitectura técnica detallada dentro de la base de conocimiento en [docs/knowledge/architecture.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/docs/knowledge/architecture.md). Esto asegura que esté disponible para el auto-descubrimiento de los agentes de IA según las instrucciones del repositorio.

---

## Open Questions

*   *Ninguna por el momento.*

---

## Proposed Changes

### [Project Root]

#### [NEW] [README.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/README.md)
Guía de inicio rápido y presentación del proyecto. Explicará el ecosistema Config-Driven (n8n + MongoDB), la estructura general de directorios y la descripción de los componentes.

#### [NEW] [CHANGELOG.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/CHANGELOG.md)
Registro histórico de versiones siguiendo los lineamientos de Semantic Versioning. Se registrará la línea base `v0.1.0` que consolida la Fase 1, Fase 2 y la organización de la carpeta `collections`.

### [Plans Workspace]

#### [NEW] [architecture.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/docs/knowledge/architecture.md)
Documento detallado de la arquitectura de la solución, describiendo:
- El modelo Hub-and-Spoke y flujo transaccional.
- La máquina de estados de `Datafastoperationlogs` y las transiciones lógicas.
- El algoritmo del motor de dependencias (Anti-Deadlock) y el Escudo de Carga (Splitter).
- El árbol forense de deducción de errores en 4 niveles de `dataFAST_ErrorHandler`.
- La capa analítica de observabilidad (`Datafastprocessmetrics`).

---

## Verification Plan

### Manual Verification
1.  Verificar que los enlaces absolutos entre el [README.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/README.md) de la raíz, el [registry.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/plans/registry.md) y el archivo de arquitectura funcionen correctamente.
2.  Validar la renderización correcta de los diagramas Mermaid en los archivos markdown creados.
