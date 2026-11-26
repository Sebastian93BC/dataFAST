# Walkthrough: carpetas por proyecto de cliente (`proyectos/`)

Plan: [2026-10-13-carpetas-proyecto_plan.md](../historyPlans/2026-10-13-carpetas-proyecto_plan.md)

## Qué se hizo

- `proyectos/<proyecto>/` como carpeta por cliente. `proyectos/_ejemplo/` reemplaza la planilla de la raíz, que se movió ahí.
- `collections/scripts/generate_process_json.js`: acepta `<proyecto>` o una ruta a `.xlsx`. Escribe `Datafastprocess.json` y `workflows/` dentro de la carpeta del proyecto. Sin `credentials.json` falla antes de escribir nada, salvo con `--no-executors`.
- `collections/scripts/build_executor.js`: los tres nodos MongoDB usan `credentials.mongoDb` en lugar de un id fijo.
- `.gitignore`: ignora `proyectos/*/credentials.json`. Se versiona el resto.
- Documentación: `proyectos/README.md`, `README.md`, `collections/README.md`, `CLAUDE.md`, `CHANGELOG.md` y el prompt de `guides/`.

## Verificación

1. `_ejemplo`: el EJSON coincide con la salida anterior, salvo `updateAt`. Los dos workflows coinciden con los anteriores tras normalizar IDs de nodo y fechas.
2. Una credencial de prueba (`id` "ABC42") aparece en los tres nodos MongoDB de cada workflow.
3. Casos negativos: proyecto inexistente, sin argumentos, `credentials.json` ausente y credencial sin `id` terminan con error y sin salida.
4. `--no-executors` funciona sin `credentials.json`.

## Pendiente

- Importar en n8n el ejecutor generado y asignar la credencial MongoDB si n8n no la reconoce. Esto lo hace el usuario a mano; no se verificó en n8n desde el repo.
- El cierre del plan se hizo por indicación explícita del usuario, sin esperar esa importación. Si la importación falla, reabrir el plan.

## Archivos

- Nuevos: `proyectos/README.md`, `proyectos/_ejemplo/` (planilla, `credentials.example.json`, salidas), este walkthrough.
- Editados: `collections/scripts/generate_process_json.js`, `collections/scripts/build_executor.js`, `.gitignore`, `README.md`, `collections/README.md`, `CLAUDE.md`, `CHANGELOG.md`, `plans/registry.md`.
- Movido: `plans/2026-10-13-carpetas-proyecto_plan.md` a `plans/historyPlans/`.
