/**
 * test_errorhandler_metricas.js - Prueba de MongoDB_UpdateMetricsFailed del ErrorHandler (R-EH3 y R-EH4).
 *
 * Ejecuta el pipeline REAL del workflow (leido de workflows/core/dataFAST_ErrorHandler.json, con las
 * expresiones de n8n resueltas) sobre la coleccion temporal zz_probe_eh_metrics de la base de desarrollo
 * (MONGODB_URI + MONGODB_DATABASE de .env) y la borra al terminar. Comprueba:
 *   - R-EH3: la metrica conserva los campos de modulo y de reintento;
 *   - R-EH4: un errorMessage con comillas, salto de linea, "$" inicial y llaves se guarda intacto.
 *
 * Uso: node tests/validacion_repo/test_errorhandler_metricas.js
 */
const fs=require("fs");
const path=require("path");
const lib=require("../simulacion/lib");
const env=lib.readEnv();
const wf=JSON.parse(fs.readFileSync(path.join(__dirname,"..","..","workflows","core","dataFAST_ErrorHandler.json"),"utf8"));
const node=wf.nodes.find(n=>n.name==="MongoDB_UpdateMetricsFailed");
const MSG='fallo "con comillas"\ny salto $y {{x}} \\ barra';
const ctx={Code_BuildSeal:{processCustomId:"pc-eh"},Code_AnalyzeExecution:{failedWorkflowName:'dataFAST_operations_zz "x"',lastNodeExecuted:"Nodo $raro",errorMessage:MSG}};
const $=(n)=>({all:()=>[{json:ctx[n]}],first:()=>({json:ctx[n]})});
let q=node.parameters.query.slice(1);
q=q.replace(/\{\{([\s\S]*?)\}\}/g,(_,e)=>String(new Function("$","$json","$workflow","return ("+e+")")($,{}, {name:"dataFAST_ErrorHandler"})));
const TMP="zz_probe_eh_metrics";
q=q.replace(/"into": "Datafastprocessmetrics"/,`"into": "${TMP}"`);
const pipeline=JSON.parse(q);
const script=`
const T=db.getCollection(${JSON.stringify(TMP)}); T.drop();
T.createIndex({processName:1},{unique:true});
const old=new Date(Date.now()-60000);
T.insertOne({processName:"zz_proc_eh",currentStatus:"RUNNING",currentProcessCustomId:"pc-eh",currentStartTimestamp:old,endTimestamp:null,
 totalExecutionsCount:5,totalSuccessCount:3,totalFailedCount:1,totalDurationSecondsSum:100.5,averageDurationSeconds:33.5,
 lastSuccessfulExecution:{endTimestamp:old,operationDate:old},errorsHistory:[{message:"previo"}],createdAt:old,createdAtDate:old,updatedAt:old,updatedAtDate:old,updatedBy:"x",
 moduleName:"zz_mod",moduleStage:NumberInt(2),moduleExecutionId:"mex-1",n8nModuleExecutionId:"123",totalRetriesCount:NumberInt(2),retryHistory:[{retryNumber:1}]});
const before=T.findOne({});
T.aggregate(${JSON.stringify(pipeline)}).toArray();
const after=T.findOne({processName:"zz_proc_eh"});
const out={n:T.countDocuments({}), sameId:String(before._id)===String(after._id), after:{currentStatus:after.currentStatus,moduleName:after.moduleName,moduleStage:after.moduleStage,moduleExecutionId:after.moduleExecutionId,totalRetriesCount:after.totalRetriesCount,retryHistory:after.retryHistory,totalFailedCount:after.totalFailedCount,totalSuccessCount:after.totalSuccessCount,averageDurationSeconds:after.averageDurationSeconds,createdAt:after.createdAt.getTime()===before.createdAt.getTime(),endTimestampType:typeof after.endTimestamp,errs:after.errorsHistory,lastDur:after.lastExecutionDurationSeconds,updatedBy:after.updatedBy}};
T.drop(); print(EJSON.stringify(out,{relaxed:true}));`;
const r=lib.mongoJson(env,script);
const a=r.after, last=a.errs[a.errs.length-1];
const ck=(d,ok,x)=>console.log((ok?"✔ ":"✘ ")+d+(x!==undefined?" -> "+x:""));
ck("un solo documento y mismo _id (merge reemplaza sin duplicar)",r.n===1&&r.sameId);
ck("R-EH3: conserva moduleName/moduleStage/moduleExecutionId",a.moduleName==="zz_mod"&&a.moduleStage===2&&a.moduleExecutionId==="mex-1",`${a.moduleName}/${a.moduleStage}/${a.moduleExecutionId}`);
ck("R-EH3: conserva totalRetriesCount y retryHistory",a.totalRetriesCount===2&&a.retryHistory.length===1);
ck("estado FAILED, totalFailedCount +1 y exitos/promedio intactos",a.currentStatus==="FAILED"&&a.totalFailedCount===2&&a.totalSuccessCount===3&&a.averageDurationSeconds===33.5);
ck("createdAt no se pisa",a.createdAt===true);
ck("lastExecutionDurationSeconds ~60 s",a.lastDur>55&&a.lastDur<75,a.lastDur);
ck("R-EH4: el mensaje con comillas, salto, $ y llaves se guarda intacto",last.message===MSG,JSON.stringify(last.message));
ck("R-EH4: operationName y nodeName con comillas/$ intactos",last.operationName==='dataFAST_operations_zz "x"'&&last.nodeName==="Nodo $raro",`${last.operationName} | ${last.nodeName}`);
ck("errorsHistory conserva la entrada previa y agrega una",a.errs.length===2&&a.errs[0].message==="previo");
