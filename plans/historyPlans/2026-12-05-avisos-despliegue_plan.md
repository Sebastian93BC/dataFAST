# Plan: avisos del despliegue tras la tercera vuelta del piloto (`AVISOS-DESPLIEGUE`)

`ID: AVISOS-DESPLIEGUE` | `Estado: Completado (aprobado el 2026-12-05 con las tres recomendaciones; walkthrough en ../walkthroughs/2026-12-05-avisos-despliegue_walkthrough.md)` | `Creado: 2026-12-05`

## 1. Contexto

`AJUSTES-PILOTO` se subió a `origin/main` el 2026-12-05 (`d624ad8..f2dfdfe`). El piloto lo prueba con el procedimiento de su README.

De la tercera vuelta de pruebas del piloto (2026-12-04) el usuario trajo cinco puntos que no estaban ni en el backlog ni en ningún plan (puntos 3 a 7 de su mensaje):
- qué hacer con lo que `N8N-MULTIPROYECTO` y `AJUSTES-PILOTO` dejaron sin uso;
- la credencial de la API de n8n que ya no autoriza;
- los generales obsoletos;
- las dos formas de `--process`;
- las subidas de workflows idénticos.

Del piloto, solo para contexto: SB7-9 (una tasa `Decimal128` fuera del rango de `double`) se corrigió en su operación con `$convert` y `onError: null`, y el generador conserva esa forma tal cual. No pide nada a dataFAST.

## 2. Los puntos

### P1. Lo que quedó sin uso y los generales obsoletos (puntos 3 y 5)

**Hoy:**
- **Workflows:** el despliegue general bloquea los `Sidis_*` anteriores al renombrado (salvo con `--allow-legacy`). No dice nada de un `dataFAST*` que ya no genera:
  - `dataFAST_collection_management` sin sufijo de base, anterior a `N8N-MULTIPROYECTO`. Nada lo llama desde entonces: los blueprints `CollectionManagement` llaman a la copia de su base.
  - `dataFAST_collection_management_<base>` de una base que ningún módulo declara ya.
- **Métricas:** el documento `collection_management` de `Datafastprocessmetrics` no tiene escritor desde `AJUSTES-PILOTO` (cada copia escribe `collection_management_<base>`). Lleva su `projectCode`, así que no detiene el despliegue.

**Cómo debe quedar cada uno (propuesta):**

| Qué | El despliegue general | La persona |
| :--- | :--- | :--- |
| Workflow `dataFAST*` que el general ya no genera (incluido `dataFAST_collection_management` sin sufijo) | **Avisa** con su nombre, si está activo y por qué sobra. No lo desactiva ni lo borra | Lo desactiva en n8n. Lo borra cuando quiera; nada de dataFAST lo llama |
| `dataFAST_collection_management_<base>` de una base que ya no se declara | Igual: avisa | Igual |
| Documento de métricas sin escritor (`collection_management` y cualquier `processName` sin blueprint que no sea una copia de `collection_management` vigente) | **Avisa** en la comprobación de la base de control, como información | Lo deja (no estorba) o lo borra a mano |
| `Sidis_*` y ejecutores anteriores a T51 | Como hoy: bloquea salvo `--allow-legacy` | Como hoy |

**Por qué solo avisar:**
- desactivar cambia lo que corre en el cliente;
- un workflow viejo puede seguir recibiendo llamadas por webhook de algo que no es de dataFAST (un cron externo, otro proyecto), y desactivarlo las rompería sin aviso;
- en los proyectos no se borra nada.

La lista de lo que genera el general sale del mismo código que lo despliega (`GENERALS` y las bases de los módulos), así que no hay una segunda lista que mantener. Los workflows del proyecto (`dataFAST/workflows/*.json`, panel) no cuentan como obsoletos.

**Pruebas:** `test_dfa_deploy.py`: n8n falso con `dataFAST_collection_management` y `dataFAST_collection_management_vieja`. El general avisa de los dos, no hace `POST /deactivate` ni `DELETE`, y el despliegue de procesos no avisa. Métricas sin escritor, con el mongosh falso.

### P2. La credencial de la API de n8n que no autoriza (punto 4)

**Hoy:** el despliegue resuelve la credencial «n8n API» por nombre o ID, pero no puede saber si su key vale: la API pública no prueba credenciales ni devuelve su secreto. Con una key rechazada, el ErrorHandler recibe 401 en `HTTP_GetFailedExecution` y sigue en modo degradado. El log solo dice «Fallo (modo degradado: sin contexto de la API)»: el 401 queda en `apiNote`, que no se escribe en el log.

**Propuesta:**
1. **Un general nuevo, `dataFAST_check`.** Lo forman un webhook `datafast-check` y un HTTP Request a `<N8N_BASE_URL>/api/v1/workflows?limit=1`, con la misma credencial `n8nApi` que el ErrorHandler. Responde solo el código HTTP y si llegó, nunca datos.
   - Comprueba a la vez la credencial y la URL interna `N8N_BASE_URL` vista desde dentro de n8n. Esa URL ya falló una vez en la verificación desechable: `localhost` resolvía a IPv6.
   - Expone poco: cualquiera que llame al webhook solo obtiene un código HTTP.
2. **El despliegue general lo llama al terminar** (no en `--dry-run`).
   - Con 200, lo dice.
   - Con 401/403, avisa: «la credencial «<nombre>» no autoriza en la API de n8n (HTTP 401): el ErrorHandler trabajará en modo degradado. Pon una API key vigente en esa credencial».
   - Si no llega, avisa con el error: `N8N_BASE_URL` no es alcanzable desde n8n.
   - Es un aviso y no un error: los generales ya están desplegados y corren.
3. **`deploy.py --check-n8n`** hace solo las comprobaciones, sin subir nada: la API desde fuera, `dataFAST_check` y los obsoletos de P1. Sirve para revisar un ambiente sin desplegar.
4. **ErrorHandler:** en modo degradado, el log dice por qué: «Fallo (modo degradado: la API de n8n respondió 401; revisa la credencial n8n API)». Toma el código de `apiNote`. Así queda visible también en ejecución, no solo al desplegar.

**Pruebas:**
- `test_dfa_deploy.py`, con el n8n falso respondiendo 200, 401 y error de red en el webhook.
- `test_c1_errorhandler_api.js`: degradado con 401.
- Corrida desechable con una key revocada: el general avisa, y un fallo deja el 401 en el log.

### P3. `--process` con las dos formas (punto 6)

**Hoy:** `deploy.py --process` acepta el nombre, `<módulo>/<proceso>` o `src/<módulo>/<proceso>` (`select_processes`). `build_project.js --process` solo acepta la ruta, y con el nombre responde «01_transactions no es un proceso de dataFAST del proyecto».

**Propuesta:** `build_project.js` acepta las mismas tres formas. Si un nombre está en dos módulos, es error y lista los dos `<módulo>/<proceso>`. Si no existe, el error dice las tres formas y lista los procesos del proyecto. El mensaje de `--check` sigue dando `--process src/M/P`, que vale en los dos.

**Pruebas:** `test_dfa_build_project.js`: las tres formas, el nombre ambiguo y el inexistente.

### P4. No volver a subir un workflow idéntico (punto 7)

**Hoy:** cada despliegue hace `PUT` de todo. n8n le da un `versionId` nuevo y deja el workflow inactivo hasta que se reactiva.

**Propuesta:** antes del `PUT`, `GET /workflows/{id}` y comparar con la copia parcheada en forma canónica:
- nombre;
- nodos por nombre: tipo, versión, parámetros, credenciales, posición, `disabled`, `executeOnce`, `alwaysOutputData`, `onError`, reintentos y `webhookId`;
- conexiones;
- los ajustes que envía el despliegue.

Si son iguales, no sube nada. Si tiene que estar activo y no lo está, solo lo activa. El registro dice `sin cambios`, y `--force` sube igual. En `--dry-run` dice qué subiría.

**Riesgo:** n8n puede normalizar algo al guardar (añadir ids de nodo, valores por defecto en `settings`), y entonces nunca coincidiría. Antes de fijar la forma canónica se comprueba en un n8n 1.89.0 desechable que un `GET` justo después de un `PUT` sale igual.

**Pruebas:** `test_dfa_deploy.py`: el segundo despliegue no hace `PUT`, un cambio de un parámetro sí lo hace, y lo mismo con `--force`. Corrida desechable: el `versionId` no cambia en el segundo despliegue.

## 3. Lo que decidió el usuario (2026-12-05)

Aprobado con las tres recomendaciones:
1. **Obsoletos (P1):** solo avisar: nombre, si está activo y por qué sobra. Nada de `--deactivate-obsolete`: desactivar es decisión de la persona, y un workflow viejo puede recibir llamadas de algo ajeno a dataFAST.
2. **Credencial (P2):** `dataFAST_check`, llamado por el general al terminar, y `deploy.py --check-n8n`, que solo comprueba. Además, el ErrorHandler dice en el log el código del modo degradado: el 401 de la tercera vuelta no lo vio ni el despliegue ni la ejecución.
3. **Subidas idénticas (P4):** ahora, con `--force`. **Condición:** comprobar antes en un n8n 1.89 desechable que n8n no cambia nada al guardar; si cambiara algo, decir qué se propone. Las pruebas del usuario comprueban que los generales no cambiaron mirando su `versionId`.

### Las opciones que se plantearon

1. **Obsoletos (P1):** solo avisar (recomendado), o además una opción `--deactivate-obsolete` que los desactive sin borrarlos.
2. **Credencial de la API (P2):** el general nuevo `dataFAST_check` (recomendado: es la única forma de probar la key y la URL interna desde dentro de n8n), o solo el mensaje del ErrorHandler en ejecución (punto 4 de P2), sin comprobación al desplegar.
3. **Subidas idénticas (P4):** comparar y no subir, con `--force` (recomendado), o dejarlo en el backlog como menor.

## 4. Pasos

| Paso | Qué | Pruebas |
| :--- | :--- | :--- |
| B1 | P3: `--process` con las tres formas en `build_project.js` | Sin conexión |
| B2 | P1: aviso de obsoletos y de métricas sin escritor | Sin conexión |
| B3 | P2: `dataFAST_check`, aviso del general, `--check-n8n`, mensaje del modo degradado | Sin conexión y desechable |
| B4 | P4: comparación antes del `PUT` | Desechable (forma canónica) y sin conexión |
| B5 | Docs (`deploy/README.md`, `environment-configuration.md`, docs de workflows, `CHANGELOG.md`), walkthrough y cierre | Batería completa |

Un commit por paso en `main`. La verificación, en mi n8n y mi base desechables; al piloto solo se le lee.

## 5. Fuera de este plan

- Borrar o archivar workflows o documentos en un proyecto: lo hace una persona.
- El piloto prueba `AJUSTES-PILOTO` (punto 2 del usuario) y pasa el resultado; lo que salga entra aquí o en otro plan.
