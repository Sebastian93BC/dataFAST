# Plan: la versión del blame, como texto (`BLAME-VERSION-TEXTO`)

`ID: BLAME-VERSION-TEXTO` | `Estado: Completado (2026-12-01)` | `Creado: 2026-12-01`

## 1. Objetivo

Pedido desde `template-data-flow-automation` (2026-12-01). En el estándar de la plantilla (`traceability-metadata.md`), `blame_<operación>.version` es texto: la versión de la operación de su cabecera, por ejemplo `"1.2.0"`. Los ejemplos de `docs/guides/n8n-traceability.md` la ponen como número (`version: 1`, en §3 y §4).

## 2. Pasos

| Paso | Qué |
| :--- | :--- |
| V1 | `n8n-traceability.md`: `version: "1.0.0"` en los dos ejemplos, y en §1 que `version` es texto, la versión de la cabecera de la operación |
| V2 | Prueba: ningún bloque de código de `docs/guides/` escribe un `blame` con `version` numérica (en `test_t47_merge_trazabilidad.js`, que ya revisa la trazabilidad de las guías) |
| V3 | `CHANGELOG.md` |

Fuera de alcance: los blames de `workflows/templates/marketing/` tienen la forma anterior (sin `version`); no se tocan aquí.

## 3. Verificación

- La prueba nueva falla con la guía anterior y pasa con la nueva.
- Batería sin conexión en verde.

## 4. Resultado (2026-12-01)

V1–V3 hechos. `n8n-traceability.md`: `version: "1.0.0"` en §3 y §4, y en §1 que `version` es texto (la versión de la cabecera de la operación, sin la `v`). `test_t47_merge_trazabilidad.js` 11/11, con la comprobación nueva: falló con la guía anterior (bloques 1 y 2 de `n8n-traceability.md`) y pasa con la nueva. Batería sin conexión en verde.
