# Plan: una sola rama `main` y etiquetas de versión (`RAMA-MAIN`)

`ID: RAMA-MAIN` | `Estado: En Progreso` | `Creado: 2026-11-30`

## 1. Objetivo

Decisión del usuario, comunicada desde `template-data-flow-automation` el 2026-11-30: este repositorio tiene **una sola rama, `main`**, y etiquetas `vX.Y.Z` cuando haya una versión (la primera, `v0.1.0`). No hay `quality` ni `production` propias: dataFAST no se despliega en un ambiente, lo usan los proyectos. Los ambientes (`local`, `development`, `quality`, `production`) son ramas **del proyecto**, no de dataFAST.

## 2. Punto de partida (verificado el 2026-11-30)

- Ramas locales: `development` (activa, `545db40`), `quality`, `production` y `legacy-*`. En GitHub: `development` (rama por defecto), `quality` y `production`.
- `.gitmodules`: `universal-ide-agents` con `branch = production`. Su remoto ya solo tiene `main` (`1253b60`).
- Hay que reescribir `AGENTS.md:60` (capa de agentes, `branch production`), `AGENTS.md:63` (ramas y PR a `production`) y `README.md:44` (ramas). `README.md:22` habla de la rama del proyecto: se queda, con una aclaración.
- `gh` está instalado y con sesión como `Sebastian93BC` (permiso `repo`): puede fijar la rama por defecto.

## 3. Dependencias del código respecto a la rama activa de dataFAST

| Pieza | Comportamiento | ¿Depende de la rama de dataFAST? |
| :--- | :--- | :--- |
| `deploy/deploy.py` | `--branch` o la rama git del **proyecto** (`Config`, `deploy.py:172`) | No, si el proyecto es otro repositorio (caso normal: `.modules/dataFAST`) |
| `tests/offline/test_dfa_deploy.py` | Pasa siempre `--branch` | No |
| `tests/deploy_local.py` | Despliega `tests/proyecto_dfa`, que vive **dentro** de este repo, sin `--branch` | **Sí**: la rama del proyecto resulta ser la de dataFAST. En `main` buscaría valores `MAIN__*` |
| `tests/simulation/lib.js` (`currentBranch`) | `DFA_BRANCH` o la rama git de este repo | **Sí**, igual que el anterior |

Decisión pendiente del usuario: qué ambiente usan por defecto esas dos piezas (ver §4, paso R4).

## 4. Pasos

| Paso | Qué |
| :--- | :--- |
| R1 | Crear `main` en el commit actual de `development` y pasar a ella |
| R2 | `.gitmodules`: `branch = main`; `git submodule update --remote`; volver a desplegar la capa de agentes (`deploy-to-project.sh --profile data-eng-n8n .`) y `check.py --project .` |
| R3 | `AGENTS.md` y `README.md`: una rama `main`, PR a `main`, etiquetas `vX.Y.Z` para versiones; `CHANGELOG.md` en `[Unreleased]` |
| R4 | Rama por defecto de `tests/deploy_local.py` y `tests/simulation/lib.js` según la decisión del usuario |
| R5 | Pruebas sin conexión; commit en `main` (con confirmación); push de `main` y `gh repo edit --default-branch main` (con confirmación) |
| R6 | Anotar el commit de `main` para la plantilla |

Fuera del alcance: las ramas `legacy-*` (locales, no se tocan) y el borrado de `development`, `quality` y `production` en GitHub (lo hace el usuario). La etiqueta `v0.1.0` se crea cuando el usuario lo decida.

## 5. Verificación

- `git ls-remote --symref origin HEAD` → `refs/heads/main`.
- `git ls-remote origin main` → `545db40` o posterior.
- `.gitmodules` dice `branch = main`.
- Pruebas sin conexión en verde.
