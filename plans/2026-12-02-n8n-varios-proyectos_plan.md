# Estudio: un n8n para varios proyectos (`N8N-MULTIPROYECTO`, A20 de la plantilla)

`ID: N8N-MULTIPROYECTO` | `Estado: En Progreso (estudio; espera la decisión del usuario, no se implementa nada)` | `Creado: 2026-12-02`

## 1. La pregunta

A20 de `template-data-flow-automation` (y la nota del usuario en `backlog.md`): una misma instancia de n8n puede tener proyectos que apuntan a bases distintas, y en la interfaz de n8n tiene que verse a qué base apunta cada uno. Con T51 (7a8b066) los ejecutores de cada proyecto ya no chocan de nombre, pero los workflows generales son uno por instancia y leen `Datafastprocess` con una sola credencial: hoy solo atienden a una base.

## 2. Lo que hay hoy

| Hecho | Evidencia |
| :--- | :--- |
| Seis workflows generales, uno por instancia: `dataFAST_ErrorHandler`, `dataFAST`, `dataFAST_ModuleOrchestrator`, `dataFAST_splitter`, `dataFAST_sequential_dates_controller`, `dataFAST_collection_management` (la petición dice siete; el séptimo sería el panel de control, que ya es por proyecto: `dataFAST/control.json`) | `deploy/deploy.py` (`GENERALS`) |
| Los seis tienen 37 nodos MongoDB, todos con **una** credencial, la que resuelve el despliegue por rama (`N8N_MONGO_CRED_NAME` / `_ID`) | `workflows/core/*.json`; `deploy/patch.py` |
| Rutas de webhook fijas: `datafast-entry`, `module-orchestrator`, `webhook-splitter`, `sequential-dates-controller`, `datafast-collection-management` (+ `-worker`). El ejecutor escucha en `/webhook/<processName>` y el splitter lo llama ahí | `workflows/core/*.json`; `build_executor.js`; `LAUNCHER_PATHS` |
| Un solo `ErrorHandler`: el `settings.errorWorkflow` de cada workflow apunta a él | `patch.patch_error_workflow` |
| `Datafastprocess` y `Datafastprocessmetrics` son únicos por `processName`; los logs, por `processCustomId + operationName + parallelizationValue` | `collections/indexes.manifest.json` |
| Cada proyecto fija su propia versión de dataFAST (el submódulo) | `.modules/dataFAST` del proyecto |

Comprobado el 2026-12-02 en un n8n 1.89.0 de comunidad desechable (la versión del local y de development de SUICHE7B):

| En n8n 1.89 | Resultado |
| :--- | :--- |
| ¿El nodo MongoDB puede elegir la base? | No. La base sale solo de la credencial (`database` o la URI). El nodo tiene `collection`, `fields`, `operation`, `options`, `query`, `updateKey` y `upsert`, sin base, y la credencial de un nodo es fija: no admite expresión |
| Carpetas | No (`folders.enabled: false`) |
| Proyectos de equipo | No (`projects.team.limit: 0`, licencia Community) |
| Variables de instancia | No (`enterprise.variables: false`) |
| Etiquetas por la API pública | Sí: `POST /api/v1/tags`, `PUT /api/v1/workflows/{id}/tags` y `GET /api/v1/workflows?tags=SB7` funcionan |
| Webhook con prefijo en la ruta | Sí: un webhook en `sb7/datafast-entry` se activa y responde en `/webhook/sb7/datafast-entry` |

**Consecuencia:** un juego de generales habla con una sola base, salvo que cada uno lleve un nodo MongoDB por base. No hay forma de pasarle la base por parámetro.

## 3. Opciones

| | A. Generales por proyecto | B. Generales compartidos con enrutado | C. Base de control central | D. Un n8n por proyecto (hoy, T16) |
| :--- | :--- | :--- | :--- | :--- |
| **Qué es** | Cada proyecto despliega su juego de generales en la instancia, con su código delante (`SB7_dataFAST`, `SB7_dataFAST_splitter`…) y su credencial | Un juego de generales; cada nodo MongoDB se repite una vez por proyecto detrás de un `Switch` por `projectCode` | Los generales usan una base de control con los `Datafast*` de todos los proyectos; los ejecutores escriben los datos de negocio en la base de su proyecto | Cada proyecto tiene su n8n, también en los ambientes del cliente |
| **Workflows (JSON versionados)** | Sin cambios: el despliegue pone el nombre, la ruta y la credencial en la copia, como ya hace con la URL interna (R-URL1) | Los generales dejan de desplegarse tal cual: se generan por instancia, con 37 nodos × N proyectos | Los 37 nodos filtran o escriben `projectCode`; el ErrorHandler busca en la base de control | Sin cambios |
| **Rutas de webhook** | Con prefijo: `/webhook/<código>/datafast-entry`, `<código>/webhook-splitter`…, y el ejecutor en `<código>/<processName>`. Dos proyectos pueden repetir `processName` | Una ruta por general; el ejecutor necesita igual el prefijo (o `processName` único en la instancia) | Igual que B | Sin cambios |
| **Despliegue** | `deploy.py`: nombre y ruta con prefijo para los generales, `errorWorkflow` al ErrorHandler del proyecto, `webhookUrl` del blueprint con prefijo. Guarda contra los generales sin prefijo que queden en la instancia (aborta salvo `--allow-legacy`, como T51) | Necesita un registro de qué proyectos comparten la instancia, y redesplegar los generales de todos cada vez que entra uno. ¿Quién es el dueño de ese despliegue? | Un despliegue de instancia (los generales y la base de control) aparte del de cada proyecto | Sin cambios |
| **Colecciones `Datafast*`** | Sin cambios: cada proyecto tiene las suyas en su base, como hoy | Sin cambios de esquema, si `processName` lleva prefijo | Cambian: `projectCode` en `Datafastprocess`, logs y métricas; índices únicos por `(projectCode, processName)`; migrar lo que hay en cada base de proyecto | Sin cambios |
| **Versión de dataFAST** | Cada proyecto, la suya: cada juego de generales es de su submódulo | Una para toda la instancia: todos los proyectos tienen que ir a la misma | Una para toda la instancia, o compatibilidad hacia atrás | Cada proyecto, la suya |
| **`collection_management`** | Por proyecto, con su credencial: borra datos de la base del proyecto | Una rama por base | Tiene que seguir por proyecto (toca datos de negocio) | Sin cambios |
| **Aislamiento** | Un fallo o una carga de un proyecto no toca los generales de otro | Un error en un general afecta a todos | Igual que B, y la base de control es un punto único | Total |
| **Costo** | Medio: `deploy.py`, `patch.py`, `build_executor.js` (ruta), `LAUNCHER_PATHS`, pruebas (`test_dfa_deploy.py`), docs; del lado de la plantilla, las URL de `dfa` y de la guía. Una migración por instancia | Alto, y rompe "los generales se despliegan tal cual" | Alto: esquema, índices, migración de datos, 37 nodos y el ErrorHandler. Va contra la decisión del 2026-11-26 (los `Datafast*` viven en la base del proyecto) | Cero en dataFAST; una instancia más por proyecto en el cliente |
| **Lo que pesa en contra** | N copias de los generales en la lista de la instancia (las etiquetas lo ordenan) y un reconciliador por proyecto (desactivado por defecto) | Acoplamiento de versiones y de despliegues entre proyectos | Lo mismo que B, más la migración | No responde a la premisa de A20 |

**Recomendación: A.** Es la única que no cambia ni los JSON ni los `Datafast*`, deja a cada proyecto con su versión de dataFAST y su ErrorHandler, y su costo está casi todo en el despliegue, que ya parchea nombres, credenciales y URL por ambiente.

## 4. Que se vea a qué base apunta cada proyecto

Común a las cuatro opciones. Lo que n8n 1.89 de comunidad permite (comprobado arriba):

| Mecanismo | Qué se ve | Qué hace falta |
| :--- | :--- | :--- |
| 1. Código del proyecto en el nombre de los workflows | En la lista y en el editor | Ya está en los ejecutores (T51); con A, también en los generales |
| 2. Nombre de la credencial con la base: `<CÓDIGO> · MongoDB · <base>`, p. ej. `SB7 · MongoDB · piloto_suiche7b_dummy` | En cada nodo MongoDB y en la lista de credenciales | Una convención en `deploy/local/README.md` y en la guía de la plantilla. El despliegue ya busca la credencial por nombre y conoce `MONGODB_DATABASE` (no es secreto): puede avisar si el nombre no contiene la base. Nunca lee la URI |
| 3. Etiquetas `<CÓDIGO>` y `base:<base>` en cada workflow desplegado | En la lista, junto al nombre; se filtra por etiqueta | `deploy.py` crea las etiquetas que falten y las asigna tras cada `POST`/`PUT` |
| 4. Nota adhesiva en cada general y ejecutor: proyecto, base y commit de dataFAST | Dentro del lienzo | El despliegue la añade a la copia; el JSON versionado no cambia (opcional) |

No hay en 1.89 de comunidad carpetas, proyectos de equipo ni variables de instancia. **Recomendación: 1, 2 y 3**; la 4 si se quiere verlo también dentro del lienzo.

## 5. Qué se queda igual en local

- Cada proyecto sigue con su n8n local (T16, `deploy/local/docker-compose.yml`): ninguna opción lo cambia.
- Con A, el prefijo se aplica igual en local, para que local y los ambientes del cliente se prueben con las mismas rutas. Cambian las URL de entrada de local (`/webhook/<código>/datafast-entry` en vez de `/webhook/datafast-entry`). La alternativa es poner el prefijo solo cuando la instancia es compartida, a costa de dos comportamientos.
- Las etiquetas y el nombre de la credencial sirven igual en local.
- La base dummy de cada proyecto y sus `Datafast*` no cambian.

## 6. Lo que decide el usuario

1. La opción: A (recomendada), B, C o D.
2. Los mecanismos de visibilidad: 1, 2 y 3 (recomendado), con o sin la 4.
3. Con A: prefijo siempre (recomendado) o solo en instancias compartidas.
4. Con A: la migración de las instancias que ya tienen generales sin prefijo (el n8n local del piloto, development de SUICHE7B). Propuesta: el despliegue aborta mientras queden activos y dice cuáles desactivar, como T51.

Con la decisión, este estudio se convierte en el plan de implementación (pasos, pruebas y lo que tiene que cambiar la plantilla: las URL de `dfa` y de su guía).
