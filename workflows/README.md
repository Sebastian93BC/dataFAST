# workflows/

La fuente n8n de dataFAST, en dos grupos según cómo llega cada workflow a un ambiente. Documentación por workflow: [`docs/workflows/`](../docs/workflows/).

## `core/`: se despliegan tal cual

Uno por instancia de n8n, compartidos por todos los procesos del proyecto. `deploy/deploy.py` los despliega desde aquí (desde `.modules/dataFAST/workflows/core/` en un proyecto) sin adaptarlos: solo parchea, en una copia, las credenciales, la URL interna (`http://localhost:5678` → `N8N_BASE_URL`), el `errorWorkflow`, las llamadas entre workflows y el destinatario de alertas. Ver [`docs/guides/environment-configuration.md`](../docs/guides/environment-configuration.md).

| Archivo | Papel | Webhook |
| :--- | :--- | :--- |
| `dataFAST_ErrorHandler.json` | Error workflow global y reconciliador (`Schedule_Reconcile`). Se despliega primero. | — |
| `dataFAST.json` | Orquestador de procesos (bucle de sondeo de 15 s). | `datafast-entry` |
| `dataFAST_ModuleOrchestrator.json` | Orquestador de módulos (etapas de procesos). | `module-orchestrator` |
| `dataFAST_splitter.json` | Marca `QUEUED` y despacha a los ejecutores 1 a 1. | `webhook-splitter` |
| `dataFAST_sequential_dates_controller.json` | Lanza un módulo o proceso fecha a fecha, con fail-fast. | `sequential-dates-controller` |
| `dataFAST_check.json` | Comprueba desde dentro de n8n que la credencial «n8n API» autoriza y que `N8N_BASE_URL` llega. Lo llaman el despliegue general al terminar y `deploy.py --check-n8n` (`AVISOS-DESPLIEGUE`). | `datafast-check` |
| `dataFAST_collection_management.json` | Retención y purga de colecciones según `Databasecollection`. El despliegue general lo instancia una vez por base operativa (`N8N-MULTIPROYECTO`): `dataFAST_collection_management_<base>`. | `datafast-collection-management-<base>` |

## `templates/`: se copian y se adaptan

No se despliegan por sí solas: se instancian por proceso o por proyecto, con sus operaciones de negocio dentro.

| Archivo | Para qué | Cómo se usa |
| :--- | :--- | :--- |
| `template_datafast_operations.json` | Ejecutor de un proceso `DailyExecution`: recibe una operación, la enruta y cierra su log. | Referencia del ejecutor que genera `deploy/build/build_executor.js` por proceso (`build_project.js`). |
| `template_datafast_batch.json` | Proceso `Batch` (Zero-RAM): controlador y workers en paralelo. | Se instancia por proceso (rutas propias: paso I4 de `INTEGRACION-DFA`). |
| `template_datafast_little.json` | Proceso `Little`, autónomo y con su propia captura de errores. | Se instancia por proceso. |
| `template_datafast_control.json` | Panel de control del proyecto (cron y disparadores). | Se copia una vez a `<proyecto>/dataFAST/control.json` y se edita allí. |
| `marketing/` | Plantillas del módulo de marketing (`MKT_01`, `MKT_02`) derivadas de las anteriores, con `marketing.spec.json`. | Se copian a `<proyecto>/dataFAST/workflows/` y se despliegan; `deploy/build/build_marketing_templates.js update` las rehace cuando cambia su plantilla padre. |

## Reglas

- Ningún valor del ambiente en estos JSON: ni URLs reales, ni IDs de credencial, ni IDs de workflow (credenciales de ejemplo `MongoDB_example`, URL interna `http://localhost:5678`).
- Los nombres de los nodos de entrada no se cambian al instanciar una plantilla: el ErrorHandler clasifica cada fallo por ese nombre. Al instanciar se cambia la ruta del webhook, no el nombre del nodo.
- Al cambiar un JSON, actualiza su doc en `docs/workflows/` y corre `node tests/offline/check_workflows_static.js`.
- **Lienzo legible (regla estricta):** ninguna conexión pasa por encima de un nodo o de su etiqueta y no hay nodos montados; lo comprueba `tests/offline/check_workflows_layout.js`. `node deploy/build/layout_workflows.js <archivo.json>` lo ordena (camino principal recto, cada rama en su carril, notas a la medida de su texto) sin tocar la lógica; `--report` solo mide.
- **Una respuesta por origen:** si varias salidas de error responden lo mismo, cada una lleva su copia idéntica del nodo de respuesta (`Respond_<tipo>_<origen>`), junto a su origen. Un nodo compartido obliga a conexiones largas que cruzan el lienzo.
