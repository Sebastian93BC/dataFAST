/**
 * check_control_base.js — comprueba la base de control antes de un despliegue (plan N8N-MULTIPROYECTO, §3.5).
 *
 * Lo ejecuta deploy/deploy.py con mongosh sobre la base de control (<prefijo>dataFAST), con PROJECT_CODE definido antes.
 * Solo lee. Por cada colección de control dice si existe y cuántos documentos tienen un projectCode distinto del del
 * proyecto (null: sin el campo, datos anteriores sin migrar). deploy.py se detiene si hay alguno. En las métricas,
 * además, los processName sin blueprint (withoutBlueprint), de los que el despliegue general avisa. Y los blueprints
 * del proyecto (Datafastprocess.blueprints) y los processName de sus métricas, para avisar de los de un proceso que ya
 * no está en src/ (FILAS-Y-HUERFANOS, P3).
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
// FILAS-Y-HUERFANOS P3: los blueprints del proyecto (deploy.py avisa de los que ya no tienen proceso en src/) y los
// processName de sus métricas (las de un proceso borrado entran en el aviso de métricas que no escribe nadie)
if (out.Datafastprocess.exists) {
  out.Datafastprocess.blueprints = db.Datafastprocess.find({ projectCode: PROJECT_CODE }, { _id: 0, processName: 1, moduleName: 1, moduleStage: 1 })
    .sort({ moduleName: 1, processName: 1 }).limit(500).toArray();
}
if (out.Datafastprocessmetrics.exists) {
  out.Datafastprocessmetrics.processNames = db.Datafastprocessmetrics.distinct("processName", { projectCode: PROJECT_CODE });
}
print("CONTROL_BASE " + JSON.stringify(out));
