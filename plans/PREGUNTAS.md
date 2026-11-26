# Preguntas y pendientes abiertos

Única lista viva. Cada punto se borra al responderse o resolverse (la respuesta queda en el plan correspondiente). Convención pedida por el usuario el 2026-11-26.

## Preguntas al usuario

1. **`plans/respaldo_credenciales/`:** ya no está en `plans/` ni en ninguna carpeta de este repositorio (comprobado el 2026-11-26, sin abrir nada). ¿Dónde quedó? No debe estar dentro de ningún repositorio.
2. **Retirar GitLab:** el bundle de las ramas `legacy-*` ya existe (`../dataFAST_archivo/dataFAST-legacy-2026-11-26.bundle`). ¿Lo das por bueno para retirar el remoto de GitLab cuando exista el de GitHub (D8)?

## Pendientes de ejecución

- **Proyecto cliente SUICHE7B (fuera de este repo):** la comparación de D5 encontró 9 operaciones cuyo comentario dice que n8n borra el día antes de insertar y cuyo workflow desplegado no tiene ese borrado (02-01, 02-02, 02-03, 02-06, 02-08, 02-09, 02-10, 03-07, 04-06): reprocesar un día duplicaría. Además, 3 archivos n8n (03-01, 03-02, 03-03) son más viejos que su versión de Compass, y su `CLAUDE.md`/`workflow/README.md` citan `build_workflow.py`, que ya no existe. Avisar al responsable del proyecto.
- **Probar la trazabilidad (S10)** en los inserts de logs de `dataFAST_collection_management` (`MongoDB_InsertPendingLogs`) y `template_datafast_little` (`MongoDB_InsertOperationLogRunning`): ¿falso positivo del validador o falta `createdAtDate`/`updatedAtDate`/`updatedBy`?
- **`collection_management`:** definir de qué colección lee los parámetros de retención según la plantilla del proyecto, antes de habilitar el borrado (D23).
- **Catálogo de colecciones (D6, fase 2):** implementar que el nombre se fije al desplegar (hoy el nodo trae `Databasecollection` fijo).
- **Completar el `.env` local** (lo hace el usuario, plan `ENTORNOS-PRUEBAS` E6): n8n local ya levantado en `http://localhost:5678`. Faltan `N8N_API_URL`, `N8N_BASE_URL`, `N8N_WEBHOOK_URL` en `http://localhost:5678`, `N8N_VERSION=1.89.0`, `N8N_MONGO_CRED_NAME` y `N8N_API_CRED_NAME` (los nombres de las credenciales creadas en ese n8n) y los secretos `N8N_API_KEY` y `MONGODB_URI` (clúster dummy).
- **D8 · GitHub:** crear el repo privado `dataFAST` en github.com (lo hace el usuario o se hace juntos), subir `production`, `quality`, `development`; después retirar el remoto de GitLab. Antes: revisar la lista de archivos y el barrido de secretos de la rama nueva.
- **Simulación en local:** migrar `tests/simulation` de `app.sidis.ai` al n8n local en Docker (una instancia y una base para las tres ramas); refrescar los IDs de `n8n_targets.json` tras desplegar con `deploy/deploy.py`. Luego: regresión S01, S08, S11, S20.
- **Cierre de fase 1:** despliegue real en el n8n local con `tests/proyecto_dfa` (¿la API 1.89 lista credenciales? ¿el ErrorHandler funciona desplegado inactivo con su cron desactivado?) y `seed_datafastprocess.js` contra una base de prueba.
- **Backlog externo:** B2 (salud de la instancia) espera datos; C2 (avisos por la API de Tyson) espera respuesta de Tyson.
- **`notas.txt`:** la nota «no detecta cuando se para una ejecución desde la interfaz» la cubre el reconciliador del ErrorHandler (`Schedule_Reconcile`): comprobar en el n8n local y, si funciona, quitar la nota.
