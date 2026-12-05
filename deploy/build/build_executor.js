/**
 * Genera el JSON del workflow ejecutor de un proceso:
 *   dataFAST_operations_<processName>_v<version>
 *
 * La logica viene del nodo built_workflow del antiguo workflow
 * Sidis_dataFast_Sync_Blueprint (eliminado); se conserva tal cual, solo envuelta
 * en funcion para ejecutarse fuera de n8n. El JSON resultante se importa a n8n a mano
 * (Workflows > Import from file) o lo despliega deploy/deploy.py. Lo llaman generate_process_json.js
 * y build_project.js.
 *
 * Con options.deterministic los ids de nodo salen de un hash del processName (mismo blueprint,
 * mismo JSON), para que build_project.js --check pueda comparar lo versionado con lo regenerado.
 *
 * Nombre: <módulo>_<proceso>; con options.projectCode (build_project.js, decisión T51 de la plantilla),
 * <PROJECT_CODE>_<módulo>_<proceso>. El código solo va en el nombre: la ruta del webhook sigue siendo el processName.
 *
 * Set_RunDate (CABECERA-GENERADOR): entre MongoDB_UpdateToRunning y el Switch, da D, la fecha de la corrida, desde
 * operationConfig.operationSpecificDate del log (el día en UTC, a las 00:00). El nodo de cada operación la lee con
 * $('Set_RunDate').first().json.D. Con options.priorNodes, la rama de la operación lleva antes sus nodos previos: su
 * borrado previo, o en una compuesta las piezas anteriores con los suyos (AJUSTES-PILOTO, P3); un nodo o una cadena.
 */

const crypto = require("crypto");

function buildWorkflowOutput(inputDoc, credentials, options = {}) {
  const $input = { first: () => ({ json: inputDoc }) };
// 1. Desempaquetar de forma segura el documento maestro de Datafastprocess
const blueprint = $input.first().json;

const processName = blueprint.processName;
const moduleName = blueprint.moduleName || "DefaultModule";
const version = blueprint.version || 1;
const operations = blueprint.operations || [];
const N = operations.length;

// Utilitario para generar IDs de nodo únicos compatibles con el formato nativo de n8n
let idCounter = 0;
function generateN8nId() {
  if (options.deterministic) {
    const h = crypto.createHash("sha256").update(`${moduleName}/${processName}#${idCounter++}`).digest("hex");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${"89ab"[parseInt(h[16], 16) & 3]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

// 2. Declaración de Identificadores de Infraestructura Fijos
const webhookId = generateN8nId();
const webhookHookId = generateN8nId();
const respondId = generateN8nId();
const prepRunningId = generateN8nId();
const mongoRunningId = generateN8nId();
const switchId = generateN8nId();
const calcDurationId = generateN8nId();
const mongoCompletedId = generateN8nId();
const unroutedCodeId = generateN8nId();
const unroutedMongoId = generateN8nId();
const runDateId = generateN8nId();
const runDateAssignId = generateN8nId();

// Columnas del lienzo: el Switch, los nodos previos (si alguna operación los tiene), la operación y el cierre del log
const priorNodes = options.priorNodes || {};
const chainOf = (name) => { const p = priorNodes[name]; return !p ? [] : Array.isArray(p) ? p : [p]; };
const longest = Math.max(0, ...operations.map((op) => chainOf(op.operationName).length));
const X_SWITCH = 2120;
const X_PRIOR = 2400;
const X_OP = X_PRIOR + 240 * longest;
const X_DURATION = X_OP + 240;

const instanceId = "7b9f51c8c39f06d251205ec27e32f910984f59469ae5a191564680e513534c03";

// Referencia a la credencial MongoDB de n8n: la de ejemplo; el despliegue la cambia por la del ambiente
const mongoCredentials = { mongoDb: credentials.mongoDb };

// 3. Inicialización de los Nodos Estáticos Universales del Ciclo de Vida
const nodes = [
  {
    "parameters": { "httpMethod": "POST", "path": `${processName}`, "responseMode": "responseNode", "options": {} },
    "type": "n8n-nodes-base.webhook", "typeVersion": 2, "position": [1000, 760], "id": webhookId,
    "name": "Webhook_ReceiveSingleOp", "webhookId": webhookHookId
  },
  {
    "parameters": { "respondWith": "json", "responseBody": "={\n  \"n8nExecutionId\": \"{{ $execution.id }}\"\n}", "options": { "responseCode": 200 } },
    "type": "n8n-nodes-base.respondToWebhook", "typeVersion": 1.1, "position": [1240, 760], "id": respondId,
    "name": "Respond_ReturnExecutionId", "alwaysOutputData": true
  },
  {
    // [FIX 12] El ejecutor graba su propio n8nExecutionId al arrancar, antes de cualquier nodo que pueda fallar
    "parameters": { "jsCode": "const config = $input.first().json.body;\nconst now = new Date().toISOString();\n\nreturn {\n  json: {\n    _id: config._id,\n    operationConfig: config,\n    status: \"RUNNING\",\n    startTimestamp: now,\n    updatedAt: now,\n    n8nExecutionId: $execution.id\n  }\n};" },
    "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [1460, 760], "id": prepRunningId, "name": "Code_PrepareRunning"
  },
  {
    "parameters": {
      "operation": "update", "collection": "Datafastoperationlogs", "updateKey": "_id",
      "fields": "status,updatedAt,startTimestamp,n8nExecutionId",  // [FIX 12] + n8nExecutionId
      "options": { "dateFields": "updatedAt,startTimestamp", "useDotNotation": true }
    },
    "type": "n8n-nodes-base.mongoDb", "typeVersion": 1.1, "position": [1680, 760], "id": mongoRunningId,
    "name": "MongoDB_UpdateToRunning", "credentials": mongoCredentials
  },
  {
    "parameters": { "rules": { "values": [] }, "options": { "fallbackOutput": "extra" } },
    "type": "n8n-nodes-base.switch", "typeVersion": 3.2, "position": [X_SWITCH, 740], "id": switchId, "name": "Switch_RouteOperation"
  },
  runDateNode("={{ isNaN(new Date($('Code_PrepareRunning').first().json.operationConfig.operationSpecificDate)) ? '' : new Date($('Code_PrepareRunning').first().json.operationConfig.operationSpecificDate).toISOString().slice(0, 10) + 'T00:00:00.000Z' }}",
    [1900, 760], runDateId, runDateAssignId),
  {
    "parameters": { "jsCode": "// Recuperación segura de contexto absoluto\nconst startIso = $('Code_PrepareRunning').first().json.startTimestamp;\nconst configId = $('Code_PrepareRunning').first().json._id;\n\nconst startTime = new Date(startIso).getTime();\nconst endTime = new Date().getTime();\n\nconst durationSeconds = (endTime - startTime) / 1000;\n\nreturn {\n  json: {\n    _id: configId,\n    status: \"COMPLETED\",\n    endTimestamp: new Date(endTime).toISOString(),\n    durationSeconds: durationSeconds,\n    updatedAt: new Date(endTime).toISOString()\n  }\n};" },
    "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [X_DURATION, 760], "id": calcDurationId, "name": "Code_CalculateDuration"
  },
  {
    "parameters": { "operation": "update", "collection": "Datafastoperationlogs", "updateKey": "_id", "fields": "status,endTimestamp,durationSeconds,updatedAt", "options": { "dateFields": "endTimestamp,updatedAt" } },
    "type": "n8n-nodes-base.mongoDb", "typeVersion": 1.1, "position": [X_DURATION + 220, 760], "id": mongoCompletedId,
    "name": "MongoDB_UpdateToCompleted", "credentials": mongoCredentials
  }
];

// [FIX 4] Nodos estáticos de la red de seguridad (operación sin ruta -> FAILED)
const unroutedY = 740 + Math.round(((N - 1) / 2) * 160) + 200;

nodes.push({
  "parameters": { "jsCode": "const cfg = $('Code_PrepareRunning').first().json;\nconst now = new Date().toISOString();\n\nreturn {\n  json: {\n    _id: cfg._id,\n    status: \"FAILED\",\n    errorMessage: \"operationName sin ruta en el ejecutor: \" + cfg.operationConfig.operationName,\n    updatedAt: now\n  }\n};" },
  "type": "n8n-nodes-base.code", "typeVersion": 2, "position": [X_PRIOR, unroutedY], "id": unroutedCodeId, "name": "Code_UnroutedFailure"
});
nodes.push({
  "parameters": { "operation": "update", "collection": "Datafastoperationlogs", "updateKey": "_id", "fields": "status,errorMessage,updatedAt", "options": { "dateFields": "updatedAt" } },
  "type": "n8n-nodes-base.mongoDb", "typeVersion": 1.1, "position": [X_PRIOR + 220, unroutedY], "id": unroutedMongoId,
  "name": "MongoDB_MarkUnrouted", "credentials": mongoCredentials
});

// 4. Mapa de Conexiones Base Estáticas
const connections = {
  "Webhook_ReceiveSingleOp": { "main": [[{ "node": "Respond_ReturnExecutionId", "type": "main", "index": 0 }]] },
  "Respond_ReturnExecutionId": { "main": [[{ "node": "Code_PrepareRunning", "type": "main", "index": 0 }]] },
  "Code_PrepareRunning": { "main": [[{ "node": "MongoDB_UpdateToRunning", "type": "main", "index": 0 }]] },
  "MongoDB_UpdateToRunning": { "main": [[{ "node": "Set_RunDate", "type": "main", "index": 0 }]] },
  "Set_RunDate": { "main": [[{ "node": "Switch_RouteOperation", "type": "main", "index": 0 }]] },
  "Switch_RouteOperation": { "main": [] },
  "Code_CalculateDuration": { "main": [[{ "node": "MongoDB_UpdateToCompleted", "type": "main", "index": 0 }]] },
  "Code_UnroutedFailure": { "main": [[{ "node": "MongoDB_MarkUnrouted", "type": "main", "index": 0 }]] }
};

const switchNodeRef = nodes.find(n => n.name === "Switch_RouteOperation");

// 5. Inyección de Sub-Operaciones: el nodo de la operación (OPERACIONES-N8N, desde operations/mongo/ por
// adapt_operation.js) o, si todavía no se adapta, el nodo vacío de siempre
const operationNodes = options.operationNodes || {};
operations.forEach((op, index) => {
  const opNode = operationNodes[op.operationName];
  const noOpName = opNode ? opNode.name : `NoOp_${op.operationName}_${op.operationType}`;
  const noOpId = generateN8nId();
  const fixedX = X_OP;
  const computedY = 740 + Math.round((index - (N - 1) / 2) * 160);

  switchNodeRef.parameters.rules.values.push({
    "conditions": {
      "options": { "caseSensitive": true, "leftValue": "", "typeValidation": "strict", "version": 2 },
      "conditions": [ { "id": generateN8nId(), "leftValue": "={{ $('Code_PrepareRunning').item.json.operationConfig.operationName }}", "rightValue": op.operationName, "operator": { "type": "string", "operation": "equals" } } ],
      "combinator": "and"
    },
    "renameOutput": true, "outputKey": op.operationName
  });
  if (opNode) nodes.push({ ...JSON.parse(JSON.stringify(opNode)), "position": [fixedX, computedY], "id": noOpId });
  else nodes.push({ "parameters": {}, "type": "n8n-nodes-base.noOp", "typeVersion": 1, "position": [fixedX, computedY], "id": noOpId, "name": noOpName });
  // Nodos previos (CABECERA-GENERADOR, AJUSTES-PILOTO): el Switch entra al primero y cada uno al siguiente
  const chain = opNode ? chainOf(op.operationName) : [];
  chain.forEach((prior, k) => {
    nodes.push({ ...JSON.parse(JSON.stringify(prior)), "position": [X_PRIOR + 240 * k, computedY], "id": generateN8nId() });
    connections[prior.name] = { "main": [[{ "node": k + 1 < chain.length ? chain[k + 1].name : noOpName, "type": "main", "index": 0 }]] };
  });
  const entry = chain.length ? chain[0].name : noOpName;
  connections["Switch_RouteOperation"].main.push([{ "node": entry, "type": "main", "index": 0 }]);
  connections[noOpName] = { "main": [[{ "node": "Code_CalculateDuration", "type": "main", "index": 0 }]] };
});

// [FIX 4] Salida EXTRA del Switch (después de las N rutas)
connections["Switch_RouteOperation"].main.push([{ "node": "Code_UnroutedFailure", "type": "main", "index": 0 }]);

// 6. Payload Final
return {
  json: {
    name: workflowName(options.projectCode, moduleName, processName),
    active: true,
    nodes: nodes,
    connections: connections,
    pinData: {},
    settings: { "executionOrder": "v1", "saveDataErrorExecution": "all", "saveDataSuccessExecution": "all", "saveManualExecutions": true, "saveExecutionProgress": true, "callerPolicy": "workflowsFromSameOwner", "executionTimeout": -1, "errorWorkflow": "AbgAI4dfkto9XyCU" },
    meta: { "templateCredsSetupCompleted": true, "instanceId": instanceId }
  }
};
}

/** Nodo Set_RunDate: D, la fecha de la corrida (texto ISO), que el nodo de la operación lee con $dateFromString. */
function runDateNode(value, position, id, assignmentId) {
  return {
    "parameters": { "assignments": { "assignments": [{ "id": assignmentId, "name": "D", "value": value, "type": "string" }] }, "options": {} },
    "type": "n8n-nodes-base.set", "typeVersion": 3.4, "position": position, "id": id, "name": "Set_RunDate"
  };
}

/** Nombre del workflow de un proceso: <PROJECT_CODE>_<módulo>_<proceso>, o sin código (T51). */
function workflowName(projectCode, moduleName, processName) {
  return `${projectCode ? projectCode + "_" : ""}${moduleName || "DefaultModule"}_${processName}`;
}

function buildExecutorWorkflow(blueprint, credentials, options) {
  return buildWorkflowOutput(blueprint, credentials, options).json;
}

/**
 * Workflow de prueba de una operación (OPERACIONES-N8N): disparador manual + el mismo nodo que lleva el
 * ejecutor, para probar la operación sola en n8n antes de desplegar el proceso. Sin errorWorkflow: no hay log
 * que sellar. Ids deterministas (build_project.js --check). Nombre: el del ejecutor + _test_<operación>.
 * CABECERA-GENERADOR: si la operación declara D, lleva Set_RunDate con su fecha de ejemplo (se cambia en n8n
 * antes de Test workflow); si tiene borrado previo, también lo lleva, como en el ejecutor (decisión del usuario).
 * options: { projectCode, prior (un nodo o la cadena de nodos previos), runDate }.
 */
function buildOperationTestWorkflow(blueprint, opNode, operationName, options = {}) {
  const key = `${blueprint.moduleName || "DefaultModule"}/${blueprint.processName}/test/${operationName}`;
  let n = 0;
  const id = () => {
    const h = crypto.createHash("sha256").update(`${key}#${n++}`).digest("hex");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${"89ab"[parseInt(h[16], 16) & 3]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
  };
  const trigger = { parameters: {}, type: "n8n-nodes-base.manualTrigger", typeVersion: 1, position: [0, 0], id: id(), name: "Trigger_Manual" };
  const node = { ...JSON.parse(JSON.stringify(opNode)), position: [240, 0], id: id() };
  const chain = [trigger];
  if (options.runDate) chain.push(runDateNode(options.runDate, [0, 0], id(), id()));
  const priors = !options.prior ? [] : Array.isArray(options.prior) ? options.prior : [options.prior];
  for (const p of priors) chain.push({ ...JSON.parse(JSON.stringify(p)), position: [0, 0], id: id() });
  chain.push(node);
  chain.forEach((n, i) => { n.position = [i * 240, 0]; });
  const connections = {};
  for (let i = 0; i < chain.length - 1; i++) connections[chain[i].name] = { main: [[{ node: chain[i + 1].name, type: "main", index: 0 }]] };
  return {
    name: `${workflowName(options.projectCode, blueprint.moduleName, blueprint.processName)}_test_${operationName}`,
    active: false,
    nodes: chain,
    connections,
    pinData: {},
    settings: { executionOrder: "v1", saveManualExecutions: true },
    meta: { templateCredsSetupCompleted: true },
  };
}

module.exports = { buildExecutorWorkflow, buildOperationTestWorkflow, workflowName };
