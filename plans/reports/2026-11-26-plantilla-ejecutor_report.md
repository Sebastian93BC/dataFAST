# Análisis: ¿plantilla JSON o generador como fuente del ejecutor? (`INTEGRACION-DFA` I3)

Fecha: 2026-11-26. Método: se generó un ejecutor de dos operaciones con `build_executor.js` y se comparó nodo a nodo con `workflows/templates/template_datafast_operations.json`.

## Hallazgo: hay dos fuentes y ya divergieron

`build_executor.js` no lee la plantilla: tiene los nodos escritos dentro.

| Diferencia | Plantilla | Generador | Clase |
| :--- | :--- | :--- | :--- |
| Trazabilidad (`updatedAtDate`, `updatedBy`) al pasar a `RUNNING`, `COMPLETED` y `FAILED` | La escribe (más `lastUserId`/`lastUserName` al completar) | **No la escribe** (`build_executor.js:79`, `:90`, `:94`, `:104`, `:108`) | DEFECTO: todo proceso generado queda fuera del estándar |
| `n8nExecutionId` al pasar a `RUNNING` | Lo deja al splitter | Lo escribe también el ejecutor (`:79`, FIX 12) | ENDURECIMIENTO que falta en la plantilla |
| `executionTimeout: -1` | No | Sí | Menor |
| Ramas | 4 operaciones de ejemplo y 3 `Wait` | Un `NoOp` por operación | Esperado |
| Ruta del webhook y nombre | `webhook-process` | `processName`; nombre `<módulo>_<proceso>` (el comentario `:3` dice otro) | Esperado; comentario desactualizado |

El validador estático (`check_workflows_static.js`) revisa `workflows/`, no los ejecutores generados: por eso la divergencia no se vio.

Menor: ambos llevan escrito el ID de `errorWorkflow` de una instancia antigua (como los demás JSON versionados). El despliegue lo reemplaza por nombre (`patch.py:91`).

## Opciones

| | A. Plantilla JSON como fuente | B. Generador como fuente (la plantilla se regenera) | C. Como hoy |
| :--- | :--- | :--- | :--- |
| Editar y probar en n8n | Sí: se edita, exporta y versiona | No: hay que pasar el cambio a código | Se edita, pero no llega a los proyectos |
| Una sola fuente | Sí | Sí | No |
| Riesgo | Romper el contrato de nombres de nodo al editar en n8n (se cubre con una prueba) | Cambios de n8n que no se trasladan | Divergencia (ya ocurre) |
| Esfuerzo | Medio: reescribir el generador como instanciador | Bajo | Nulo |

## En los proyectos

Con A, la plantilla viaja en el submódulo y su versión es el commit fijado. El proyecto no la edita: define `blueprint.csv` y `operations/mongo/`, genera con `build_project.js`, revisa el diff y despliega. Al actualizar el submódulo, `--check` señala los ejecutores desactualizados. `build_marketing_templates.js` usa el generador como padre, así que hereda el cambio sin tocarse.

## Recomendación: A

1. Unificar en la plantilla lo mejor de las dos (trazabilidad y FIX 12).
2. El generador carga la plantilla y solo cambia: nombre, ruta del webhook, reglas del `Switch` y una rama por operación (sustituyen las de ejemplo). Los ids salen del hash, como hoy.
3. Contrato: los nodos fijos conservan su nombre (el ErrorHandler clasifica por el de entrada). Una prueba falla si falta alguno.
4. Las ramas por operación son el punto donde I6 inyecta el pipeline, y con él los modos y las particiones.

Como el generador ya se usa, la corrección de trazabilidad (paso 1) conviene aunque la decisión sobre A se demore.
