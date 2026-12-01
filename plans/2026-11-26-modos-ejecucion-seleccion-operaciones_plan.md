# Plan: modos de ejecución y selección de operaciones

`ID: MODOS-SELECCION` | `Estado: En Progreso (pendiente de aprobación)` | `Creado: 2026-11-26` | Cubre `INTEGRACION-DFA` I7

## 1. Pedido del usuario (2026-11-26)

- Tres modos: normal, simulación y prueba, con límite variable.
- Ejecutar para un proceso una operación o una lista de operaciones, controlable también desde el módulo y desde el controlador de fechas: en la llamada se define, por proceso, la lista de operaciones.

## 2. Lo que ya existe y condiciona el diseño

- Cada log lleva `isSelected`; `Code_EvaluateDependencies` solo trabaja con los seleccionados e ignora dependencias externas al grupo (lo usa `RETRY_GROUP`).
- `RETRY_FULL` selecciona todo lo que esté `PENDING`: una operación no pedida no puede quedar `PENDING`.
- El splitter envía el documento del log como `operationConfig`: lo que se guarde en el log llega al ejecutor sin tocar el splitter.
- `Datafastprocessmetrics` tiene un documento por proceso; el módulo y el controlador de fechas esperan leyéndolo.
- **(Actualizado el 2026-12-01: `OPERACIONES-N8N` adelantó la inyección; el ejecutor lleva el nodo de cada operación que se adapta sola, y la plantilla JSON del ejecutor y el envoltorio de modo siguen en F3.)** **El ejecutor generado trae un nodo vacío por operación.** `operations/mongo/` todavía no llega a n8n (I6 pendiente) y un despliegue reemplaza lo añadido a mano. Sin I6, simulación y prueba no tienen dónde aplicarse en `DailyExecution`.

## 3. Contrato de la llamada

El mismo en `datafast-entry`, `module-orchestrator`, `sequential-dates-controller` y el panel de control:

```json
{
  "executionMode": "test",
  "testLimit": 100,
  "selectionMode": "ONLY",
  "processOperations": {
    "01_base_demo": ["01_normaliza"],
    "02_resumen_demo": "*"
  }
}
```

| Campo | Regla |
| :--- | :--- |
| `executionMode` | `normal` (por defecto), `simulation` o `test` |
| `testLimit` | Entero ≥ 1; obligatorio en `test`, rechazado en los otros modos |
| `selectionMode` | `ALL` (por defecto): todo, como hoy. `ONLY`: solo los procesos y operaciones indicados |
| `processOperations` | Obligatorio con `ONLY`. Por `processName`: lista de operaciones o `"*"` (todas) |

Reglas:

- Con `ONLY`, los procesos no nombrados se omiten. En un proceso directo debe nombrar ese proceso. Con `ALL`, enviar `processOperations` da 400: así una lista nunca se ignora en silencio.
- Modo `test`: escribe en las colecciones reales, en cualquier ambiente, bajo responsabilidad de quien lo lanza (decisión del usuario, 2026-11-26). La respuesta a la llamada y los logs llevan una advertencia.
- Con `parallelBatchCount > 1`, `testLimit` se aplica por partición.
- Proceso u operación inexistente, operación inactiva o lista vacía: respuesta 400 antes de escribir nada. El módulo y el controlador de fechas validan todo el conjunto antes de lanzar la primera etapa o fecha.
- Dependencias: se respetan entre las seleccionadas; las externas se ignoran (como `RETRY_GROUP`).
- No seleccionadas: log `SKIPPED` con `isSelected: false`. `RETRY_GROUP` puede ejecutarlas después.
- Un reintento hereda el modo y el límite de la corrida.
- **Fallo cerrado:** un modo distinto de `normal` solo se acepta si el blueprint declara que lo soporta (`executionModes`, lo escribe el generador). Si una operación no sabe cumplirlo, termina `FAILED`; nunca corre en normal.
- Una simulación o prueba se rechaza si el proceso tiene una corrida en curso (comparten el documento de métricas).
- Métricas: las corridas parciales, de simulación y de prueba registran su estado, pero no cambian `lastSuccessfulExecution`, los contadores ni el promedio de duración.
- Logs: campos nuevos `executionMode`, `testLimit`, `simulatedCount`.

## 4. Qué hace cada modo en una operación de agregación

| Modo | Pipeline | Salida |
| :--- | :--- | :--- |
| `normal` | Igual que hoy | — |
| `simulation` | Sin la etapa final `$merge`/`$out`, con `$count` al final | `simulatedCount` en el log |
| `test` | `$limit: testLimit` justo antes del `$merge` | Escribe como máximo N documentos |

- El límite va antes de la escritura para que cada documento escrito sea correcto: limitar la entrada antes de un `$group` sobrescribiría datos reales con totales parciales. Contrapartida: el cálculo cuesta lo mismo.
- `test` rechaza operaciones con `$out`: reemplazaría la colección entera por N documentos.
- En `simulation` las operaciones dependientes leen los datos ya existentes, porque las anteriores no escribieron: sus conteos no reflejan la corrida simulada.
- Operaciones que no son agregación: fallo cerrado.

## 5. Por tipo de proceso

| Tipo | Selección | Simulación | Prueba |
| :--- | :--- | :--- | :--- |
| `DailyExecution` | Sí | Tabla anterior | Tabla anterior |
| `Batch` | No (una sola lógica) | Cuenta pendientes y lotes, sin marcar ni lanzar workers | Marca y procesa como máximo N documentos, que quedan procesados |
| `Little` | No | Igual que una operación | Igual que una operación |
| `CollectionManagement` | Sí: elige colecciones | Cuenta lo que se borraría | Se rechaza mientras el borrado esté deshabilitado (D23) |

## 6. Fases

| Fase | Qué | Cambia | Depende de |
| :--- | :--- | :--- | :--- |
| F1 | Selección de operaciones | `dataFAST`, `ModuleOrchestrator`, `sequential_dates_controller`, `collection_management`, `template_datafast_control`, docs, pruebas | — |
| F2 | Contrato de modo: propagación, logs, métricas (`dataFAST`, `ErrorHandler`), esquemas, y rechazo mientras ningún blueprint declare soporte | Los de F1 más esquemas y diccionario | F1 |
| F3 | Plantilla JSON del ejecutor como única fuente (I3, ver `reports/2026-11-26-plantilla-ejecutor_report.md`) e inyección de `operations/mongo/` con el envoltorio de modo (I6) | Generador, plantilla, `build_project.js` | F2, pregunta 1 |
| F4 | Modos en `batch`, `little` y `collection_management` | Plantillas | F3 |

Cada fase lleva pruebas sin conexión; la prueba real se hace en el n8n local (plan `ENTORNOS-PRUEBAS`, E7).

## 7. Verificación

- Llamada sin los campos nuevos: mismo comportamiento que hoy (batería actual en verde).
- Módulo con `selectionMode: ONLY`: solo corren las operaciones pedidas; el resto queda `SKIPPED`; `RETRY_FULL` no las ejecuta.
- `simulation`: ninguna colección de negocio cambia y cada log trae su conteo.
- `test` con límite N: cada operación escribe como máximo N documentos.
- Modo no soportado: 400 y cero escrituras.

## 8. Preguntas

1. ~~Plantilla del ejecutor.~~ Pasa al backlog (2026-11-26). Consecuencia: F1 y F2 siguen; F3 y por tanto `simulation`/`test` en `DailyExecution` esperan a que se retome.

## 9. Decisiones del usuario (2026-11-26)

- Selección con al menos dos modos: por defecto todo, o solo los procesos y operaciones indicados.
- `test` escribe; es responsabilidad del usuario y lleva advertencia.
- Se mantiene, como propuesta de seguridad revisable, el rechazo de operaciones con `$out` en `test`.
