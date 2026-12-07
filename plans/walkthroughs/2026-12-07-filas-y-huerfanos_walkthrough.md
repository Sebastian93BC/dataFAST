# Walkthrough: la fila de un fallo por validador, los valores en la base de control y lo que queda de un proceso borrado

Plan: [2026-12-07-filas-rechazadas-y-huerfanos_plan.md](../historyPlans/2026-12-07-filas-rechazadas-y-huerfanos_plan.md) (`FILAS-Y-HUERFANOS`). Aprobado el 2026-12-07 con tres decisiones y una corrección:
- `--find-rejected`, sin recomendar un `_id` derivado;
- no guardar los valores nunca, más `--redact-error-values`;
- solo avisar;
- **la corrección:** el valor también estaba en `errorsHistory` de las métricas.

## Commits (un paso, un commit; en `main`)

| Paso | Commit | Qué |
| :--- | :--- | :--- |
| plan | `8e99609` | Plan aprobado, con las decisiones y la corrección |
| C1 | `1ea5e34` | El ErrorHandler no guarda los valores rechazados (D30) |
| C2 | `f6d43e2` | `deploy.py --redact-error-values`: logs y métricas |
| C3 | `ea5c5eb` | `deploy.py --find-rejected` y la orden en el `errorMessage` |
| C4 | `0e0c8b1` | Avisos de los workflows y blueprints de un proceso que ya no está en `src/` |
| C5 | este commit | `AGENTS.md`, walkthrough y cierre |

## Qué cambió para quien usa dataFAST

| Antes | Ahora |
| :--- | :--- |
| El `_id` del log de un fallo por validador podía haberlo generado MongoDB y no llevar a ninguna fila | El `errorMessage` termina con `· filas: deploy.py --find-rejected --process P --operation OP --date D`, que muestra las filas rechazadas, con sus campos de origen (un `lastSourceId`, por ejemplo) |
| El valor rechazado llegaba a `errorMessage`, `errorDetails` y `errorHistory` del log, y a `errorsHistory` de la métrica | No llega a ninguno: `consideredValue` sale como `<omitido>`. Quedan el `_id`, el campo, la regla, la razón y el tipo |
| Lo ya guardado se quedaba | `deploy.py --redact-error-values [--yes]` lo limpia en las dos colecciones, solo del proyecto |
| Los workflows, el blueprint y las métricas de un proceso borrado quedaban sin aviso | El despliegue avisa de los tres sin tocarlos. Del blueprint dice que, si se lanza su módulo, esa etapa falla |

## Lo que se apartó del plan

- **La orden de `--find-rejected` solo va en el `errorMessage` de un ejecutor y con el código 121.** En el splitter, en el orquestador o con otro error de MongoDB no hay operación que repetir.
- **`--find-rejected` no deja registro en `dataFAST/.deploy/`.** Imprime datos de la base operativa, y un archivo los copiaría a otro sitio. Con `--dry-run` enseña el script de mongosh sin conectarse.
- **`--redact-error-values` no pisa lo que cambia mientras tanto.** Cada `updateOne` filtra también por los textos que leyó. Si un documento cambió, no lo toca: lo cuenta y pide repetir.
- **El texto del aviso del blueprint cambió tras verificarlo.** El `webhookUrl` de un blueprint es el del orquestador de procesos (`datafast-entry`), no el del ejecutor. Lo que falla es el despacho del splitter al ejecutor inactivo, con un 404, y el aviso ahora dice exactamente eso.
- **`AGENTS.md`** lista las dos órdenes nuevas (68 líneas).

## Verificación

- **Sin conexión:** todos los `tests/offline/test_*.js` pasan, salvo `test_errorhandler_metricas.js`, que escribe en una base y no se corre. Entre ellos:
  - `test_find_rejected.js` 15/15 (nuevo);
  - `test_redact_error_values.js` 15/15 (nuevo);
  - `test_c1_errorhandler_api.js` 59/59.

  Además, `test_dfa_deploy.py` 195/195 (§T y §Y), `test_db_sh.py` 9/9, y `check_workflows_static.js` sin defectos.
- **n8n 1.89.0 y MongoDB 7 desechables** (`--rm`, puertos propios), con una copia de `tests/proyecto_dfa`:
  - **C1:** un validador de tipo sobre `convertido_demo` (`amount` string) y una fila con `amount` 987654.32. Ni el log ni `errorsHistory` de la métrica llevan el valor, y `errorDetails` dice `"consideredValue":"<omitido>"`.
  - **C2:**
    - **Antes:** valores con el formato anterior en un log real (`errorMessage`, `errorDetails`, `errorHistory` con fecha y `retryCount`) y en una métrica, más un documento de otro `projectCode`.
    - **Sin `--yes`:** contó 1 log y 1 métrica y no escribió.
    - **Con `--yes`:** los limpió. El valor ya no está en ninguna de las dos colecciones, los textos quedan iguales a los de hoy y los tipos (fecha, `retryCount`) se conservan. El documento ajeno quedó intacto.
    - **Una segunda pasada:** no encontró nada.
  - **C3:**
    - **Orden del log:** el `errorMessage` real terminó con la orden, y ejecutada tal cual mostró la fila rechazada.
    - **Compuesta:** usó la tasa que devolvió `a_tasas` (0.5), no la del ejemplo.
    - **Día sin tasas:** paró como la comprobación del ejecutor.
    - **Tu caso de `merchants`:** salida agregada por `rif`, con `$group`, `$merge` por `rif` y `lastSourceId`. El error real dio un `failingDocumentId` que no está ni en el origen ni en el destino. `--find-rejected` mostró la fila con su `lastSourceId` y avisó de que `whenMatched: "merge"` es aproximado para los actualizados.
    - **Nada escrito:** las colecciones de la base operativa no cambiaron.
  - **C4:**
    - **Avisos:** con `02_resumen_demo` fuera de `src/` en la copia, el de procesos avisó de su ejecutor y su prueba, con su estado. El general avisó del blueprint (módulo DMS, etapa 2) y de su métrica, y `--check-n8n` de los workflows.
    - **El fallo que avisa:** con su ejecutor inactivo, como en el piloto, se lanzó el módulo DMS. Terminó FAILED, porque el despacho a ese ejecutor recibió un 404 («The requested webhook "POST 02_resumen_demo" is not registered») y la etapa falló.

## Para el piloto (fuera de este repo)

- **Primer `--general` con esta versión:** cambia el ErrorHandler (C1 y C3). Además avisará del blueprint `01_reconciliation_summary` (módulo REP, etapa 1) y de su métrica, si tiene. Mientras ese blueprint siga en `Datafastprocess`, lanzar el módulo REP hará fallar esa etapa.
- **El despliegue de procesos y `--check-n8n`:** avisarán de `SB7_REP_01_reconciliation_summary` y su prueba.
- **Los valores de vuestra prueba del validador:** `deploy.py --redact-error-values` cuenta cuántos hay y `--yes` los limpia. Escribe en vuestra base de control, así que lo ejecutáis vosotros.
- **Para ver la fila de un fallo por validador:** la orden que trae el `errorMessage`. Imprime datos de la base operativa en vuestra terminal.
