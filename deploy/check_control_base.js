/**
 * check_control_base.js — comprueba la base de control antes de un despliegue (plan N8N-MULTIPROYECTO, §3.5).
 *
 * Lo ejecuta deploy/deploy.py con mongosh sobre la base de control (<prefijo>dataFAST), con PROJECT_CODE definido antes.
 * Solo lee. Por cada colección de control dice si existe y cuántos documentos tienen un projectCode distinto del del
 * proyecto (null: sin el campo, datos anteriores sin migrar). deploy.py se detiene si hay alguno.
 *
 * Salida: una línea "CONTROL_BASE {json}".
 */
/* global PROJECT_CODE, db, print */
const names = db.getCollectionNames();
const out = {};
for (const coll of ["Datafastprocess", "Datafastoperationlogs", "Datafastprocessmetrics"]) {
  const exists = names.indexOf(coll) !== -1;
  const others = exists
    ? db.getCollection(coll).aggregate([
        { $match: { projectCode: { $ne: PROJECT_CODE } } },
        { $group: { _id: { $ifNull: ["$projectCode", null] }, n: { $sum: 1 } } },
      ]).toArray()
    : [];
  out[coll] = { exists, others: others.map((o) => ({ projectCode: o._id, n: o.n })) };
}
print("CONTROL_BASE " + JSON.stringify(out));
