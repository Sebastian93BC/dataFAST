# Plan: `dataFAST/.deploy/` se ignora sola (`DEPLOY-AUTOIGNORE`)

`ID: DEPLOY-AUTOIGNORE` | `Estado: Completado (2026-11-30)` | `Creado: 2026-11-30`

## 1. Objetivo

Pedido desde `template-data-flow-automation` (2026-11-30). Hoy `deploy/deploy.py` (`ensure_ignored`) aborta si git no ignora `dataFAST/.deploy/` y pide añadir la línea al `.gitignore` del proyecto. La plantilla no la trae, porque no conoce la herramienta de ETL de cada proyecto, así que cada proyecto tendría que añadirla a mano.

## 2. Cambio

| Paso | Qué |
| :--- | :--- |
| A1 | `deploy.py`: al crear `dataFAST/.deploy/`, escribir dentro `.gitignore` con una sola línea, `*`, si no existe. Después `ensure_ignored` sigue comprobando que la carpeta está ignorada, por si alguien vacía ese archivo o versionó copias antes; su mensaje explica esos dos casos |
| A2 | Documentación: `deploy/README.md`, `docs/guides/environment-configuration.md` y la cabecera de `deploy.py` dejan de pedir la línea en el `.gitignore` del proyecto. `CHANGELOG.md` |
| A3 | Prueba en `tests/offline/test_dfa_deploy.py`: un proyecto git sin la línea en su `.gitignore` pasa `--dry-run`, queda `dataFAST/.deploy/.gitignore` con `*`, y `git status` no muestra nada de `dataFAST/.deploy/`. Si ese `.gitignore` se vacía, el despliegue sigue abortando |

La línea `tests/proyecto_dfa/dataFAST/.deploy/` del `.gitignore` de este repo se queda: es redundante, pero cubre una `.deploy/` local anterior a este cambio hasta el siguiente despliegue.

## 3. Verificación

- En un proyecto sin la línea en su `.gitignore`, `deploy.py --dry-run` pasa y `git status` no muestra nada de `dataFAST/.deploy/`.
- Pruebas sin conexión en verde.

## 4. Resultado (2026-11-30)

A1–A3 hechos. `deploy.py`: `ensure_deploy_dir` crea la carpeta y su `.gitignore` (`*`) si falta, y `ensure_ignored` comprueba después. Prueba nueva (sección P de `test_dfa_deploy.py`, 6 comprobaciones): proyecto git sin la línea, `--dry-run` y despliegue real sin nada de `dataFAST/.deploy/` en `git status`; con el `.gitignore` vaciado aborta y no lo reescribe. `test_dfa_deploy.py` 83/83 y resto de la batería sin conexión en verde.
