/**
 * check_control_base.js — comprueba la base de control antes de un despliegue (plan N8N-MULTIPROYECTO, §3.5).
 *
 * Lo ejecuta deploy/deploy.py con mongosh sobre la base de control (<prefijo>dataFAST), con PROJECT_CODE definido antes.
 * Solo lee. Por cada colección de control dice si existe y cuántos documentos tienen un projectCode distinto del del
 * proyecto (null: sin el campo, datos anteriores sin migrar). deploy.py se detiene si hay alguno. En las métricas,
 * además, los processName sin blueprint (withoutBlueprint), de los que el despliegue general avisa.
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
// AVISOS-DESPLIEGUE P1: processName de las métricas que no tienen blueprint (deploy.py descarta las copias vigentes de
// collection_management y avisa del resto en el despliegue general)
if (out.Datafastprocessmetrics.exists) {
  const blueprints = out.Datafastprocess.exists ? db.Datafastprocess.distinct("processName") : [];
  out.Datafastprocessmetrics.withoutBlueprint = db.Datafastprocessmetrics.aggregate([
    { $match: { processName: { $nin: blueprints } } },
    { $group: { _id: "$processName" } },
    { $sort: { _id: 1 } },
    { $limit: 50 },
  ]).toArray().map((d) => d._id);
}
print("CONTROL_BASE " + JSON.stringify(out));
