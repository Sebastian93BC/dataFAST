# Especificación Técnica y Plan de Ejecución: Orquestación por Módulos (Fase 3)

Este documento centraliza la arquitectura, las reglas de negocio y la guía de implementación para la **Ejecución por Módulos** en la plataforma **dataFAST**.

---

## 1. Resumen Ejecutivo y Decisiones Aprobadas

Tras evaluar la arquitectura actual y los requerimientos del proyecto, se establecen las siguientes definiciones de diseño:

1. **Generación de `moduleExecutionId`:** 
   - Se utiliza un generador **UUID v4** nativo (idéntico al mecanismo de `processCustomId`).
   - Formato: `xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx` (ej. `a3f89e21-4d10-4b8c-9e12-881fa2c4e510`).

2. **Control del ID de Ejecución de n8n del Módulo (`n8nModuleExecutionId`):**
   - Se captura el `$execution.id` nativo de n8n del workflow orquestador (`Sidis_ModuleOrchestrator`) y se propaga como `n8nModuleExecutionId`.
   - Permite vincular directamente la trazabilidad en la interfaz de n8n con todas las ejecuciones de procesos y logs de operaciones en MongoDB Atlas.

3. **Capa de Métricas de Módulo (Sin Colección Nueva):**
   - **No se crea una colección nueva.** 
   - El estado, historial y métricas del módulo se consolidan y consultan directamente a partir de las colecciones existentes (`Datafastprocessmetrics` y `Datafastoperationlogs`).

4. **Ejecución en Etapas (`moduleStage`) y Paralelismo:**
   - La orquestación evalúa la propiedad `moduleStage` (`int`) declarada en `Datafastprocess`.
   - Las etapas se ejecutan en **secuencia estricta ascendente** (Etapa 1 $\rightarrow$ Etapa 2 $\rightarrow$ Etapa 3).
   - **Paralelismo dentro del módulo:** Si dos o más procesos comparten el mismo `moduleStage` dentro de un módulo, el orquestador los dispara **en paralelo** y espera a que todos finalicen exitosamente antes de avanzar a la siguiente etapa.

5. **Estrategias de Reejecución a Nivel Módulo:**
   - **`RETRY_FAILED` / `RESUME`:** Al reintentar un módulo con su `moduleExecutionId`, el orquestador omite los procesos que ya terminaron con estado `SUCCESS` y ejecuta únicamente los procesos pendientes o fallidos (`FAILED`).
   - **`RETRY_ALL`:** Relanza todos los procesos del módulo generando un nuevo `moduleExecutionId`.

6. **Contrato de Variables y Parámetros Compartidos:**
   - Objeto de contexto global transmitido desde el orquestador del módulo a cada proceso ejecutor:
     ```json
     {
       "moduleName": "Modulo_Finanzas",
       "moduleStage": 1,
       "moduleExecutionId": "a3f89e21-4d10-4b8c-9e12-881fa2c4e510",
       "n8nModuleExecutionId": "129845",
       "operationDate": "2026-07-27T00:00:00.000Z",
       "triggeredBy": "system_trigger",
       "customParameters": {}
     }
     ```

7. **Ejecución Standalone (Proceso Individual):**
   - Si se activa directamente `dataFAST` sin un módulo contenedor, se inyectan valores por defecto:
     - `moduleName`: `"STANDALONE"` (o el registrado en `Datafastprocess`).
     - `moduleStage`: `1`.
     - `moduleExecutionId`: `"STANDALONE"`.
     - `n8nModuleExecutionId`: `null`.

---

## 2. Diagrama de Flujo del Orquestador de Módulo

```mermaid
graph TD
    Trigger[Entrada HTTP / Webhook: Sidis_ModuleOrchestrator] -->|moduleName, operationDate, mode, params| InitMod[Nodo Code: Genera moduleExecutionId UUID v4 y captura n8nModuleExecutionId $execution.id]
    InitMod --> FetchProcs[(Consulta MongoDB Datafastprocess por moduleName)]
    FetchProcs --> GroupStages[Agrupa Procesos por moduleStage ASC]
    
    subgraph Iteración por Etapas de Módulo (moduleStage N)
        GroupStages -->|Etapa N| DispatchParallel[Despacho Simultáneo HTTP de Procesos con moduleExecutionId y n8nModuleExecutionId]
        DispatchParallel -->|Llama en Paralelo| ExecP1[dataFAST: Proceso A]
        DispatchParallel -->|Llama en Paralelo| ExecP2[dataFAST: Proceso B]
        
        ExecP1 --> WaitStage[Nodo Wait / Polling de Finalización de Etapa]
        ExecP2 --> WaitStage
        
        WaitStage --> EvalStage{¿Todos los Procesos de la Etapa terminaron OK?}
        EvalStage -->|Sí: Etapa Completa| CheckNext{¿Existen más etapas?}
        EvalStage -->|No: Algún Proceso FAILED| FailMod[Finaliza Módulo con Estado FAILED]
    end

    CheckNext -->|Sí| GroupStages
    CheckNext -->|No| SuccessMod[Finaliza Módulo con Estado SUCCESS]
```

---

## 3. Modificaciones en Esquemas y Colecciones MongoDB

### A. `Datafastprocessmetrics.schema.json`
Se inyectan las propiedades del módulo en la raíz del documento:
```json
"moduleName": {
  "bsonType": "string"
},
"moduleStage": {
  "bsonType": "int"
},
"moduleExecutionId": {
  "bsonType": "string"
},
"n8nModuleExecutionId": {
  "bsonType": [
    "string",
    "null"
  ]
}
```

### B. `Datafastoperationlogs.schema.json`
Se inyectan las propiedades del módulo en la raíz del documento de log y en el sub-objeto `operationConfig`:
```json
"moduleName": {
  "bsonType": "string"
},
"moduleStage": {
  "bsonType": "int"
},
"moduleExecutionId": {
  "bsonType": "string"
},
"n8nModuleExecutionId": {
  "bsonType": [
    "string",
    "null"
  ]
}
```

---

## 4. Plan de Implementación Detallado

### [Fase 1: Colecciones y Esquemas MongoDB]
- [x] **Modificar [Datafastprocessmetrics.schema.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/schemas/Datafastprocessmetrics.schema.json):** Añadir `moduleName`, `moduleStage`, `moduleExecutionId` y `n8nModuleExecutionId`.
- [x] **Modificar [Datafastoperationlogs.schema.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/schemas/Datafastoperationlogs.schema.json):** Añadir `moduleName`, `moduleStage`, `moduleExecutionId` y `n8nModuleExecutionId`.
- [x] **Actualizar Muestras (`collections/samples`):** Incluir ejemplos de registros con campos de módulo e ID de ejecución de n8n.

### [Fase 2: Motor Orquestador de Módulo (Workflow n8n)]
- [x] **Crear Workflow [Sidis_ModuleOrchestrator.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/workflows/Sidis_ModuleOrchestrator.json):**
  - Webhook de entrada (`POST /webhook/module-orchestrator`).
  - Generador UUID v4 para `moduleExecutionId` y captura de `$execution.id` para `n8nModuleExecutionId`.
  - Consulta a MongoDB `Datafastprocess` filtrando por `moduleName`.
  - Agrupación por `moduleStage` y despacho paralelo de peticiones HTTP a `dataFAST`.
  - Mecanismo de reintento/reejecución a nivel módulo (`RETRY_FAILED` vs `RETRY_ALL`).

### [Fase 3: Actualización del Ejecutor de Proceso]
- [x] **Modificar [dataFAST.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/workflows/dataFAST.json):**
  - Capturar `moduleName`, `moduleStage`, `moduleExecutionId` y `n8nModuleExecutionId` desde el payload de entrada.
  - Aplicar fallback a `"STANDALONE"` / `null` en caso de ejecuciones directas.
  - Inyectar los campos del módulo en las escrituras de `Datafastoperationlogs` y `Datafastprocessmetrics`.

---

## 5. Verificación y Pruebas

### Pruebas Automatizadas y Manuales:
1. **Ejecución Módulo Secuencial:** Probar un módulo con 3 procesos en etapas distintas (1, 2, 3) y verificar orden cronológico y consistencia del `n8nModuleExecutionId`.
2. **Ejecución Módulo Paralelo:** Probar un módulo con 2 procesos compartiendo `moduleStage: 1` y verificar ejecuciones simultáneas.
3. **Ejecución Standalone:** Disparar un proceso individual mediante `dataFAST` y confirmar que `moduleExecutionId` registre `"STANDALONE"` y `n8nModuleExecutionId` sea `null`.
4. **Reejecución en Caso de Error (`RETRY_FAILED`):** Simular fallo en proceso de etapa 2, resolver error y relanzar el módulo confirmando que solo ejecute la etapa 2.

---

## 6. Control de Revisiones

| Fecha | Autor | Cambios |
| :--- | :--- | :--- |
| 2026-07-27 | Google Antigravity & Usuario | Definición técnica completa de Fase 3: Orquestación por Módulos con paralelismo, trazabilidad de `n8nModuleExecutionId` y reejecución sin colecciones adicionales. |
