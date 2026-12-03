# Arquitectura de la Solución: dataFAST

El ecosistema **dataFAST** es un motor de orquestación y procesamiento masivo de datos desacoplado y distribuido. El diseño técnico adhiere a un modelo **Config-Driven (Hub-and-Spoke)**, donde toda la lógica de control, topología de dependencias y estado de ejecución reside en una base de datos centralizada (**MongoDB Atlas**), mientras que los flujos de automatización (**n8n**) actúan como workers especializados y sin estado (stateless).

---

## 1. Patrón Arquitectónico Hub-and-Spoke

En la arquitectura tradicional de n8n, los flujos son monolíticos y mantienen conexiones abiertas durante largos periodos de computación pesada, lo que causa fallas por timeout de red y degradación de memoria. 

**dataFAST** resuelve esto dividiendo el ciclo en tres roles desacoplados e independientes que convergen en la base de datos como el "Hub" (origen único de la verdad):

```mermaid
graph LR
    subgraph n8n_Workers
        Orch[Orquestador: dataFAST]
        Split[Distribuidor: splitter]
        Exec[Ejecutor: operations]
        Err[Sanador: ErrorHandler]
    end
    
    subgraph MongoDB_Atlas
        DB_Process[(Datafastprocess)]
        DB_Logs[(Datafastoperationlogs)]
        DB_Metrics[(Datafastprocessmetrics)]
    end
    
    Orch -->|Lee Blueprint| DB_Process
    Orch -->|Inserta Logs y Polling| DB_Logs
    Orch -->|Despacha Lote| Split
    Split -->|Actualiza a QUEUED| DB_Logs
    Split -->|Despacha Unitario| Exec
    Exec -->|Actualiza a RUNNING / COMPLETED| DB_Logs
    Err -->|Detecta Caídas y Corrige| DB_Logs
    Orch -->|Registra e Inicializa| DB_Metrics
    Err -->|Registra Fallos| DB_Metrics
```

### Un proyecto, un n8n, una base de control (plan `N8N-MULTIPROYECTO`)

El "Hub" es de un solo proyecto. Cada proyecto tiene su n8n por ambiente y, en el clúster de ese ambiente, dos tipos de base:

| Base | Qué guarda | Nombre | Quién la usa |
| :--- | :--- | :--- | :--- |
| **De control** | `Datafastprocess`, `Datafastoperationlogs` y `Datafastprocessmetrics` del proyecto; cada documento con su `projectCode` | `dataFAST` (en `local`, `<LOCAL__DATABASE_PREFIX>dataFAST`) | Los generales, y los nodos de log de ejecutores y `collection_management` |
| **Operativas** | Los datos que transforman las operaciones y su catálogo `Databasecollection` | La `database` del `module.yaml` de cada módulo, o del `process.yaml` de un proceso; con el mismo prefijo en `local` | Los nodos de operación de cada ejecutor y su `collection_management` |

- **La credencial de un nodo MongoDB la decide su colección:** `Datafast*` van con la de control; las demás, con la de la base operativa de su workflow. Un nodo trabaja en una sola base. En n8n hay una credencial por base, `<PROJECT_CODE> · MongoDB · <base real>`, y el despliegue pone la que toca en cada nodo. Los JSON versionados llevan la de ejemplo y son iguales en todas las ramas.
- **`projectCode`:** lo pone `build_project.js` en cada blueprint, y los generales lo copian del blueprint o del log que acaban de leer a los logs y métricas que crean. No va fijo en ningún workflow. El despliegue se detiene si la base de control tiene documentos de otro proyecto, o sin `projectCode` (datos de antes, que se migran: `docs/guides/migracion-base-de-control.md`).
- **El índice no cambia:** sigue siendo único por `processName`, porque la base de control es de un solo proyecto.
- **Dos despliegues:** el general (generales, un `collection_management` por base operativa, panel, colecciones de control) y el de procesos (ejecutores y sus blueprints). Ver `deploy/README.md`.

---

## 2. Máquina de Estados Lógica (`Datafastoperationlogs`)

El ciclo de vida transaccional de cada hilo de ejecución o sub-operación en la colección `Datafastoperationlogs` se rige por la siguiente máquina de estados unidireccional:

```mermaid
stateDiagram-v2
    [*] --> PENDING : Orquestador inserta registros
    [*] --> SKIPPED : Si isActive es false
    PENDING --> QUEUED : Splitter se apropia del lote
    QUEUED --> RUNNING : Ejecutor inicia el cómputo
    RUNNING --> COMPLETED : Ejecutor finaliza con éxito
    RUNNING --> FAILED : El Sanador detecta un crash
    QUEUED --> FAILED : El Sanador detecta caída del Splitter
    PENDING --> FAILED : El Sanador detecta caída del Orquestador
    COMPLETED --> [*]
    SKIPPED --> [*]
    FAILED --> [*]
```

### Reglas de Transición de Estados:
*   **`PENDING`:** Operación registrada en base de datos. Se encuentra a la espera de que sus dependencias finalicen.
*   **`SKIPPED`:** Bypass dinámico. Si el blueprint marca `isActive: false`, el registro nace en este estado y es tratado lógicamente de igual forma que un `COMPLETED` por las tareas sucesoras, evitando deadlocks.
*   **`QUEUED`:** El Splitter asume el control del lote, ocultándolo del Orquestador en el siguiente ciclo de polling.
*   **`RUNNING`:** El Ejecutor asocia su `$execution.id` al registro y estampa la hora de inicio (`startTimestamp`).
*   **`COMPLETED`:** El pipeline pesado finaliza con éxito y calcula la duración neta. Libera dependencias *downstream*.
*   **`FAILED`:** Error de cómputo o infraestructura. Detiene la progresión de los hilos dependientes.

---

## 3. Secuencia de Ejecución Operativa

El flujo operativo se ejecuta de manera reactiva e iterativa mediante un bucle de consulta activa (Polling):

```mermaid
sequenceDiagram
    autonumber
    actor Trigger as Disparador
    participant Orch as Orquestador (dataFAST)
    participant DB as MongoDB Atlas
    participant Split as Distribuidor (Splitter)
    participant Exec as Ejecutor (Operations)

    Trigger->>Orch: Inicia Proceso (processName, Date)
    Orch->>DB: Consulta Blueprint (Datafastprocess)
    DB-->>Orch: Retorna Blueprint
    Orch->>DB: Inserta logs iniciales en PENDING/SKIPPED (Datafastoperationlogs)
    Orch->>DB: Inicializa analíticas de observabilidad (Datafastprocessmetrics)
    
    rect rgb(240, 248, 255)
        Note over Orch, DB: [Bucle Polling Reactivo de 15 Segundos]
        loop Polling
            Orch->>DB: Consulta logs actuales de la corrida
            DB-->>Orch: Retorna logs de la corrida
            Note over Orch: Evalúa mapa de dependencias (Anti-Deadlock)
            alt Existen tareas listas
                Orch->>Split: Envía POST asíncrono (operationsToExecute)
                Note over Split: Actualiza estado a QUEUED en BD
                Split-->>Orch: Retorna HTTP 200 OK (Libera Orquestador)
                loop Despacho Secuencial (Throttle 1x1)
                    Split->>Exec: Dispara webhook de operación atómica
                    Exec-->>Split: Retorna n8nExecutionId (Pase de Testigo)
                    Note over Exec: Transacción atómica: Setea RUNNING en BD
                    Note over Exec: Ejecuta pipeline de negocio
                    Note over Exec: Transacción atómica: Setea COMPLETED + Duration
                end
            else No hay tareas listas pero hay computación activa (QUEUED/RUNNING)
                Note over Orch: Espera (Wait 15s) y reinicia ciclo
            else Finalizado
                Note over Orch: Rompe el bucle de polling
            end
        end
    end

    Orch->>DB: Consolida métricas finales y sella SUCCESS (Datafastprocessmetrics)
```

---

## 4. Escudo de Carga (Load Shield) e Inmediación

Para maximizar la capacidad de rendimiento y evitar bloqueos por tiempo de espera de red (timeouts), el Splitter y el Ejecutor aplican dos patrones clave:

### A. Bifurcación Wait & Pass-Through (Splitter)
El Splitter recibe el lote, realiza un update masivo a `QUEUED` para bloquear las operaciones en la base de datos y divide el flujo:
1.  **Rama de Liberación:** A través de un nodo `Limit (1)` y `Respond`, envía un HTTP 200 OK de vuelta al Orquestador en milisegundos.
2.  **Rama de Bucle:** A través de un conector `Merge`, el flujo original intacto continúa su ejecución secuencial en segundo plano sin retener la conexión HTTP del Orquestador.

### B. Pase de Testigo Inmediato (Ejecutor)
El workflow `dataFAST_operations` responde con su propio `$execution.id` al Splitter inmediatamente en su nodo inicial `Respond_ReturnExecutionId`, antes de iniciar cualquier consulta o transformación pesada. Esto permite que el bucle del Splitter avance al siguiente ítem de manera ágil sin importar la duración de la operación hija.

---

## 5. Gestión de Errores Forense (Red de Seguridad)

El workflow `dataFAST_ErrorHandler` vigila todo el ecosistema y se dispara de forma nativa ante cualquier crash de ejecución de n8n. Para corregir el estado e impedir bloqueos, aplica un **Árbol de Deducción en 4 Niveles**:

```
                  [Error Detectado]
                         │
                         ▼
        [NIVEL 1: ¿Murió un Ejecutor (Hijo)?]
        Query: failedId === n8nExecutionId
         ├── (SÍ) ➔ Sella operación a FAILED. Aísla el error.
         └── (NO)
                 │
                 ▼
        [NIVEL 2: ¿Murió un Splitter (Repartidor)?]
        Query: failedId === n8nParentExecutionId + status === QUEUED
         ├── (SÍ) ➔ Sella lote QUEUED a FAILED. Evita procesos zombies.
         └── (NO)
                 │
                 ▼
        [NIVEL 3: ¿Murió el Orquestador (Cerebro)?]
        Query: failedId === n8nProcessExecutionId + status === PENDING
         ├── (SÍ) ➔ Aborta la corrida. Sella PENDING a FAILED.
         └── (NO)
                 │
                 ▼
        [NIVEL 4: ¿Muerte Prematura de Infraestructura?]
        Análisis Regex del Payload
         ├── (SÍ) ➔ Obtiene IDs del error en RAM. Sella operaciones.
         └── (Fallo Crítico) ➔ Alerta email crítica / Slack.
```

Para asegurar la robustez y evitar colisiones de concurrencia:
*   **Wait Buffer:** El Gestor de Errores se detiene 2 segundos antes de la consulta para dar tiempo a la base de datos a registrar transacciones concurrentes en el mismo milisegundo.
*   **Código DRY (Don't Repeat Yourself):** Todas las ramas del árbol de fallas parametrizan las variables y confluyen en un único nodo actualizador (`MongoDB_Unified_Update`).

---

## 6. Capa Analítica y Observabilidad

El sistema mantiene una separación estricta entre la base transaccional (`Datafastoperationlogs`) y el análisis histórico acumulado (`Datafastprocessmetrics`).

*   **Inicialización:** Al iniciar un proceso, el Orquestador crea o actualiza el registro del proceso en `Datafastprocessmetrics` con `currentStatus: "RUNNING"`, inicializando los campos de trazabilidad diaria corporativa (`createdAtDate`, `updatedAtDate`) y la firma `updatedBy`.
*   **Cierre Analítico:** Al finalizar el bucle de polling con éxito, el Orquestador realiza un aggregate final para contar operaciones completadas y fallidas, calcula la duración de la corrida en segundos y actualiza el estado analítico del proceso a `SUCCESS`.
*   **Métricas de duración:** `totalDurationSecondsSum` solo acumula corridas exitosas; `lastExecutionDurationSeconds` es la duración de la última corrida terminada (éxito o fallo) y `averageDurationSeconds` = `totalDurationSecondsSum / totalSuccessCount` (ambos `null` sin histórico). El watchdog de `sequential_dates_controller` calibra su presupuesto con `averageDurationSeconds`.
*   **Registro de Excepciones:** Si ocurre un fallo en el Gestor de Errores, además de corregir el log transaccional, inserta el detalle del nodo de error, mensaje y marcas de tiempo dentro del array `errorsHistory` de la métrica del proceso, proveyendo un log centralizado de salud para su conexión con Grafana o Metabase.

---

## 7. Gestión de Colecciones (`dataFAST_collection_management`)

Patrón aparte de la cadena `dataFAST` → splitter → ejecutor: **controller + worker en un solo workflow**, sin dependencias entre operaciones.

- **Una copia por base operativa** (`N8N-MULTIPROYECTO`): `dataFAST_collection_management_<base>`, con las rutas `datafast-collection-management-<base>` y `…-<base>-worker`. Sus nodos de `Databasecollection` y el de borrado van con la credencial de esa base; los de `Datafast*`, con la de control. Las copias salen en el despliegue general; un proceso `CollectionManagement` llama a la de su `database`.
- **Configuración:** la política de borrado vive en la colección `Databasecollection` (`retentionPolicy: { unit, value }`, `dateField`, `parallelizationField`, `parallelCount`); el payload puede traer `manualOperations[]`, que tienen precedencia.
- **Paralelización:** una operación por colección y, con `parallelCount` > 1, una sub-operación por valor del campo `parallelizationField` (`parallelizationValue` 0..N-1). Cada una es un log `delete_<colección>` en `Datafastoperationlogs`.
- **Lanzamiento escalonado:** el controller despacha los workers con un bucle (`launchBatchSize` operaciones por ciclo, `launchDelaySeconds` entre ciclos).
- **Seguimiento:** como `dataFAST`, sondea cada 15 s los logs `delete_*` y cierra `COMPLETED` o `FAILED` (sin timeout); registra el resultado en `Datafastprocessmetrics`.
- **Fallos del worker:** los sella el `dataFAST_ErrorHandler` global; si no se dispara, el controller espera indefinidamente.
- **Filtros:** el worker recibe el filtro como JSON plano (`queryFilterJson`); las fechas se comparan en el servidor con `$expr` + `$dateFromString` porque el nodo MongoDB hace `JSON.parse` del filtro.

Detalle: `docs/workflows/dataFAST_collection_management_doc.md`.
