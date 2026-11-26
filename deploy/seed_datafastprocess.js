/**
 * seed_datafastprocess.js — upsert de los blueprints de un proyecto en Datafastprocess (plan INTEGRACION-DFA, 4.5 paso 2).
 *
 * Lo ejecuta deploy/deploy.py con mongosh, que define antes SEED_FILE (ruta de un JSON en EJSON con los
 * documentos, ya con la webhookUrl del ambiente). Por cada documento:
 *   - upsert por processName (índice único ux_processName);
 *   - createAt y createBy solo al insertar ($setOnInsert); updateAt = ahora en cada despliegue;
 *   - nunca borra documentos ni colecciones: un proceso que desaparece del proyecto se queda en la base
 *     (se desactiva con isActive en sus operaciones, como hasta ahora).
 */
/* global SEED_FILE, db, EJSON, print */
const fs = require("fs");
const docs = EJSON.parse(fs.readFileSync(SEED_FILE, "utf8"), { relaxed: false });
const now = new Date();
let inserted = 0, updated = 0;
for (const doc of docs) {
  const { createBy, ...rest } = doc;
  delete rest._id;
  delete rest.createAt;
  rest.updateAt = now;
  const r = db.getCollection("Datafastprocess").updateOne(
    { processName: doc.processName },
    { $set: rest, $setOnInsert: { createAt: now, createBy: createBy || rest.updateBy } },
    { upsert: true }
  );
  if (r.upsertedCount) inserted++; else updated++;
  print(`  Datafastprocess ${r.upsertedCount ? "insertado" : "actualizado"}: ${doc.processName}`);
}
print(`  Datafastprocess: ${inserted} insertado(s), ${updated} actualizado(s) en la base ${db.getName()}`);
