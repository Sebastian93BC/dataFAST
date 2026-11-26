/**
 * seed_test_process.js — Blueprint de prueba para tests/validacion_repo/PLAN_DE_PRUEBAS.md.
 *
 * Solo para ambiente de DESARROLLO. Lo ejecuta el usuario; este archivo no se ejecuta solo.
 *
 * Por qué processName = "webhook-process": el splitter llama a
 *   https://<n8n>/webhook/<processName>
 * y el workflow ejecutor de demostración (dataFAST_operations) escucha en el path
 * "webhook-process". Si tu ejecutor de pruebas usa otro path, cambia TEST_PROCESS_NAME.
 *
 * USO EN MONGOSH DE COMPASS (consola _MONGOSH):
 *   1. Selecciona la base de desarrollo (el script imprime su nombre).
 *   2. Cambia MODE: "seed_ok" | "seed_fail" | "cleanup".
 *   3. Copia y pega TODO el archivo y presiona Enter. Se puede repetir.
 *
 * Alternativa: mongosh "$DATAFAST_MONGO_URI" --quiet --file tests/validacion_repo/seed_test_process.js
 *
 * Modos:
 *   seed_ok   Blueprint feliz: op1, op2 (2 sub-operaciones), op3 (ruta del nodo `error`), op4, op5 inactiva.
 *   seed_fail Blueprint con un fallo lógico: op1 OK, op9_sin_ruta (el Switch no la conoce -> FAILED), op10 depende de op9.
 *   cleanup   Borra el blueprint, los logs (triggeredBy /^test_val/) y las métricas de esas corridas.
 *
 * Seguridad: si ya existe un blueprint o una métrica NO de prueba con ese processName, aborta.
 * Todo lo que crea lleva isTestData:true. Los payloads deben usar triggeredBy "test_val_<ID>".
 * Sin líneas en blanco: se puede pegar varias veces en Compass.
 */
var MODE = "seed_ok"; // <-- CAMBIAR AQUI: "seed_ok" | "seed_fail" | "cleanup"
var TEST_PROCESS_NAME = "webhook-process";
print("[info] Base de datos activa: " + db.getName() + "  |  MODE=" + MODE + "  |  processName=" + TEST_PROCESS_NAME);
function op(name, deps, par, retry, active) {
  return { operationName: name, operationType: "code", processStage: NumberInt(1), dependencies: deps, parallelBatchCount: NumberInt(par), retryAttempts: NumberInt(retry), isActive: active };
}
function blueprintOps(mode) {
  if (mode === "seed_fail") {
    return [ op("op1_descarga_ventas_fisicas", [], 1, 2, true), op("op9_sin_ruta", ["op1_descarga_ventas_fisicas"], 1, 1, true), op("op10_dependiente", ["op9_sin_ruta"], 1, 1, true) ];
  }
  return [
    op("op1_descarga_ventas_fisicas", [], 1, 2, true),
    op("op2_descarga_ventas_online", [], 2, 2, true),
    op("op3_transformacion_consolidada", ["op1_descarga_ventas_fisicas", "op2_descarga_ventas_online"], 1, 2, true),
    op("op4_calculo_kpis", ["op1_descarga_ventas_fisicas"], 1, 2, true),
    op("op5_inactiva", ["op4_calculo_kpis"], 1, 0, false)
  ];
}
function testProcessIds() {
  return db.Datafastoperationlogs.distinct("processCustomId", { processName: TEST_PROCESS_NAME, triggeredBy: /^test_val/ });
}
function cleanup() {
  const ids = testProcessIds();
  const m = db.Datafastprocessmetrics.deleteMany({ processName: TEST_PROCESS_NAME, currentProcessCustomId: { $in: ids } });
  print("[cleanup] Datafastprocessmetrics (de corridas de prueba): " + m.deletedCount);
  const l = db.Datafastoperationlogs.deleteMany({ processName: TEST_PROCESS_NAME, triggeredBy: /^test_val/ });
  print("[cleanup] Datafastoperationlogs: " + l.deletedCount);
  const b = db.Datafastprocess.deleteMany({ processName: TEST_PROCESS_NAME, isTestData: true });
  print("[cleanup] Datafastprocess: " + b.deletedCount);
  const left = db.Datafastprocessmetrics.countDocuments({ processName: TEST_PROCESS_NAME });
  if (left > 0) { print("[aviso] Quedan " + left + " metrica(s) de " + TEST_PROCESS_NAME + " que NO son de una corrida de prueba (o fueron sobrescritas). Revisalas a mano."); }
  print("[cleanup] OK");
}
function seed(mode) {
  const realBlueprint = db.Datafastprocess.findOne({ processName: TEST_PROCESS_NAME, isTestData: { $ne: true } });
  if (realBlueprint) { print("[ABORTADO] Ya existe un blueprint real con processName=" + TEST_PROCESS_NAME + ". Cambia TEST_PROCESS_NAME."); return; }
  const realMetric = db.Datafastprocessmetrics.findOne({ processName: TEST_PROCESS_NAME });
  const ids = testProcessIds();
  if (realMetric && ids.indexOf(realMetric.currentProcessCustomId) === -1) { print("[ABORTADO] Existe una metrica de " + TEST_PROCESS_NAME + " que no es de una corrida de prueba. Cambia TEST_PROCESS_NAME."); return; }
  db.Datafastprocess.replaceOne(
    { processName: TEST_PROCESS_NAME },
    {
      processName: TEST_PROCESS_NAME,
      processType: "Standard",
      moduleName: "test_val",
      moduleStage: NumberInt(1),
      processDescription: "Blueprint de prueba (" + mode + ") para tests/validacion_repo.",
      operations: blueprintOps(mode),
      version: NumberInt(1),
      isTestData: true,
      createAt: new Date(),
      createBy: "seed_test_process",
      updateAt: new Date(),
      updateBy: "seed_test_process"
    },
    { upsert: true }
  );
  print("[seed] Blueprint " + mode + " listo. Operaciones:");
  printjson(db.Datafastprocess.findOne({ processName: TEST_PROCESS_NAME }, { _id: 0, "operations.operationName": 1, "operations.dependencies": 1, "operations.parallelBatchCount": 1, "operations.isActive": 1 }));
  print("[seed] OK. Siguiente paso: lanzar el caso desde PLAN_DE_PRUEBAS.md (triggeredBy = test_val_<ID>).");
}
if (MODE === "cleanup") { cleanup(); }
else if (MODE === "seed_ok" || MODE === "seed_fail") { seed(MODE); }
else { print("[error] MODE invalido: " + MODE + " (usar seed_ok | seed_fail | cleanup)"); }
