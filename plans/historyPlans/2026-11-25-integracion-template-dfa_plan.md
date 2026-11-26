# Plan: `dataFAST` como herramienta de ETL de `template-data-flow-automation`

`ID: INTEGRACION-DFA` | `Estado: En Progreso (fase 1 aprobada el 2026-11-25; fase 2 pendiente)` | `Creado: 2026-11-25` | `Modificado: 2026-11-26 (configuración del entorno normalizada)`

## 1. Objetivo

Preparar `dataFAST` para ser la primera herramienta de ETL de la plantilla nueva, `template-data-flow-automation` (`/Users/sebastian93/Desktop/Proyectos/template-data-flow-automation`), que sustituye a `0_plantilla_sidis_cookiecutter`, deprecada el 2026-11-24. La plantilla se comanda desde su propio repositorio, pero todo lo que hay que cambiar en `dataFAST` se hace aquí, con sus commits.

Este plan **sustituye a `INTEGRACION-SIDIS`** (2026-11-23, archivado sin ejecutar en [`historyPlans/`](historyPlans/2026-11-23-integracion-plantilla-sidis_plan.md)). Lo que seguía valiendo de aquel plan está copiado aquí (secciones 3 y 4, pasos `I*`), para que este se lea solo. Los pasos `D*` son nuevos o sustituyen a los de aquel. Los puntos de `notas.txt` del 2026-11-23 que recoge la §7 de [`backlog.md`](backlog.md) quedan cubiertos por este plan.

## 2. Qué espera la plantilla nueva de una herramienta de ETL

La plantilla es agnóstica de la herramienta: cada módulo o proceso declara la suya en `modulo.yaml` o `proceso.yaml` y se despliega en una sola a la vez (T6). A cualquier herramienta le pide cuatro cosas y nada más:

1. **Declararse** en el módulo o proceso que la usa.
2. **Dejar sus artefactos en su propia carpeta**, donde la plantilla no mira: para `dataFAST`, una carpeta `dataFAST/` en cada proceso y otra en la raíz del proyecto para lo que es del proyecto entero (sección 4.1).
3. **Recibir las credenciales del ambiente como variables de entorno al ejecutarse**, que le pasa el CLI de la plantilla (`dfa`). Nunca leerlas de un archivo del proyecto ni imprimirlas (T30).
4. **Registrar qué desplegó** en `plans/` del proyecto a través de `dfa deploy`: qué workflow, con qué versión de `dataFAST`, en qué ambiente.

Y la plantilla le da: las operaciones en su forma de desarrollo en `src/<módulo>/<proceso>/operations/mongo/` (la que corre tal cual en Compass, T21), la ficha de cada operación en `docs/`, las muestras en `data/`, y cuatro ambientes con rama propia: `local` (base dummy y n8n en Docker), `development`, `quality` y `production`, con un solo `.env` de valores **no secretos** prefijados por rama (T25, T26). `dataFAST` llega al proyecto como submódulo en `.modules/dataFAST`, por HTTPS.

Fuente: `template-data-flow-automation/plans/arquitectura.md` ("Las operaciones y la herramienta de ETL" y "Dos herramientas en el mismo proyecto"), `plans/decisiones.md` (T6, T21, T25, T26, T29, T30, A7) y `plans/plan.md` (orden de trabajo).

## 3. Punto de partida

Verificado en el repo el 2026-11-25.

- **Invariante del ErrorHandler:** clasifica cada fallo por el nombre exacto del nodo de entrada (`Webhook_ReceiveSingleOp`, `Webhook_BatchController`, `Webhook_BatchWorker`, `Webhook_CollectionMgmtController`, `Webhook_CollectionMgmtWorker`…). Al instanciar por proceso se cambia la ruta del webhook, nunca el nombre del nodo. `little` (`Webhook_LittleTrigger`) no está en esa lista a propósito: captura sus propios errores (D21 en `design-decisions.md`).
- **Rutas fijas:** `template_sidis_batch` (`batch-controller`, `batch-worker`) y `template_sidis_little` (`sidis-little`) chocan si un proyecto tiene dos procesos del mismo tipo. `template_sidis_collection_management` es un workflow compartido por instancia (lección de marketing): sus rutas fijas son correctas.
- **Constantes fijas en los JSON:** `errorWorkflow` (`AbgAI4dfkto9XyCU`) y las credenciales `mongoDb`, `n8nApi` y `gmailOAuth2`. `templates_marketing` usa marcadores propios (`CONFIGURAR_*`). La URL base se deriva de `$execution.resumeUrl` (G5) en 5 workflows generales y en las plantillas `batch` y `collection_management`.
- **R-URL1 abierto aquí** (`design-decisions.md`): `resumeUrl` no sirve si la URL pública no es alcanzable desde el pod. La copia de SUICHE7B (`SUICHE7B/sidis_dataFAST/`) ya lo resolvió y **diverge de este repo**: sus 6 workflows generales difieren en 10 a 44 líneas cada uno (credenciales parcheadas y URL interna escrita literal en lugar de `resumeUrl`, p. ej. `HTTP_SendToSplitter` en `Sidis_dataFAST.json`).
- **Despliegue en SUICHE7B:** `deploy/deploy_n8n.sh` (upsert por nombre exacto: `PUT` si existe, `POST` si no; nunca borra) y `deploy/patch_credentials.py` (credenciales, `errorWorkflow` y URL interna). Por defecto `patch_credentials.py` **modifica los JSON en su lugar**; solo con `--env-file` escribe copias aparte (modo local: sin cron ni correo, `respondToWebhook` bajado de versión para el n8n 1.89 local, host de la `webhookUrl` del blueprint reemplazado). `deploy_n8n.sh` lee `N8N_API_KEY` del `.env`. Aprendizajes de la API v1 en `backlog.md` §7 y en `SUICHE7B/sidis_dataFAST/docs/deploy_n8n.md`.
- **Generadores:** `build_executor.js` solo genera ejecutores DailyExecution; `build_marketing_templates.js` ya rehace una plantilla padre con las piezas propias de un proceso (spec declarativo `marketing.spec.json`).
- **`workflows/Sidis_dataFAS_operations.json`** es un ejecutor de demostración, no una plantilla.
- **Validador estático:** `pruebas/validacion_repo/check_workflows_static.js`, hoy solo invocable dentro de este repo.
- **Catálogo de colecciones:** `Sidiscollection` lo lee un solo workflow versionado (`template_sidis_collection_management.json`), más su instancia generada `proyectos/seniat/workflows/MKT_03_gestion.json` y la copia de `archivos_temporales/`. Las otras 15 menciones son docs y pruebas. No tiene esquema en `collections/schemas/`.
- **Colecciones de `dataFAST` en SUICHE7B:** `mongo/setup_collections.js` hace `drop()` de las colecciones existentes antes de crearlas, y `mongo_setup.sh` lo ejecuta por defecto. Contradice la regla absoluta de la plantilla (T9): jamás borrar una colección existente.
- **IDs y URLs a mano en SUICHE7B:** el ID del `ErrorHandler` se copia al `.env` después de importarlo (`patch_credentials.py` avisa "agrega `N8N_ERROR_WORKFLOW_ID` al `.env` tras importar ErrorHandler"), y la `webhookUrl` de cada blueprint se ajusta editando la constante `WEBHOOK_BASE` de `seed_sidisprocess.js`.
- **Commits por ambiente en SUICHE7B:** como el parcheo escribe en los JSON versionados, su historial tiene commits como "config: patch quality credentials in workflow JSONs", y cada rama acaba con workflows distintos.
- **Remotos:** `origin` es GitLab y no tiene los últimos 66 commits de `Development`; la rama de producción se llama `Producction`.

## 4. Diseño: cómo se usa `dataFAST` dentro de la plantilla

Añadido el 2026-11-25 a pedido del usuario: dónde vive cada pieza, cómo se usan las plantillas y los workflows generales, cómo se construyen los blueprints desde los procesos, y cómo se versiona y se toman los parámetros de cada rama. Los pasos de la sección 5 lo ejecutan.

### 4.1 Dónde vive cada cosa

La regla que lo ordena: **lo que es igual para todos los proyectos vive en `dataFAST`; lo que es de un proyecto vive en el proyecto; lo que depende del ambiente no se versiona, se calcula al desplegar.**

```text
mi-proyecto/
├── .modules/dataFAST/          submódulo por HTTPS, fijado a un commit: el motor
│   ├── workflows/                    los generales y las plantillas: se despliegan desde aquí, no se copian al proyecto
│   ├── collections/                  esquemas, índices, generador
│   └── deploy/                       el despliegue por la API (pregunta 1, decidida: aquí y no en el proyecto)
├── .env.example                      las variables no secretas de dataFAST, con prefijo por rama (4.4)
├── dataFAST/                   lo de dataFAST que es del proyecto entero
│   ├── control.json                  el panel de control (sale de template_sidis_control; lo edita el proyecto)
│   └── .deploy/                      copias parcheadas de cada despliegue, ignoradas por git
└── src/DMS/
    ├── modulo.yaml                   herramienta: dataFAST · motor: mongo
    └── 01_base_transaccional/
        ├── operations/{docs,mongo,test,validacion}/    la forma de desarrollo: lo que escribe la persona
        └── dataFAST/
            ├── blueprint.csv         la definición del proceso, sin valores de ambiente
            ├── Sidisprocess.json     generado
            └── workflows/            generados: el ejecutor y, si es batch o little, su instancia
```

Lo que el proyecto **no** tiene, a diferencia de SUICHE7B: copias de los workflows generales ni de los scripts de despliegue (vienen del submódulo en la versión fijada, lo que cierra la divergencia que D0 tiene que reconciliar), `credentials.json` ni `settings.json`, ni ningún valor que cambie según la rama.

### 4.2 Los workflows generales y las plantillas

- **Los seis generales y `template_sidis_collection_management`** son de la instancia de n8n: uno por ambiente, compartidos por todos los módulos del proyecto. Se despliegan **desde `.modules/dataFAST/workflows/`**, con los valores del ambiente en una copia temporal. El proyecto no los versiona; su versión es el commit del submódulo, que el registro de D9 anota. Actualizar `dataFAST` en un proyecto es mover el submódulo y volver a desplegar.
- **`template_sidis_batch` y `template_sidis_little`** se instancian por proceso (I4), y la instancia va a la carpeta del proceso.
- **El ejecutor de cada proceso** (`build_executor.js`) también es del proceso.
- **`template_sidis_control`**, el panel con los cron y disparadores, es del proyecto: se copia una vez a `dataFAST/control.json` en la raíz del proyecto y el proyecto lo edita. Cuando la plantilla padre cambie, se rehace conservando lo editado, con la misma técnica de `build_marketing_templates.js` (D13).
- **`templates_marketing`** sigue como hoy, configurable por proyecto.

### 4.3 Cómo se construye el blueprint desde los procesos

Hoy el blueprint se escribe aparte, con un prompt, y repite cosas que ya están en el proceso. En la plantilla **el proceso es la fuente**:

1. De la carpeta del proceso salen `processName` (el nombre de la carpeta), `moduleName` (el módulo) y las operaciones con su orden (los archivos numerados de `operations/mongo/`). Una operación compuesta es una carpeta con piezas (`a_…`, `b_…`) y sigue siendo **una** fila (D4).
2. `blueprint.csv` guarda solo lo que la carpeta no dice: una fila por operación con su `operationName` (el nombre del archivo o carpeta en `operations/mongo/`), `operationType`, `processType`, `moduleStage`, `processStage` y `dependencies` de cada operación, `parallelBatchCount`, `retryAttempts`, `collectionName`, `batchSize`, `processDescription`, `version`, `isActive`. Son las columnas de hoy, para que la planilla y el prompt sigan sirviendo, **menos `webhookUrl`, `createAt` y `createBy`**: la primera es del ambiente y las otras dos las pone el generador.
3. El generador (I5 ampliado por D12) comprueba que cada fila tiene su operación en la carpeta y que cada operación tiene su fila, que ningún otro proceso del proyecto usa el mismo `processName` (es la clave única `ux_processName` de `Sidisprocess` y da las rutas de webhook de I4; dos módulos pueden tener un `01_…` cada uno), valida contra el esquema de `Sidisprocess`, y escribe `Sidisprocess.json` y los workflows del proceso, sin ningún valor de ambiente.
4. `--check` regenera en memoria y compara con lo versionado: falla si alguien editó un generado a mano o cambió una operación sin regenerar. Es lo que hacía `build_workflow.py --check` en SUICHE7B.

Lo generado **se versiona**, para revisar en un diff qué va a cambiar en n8n antes de desplegar, y es idéntico en las cuatro ramas.

### 4.4 Cómo se versiona y cómo se toman los parámetros de cada rama

**Lo versionado es igual en todas las ramas.** Ni blueprints, ni `Sidisprocess.json`, ni workflows generados llevan URLs, IDs de credencial ni IDs de workflow. Pasar de `local` a `development`, a `quality` y a `production` es un merge normal, sin conflictos ni commits de "patch credentials" (D2).

**Los parámetros de cada ambiente** están en el `.env` único con prefijo por rama, solo los no secretos: `N8N_API_URL` (la API pública de ese n8n, con su prefijo de ruta), `N8N_BASE_URL` (la URL interna para las llamadas entre workflows), `N8N_MONGO_CRED_NAME` y `N8N_API_CRED_NAME` (nombres de credencial en ese n8n, referencias y no secretos) y `MONGODB_DATABASE`. Los nombres finales se acuerdan con el paso 4 de la plantilla.

**Los secretos** (`N8N_API_KEY`, la cadena de conexión de MongoDB) no están en el `.env`: los toma `dfa` del llavero y los pasa como variables de entorno (D2).

**Los IDs se resuelven por nombre al desplegar** (D11): primero se despliega el `ErrorHandler`, se obtiene su ID buscando por nombre exacto en la API, y con él se completa `settings.errorWorkflow` de los demás; las referencias entre workflows igual. Nadie copia un ID a mano. Las credenciales se buscan por nombre **si la API pública del n8n de ese ambiente permite listarlas**: hay que comprobarlo en el n8n local (1.89) y en la versión de cada cliente antes de dar D11 por hecho. Si no lo permite, el ID de credencial va en el `.env` por rama, como hoy en SUICHE7B: no es secreto y sigue fuera de lo versionado.

**La `webhookUrl` de cada documento de `Sidisprocess`** se calcula al sembrar con el `N8N_BASE_URL` de la rama.

### 4.5 El despliegue de un ambiente, en orden

`dfa deploy` resuelve la rama, toma los secretos del llavero y llama al despliegue del submódulo con todo como variables de entorno:

1. **Colecciones de `dataFAST`** (`Sidisprocess`, `Sidisoperationlogs`, `Sidisprocessmetrics`): crear las que falten con validadores e índices, con `apply_validators.js`. **Nunca `drop()`** (D10).
2. **Blueprints:** upsert por `processName` de cada `Sidisprocess.json` del proyecto, con la `webhookUrl` del ambiente. Nunca se borra un documento.
3. **Workflows generales** desde el submódulo, el `ErrorHandler` primero.
4. **Workflows de cada proceso** y **el panel de control**.
5. **Activación** de los que deban quedar activos (un `PUT` los deja inactivos).
6. **Registro** (D9).

En `local`, además, sin cron ni correo y con los nodos ajustados al n8n local (D3). Con `--dry-run`, todo se muestra sin llamar a nada.

## 5. Pasos

### Fase 1: lo mínimo para el paso 6 del piloto

El paso 6 del `plan.md` de la plantilla despliega un proceso de SUICHE7B con `dataFAST` en un n8n local en Docker. Esta fase tiene que estar hecha antes; si el plan esperara al paso 6 para empezar, el piloto se quedaría parado ahí.

| Paso | Qué | Resultado |
| :--- | :--- | :--- |
| D8 | **Repositorio en GitHub** (`EXT-DF-1`): llevar `Development` a la rama de producción y corregir su nombre (`Producction` → `production`), crear el remoto en GitHub por HTTPS, subir las ramas y por último retirar el de GitLab. Acciones sobre remotos: las ejecuta el usuario. | La plantilla puede incluir `dataFAST` como submódulo por HTTPS |
| D0 | **Reconciliar la copia de SUICHE7B y cerrar R-URL1.** Escribir literal la URL interna de ejemplo en los JSON versionados (pregunta 2, decidida) en los nodos que llaman entre workflows (`HTTP_SendToSplitter`, `HTTP_CallExecutor`, `HTTP_GetFailedExecution`, `HTTP_GetCandidate`, `HTTP_GetDispatchedExecution`, `Code_PrepareDispatch` y las plantillas), dejar `resumeUrl` solo donde arma links para personas (`n8nDomain` del ErrorHandler), y revisar el resto de la diferencia con SUICHE7B por si trae otros arreglos. | Un solo origen de los workflows; SUICHE7B pasa a usar el submódulo en su migración (paso 8 de la plantilla) |
| I5 | **Parámetros externos** en `generate_process_json.js` (`EXT-DF-2`): `--input`, `--out`, `--workflows-dir`. Lee el blueprint de la carpeta de la herramienta en cada proceso y escribe ahí sus generados (4.1; ver pregunta 6). La `webhookUrl` que el blueprint guarda en `Sidisprocess` depende del ambiente: se resuelve al desplegar, no se escribe fija en el blueprint. | Cada proyecto guarda sus blueprints y workflows en su repo; `proyectos/` puede vaciarse cuando cada cliente tenga el suyo |
| D1 | **Despliegue por la API de n8n** (T29; sustituye a los marcadores canónicos de `INTEGRACION-SIDIS`, que ningún proyecto adoptó). Traer `deploy_n8n.sh` y `patch_credentials.py` de SUICHE7B a `deploy/` de este repo, generalizados: ruta del proyecto y del módulo por argumento, sin nombres de SUICHE7B dentro. Viven en `.modules/dataFAST/deploy/` (pregunta 1, decidida). | Un despliegue reproducible desde cualquier proyecto |
| D2 | **Credenciales solo por variables de entorno** (T30). Los secretos (`N8N_API_KEY` y los que haga falta) llegan como variables de entorno que pasa `dfa`; del `.env` solo se lee lo no secreto, con los prefijos por rama (`LOCAL__`, `DEVELOPMENT__`, `QUALITY__`, `PRODUCTION__`). **El parcheo escribe siempre copias** en una carpeta ignorada por git, en todos los ambientes; los JSON versionados no se modifican nunca. Ningún valor se imprime. Los nombres de las variables se acuerdan con el paso 4 de la plantilla (secretos y ambientes). | Ninguna credencial ni id de ambiente en git ni en la salida |
| D3 | **Ambiente `local`** (T25). El modo `--env-file .env.local` de SUICHE7B pasa a ser el ambiente de la rama `local`: copias sin cron ni correo, nodos ajustados a la versión del n8n local, y un `docker compose` de n8n local en `.modules/dataFAST/local/`, basado en el de SUICHE7B (n8n 1.89.0, solo en `127.0.0.1`), con nombre de contenedor, puerto y volumen tomados del proyecto para que cada uno tenga su propio n8n local (pregunta 8). | Los agentes despliegan y prueban sin riesgo |
| D9 | **Registro del despliegue** (cuarto punto del contrato). `deploy_n8n.sh` devuelve un resultado legible por máquina (JSON) con, por workflow: nombre, id en n8n, acción (`POST`/`PUT`), si quedó activo, commit de `dataFAST`, ambiente y fecha. `dfa deploy` lo registra en `plans/` del proyecto. | El proyecto sabe qué hay desplegado y con qué versión |
| D10 | **Colecciones sin `drop()`.** El despliegue usa `apply_validators.js` de este repo, que ya es no destructivo: crea con su validador las colecciones que faltan y en las existentes hace `collMod` y asegura los índices. No se trae `setup_collections.js` ni `mongo_setup.sh` de SUICHE7B, y el `setup_collections.js` de aquí (greenfield, con `drop()`) queda fuera del despliegue. | Ninguna colección existente pierde documentos (T9) |
| D11 | **IDs resueltos por nombre al desplegar** (4.4): `ErrorHandler` primero y su ID por la API; referencias entre workflows igual; credenciales por nombre si la API de esa versión de n8n las lista (si no, su ID en el `.env` por rama). Sin `N8N_ERROR_WORKFLOW_ID` en el `.env`. | Nadie copia un ID a mano |
| D12 | **Blueprint construido desde el proceso** (4.3; amplía I5): nombre del proceso y del módulo desde las carpetas, operaciones y su orden desde `operations/mongo/`, `blueprint.csv` sin `webhookUrl`, `createAt` ni `createBy`, comprobación cruzada filas ↔ operaciones, y `--check`. La siembra de `Sidisprocess` calcula la `webhookUrl` desde `N8N_BASE_URL`. | El blueprint no repite lo que ya dice el proceso, y lo generado no se desalinea de su fuente |
| D14 | **Generales desde el submódulo** (4.2): el despliegue toma los seis generales y `collection_management` de `.modules/dataFAST/workflows/`, nunca de una copia en el proyecto. | Un proyecto se actualiza moviendo el submódulo |

### D15: limpieza antes de subir a GitHub (añadido el 2026-11-26)

Notas del usuario del 2026-11-26 y sus decisiones: **repo privado**, **historial nuevo** (GitHub empieza con un commit limpio; el historial viejo queda solo en GitLab), **`plans/` fuera de git** y **`pruebas/` pasa a `tests/`**. Va antes de D8. Hallazgo que justifica el historial nuevo: `plans/complement_data/02_baremo_AddMetrics.json` lleva un token `Bearer` (vencido el 2023-05-30) en el historial desde el 2026-07-31, y `proyectos/` tiene datos de clientes; borrarlos en un commit nuevo no los saca del historial.

| Paso | Qué | Resultado |
| :--- | :--- | :--- |
| L1 | **Archivar fuera del repo antes de quitar nada**: copiar a una carpeta hermana (`../dataFAST_archivo/2026-11-26/`, ver pregunta 9) `proyectos/`, `archivos_temporales/` y `plans/complement_data/`. | Nada se pierde; el borrado del repo es reversible |
| L2 | **Quitar del repo `proyectos/`** (datos y workflows de clientes; los proyectos nuevos guardan lo suyo en su repo) y `archivos_temporales/` (I8). `generate_process_json.js` deja el modo `<proyecto>` (que leía `proyectos/<p>/`) y queda con `--input`/`--out`/`--workflows-dir`; `build_marketing_templates.js configure` recibe la carpeta destino por argumento. La planilla de ejemplo (`proyectos/_ejemplo/Process_template.xlsx`) pasa a `guides/` si la usa el prompt. | El repo no tiene nada de clientes |
| L3 | **`plans/` fuera de git**: `plans/` al `.gitignore` y `git rm --cached`; sigue en disco como espacio de trabajo local. `plans/knowledge/` (architecture.md, design-decisions.md) pasa a `docs/knowledge/`, versionado, y se actualizan sus 16 referencias. Las demás referencias a `plans/` en archivos versionados (26) se reescriben o se quitan. `CLAUDE.md` y las docs dejan de decir que `plans/` es la fuente de verdad versionada. | El repo explica sus decisiones sin subir el historial de trabajo |
| L4 | **`pruebas/` → `tests/`** con `git mv` y sus 41 referencias (scripts, docs, `CLAUDE.md`, `.github/`). | Nombres de carpetas en inglés; docs en español |
| L5 | **Basura versionada**: `.DS_Store` y `plans/.DS_Store`, el bloqueo de Excel `~$sidis_modulosYprocessos.xlsx`, `plans/Sidis_dataFAS.docx` (sale con `plans/`); `scratch/` es una carpeta vacía sin versionar (de octubre): se borra. `.gitignore` con `.DS_Store`, `~$*` y `__pycache__/`. | Árbol limpio |
| L6 | **Archivos sueltos de la raíz** (pregunta 10): `notas.txt` (notas personales: fuera de git, como `plans/`), `lovable-interface/` (solo apunta a una ruta local de otro codebase), `.antigravity-instructions.md` (copia de `universal-ide-agents`), `INCIDENT_REPORT.md` (a `docs/`). | La raíz solo tiene lo del módulo |
| L7 | **dataFAST como submódulo de un proyecto**: (a) `CLAUDE.md` empieza diciendo a un agente que, si está en un proyecto que usa `.modules/dataFAST`, el módulo es de solo lectura, siga las instrucciones del proyecto y use `deploy/README.md`; las convenciones de planes son solo para desarrollar dataFAST. (b) El submódulo `.githubconfig/universal-ide-agents` usa SSH: pasa a HTTPS o se quita (pregunta 11); los proyectos no deben inicializar submódulos de forma recursiva. | El módulo no confunde a los agentes del proyecto ni rompe un clon por HTTPS |
| L8 | **Documentación**: `README.md` reescrito (qué es dataFAST, estructura, uso como módulo de la plantilla con `build_project.js` y `deploy.py`, uso clásico); revisar `collections/README.md`, `workflows/docs/`, `guides/`, `tests/*/README.md`, `local/` y `deploy/` contra lo que queda (nombre `dataFAST`, sin `proyectos/`, sin importación a mano como única vía). | Docs coherentes con el repo que se sube |
| L9 | **Rama con historial nuevo, en local**: una rama huérfana `production` con un solo commit del árbol limpio, y `Development` creada desde ella. Las ramas viejas siguen en local y en GitLab. Subir a GitHub lo hace el usuario (D8). | Lo que se sube no arrastra el historial viejo |
| L10 | **Verificación**: todas las pruebas en verde tras el cambio de nombre; `grep` sin referencias a `proyectos/`, `pruebas/` ni `plans/` fuera de lo permitido; barrido de secretos (cadenas de conexión con clave, tokens `Bearer`/JWT, API keys) sobre el árbol de la rama huérfana; lista de archivos de esa rama revisada por el usuario antes de subir. | Se sube solo lo revisado |

### Decisiones y ejecución del 2026-11-26

Decisiones del usuario (notas del 2026-11-26):

- **Renombrado `sidis` → `dataFAST`** en colecciones, workflows, rutas y funciones (revierte la parte de la pregunta 7 que los dejaba fijos). Mapa en `docs/knowledge/design-decisions.md` D22. Ejecutado.
- **Cron y correo desactivados al desplegar en todos los ambientes**, incluido `Schedule_Reconcile` del ErrorHandler (el reconciliador de cada 10 min que sella ejecuciones muertas o detenidas a mano): quien opera el ambiente los habilita en n8n. Ejecutado en `deploy/patch.py`.
- **El módulo es genérico**: usable por cualquier proyecto con `src/<módulo>/<proceso>/`, no solo por la plantilla; las credenciales se indican al desplegar y no son parte de la plantilla (ya era así, D2). Documentado en README y CLAUDE.md.
- **D15 ajustado**: `proyectos/` se borra sin archivo aparte (respaldado en sus proyectos y en el historial de GitLab); `notas.txt` se queda en disco y sale de git; `plans/` completo sale de git (el conocimiento versionado pasa a `docs/knowledge/`); `pruebas/` → `tests/`; el submódulo `universal-ide-agents` se queda **por SSH** (pregunta 11 respondida). Ejecutado.
- **Ramas de este repo**: `development` → `quality` → `production` (responde `EXT-DF-1`/D8 en lo local; el historial viejo queda en GitLab y en las ramas `legacy-*`).
- **Ambientes para probar este repo**: un solo n8n local en Docker (como SUICHE7B) y una sola base MongoDB (la credencial actual) para las tres ramas; nada de un n8n por rama aquí (matiza la pregunta 8, que sigue valiendo para los proyectos de cliente). Idea anotada: contenedores con varias versiones de n8n, empezando por una (1.89.0). **Pendiente de ejecutar:** migrar `tests/simulacion` de `app.sidis.ai` al n8n local (nota en su README).
- **Preguntas y pendientes** viven también en `plans/PREGUNTAS.md` y se quitan al responderse.

### Configuración del entorno normalizada (2026-11-26)

Pedido del usuario: fijar entre las reglas de despliegue del módulo cómo se configuran las credenciales en los proyectos, con un documento de nombres normalizados para copiar al `.env`. Ejecutado:

- Referencia única `docs/guides/configuracion_entorno.md` y plantilla copiable `.env.example` (raíz del módulo). Un solo esquema para `deploy.py`, `db.sh` y `tests/simulacion` (antes convivían tres; el `N8N_BASE_URL` de la simulación significaba la URL de la API).
- **Cambio de D2:** los secretos pueden ir en el `.env` **si git lo ignora** (módulo genérico, usable sin `dfa`); si el `.env` está versionado y los trae, el despliegue aborta. La variable de entorno gana, así que `dfa` sigue pasándolos desde el llavero (T30 de la plantilla intacto).
- Nombres antiguos aceptados con aviso; el `.env` local se migró sin imprimir valores.
- Fuera `credentials.json`/`settings.json`; `build_marketing_templates.js configure` retirado: las plantillas de marketing se copian a `<proyecto>/dataFAST/workflows/` y `deploy.py` las despliega (workflows del proyecto entero).
- Sin datos personales ni de cliente en los workflows: destinatario de alertas `DATAFAST_ALERT_EMAIL`, credenciales de ejemplo en ErrorHandler (Gmail) y `collection_management` (Mongo).
- Fixtures de simulación neutros (`tests/simulacion/fixtures/{_ejemplo,trx,mkt}`), sin nombres de cliente.

### Renombrado: equivalencias y migración de clientes (2026-11-26)

Pedido de la guía del agente de `template-data-flow-automation`, punto 2. El despliegue actualiza por nombre exacto: en un n8n con los nombres viejos crearía duplicados, que además chocan en las mismas rutas de webhook (`webhook-splitter`, `module-orchestrator`, `<processName>`…), así que n8n no activaría los nuevos.

| Antes | Ahora |
| :--- | :--- |
| `Sidisprocess` / `Sidisoperationlogs` / `Sidisprocessmetrics` | `Datafastprocess` / `Datafastoperationlogs` / `Datafastprocessmetrics` |
| `Sidiscollection` | `Databasecollection` |
| `Sidis_dataFAST`, `Sidis_dataFAST_ErrorHandler`, `Sidis_ModuleOrchestrator`, `Sidis_dataFAS_splitter`, `Sidis_dataFAS_sequential_dates_controller` | `dataFAST`, `dataFAST_ErrorHandler`, `dataFAST_ModuleOrchestrator`, `dataFAST_splitter`, `dataFAST_sequential_dates_controller` |
| `template_sidis_collection_management` | `dataFAST_collection_management` (core) |
| `template_sidis_*` | `template_datafast_*` |
| `Sidis_dataFAS_operations`, `Sidis_dataFast_Sync_Blueprint` | se retiran |
| Ejecutores de proceso | `<módulo>_<proceso>` (generado) |
| Rutas `sidis-dataFAST-entry`, `sidis-little`, `sidis-collection-management` | `datafast-entry`, `datafast-little`, `datafast-collection-management` |
| `createdBy`/`updatedBy` en datos de negocio = `$workflow.name` | = identificador de trazabilidad de la operación; lo de n8n pasa a `blame_<op>.n8n` |

Procedimiento por ambiente (versionado, para los agentes de los proyectos): [`docs/guides/migration-from-sidis.md`](../docs/guides/migration-from-sidis.md). Resumen: inventario → congelar cron → respaldar workflows y colecciones → `renameCollection` antes de desplegar (falla si el destino existe; nunca `dropTarget`) → retirar los workflows viejos → `deploy.py` → actualizar referencias (*error workflow* de otros workflows, llamadores externos, `webhookUrl` de blueprints que no vienen del proyecto) → verificar con `--process` y reactivar cron.

Protección añadida: `deploy.py` se niega si el n8n tiene workflows `Sidis_*`/`template_sidis_*` (`--allow-legacy` para forzarlo, solo con los viejos inactivos). Prueba `I` de `test_dfa_deploy.py`.

### Submódulo, llaves e historia (2026-11-26)

Guía del agente de la plantilla, puntos 3 y 4:

- `.gitmodules`: `universal-ide-agents` por **HTTPS**. Hecho en disco el 2026-11-26, **sin commit todavía** (el último commit, `66d7c76`, aún lo tiene por SSH): es el «cambio previo 5» de la plantilla (T33) y queda cerrado con el commit. Quien prefiere SSH lo obtiene en su máquina con `git config --global url."git@github.com:".insteadOf "https://github.com/"`, sin que el archivo dependa de llaves. (Revierte la respuesta a la pregunta 11, que lo dejaba por SSH.)
- D8: para el repo privado de dataFAST en GitHub, **deploy keys de solo lectura** en las máquinas que solo clonan, no la llave personal: un agente usa el `ssh-agent` del usuario y con su llave personal podría hacer push a cualquier repositorio.
- **No retirar el remoto de GitLab** hasta archivar los 88 commits que solo están en `legacy-Development` (80), `legacy-Producction` (18) y `legacy-main` (15) (contados el 2026-11-26 con `git rev-list --count legacy-* --not development quality production`): subirlas al GitHub nuevo o guardar un `git bundle`. **Decidido el 2026-11-26: bundle fuera del repositorio, sin subirlas** (esa historia no pasó el barrido de secretos). Hecho: `/Users/sebastian93/Desktop/Proyectos/dataFAST_archivo/dataFAST-legacy-2026-11-26.bundle` (1,5 MB, `git bundle verify` completo, los 88 commits recuperables con `git clone`). Bundle dado por bueno (2026-11-26). GitLab se retira solo cuando: a) exista el repo privado en GitHub con `development`, `quality` y `production`; b) un clon nuevo desde GitHub en carpeta aparte pase las pruebas sin conexión; c) haya una segunda copia del bundle fuera de este disco. Cada paso sobre remotos, con confirmación del usuario. `plans/respaldo_credenciales/`: el usuario lo movió fuera de los repositorios (caso cerrado, 2026-11-26).
- **`plans/` vuelve a git (decisión del usuario, 2026-11-26):** el repo es privado y `plans/` es su historia; los planes que encarga la plantilla viajan con él. Un archivo sensible se excluye por nombre, no la carpeta. Barrido de secretos de `plans/` antes del commit: 0 hallazgos (URI con clave, Bearer, JWT, claves privadas, tokens, asignaciones de secretos; también dentro de `.docx`).
- **Variables:** solución mixta aprobada (ver `docs/guides/environment-configuration.md`); `MONGODB_URI`/`MONGODB_DATABASE` son nombres normales, la URI es secreto en todas las ramas, y en proyectos de la plantilla (`.copier-answers.yml`) `deploy.py` no lee secretos del archivo (T30).

### Estado de la fase 1 (2026-11-25)

Implementada en el repo y probada sin conexión; falta el despliegue real (ver "Pendiente").

| Paso | Estado | Dónde |
| :--- | :--- | :--- |
| D8 | Hecho el 2026-11-26: repo privado `git@github.com:Sebastian93BC/dataFAST.git` creado por el usuario; `origin` apunta a GitHub (el usuario decidió dejar de usar el remoto de GitLab); subidas `production`, `quality` y `development`; un clon nuevo pasa todas las pruebas sin conexión. Las ramas `legacy-*` quedan solo en local, sin upstream, y en el bundle. | GitHub |
| D15 | Ejecutado el 2026-11-26 con los ajustes de ese día (ver arriba) | L1–L10 |
| D0 | Hecho. Las únicas diferencias de fondo con SUICHE7B eran las URLs (el resto, credenciales e IDs parcheados). 9 nodos con `http://localhost:5678`; `resumeUrl` solo en los `n8nDomain`. R-URL1 resuelto en el repo. El banco de simulación reemplaza el ejemplo por la base de su instancia. | 6 workflows, `MKT_01`, docs, `test_g5_url_base.js` |
| I5 | Hecho: `generate_process_json.js` admite `--input` y `--workflows-dir`. Para los proyectos de la plantilla, `build_project.js` (D12). | `collections/scripts/` |
| D12 | Hecho: `build_project.js --project <raíz> [--check]`. Columnas de `blueprint.csv`: `operationName`, `operationType`, `processStage`, `dependencies`, `parallelBatchCount`, `retryAttempts`, `isActive` y las de proceso; rechaza `webhookUrl`, `createAt`, `createBy`. Ids del ejecutor deterministas para `--check`. | `test_dfa_build_project.js` 22/22 |
| D1, D2 | Hecho, con una desviación: los dos scripts de SUICHE7B se reúnen en Python puro (`deploy/deploy.py` + `deploy/patch.py`), sin bash ni `jq`. Secretos solo por variables de entorno (aborta si están en el `.env`); copias en `dataFAST/.deploy/<rama>/`, que debe estar ignorada por git (si no, aborta). | `deploy/`, `test_dfa_deploy.py` 38/38 |
| D3 | Hecho: `local/docker-compose.yml` con nombre, puerto y volumen del proyecto; en `local` se desactivan cron y correo y se baja `respondToWebhook` a 1.1. | `local/` |
| D9 | Hecho: `deploy-result.json` con commit de dataFAST (y si tenía cambios sin commit), rama, y por workflow nombre, origen, id, acción y activo. | `deploy/deploy.py` |
| D10 | Hecho sin código nuevo: el despliegue usa `apply_validators.js`, que ya era no destructivo. | `deploy/deploy.py` |
| D11 | Hecho: `errorWorkflow` y los `executeWorkflow` por nombre (hallazgo: el ID del ErrorHandler también estaba escrito en `ExecuteWorkflow_TriggerAlert` del controlador de fechas y del panel de control, y el parcheo de SUICHE7B no lo corregía); credenciales por nombre si la API las lista, si no por `N8N_<TIPO>_CRED_ID`. | `deploy/patch.py` |
| D14 | Hecho: los generales salen de `REPO/workflows/` (el submódulo); el proyecto no los copia. | `deploy/deploy.py` |

**Pendiente para cerrar la fase 1:**

- Despliegue real en un n8n local (Docker no estaba corriendo): levantar `local/docker-compose.yml`, preparar credenciales y API key, y correr `deploy.py` sobre `pruebas/proyecto_dfa` y luego sobre el piloto. Ahí se verá si la API de n8n 1.89 lista credenciales (D11), y si el ErrorHandler se activa en `local` con su disparador por tiempo desactivado.
- `seed_sidisprocess.js` contra una base dummy: solo está comprobada su sintaxis.
- Regresión de la simulación (S01, S08, S11, S20) con los workflows de D0 subidos a la instancia de desarrollo.
- El piloto todavía no tiene procesos: depende de su paso 2 (simular el flujo de una tarea), y de D8 para tener el submódulo.

### Cierre (2026-11-26)

Cerrado por decisión del usuario con la fase 1 hecha y probada: generador (`build_project.js`), despliegue por la API (`deploy.py`) con IDs por nombre, ambiente local en Docker con n8n 1.89, despliegue real de `tests/proyecto_dfa` (siembra de blueprints idempotente, `01_base_demo` `SUCCESS`, ErrorHandler inactivo que se ejecuta ante un fallo), limpieza D15 y repositorio en GitHub (D8). La fase 2 y el despliegue del piloto pasan a `backlog.md` (sección «Fase 2 de `INTEGRACION-DFA`»); la regresión de la simulación, al plan `PRUEBAS-WORKFLOWS`.

### Fase 2: con lo que enseñe el piloto

| Paso | Qué | Resultado |
| :--- | :--- | :--- |
| I1 | **Catálogo declarativo** `workflows/catalog.json` (`EXT-DF-2`): workflows generales (los seis core más `collection_management`, compartido por instancia), control, cada `processType` con su plantilla o generador, rutas por defecto, nodo de entrada (invariante del ErrorHandler; `little` marcado como autónomo), slots de negocio y si es compartido por instancia. | La plantilla descubre tipos nuevos sin código fijo. Prueba que comprueba el catálogo contra los archivos reales |
| I3 | **(Backlog, 2026-11-26)** **Plantilla del ejecutor**: llevar `Sidis_dataFAS_operations.json` a `workflows/templates/` como `template_sidis_operations.json`, alineada con lo que produce `build_executor.js`. | Una plantilla por cada `processType` en `templates/` (ver pregunta 4) |
| I4 | **Generador para todos los `processType`** (`EXT-DF-3`): instanciar Batch y Little por proceso con rutas propias (`<processName>-batch-controller` / `-batch-worker`, `<processName>-little`) y la URL interna controlador → worker, sin tocar nombres de nodos; CollectionManagement como compartido; DailyExecution como hoy. Reutiliza la lógica de `build_marketing_templates.js` (rehacer sobre el padre conservando los slots). | Esqueletos por proceso y actualización limpia desde la plantilla padre |
| I6 | **Contrato de slots** (`EXT-DF-4`): cómo se inyectan las operaciones de `operations/mongo/` (y `.js`) en los slots de cada `processType`, y `check_workflows_static.js` invocable desde otro proyecto (ruta de entrada por argumento). Incluye las operaciones compuestas de D4. | Base de la generación completa y de la validación en el proyecto |
| D4 | **Operaciones compuestas** (A7, provisional hasta el paso 2 del piloto). Cuando una línea del blueprint corresponde a una operación que es una carpeta con piezas (`a_…`, `b_…`), el generador expande cada pieza en su nodo, en orden, y añade el pegamento necesario (p. ej. el nodo que calcula las fechas o pasa las tasas). El blueprint sigue con una línea por operación. Caso real: `DMS_01` de SUICHE7B. | Una operación compuesta se despliega como sus piezas en orden |
| D5 | **(Hecho el 2026-11-26: `docs/guides/n8n-adaptation.md`, con la evaluación de 33 operaciones reales)** **Directrices de adaptación** (T21): cómo pasa una operación de su forma de desarrollo (Compass) a la forma n8n: envoltorio `{{ JSON.stringify(...) }}`, fechas que el nodo Mongo no convierte (`$expr` + `$dateFromString`), parámetros desde nodos anteriores, `Always Output Data` con `$merge`. Con evaluaciones: qué casos se adaptan solos y cuáles necesitan revisión manual. Base: `SUICHE7B/workflow/README.md` y la comparación de `compass/` con `operaciones/` en SUICHE7B. | La herramienta asume la adaptación que la plantilla le delega |
| D6 | **Nombre del catálogo de colecciones configurable.** La plantilla nueva lo llama `Databasecollection`; los proyectos existentes conservan `Sidiscollection`. Como los nodos no pueden leer `$env` (R-URL1), el nombre se fija al desplegar (D2) o llega en el payload del proceso (ver pregunta 5). Decidir también dónde vive su esquema, que hoy no está en `collections/schemas/`. | Los procesos `CollectionManagement` de un proyecto nuevo encuentran su retención |
| I7 | **Modos de ejecución** (`notas`): dry run, prueba con límite de documentos y normal. | Ver pregunta 3 |
| D7 | **Ideas de n8n-as-code**: estudiar y, si encajan, replicar entornos declarados por repositorio y `promote` de un ambiente a otro con remapeo de credenciales y de referencias entre workflows. El registro de vínculos ya no es opcional: es D9. | Se toman ideas; el despliegue sigue con herramienta propia (T29) |
| I8 | **Limpieza** (`notas`): borrar `archivos_temporales/` (versionado; sus muestras ya están en `templates_marketing`) y la carpeta vacía `scratch/`, con confirmación. Vaciar `proyectos/` cuando cada cliente tenga su repositorio. | Repo sin restos |
| D13 | **Panel de control del proyecto** (4.2): generar `dataFAST/control.json` desde `template_sidis_control` y rehacerlo cuando la plantilla padre cambie, conservando lo editado (técnica de `build_marketing_templates.js`). | Cada proyecto tiene su panel y lo actualiza sin perder sus cron |
| I9 | **Documentación y pruebas**: docs de cada plantilla y de `deploy/`, `CHANGELOG.md`, `CLAUDE.md` (plantillas, catálogo y despliegue por la API en lugar de la importación a mano). | — |

## 6. Cómo se verifica

Fase 1:

- Un proceso de prueba declarado para `dataFAST` en el piloto (`/Users/sebastian93/Desktop/Proyectos/piloto-suiche7b`) genera su `Sidisprocess.json` y su workflow desde su `blueprint.csv` y su carpeta de operaciones (`--check` pasa, y falla si se edita un generado a mano) y se despliega con `deploy_n8n.sh` en el n8n local de la rama `local`, recibiendo los secretos solo por variables de entorno.
- Las llamadas entre workflows funcionan por la URL interna en el n8n local (R-URL1 cerrado), y la simulación de regresión (S01, S08, S11, S20) sigue en verde.
- Tras desplegar, `git status` no muestra cambios en los workflows versionados, y `grep` sobre ellos y sobre la salida del despliegue no encuentra ningún valor de credencial.
- El despliegue deja su JSON de resultado (D9) y `dfa deploy` lo registra.
- Los generales salen del submódulo: el piloto no tiene ninguna copia de ellos.
- Crear `development` desde `local` y desplegar en otro n8n solo cambia valores del `.env`; ningún archivo versionado difiere entre las dos ramas.
- Desplegar dos veces da el mismo resultado, y ninguna colección existente pierde documentos.

Fase 2:

- La prueba del catálogo pasa contra los archivos reales.
- Dos procesos del mismo tipo en el mismo proyecto no chocan en sus rutas de webhook, y el `ErrorHandler` sigue reconociendo ambos.
- Una operación compuesta del blueprint se despliega como sus piezas en orden.
- `check_workflows_static.js` corre desde el piloto sobre sus workflows.
- Un proceso `CollectionManagement` del piloto encuentra su retención en `Databasecollection`.
- Cada modo de ejecución se prueba en `local`: dry run sin escrituras, límite con N documentos.

## 7. Preguntas abiertas

1. ~~**Dónde viven los scripts de despliegue.**~~ **Decidido por el usuario el 2026-11-25: en la herramienta**, `.modules/dataFAST/deploy/`, que se actualiza con el submódulo. El proyecto guarda solo las copias parcheadas ignoradas (`dataFAST/.deploy/`) y los valores no secretos en el `.env` (4.1).
2. ~~**Forma de la URL interna en los JSON versionados (D0).**~~ **Decidido por el usuario el 2026-11-25: escrita literal, como en SUICHE7B.** Los JSON versionados llevan una URL interna de ejemplo en los nodos que llaman entre workflows, y `patch_credentials.py` la reemplaza en la copia con el `N8N_BASE_URL` de la rama. Un solo camino, el mismo en todos los ambientes.
3. ~~**Modos de ejecución (I7).**~~ **Decidido por el usuario el 2026-11-26:** tres modos con límite variable, más selección de operaciones por proceso. Se desarrolla en el plan `MODOS-SELECCION`.
4. **`Sidis_dataFAS_operations.json` (I3):** ¿la plantilla es el JSON (y `build_executor.js` lo usa como base) o el generador sigue siendo la fuente y el JSON solo la referencia?
5. ~~**Nombre del catálogo de colecciones (D6).**~~ **Decidido por el usuario el 2026-11-26: el nombre se fija al desplegar**; los proyectos actuales se migran poco a poco.
6. ~~**Blueprint por proceso o por módulo.**~~ **Decidido por el usuario el 2026-11-25: por proceso**, en la carpeta `dataFAST/` de cada proceso, junto a sus operaciones (4.1). `dfa` lista el módulo completo para ver el orden de etapas.
7. ~~**El nombre.**~~ **Decidido por el usuario el 2026-11-25: el proyecto se llama `dataFAST`.** La carpeta en los proyectos es `dataFAST/`, el submódulo `.modules/dataFAST` y el remoto de GitHub se crea con ese nombre (D8). Los nombres de los workflows (`Sidis_dataFAST*.json`, `template_sidis_*`) y de las colecciones (`Sidisprocess`, `Sidisoperationlogs`, `Sidisprocessmetrics`) no cambian con esta decisión: viven en n8n y en las bases de los proyectos, y renombrarlos sería una migración aparte.
8. ~~**¿Una instancia de n8n por proyecto y ambiente?**~~ **Decidido por el usuario el 2026-11-25 para `local`: un n8n en Docker, como en SUICHE7B** (D3). El compose de SUICHE7B fija `container_name: n8n-dummy`, el puerto `5678` y el volumen `n8n_dummy_data`: dos proyectos no pueden levantarlo a la vez, y si compartieran el contenedor el segundo pisaría los generales del primero. Por eso el compose de `local` toma del proyecto su nombre, su puerto y su volumen (un n8n local por proyecto). **Y para `development`, `quality` y `production`: un n8n por ambiente y un ambiente por rama** (usuario, 2026-11-25). Cada rama despliega solo en su n8n, con los valores de su prefijo en el `.env`. Si algún día una instancia atendiera a más de un proyecto, haría falta un prefijo por proyecto en nombres de workflow y rutas (compatible con el invariante del ErrorHandler, que mira nombres de nodo).
9. **Dónde se archiva (L1):** ¿`/Users/sebastian93/Desktop/Proyectos/dataFAST_archivo/2026-11-26/` (carpeta hermana, fuera de git) u otra ruta?
10. **Archivos sueltos (L6):** la propuesta es `notas.txt` fuera de git (local), `lovable-interface/` y `.antigravity-instructions.md` fuera del repo (archivados en L1), `INCIDENT_REPORT.md` a `docs/`. ¿De acuerdo?
11. ~~**Submódulo de agentes (L7).**~~ **Decidido por el usuario el 2026-11-26:** pasa a `.modules/universal-ide-agents`; `.claude/` y `.github/` se generan desde él.

## 8. Fuera de alcance

- Cambios en la plantilla nueva o en su CLI `dfa`: se hacen en `template-data-flow-automation`.
- La migración de SUICHE7B al submódulo: es el paso 8 de la plantilla y lo ejecuta el usuario.
- C2 (avisos por la API de notificaciones), en el backlog a la espera de Tyson.
- Acciones en n8n, en remotos o en bases de clientes sin confirmación del usuario.
