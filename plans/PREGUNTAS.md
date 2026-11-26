# Preguntas y pendientes abiertos

Única lista viva. Cada punto se borra al responderse o resolverse (la respuesta queda en el plan correspondiente). Convención pedida por el usuario el 2026-11-26.

## Preguntas al usuario

(ninguna abierta)

## Pendientes de ejecución

- **Proyecto cliente SUICHE7B (fuera de este repo):** la comparación de D5 encontró 9 operaciones cuyo comentario dice que n8n borra el día antes de insertar y cuyo workflow desplegado no tiene ese borrado (02-01, 02-02, 02-03, 02-06, 02-08, 02-09, 02-10, 03-07, 04-06): reprocesar un día duplicaría. Además, 3 archivos n8n (03-01, 03-02, 03-03) son más viejos que su versión de Compass, y su `CLAUDE.md`/`workflow/README.md` citan `build_workflow.py`, que ya no existe. Avisar al responsable del proyecto.
- **Probar la trazabilidad (S10)** en los inserts de logs de `dataFAST_collection_management` (`MongoDB_InsertPendingLogs`) y `template_datafast_little` (`MongoDB_InsertOperationLogRunning`): ¿falso positivo del validador o falta `createdAtDate`/`updatedAtDate`/`updatedBy`?
- **`collection_management`:** definir de qué colección lee los parámetros de retención según la plantilla del proyecto, antes de habilitar el borrado (D23).
- **Catálogo de colecciones (D6, fase 2):** implementar que el nombre se fije al desplegar (hoy el nodo trae `Databasecollection` fijo).
- **D8 · GitHub:** crear el repo privado `dataFAST` en github.com (lo hace el usuario o se hace juntos) y subir `development`, `quality` y `production`. Antes: revisar la lista de archivos y el barrido de secretos. El remoto de GitLab se retira solo cuando se cumplan, en este orden: a) el repo de GitHub existe con las tres ramas subidas; b) un clon nuevo desde GitHub, en una carpeta aparte, pasa la batería de pruebas sin conexión; c) hay una segunda copia del bundle `legacy-*` fuera de este disco (el usuario elige dónde). Cada paso sobre remotos, con confirmación del usuario. Promover `development` a `quality`/`production` lo decide el usuario aparte.
- **Simulación en local:** migrar `tests/simulation` de `app.sidis.ai` al n8n local en Docker (una instancia y una base para las tres ramas); refrescar los IDs de `n8n_targets.json` tras desplegar con `deploy/deploy.py`. Luego: regresión S01, S08, S11, S20.
- **Archivo de variables:** añadir `MONGODB_DATABASE=DataFAST` (la URI apunta a la base `bdv`; n8n y los blueprints usan `DataFAST`). Sin ella, `deploy --only mongo` escribiría en `bdv`. Lo hace el usuario.
- **Cierre de fase 1:** falta `seed_datafastprocess.js` contra la base de prueba; el resto quedó probado el 2026-11-26 (ver `ENTORNOS-PRUEBAS` E7).
- **Backlog externo:** B2 (salud de la instancia) espera datos; C2 (avisos por la API de Tyson) espera respuesta de Tyson.
- **`notas.txt`:** la nota «no detecta cuando se para una ejecución desde la interfaz» la cubre el reconciliador del ErrorHandler (`Schedule_Reconcile`): comprobar en el n8n local y, si funciona, quitar la nota.
