# Plan: carpetas por proyecto de cliente (`proyectos/`)

**Estado:** En Progreso (implementado; pendiente de importar los ejecutores en n8n a mano)

## Contexto

El generador `generate_process_json.js` leía `Process_template.xlsx` de la raíz y escribía en `collections/generated/` y `workflows/generated/`. Con varios clientes eso mezcla las salidas. Cada cliente debe tener su carpeta: se carga ahí la tabla generada con el prompt, el script produce el EJSON de `Datafastprocess` y, a partir de él, el JSON de n8n. Cada carpeta lleva un archivo con las referencias a las credenciales.

## Decisiones

- Carpeta raíz `proyectos/<proyecto>/`.
- Credenciales en `credentials.json` (mapa tipo de credencial de n8n -> `{id, name}`). Solo referencias, nunca secretos. Ignorado por git.
- Salidas dentro de la carpeta del proyecto: `Datafastprocess.json` y `workflows/`.
- Se versiona todo salvo `credentials.json`.
- `proyectos/_ejemplo/` sustituye a la planilla de la raíz (que se mueve).

## Cambios

1. `Process_template.xlsx` movido a `proyectos/_ejemplo/`. Eliminadas `workflows/generated/` y `collections/generated/` (regenerables).
2. `generate_process_json.js`: argumento `<proyecto>` o ruta a un `.xlsx`; salidas y `credentials.json` en la carpeta del proyecto; sin `credentials.json` falla antes de escribir nada (salvo `--no-executors`).
3. `build_executor.js`: recibe las credenciales; los tres nodos MongoDB usan `credentials.mongoDb` en lugar de un id fijo.
4. `.gitignore`: `proyectos/*/credentials.json`.
5. Documentación: `proyectos/README.md`, `README.md`, `collections/README.md`, `CLAUDE.md` (línea de la cadena de workflows), `CHANGELOG.md`, prompt de `guides/`.

## Verificación

- `_ejemplo`: el EJSON coincide con la salida anterior (salvo `updateAt`); los dos workflows coinciden con los anteriores tras normalizar IDs de nodo y fechas.
- Credencial de prueba (`id` "ABC42") aparece en los tres nodos MongoDB de cada workflow.
- Casos negativos: proyecto inexistente, sin argumentos, `credentials.json` ausente, credencial sin `id`: error y sin salida.
- `--no-executors` funciona sin `credentials.json`.

## Pendiente (lo hace el usuario)

- Importar en n8n el ejecutor generado y asignar la credencial MongoDB si n8n no la reconoce. Al confirmarlo, mover este plan a `plans/historyPlans/` y marcar `Completado` en el registro.
