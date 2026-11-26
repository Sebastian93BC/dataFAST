# Pruebas: template_datafast_collection_management (v2)

Solo para ambiente de **desarrollo**. Cada funcionalidad tiene su carpeta en `tests/<funcionalidad>/`.

| Archivo | Uso |
| :--- | :--- |
| `seed_test_data.js` | Crea colecciones ficticias `test_cm_*`, documentos en `Databasecollection`, blueprint en `Datafastprocess` y logs previos en `Datafastoperationlogs`. |
| `PLAN_DE_PRUEBAS.md` | Casos T01–T08, payloads y consultas de verificación. |

## Ejecución en la consola mongosh de Compass

1. Conéctate en Compass y selecciona la base correcta (la consola usa esa base como `db`; el script imprime su nombre al iniciar).
2. Abre `seed_test_data.js` y ajusta la línea `const MODE = "seed";` → `"seed"` (crear), `"reset"` (limpiar + crear) o `"cleanup"` (eliminar todo lo de prueba).
3. Copia **todo** el archivo, pégalo en `_MONGOSH` y presiona Enter. Se puede repetir en la misma sesión.

Alternativa por terminal: `mongosh "$DATAFAST_MONGO_URI" --quiet --file tests/collection_management/seed_test_data.js` (el modo también se edita en el archivo).

Aislamiento: todo lleva prefijo `test_cm_` o `isTestData: true`. Los payloads deben usar `"processName": "test_cm_run"` para que `cleanup` también elimine los logs que genere el workflow.
