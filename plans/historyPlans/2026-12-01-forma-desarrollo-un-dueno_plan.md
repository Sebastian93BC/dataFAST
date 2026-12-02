# Plan: un solo dueño de la forma de desarrollo (`FORMA-DESARROLLO-T49`)

`ID: FORMA-DESARROLLO-T49` | `Estado: Completado (2026-12-01)` | `Creado: 2026-12-01`

## 1. Objetivo

Pedido desde `template-data-flow-automation` (2026-12-01, su decisión T49: un solo dueño por tema). La forma de desarrollo de una operación la define la plantilla, en `docs/standards/operation-development.md` y `traceability-metadata.md` del proyecto. `docs/guides/n8n-adaptation.md` tiene que remitir a esos estándares y decir solo qué parte de esa forma adapta el generador: las constantes que sustituye, lo que convierte y lo que deja con el nodo vacío. Lo que el generador necesita y el estándar no dice va como petición a la plantilla, no como regla de la guía.

## 2. Lo que hoy define la guía por su cuenta

| Sección | Qué define | Qué pasa |
| :--- | :--- | :--- |
| §1.1 | la cabecera `// Source Collection: x` | Sale: la cabecera es la del estándar. El generador toma la colección de `getCollection` |
| §1.2 | «en desarrollo son literales» | Queda solo el lado n8n: de qué nodo lee cada valor el nodo hecho a mano |
| §1.4 | los marcadores `// DEVELOPMENT` / `// PRODUCTION` | Sale: es la convención `@only:dev`/`@only:n8n` que T49 retira |
| §1.5 | el borrado del día y las ventanas como forma de la operación | Queda lo de n8n (nodo aparte); la forma, como petición |
| §1.9 | «la forma de desarrollo declara `TOOL`, `RUN_ID`, `MODE`» | Pasa a «si la operación las declara, el generador las sustituye»; nombrarlas en el estándar, como petición |
| §2 | una cabecera nueva con formato fijo (`// Params:`, `// PreDelete:`, `// RunsWhen:`) | Pasa a petición a la plantilla |

## 3. Un defecto del generador que la guía no puede describir tal cual

`adapt_operation.js` convierte un `Date` dentro de una expresión en `{ $toDate: "<ISO>" }`. Si es la fecha de la corrida (`const D = new Date("…")` del estándar), el nodo queda fijo en la fecha de ejemplo, sin aviso; la guía (§1.9) decía que esas operaciones quedan con el nodo vacío. Comprobado con una operación de prueba: se adapta sin avisos con `{ $toDate: "2026-11-01T00:00:00.000Z" }`. El piloto (`00_bcv_rates`) no lleva fechas y no cambia.

Arreglo: una fecha en el pipeline deja la operación con el nodo vacío y un motivo que lo explica, hasta que la plantilla diga cómo se escribe la fecha de la corrida y el generador la sustituya por la del log.

## 4. Pasos

| Paso | Qué |
| :--- | :--- |
| F1 | `adapt_operation.js`: un `Date` en el pipeline (expresión o filtro) es motivo de nodo vacío, con el mensaje de la fecha de la corrida; `Infinity`/`NaN` siguen convirtiéndose. Prueba en `test_adapt_operation.js` |
| F2 | `n8n-adaptation.md` reescrita: remite a los dos estándares; §1 qué hace el generador (cómo lee la operación, las constantes que sustituye si están, lo que convierte, lo que deja con el nodo vacío); §2 los nodos hechos a mano en n8n mientras tanto (lado n8n); §3 peticiones a la plantilla; §4 la evaluación de 2026-11-26 como base |
| F3 | Mensajes del generador que citan secciones de la guía, al día. `CHANGELOG.md` |

## 5. Verificación

- La guía no define nada de la forma de desarrollo: cada regla de forma está en un estándar de la plantilla o en las peticiones.
- `test_adapt_operation.js`, `test_t47_merge_trazabilidad.js`, `build_project.js --check` del proyecto de ejemplo y el resto de la batería sin conexión en verde. El piloto sigue adaptándose igual.

## 6. Resultado (2026-12-01)

F1–F3 hechos.

- `adapt_operation.js`: un `Date` en el pipeline (expresión o filtro) da nodo vacío con el motivo «una fecha (…). Si es la fecha de la corrida, el generador todavía no la sustituye por la del log y el nodo la dejaría fija en este valor». Los avisos de `tool`/`runId` dicen qué escribirá el nodo, sin pedir constantes como regla. Referencias a la guía al día (§1.2, §1.3, §1.4).
- `n8n-adaptation.md` reescrita: remite a `operation-development.md` y `traceability-metadata.md`; §1 qué hace el generador; §2 el lado n8n de lo que todavía se hace a mano; §3 cuatro peticiones a la plantilla (constantes `TOOL`/`RUN_ID`/`MODE`, la fecha de la corrida, una escritura por operación, lo que va fuera del pipeline); §4 la evaluación del 2026-11-26. Salen los marcadores `// DEVELOPMENT`/`// PRODUCTION` y la cabecera propia.
- `test_adapt_operation.js` 26/26 (la fecha en `$expr` y la constante `D` dan nodo vacío); `test_t47_merge_trazabilidad.js` acepta el ejemplo con claves entre comillas; `deploy/README.md`, `backlog.md` y `CHANGELOG.md` al día.
- El piloto (`00_bcv_rates`, solo lectura) se adapta igual: nodo, sin avisos y una conversión (`Infinity`).
- Batería sin conexión en verde.
