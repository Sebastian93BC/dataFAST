# Plan: `$merge` con trazabilidad en la forma T47 (`MERGE-T47`)

`ID: MERGE-T47` | `Estado: Completado (2026-11-30)` | `Creado: 2026-11-30`

## 1. Objetivo

Pedido desde `template-data-flow-automation` (2026-11-30). El ejemplo de `docs/guides/n8n-adaptation.md` §1.1 usa `whenMatched: "merge"`. Al actualizar un documento que ya existe, eso copia todos los campos del nuevo, también `createdAt`, `createdBy`, `userId` y `userName`, que solo se escriben al crearlo. La forma definida es la decisión T47 de la plantilla (`docs/standards/traceability-metadata.md`):
- `whenNotMatched: "insert"`;
- `whenMatched` como pipeline `[{ $set: { ... } }]`, que nombra solo los campos de negocio de la operación y los de la modificación (`updatedAt`, `updatedAtDate`, `updatedBy`, `lastUserId`, `lastUserName`, `blame_<operación>`), con `"$$new.<campo>"`.

El ejemplo trata del envoltorio, pero un agente lo copia tal cual.

## 2. Revisión de `whenMatched: "merge"` en guías y plantillas (2026-11-30)

| Dónde | ¿Escribe trazabilidad? | Veredicto |
| :--- | :--- | :--- |
| `docs/guides/n8n-adaptation.md` §1.1 | Es el ejemplo que se copia | `DEFECTO` de la guía: se corrige |
| `MKT_01_06`, `MKT_01_07` (`MKT_01_processwebhook.json`), `MongoDB_01`…`04` (`MKT_02_updateEmailResult.json`) | Sí (`updatedAt`…`blame_*`) | Los campos de creación no se pisan: el `$project` final no los deja pasar y `whenNotMatched: "discard"`. Pero enseñan la forma que T47 prohíbe. **Decisión del usuario: pasarlos a T47** |
| `MongoDB_ExecuteBatchBusinessPipeline` (`template_datafast_batch`, copiado en `MKT_01`) | No: marca el lote (`batchStatus`, `processedAt`) sobre el mismo documento | **Decisión del usuario: se deja**; la guía dice que la operación que ocupe ese hueco sigue T47 |
| Nodos de control de `core/` y de las plantillas (logs, métricas, lotes) | Solo `updatedAt`/`updatedBy` de sus esquemas, sin campos de creación en el documento nuevo; `MongoDB_InitMetrics` conserva `createdAt` del existente con `$ifNull` | Fuera del alcance: no son datos de negocio (`n8n-traceability.md` §5) |
| `tests/proyecto_dfa/.../02_enriquece.mongodb` | No (ejemplo mínimo de dependencia, `discard`) | Se deja |

## 3. Pasos

| Paso | Qué |
| :--- | :--- |
| M1 | Guía §1.1: el `$merge` del ejemplo en la forma T47, con una nota que remite al estándar y a `n8n-traceability.md`; mencionar el hueco de batch |
| M2 | Los 6 nodos de marketing: `whenMatched` pasa a `[{ $set: { <campo>: "$$new.<campo>" } }]` con exactamente los campos que hoy llegan al `$merge` (menos `vat`, la clave `on`). El resultado en la base es el mismo: con `discard` solo se actualizan documentos existentes, y cada campo nombrado siempre viene en el documento nuevo |
| M3 | Prueba sin conexión `tests/offline/test_t47_merge_trazabilidad.js`: ningún nodo de `workflows/` que escriba trazabilidad de negocio (`lastUserId` o `blame_`) usa `whenMatched: "merge"`, y ninguna guía de `docs/guides/` lo enseña |
| M4 | `build_marketing_templates.js update --check`, `check_workflows_static.js`, batería sin conexión; `CHANGELOG.md`; documentación de marketing |

## 4. Verificación

- `grep` de `whenMatched: "merge"` en `docs/guides/`: vacío.
- La prueba M3 en verde; batería sin conexión en verde.

## 5. Resultado (2026-11-30)

- M1: el ejemplo de §1.1 usa `whenNotMatched: "insert"` y `whenMatched: [{ $set: { …: "$$new.…" } }]`, con una viñeta que remite a T47 y a `n8n-traceability.md` y menciona el hueco de batch.
- M2: los 6 nodos de marketing nombran exactamente los campos que llegaban al `$merge` (calculados de su `$project` final; en `MKT_01_06`/`07`, del último `$group` y el `$set` menos `$$REMOVE` y lo excluido): `campaignStatus` (solo 06/07), `emailResult`, `updatedAt`, `updatedAtDate`, `updatedBy`, `lastUserId`, `lastUserName` y su `blame_*`. Evaluadas como en n8n, las seis expresiones producen esa forma. Los nombres de los nodos y sus versiones no cambian.
- M3: `tests/offline/test_t47_merge_trazabilidad.js`, 10/10; con los archivos anteriores falla (1/10).
- M4: `build_marketing_templates.js update --check` al día; batería sin conexión en verde (`test_dfa_deploy.py` 83/83). `CHANGELOG.md` y `workflows/templates/marketing/README.md`.
- Observación sin cambio (`PROPUESTA`): `emailResult` se reemplaza entero en cada actualización, igual que antes (`MKT_01_06`/`07` escriben 3 subcampos y `MKT_02`, 4). Si hay que conservar subcampos de otras operaciones, se nombrarían con ruta (`"emailResult.result": "$$new.emailResult.result"`).
