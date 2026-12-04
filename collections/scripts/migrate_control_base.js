/**
 * migrate_control_base.js — copia los Datafast* de la base vieja de un proyecto a su base de control
 * (plan N8N-MULTIPROYECTO, §3.6).
 *
 * Lo ejecuta deploy/deploy.py --migrate-control --from <base vieja> [--yes] con mongosh, que define antes:
 *   FROM_DB          la base vieja del proyecto, con su nombre real (en el piloto, piloto_suiche7b_dummy)
 *   TO_DB            la base de control (<prefijo>dataFAST)
 *   PROJECT_CODE     el código del proyecto: se pone a los documentos que no lo tienen
 *   OPERATIONAL_DBS  las bases operativas de los módulos (nombres reales)
 *   APPLY            false: solo cuenta (por defecto); true: copia (--yes)
 *
 * Qué hace:
 *   1. Se detiene si la base de control, o la vieja, tiene documentos de otro proyecto.
 *   2. Por cada colección de control, copia los documentos de la vieja que la de control no tiene (por _id), con
 *      projectCode. Se puede repetir: lo que ya está no se toca. Un documento cuya clave única ya existe en la de
 *      control con otro _id (p. ej. un blueprint sembrado antes de migrar) se cuenta como conflicto y no se copia.
 *      Los documentos que la base de control ya tenía sin projectCode se marcan con el del proyecto (sin ellos el
 *      despliegue no sigue, decisión 5). Con FROM_DB igual a TO_DB (los datos viejos ya estaban en una base con el
 *      nombre de la de control) solo se marca.
 *   3. Databasecollection, si está en la vieja: a cada base operativa que no lo tiene, las entradas de las colecciones
 *      que existen en esa base. Las demás se cuentan como no copiadas.
 *   Nunca borra nada, ni en la base vieja ni en las nuevas. Con APPLY las colecciones de control tienen que existir
 *   en la de control: deploy.py crea antes las que falten con apply_validators.js (validador e índices, nunca drop()),
 *   como el despliegue general (AJUSTES-PILOTO, P2: el orden entre el general y la migración deja de importar). Sin
 *   APPLY se cuenta como si las que faltan estuvieran vacías, y se dice cuáles se crearán.
 *
 * Salida: lo que hizo, en texto, y una línea "MIGRATION_REPORT {json}".
 */
/* global FROM_DB, TO_DB, PROJECT_CODE, OPERATIONAL_DBS, APPLY, db, print */
const CONTROL = ["Datafastprocess", "Datafastoperationlogs", "Datafastprocessmetrics"];
const BATCH = 500;
const src = db.getSiblingDB(FROM_DB);
const dst = db.getSiblingDB(TO_DB);
const report = { from: FROM_DB, to: TO_DB, projectCode: PROJECT_CODE, apply: APPLY, collections: {}, databasecollection: {} };

function foreignCodes(database, coll) {
  return database.getCollection(coll).aggregate([
    { $match: { projectCode: { $exists: true, $nin: [PROJECT_CODE, null] } } },
    { $group: { _id: "$projectCode", n: { $sum: 1 } } },
  ]).toArray().map((o) => `${o._id}: ${o.n}`);
}

/** Copia por lotes los documentos de `filter` que `target` no tiene por _id. Devuelve los recuentos. */
function copyMissing(source, target, filter, transform) {
  const counts = { source: 0, present: 0, toCopy: 0, copied: 0, conflicts: 0, invalid: 0, invalidIds: [] };
  const cursor = source.find(filter).sort({ _id: 1 });
  let batch = [];
  const flush = () => {
    if (!batch.length) return;
    const have = new Set(target.find({ _id: { $in: batch.map((d) => d._id) } }, { _id: 1 }).toArray().map((d) => String(d._id)));
    const missing = batch.filter((d) => !have.has(String(d._id))).map(transform);
    counts.present += batch.length - missing.length;
    counts.toCopy += missing.length;
    if (APPLY && missing.length) {
      try {
        const r = target.insertMany(missing, { ordered: false });
        counts.copied += Object.keys(r.insertedIds || {}).length;
      } catch (e) {
        // ordered:false: se insertan todos los demás. 11000: su clave única ya está; 121: no cumple el validador
        // (no se salta: queda solo en la base vieja y se dice cuál). Cualquier otro error para la migración.
        const errs = [].concat(e.writeErrors || (e.result && e.result.getWriteErrors && e.result.getWriteErrors()) || []);
        const code = (w) => w.code || (w.err && w.err.code);
        if (!errs.length || errs.some((w) => code(w) !== 11000 && code(w) !== 121)) throw e;
        const invalid = errs.filter((w) => code(w) === 121);
        counts.conflicts += errs.length - invalid.length;
        counts.invalid += invalid.length;
        invalid.forEach((w) => { if (counts.invalidIds.length < 10) counts.invalidIds.push(String(missing[w.index]._id)); });
        counts.copied += missing.length - errs.length;
      }
    }
    batch = [];
  };
  while (cursor.hasNext()) {
    batch.push(cursor.next());
    counts.source++;
    if (batch.length >= BATCH) flush();
  }
  flush();
  return counts;
}

// 1. Un solo proyecto en cada base
const dstNames = dst.getCollectionNames();
const missingColls = CONTROL.filter((c) => dstNames.indexOf(c) === -1);
report.missingCollections = missingColls;
if (missingColls.length && APPLY) {
  // deploy.py las crea antes con apply_validators.js; si siguen faltando, insertMany las crearía sin validador ni índices
  throw new Error(`la base de control ${TO_DB} no tiene ${missingColls.join(", ")}: créalas antes con apply_validators.js (deploy.py --migrate-control --yes lo hace solo, y también el despliegue general).`);
}
if (missingColls.length) print(`  ${TO_DB} todavía no tiene ${missingColls.join(", ")}: con --yes se crean antes, con su validador e índices (apply_validators.js); se cuenta como si estuvieran vacías`);
for (const coll of CONTROL) {
  const inDst = foreignCodes(dst, coll);
  if (inDst.length) throw new Error(`la base de control ${TO_DB} tiene documentos de otro proyecto en ${coll} (${inDst.join(", ")}): no se migra.`);
  const inSrc = foreignCodes(src, coll);
  if (inSrc.length) throw new Error(`la base ${FROM_DB} tiene documentos de otro proyecto en ${coll} (${inSrc.join(", ")}): no se migra.`);
}

// 2. Colecciones de control: copia desde la vieja (si es otra base) y marca lo que ya estaba sin projectCode
const withCode = (d) => Object.assign(d, { projectCode: d.projectCode || PROJECT_CODE });
const UNMARKED = { $or: [{ projectCode: { $exists: false } }, { projectCode: null }, { projectCode: "" }] };
for (const coll of CONTROL) {
  const c = FROM_DB === TO_DB
    ? { source: 0, present: 0, toCopy: 0, copied: 0, conflicts: 0 }
    : copyMissing(src.getCollection(coll), dst.getCollection(coll), {}, withCode);
  // Documentos que la base de control ya tenía sin projectCode: el despliegue no sigue mientras existan (decisión 5)
  c.unmarked = dst.getCollection(coll).countDocuments(UNMARKED);
  c.marked = 0;
  if (APPLY && c.unmarked) c.marked = dst.getCollection(coll).updateMany(UNMARKED, { $set: { projectCode: PROJECT_CODE } }).modifiedCount;
  report.collections[coll] = c;
  const copy = FROM_DB === TO_DB ? "" : `${c.source} en ${FROM_DB}, ${c.present} ya en ${TO_DB}, ${c.toCopy} por copiar` +
    (APPLY ? `, ${c.copied} copiados${c.conflicts ? `, ${c.conflicts} en conflicto (su clave única ya está con otro _id)` : ""}` +
      (c.invalid ? `, ${c.invalid} rechazados por el validador (quedan solo en ${FROM_DB}; _id: ${c.invalidIds.join(", ")}${c.invalid > c.invalidIds.length ? "…" : ""})` : "") : "") + "; ";
  const mark = c.unmarked ? `${c.unmarked} ya en ${TO_DB} sin projectCode` + (APPLY ? `, ${c.marked} marcados con ${PROJECT_CODE}` : ", se marcarán con " + PROJECT_CODE) : "ninguno sin projectCode en " + TO_DB;
  print(`  ${coll}: ${copy}${mark}`);
}

// 3. Databasecollection a cada base operativa que no lo tiene
const srcHasCatalog = src.getCollectionNames().indexOf("Databasecollection") !== -1;
if (!srcHasCatalog) {
  print(`  Databasecollection: ${FROM_DB} no lo tiene; nada que copiar`);
} else {
  const entries = src.Databasecollection.find({}, { name: 1 }).toArray();
  const placed = new Set();
  for (const name of OPERATIONAL_DBS) {
    const op = db.getSiblingDB(name);
    const opNames = op.getCollectionNames();
    if (opNames.indexOf("Databasecollection") !== -1 && op.Databasecollection.countDocuments({}) > 0) {
      entries.filter((e) => opNames.indexOf(e.name) !== -1).forEach((e) => placed.add(String(e._id)));
      report.databasecollection[name] = { skipped: "ya lo tiene" };
      print(`  Databasecollection → ${name}: ya lo tiene; no se toca`);
      continue;
    }
    const mine = entries.filter((e) => opNames.indexOf(e.name) !== -1).map((e) => e._id);
    mine.forEach((id) => placed.add(String(id)));
    const c = copyMissing(src.Databasecollection, op.Databasecollection, { _id: { $in: mine } }, (d) => d);
    report.databasecollection[name] = c;
    print(`  Databasecollection → ${name}: ${c.toCopy} entrada(s) de sus colecciones` + (APPLY ? `, ${c.copied} copiadas` : " por copiar"));
  }
  const left = entries.filter((e) => !placed.has(String(e._id))).map((e) => e.name);
  report.databasecollection._notCopied = left;
  if (left.length) print(`  Databasecollection: ${left.length} entrada(s) sin base operativa que tenga su colección: ${left.join(", ")}`);
}

print(APPLY ? "  Migración hecha. Nada se borró." : "  Solo se contó: repite con --yes para copiar.");
print("MIGRATION_REPORT " + JSON.stringify(report));
