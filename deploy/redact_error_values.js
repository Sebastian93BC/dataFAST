/**
 * redact_error_values.js — quita los valores rechazados que el ErrorHandler guardó antes de FILAS-Y-HUERFANOS (P2, D30)
 * en la base de control de un proyecto. Lo lanza `deploy.py --redact-error-values [--yes]`; lo ejecuta una persona.
 *
 * Antes de la decisión D30, el ErrorHandler copiaba el valor que el validador rechazó (consideredValue/consideredValues
 * de errInfo), que puede ser un dato personal del cliente, en:
 *   - Datafastoperationlogs: errorMessage («…, valor <JSON>, …») y errorDetails (errInfo entero, texto JSON), y lo mismo
 *     en errorHistory[] tras un reintento;
 *   - Datafastprocessmetrics: errorsHistory[].message, que copia el errorMessage.
 * Este script deja esos textos como los escribe hoy el ErrorHandler: sin «, valor …» en los mensajes y con
 * "<omitido>" en lugar de consideredValue/consideredValues en errorDetails.
 *
 * Solo documentos con el projectCode del proyecto. Sin APPLY solo cuenta. Nunca imprime un valor. Nunca borra un
 * documento: cada updateOne filtra por _id y por los textos que leyó, así que no pisa lo que cambie mientras tanto.
 *
 * Constantes que pone deploy.py antes del --file: PROJECT_CODE (texto) y APPLY (booleano). `db` es la base de control.
 * Imprime una línea `REDACT_REPORT <json>` con los conteos.
 */

const OMITTED = "<omitido>";
// Lo que añadía el ErrorHandler detrás del error de MongoDB: « · documento _id …: <reglas>»
const ERRINFO_MARK = " · documento _id ";

/** Fin del valor JSON que empieza en s[i] (o s.length si el texto se corta antes). */
function jsonEnd(s, i) {
  const c = s[i];
  if (c === '"') {
    for (let j = i + 1; j < s.length; j++) {
      if (s[j] === "\\") { j++; continue; }
      if (s[j] === '"') return j + 1;
    }
    return s.length;
  }
  if (c === "{" || c === "[") {
    let depth = 0;
    for (let j = i; j < s.length; j++) {
      const d = s[j];
      if (d === '"') { j = jsonEnd(s, j) - 1; continue; }
      if (d === "{" || d === "[") depth++;
      else if (d === "}" || d === "]") { depth--; if (depth === 0) return j + 1; }
    }
    return s.length;
  }
  let j = i;
  while (j < s.length && !/[,)}\]]/.test(s[j])) j++;
  return j;
}

/** Un mensaje sin «, valor <JSON>»: solo en la parte que añadía el ErrorHandler. */
function redactMessage(msg) {
  if (typeof msg !== "string") return msg;
  const at = msg.indexOf(ERRINFO_MARK);
  if (at < 0) return msg;
  let head = msg.slice(0, at), s = msg.slice(at), out = "", k;
  while ((k = s.indexOf(", valor ")) >= 0) {
    out += s.slice(0, k);
    s = s.slice(jsonEnd(s, k + 8));
  }
  return head + out + s;
}

/** Un objeto con consideredValue/consideredValues cambiados por "<omitido>", a cualquier profundidad. */
function redactObject(o) {
  if (Array.isArray(o)) return o.map(redactObject);
  if (!o || typeof o !== "object") return o;
  const r = {};
  for (const k of Object.keys(o)) r[k] = (k === "consideredValue" || k === "consideredValues") ? OMITTED : redactObject(o[k]);
  return r;
}

/** errorDetails (texto JSON). Si se cortó a 8000 caracteres y no se puede leer, se sustituye sobre el texto. */
function redactDetails(text) {
  if (typeof text !== "string" || !/"considered(Value|Values)"\s*:/.test(text)) return text;
  try {
    return JSON.stringify(redactObject(JSON.parse(text)));
  } catch (e) {
    let s = text, out = "", m;
    const re = /"considered(?:Value|Values)"\s*:\s*/;
    while ((m = re.exec(s))) {
      const start = m.index + m[0].length;
      if (s.slice(start, start + OMITTED.length + 2) === JSON.stringify(OMITTED)) {
        out += s.slice(0, start + OMITTED.length + 2); s = s.slice(start + OMITTED.length + 2); continue;
      }
      out += s.slice(0, start) + JSON.stringify(OMITTED);
      s = s.slice(jsonEnd(s, start));
    }
    return out + s;
  }
}

const report = { projectCode: PROJECT_CODE, apply: Boolean(APPLY), collections: {} };

function redactCollection(collection, fields) {
  const coll = db.getCollection(collection);
  const r = { documents: 0, toChange: 0, changed: 0, skippedConcurrent: 0, fields: {} };
  const projection = { _id: 1 };
  fields.forEach((f) => { projection[f.name] = 1; });
  coll.find({ projectCode: PROJECT_CODE }, projection).forEach((doc) => {
    r.documents++;
    const set = {}, filter = { _id: doc._id };
    for (const f of fields) {
      if (doc[f.name] === undefined || doc[f.name] === null) continue;
      const after = f.redact(doc[f.name]);
      if (JSON.stringify(after) !== JSON.stringify(doc[f.name])) {
        set[f.name] = after;
        filter[f.name] = doc[f.name];
        r.fields[f.name] = (r.fields[f.name] || 0) + 1;
      }
    }
    if (!Object.keys(set).length) return;
    r.toChange++;
    if (!APPLY) return;
    const res = coll.updateOne(filter, { $set: set });
    if (res.modifiedCount === 1) r.changed++;
    else r.skippedConcurrent++;
  });
  report.collections[collection] = r;
}

const historyEntry = (h) => (h && typeof h === "object"
  ? Object.assign({}, h, h.errorMessage !== undefined ? { errorMessage: redactMessage(h.errorMessage) } : {},
                  h.errorDetails !== undefined ? { errorDetails: redactDetails(h.errorDetails) } : {})
  : h);

redactCollection("Datafastoperationlogs", [
  { name: "errorMessage", redact: redactMessage },
  { name: "errorDetails", redact: redactDetails },
  { name: "errorHistory", redact: (a) => (Array.isArray(a) ? a.map(historyEntry) : a) },
]);
redactCollection("Datafastprocessmetrics", [
  { name: "errorsHistory", redact: (a) => (Array.isArray(a)
    ? a.map((h) => (h && typeof h === "object" && h.message !== undefined ? Object.assign({}, h, { message: redactMessage(h.message) }) : h))
    : a) },
]);

for (const [c, r] of Object.entries(report.collections)) {
  const what = Object.entries(r.fields).map(([f, n]) => `${f}: ${n}`).join(", ") || "nada";
  print(`  ${c}: ${r.documents} documentos de ${PROJECT_CODE}; con valores: ${r.toChange} (${what})`
        + (APPLY ? `; limpiados: ${r.changed}${r.skippedConcurrent ? `; cambiaron mientras tanto, sin tocar: ${r.skippedConcurrent} (repite)` : ""}` : ""));
}
print("REDACT_REPORT " + JSON.stringify(report));
