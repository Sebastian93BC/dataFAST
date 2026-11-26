# Plan: Reorganización de la estructura del repositorio

`ID: REORG-ESTRUCTURA` | `Estado: Completado (ejecutado el 2026-11-26 con los ajustes del usuario)` | `Creado: 2026-11-26`

## 1. Objetivo

Revisión completa de la estructura tras el renombrado y la limpieza (D15 de `INTEGRACION-DFA`), a pedido del usuario: «veo demasiadas carpetas y cosas que parecen dispersas por muchos lugares, por ejemplo docs y guides; luego está el deploy y collections, ¿no conviene unificar?». Es el mejor momento: el historial publicado tiene un solo commit y nada externo apunta aún a las rutas.

## 2. Diagnóstico

Carpetas visibles hoy: `collections/`, `deploy/`, `docs/`, `guides/`, `local/`, `tests/`, `workflows/` (más la capa de IDE `.github/`, `.claude/`, `.githubconfig/`, que se rige por `universal-ide-agents` y no se toca).

1. **La documentación vive en tres sitios**: `docs/` (conocimiento e incidente), `guides/` (prompts, estándar de trazabilidad, plantilla de documentación, ejemplos) y `workflows/docs/` (los `*_doc.md` por workflow). Mismo tipo de contenido, tres raíces.
2. **La herramienta ejecutable vive en tres sitios**: `collections/scripts/` (15 scripts que mezclan dos cosas: el toolkit de BD —`db.sh` y 10 scripts de esquemas/validadores/seeds/diccionario— y 4 **generadores de workflows** que no tienen nada que ver con Mongo: `build_project.js`, `build_executor.js`, `generate_process_json.js`, `build_marketing_templates.js`), `deploy/` (despliegue por la API) y `local/` (el n8n local, que solo existe para desplegar y probar).
3. `collections/` sin los generadores queda cohesionado: el modelo de datos (schemas, samples, models, manifest, diccionario) y su toolkit.
4. No conviene fundir `collections/` y `deploy/` en una sola carpeta: el modelo de datos es **referencia** (lo leen personas, validadores y generadores) y `deploy/` es el **contrato ejecutable** con los proyectos (`.modules/dataFAST/deploy/`, ya anotado en la plantilla). Lo que sí conviene es que todo el camino «del repo al ambiente» (generar → parchear → desplegar → n8n local) sea UNA carpeta: `deploy/`.
5. `tests/` está bien ubicado; sus subcarpetas siguen en español (`validacion_repo`, `simulacion`, `metricas_duracion`). Contenido y docs son en español: renombrarlas es churn con poco beneficio (opcional, pregunta 3).

## 3. Estructura propuesta

```text
dataFAST/
├── README.md · CHANGELOG.md · CLAUDE.md · .env.example
├── collections/              # el modelo de datos y su toolkit de BD
│   ├── schemas/ · samples/ · models/ · indexes.manifest.json · field-descriptions.json
│   ├── DICCIONARIO_DE_DATOS.md · Diccionario de datos.xlsx · README.md
│   └── scripts/              # SOLO BD: db.sh, inspect, generate_validators→apply_validators,
│                             # generate_setup→setup_collections, seed_data, dict, model, snapshot, validator_schema
├── workflows/                # la fuente n8n: 6 generales + templates/ + templates_marketing/
├── deploy/                   # del repo al ambiente (contrato .modules/dataFAST/deploy/)
│   ├── build/                # build_project.js, build_executor.js, generate_process_json.js, build_marketing_templates.js
│   ├── deploy.py · patch.py · seed_datafastprocess.js · README.md
│   └── local/                # docker-compose.yml · README.md (antes local/ en la raíz)
├── docs/                     # TODA la documentación
│   ├── knowledge/            # architecture.md · design-decisions.md
│   ├── guides/               # prompt de la planilla, trazabilidad, plantilla de doc, ejemplos (antes guides/)
│   ├── workflows/            # los *_doc.md por workflow (antes workflows/docs/)
│   └── INCIDENT_REPORT.md
└── tests/                    # validacion_repo/ (offline), simulacion/, proyecto_dfa/, collection_management/, metricas_duracion/
```

Quedan **cinco carpetas** de contenido y los archivos raíz.

## 4. Pasos

| Paso | Qué |
| :--- | :--- |
| R1 | `git mv` de los 4 generadores a `deploy/build/` (mismo nivel de profundidad: `repoRoot` interno no cambia), `local/` a `deploy/local/`, `guides/` a `docs/guides/`, `workflows/docs/` a `docs/workflows/`. |
| R2 | Actualizar referencias: generadores (≈15 archivos: `deploy.py`, tests, docs, CLAUDE, README), `workflows/docs` (17), `guides/` (7), `local/` (CLAUDE, README, deploy/README, plan). `check_docs_sync.js` pasa a mapear `workflows/*.json ↔ docs/workflows/*_doc.md`. |
| R3 | Correr toda la batería (`test_*`, `check_*`, `test_dfa_deploy.py`, `build_project --check`, marketing `--check`) y el barrido de secretos. |
| R4 | Actualizar `CLAUDE.md`, `README.md`, `deploy/README.md`, `CHANGELOG.md` y la nota en el plan de la plantilla si cambia una ruta que ella cite (`.modules/dataFAST/local/` → `.modules/dataFAST/deploy/local/`). |
| R5 | Rehacer las tres ramas limpias (`production`, `quality`, `development`) desde el árbol reorganizado, como en D15-L9, antes del push a GitHub. |

## 5. Ajustes del usuario (2026-11-26, al aprobar)

- El submódulo de agentes pasa de `.githubconfig/universal-ide-agents` a **`.modules/universal-ide-agents`** (SSH, rama `production`), actualizado a su última versión (`067f138`).
- **`.claude/` y `.github/` dejan de versionarse**: se generarán desde el módulo de agentes (queda `.claude/settings.local.json`, local y sin versionar). `CLAUDE.md` ya no cita rutas de `.github/`.
- El módulo **lleva su documentación consigo** cuando se usa como submódulo: `docs/` completo va versionado (nota en el README).
- Preguntas 2 y 3: por defecto se conserva `plans/respaldo_credenciales/` (local) (el usuario puede revertirlo).
- Subcarpetas de `tests/` renombradas al inglés por decisión del usuario (2026-11-26): `validacion_repo`→`offline`, `simulacion`→`simulation`, `metricas_duracion`→`duration_metrics`.

## 6. Preguntas originales

1. ¿Apruebas la estructura de la sección 3? (La alternativa ligera es unificar solo la documentación en `docs/` y dejar los scripts donde están.)
2. `plans/respaldo_credenciales/`: guarda las referencias de credenciales de clientes (ids, no claves) que estaban ignoradas por git y no existen en ningún historial. ¿Se conserva (local, fuera de git) o se borra? Son recuperables mirando cada n8n.
3. ¿Renombrar las subcarpetas de `tests/` al inglés (`simulacion`→`simulation`, `validacion_repo`→`offline`, `metricas_duracion`→`duration_metrics`)? Recomendación: dejarlas, el contenido es en español.

## 7. Fuera de alcance

- `.github/`, `.claude/`, `.githubconfig/` (capa de IDE, convenciones de `universal-ide-agents`).
- El push a GitHub (D8 de `INTEGRACION-DFA`), que va después de esto.
