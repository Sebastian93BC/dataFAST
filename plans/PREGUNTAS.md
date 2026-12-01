# Preguntas y pendientes abiertos

Única lista viva. Cada punto se borra al responderse o resolverse (la respuesta queda en el plan correspondiente). Convención pedida por el usuario el 2026-11-26.

## Preguntas al usuario

- **`retryAttempts` con la celda vacía (2026-12-01, `GUIA-BLUEPRINT`).** `build_project.js` y `generate_process_json.js` escriben `0` (ningún reintento: 409), pero `dataFAST` usa `3` cuando el campo falta en `Datafastprocess` (`Code_PreExpandLogs`). ¿Se alinea el generador a `3`, o se deja en `0` y la columna pasa a ser obligatoria? Hoy la guía `docs/guides/blueprint.md` pide escribirla siempre y recomienda `3`. Cambiarlo altera el `Datafastprocess.json` generado de los procesos que la dejaron vacía.

## Pendientes de ejecución

(ninguno: respondidos por el usuario el 2026-11-26; ver `PRUEBAS-WORKFLOWS` y `backlog.md`)
