# Migración a la base de control (`N8N-MULTIPROYECTO`)

Desde `N8N-MULTIPROYECTO`, `Datafastprocess`, `Datafastoperationlogs` y `Datafastprocessmetrics` viven en la **base de control** del proyecto: `dataFAST`, y en `local` `<LOCAL__DATABASE_PREFIX>dataFAST`. Cada documento lleva el `projectCode` del proyecto. Antes vivían en la base del proyecto (`MONGODB_DATABASE`), sin `projectCode`. Esta guía cuenta cómo pasar esos datos a la base de control.

**Contra la base de un proyecto, la migración la lanza una persona.** Ningún agente la ejecuta contra la base de un proyecto anfitrión.

## Cuándo hace falta

- **El proyecto ya tenía historial de dataFAST** (logs, métricas, blueprints) y se quiere conservar. Sin migrar, el proyecto funciona con la base de control vacía, pero el historial anterior se queda en la base vieja.
- **El despliegue se detiene con «documentos sin `projectCode`».** La base de control tiene documentos de antes del modelo, y el despliegue no sigue hasta que se marquen (decisión 5 del plan).

## Qué hace

`deploy.py --migrate-control --from <base vieja>` ejecuta [`collections/scripts/migrate_control_base.js`](../../collections/scripts/migrate_control_base.js) con `mongosh`, contra el clúster de la rama (`MONGODB_URI`):

1. **Un solo proyecto.** Se detiene si la base de control o la vieja tienen documentos con otro `projectCode`.
2. **Copia** a la base de control los documentos de las tres colecciones de control que esta no tiene (por `_id`), con el `projectCode` del proyecto. Lo que ya está no se toca, así que se puede repetir.
   - Un documento cuya clave única ya existe con otro `_id` (un blueprint sembrado antes de migrar) cuenta como **conflicto** y no se copia: en la base de control queda el más nuevo.
   - Un documento que no cumple el validador de la base de control cuenta como **rechazado** y se dice su `_id`. No se salta el validador: se queda en la base vieja.
3. **Marca** con el `projectCode` del proyecto los documentos que la base de control ya tenía sin él.
4. **`Databasecollection`**, si está en la base vieja: a cada base operativa que todavía no lo tiene, las entradas de las colecciones que existen en esa base. Las demás se cuentan y se nombran, sin copiarlas. Si una base operativa ya tiene `Databasecollection`, no se toca.
5. **Nunca borra nada**, ni en la base vieja ni en las nuevas. La base vieja queda como estaba y se puede retirar más tarde, a mano.

Con `--yes`, antes de copiar, **crea las colecciones de control que falten** en la base de control con su validador e índices (`apply_validators.js`, nunca `drop()`), igual que el despliegue general. Sin `--yes` cuenta como si las que faltan estuvieran vacías y dice cuáles creará. Así la migración no depende del general y el orden entre los dos no importa (`AJUSTES-PILOTO`, P2).

Por defecto **solo cuenta**. Escribe con `--yes`. El resultado queda en `dataFAST/.deploy/<rama>/migrate-control.json`.

Si la base vieja tiene justo el nombre de la de control (`--from` igual a la base de control), no hay nada que copiar: solo marca los documentos sin `projectCode`.

## Pasos

Desde la raíz del proyecto, en la rama del ambiente y con las variables de siempre (`MONGODB_URI` como variable de entorno; en `local`, `LOCAL__DATABASE_PREFIX`):

El orden es: regenerar, general, migración, procesos. El otro orden también funciona: la migración crea las colecciones de control que falten.

1. **Declarar las bases y regenerar.** La `database` de cada módulo en su `module.yaml`. Regenerar con `build_project.js` y hacer commit.
2. **Crear las credenciales en n8n,** una por base (`<PROJECT_CODE> · MongoDB · <base real>`), con sus IDs en el `.env` si ese n8n no lista credenciales ([`environment-configuration.md`](environment-configuration.md)).
3. **Despliegue general:** crea las colecciones de control con su validador e índices.

   ```bash
   python3 .modules/dataFAST/deploy/deploy.py --project . --general
   ```

   Si la base de control ya tenía documentos sin `projectCode`, este paso se detiene y pide migrar: haz los pasos 4 y 5 y repite este. La migración no necesita el general: crea ella las colecciones que falten.
4. **Contar:**

   ```bash
   python3 .modules/dataFAST/deploy/deploy.py --project . --migrate-control --from <base vieja>
   ```

   Revisa los números de cada colección: cuántos hay en la vieja, cuántos ya están, cuántos se copiarían y cuántos se marcarían.
5. **Copiar:**

   ```bash
   python3 .modules/dataFAST/deploy/deploy.py --project . --migrate-control --from <base vieja> --yes
   ```

   Si quedan conflictos o rechazados, la salida los nombra. Los rechazados se pueden corregir en la base vieja y repetir el paso 5: lo ya copiado no se vuelve a copiar.
6. **Desplegar los procesos:** `deploy.py --project .` (o `dfa deploy`). Siembra sus blueprints en la base de control.

## En el piloto (`SB7`, rama `local`)

| Qué | Valor |
| :--- | :--- |
| `LOCAL__DATABASE_PREFIX` | `piloto_suiche7b_` |
| Base vieja (`--from`) | `piloto_suiche7b_dummy` |
| Base de control | `piloto_suiche7b_dataFAST` |
| Base operativa del módulo `DMS` (`database: suiche7b`) | `piloto_suiche7b_suiche7b` |
| Credenciales en su n8n | `SB7 · MongoDB · piloto_suiche7b_dataFAST`, `SB7 · MongoDB · piloto_suiche7b_suiche7b` |
| Sus IDs | `LOCAL__N8N_MONGO_CRED_ID_DATAFAST`, `LOCAL__N8N_MONGO_CRED_ID_SUICHE7B` |

Los datos operativos del piloto (las colecciones que leen y escriben sus operaciones) no los copia esta migración: los copia la plantilla.

## Comprobado

Verificado el 2026-12-02 en un MongoDB 7.0 y un n8n 1.89.0 desechables, con bases propias (paso M9 del plan):
- recuento, copia y repetición (la segunda pasada copia 0);
- marcado de un documento sin `projectCode` que ya estaba en la de control;
- logs viejos que no cumplían el validador: rechazados con su `_id`, mientras el resto de colecciones siguió;
- `Databasecollection` repartido entre dos bases operativas, con las entradas sin base nombradas.
