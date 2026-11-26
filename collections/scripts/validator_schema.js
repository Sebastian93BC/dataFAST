/**
 * Deriva el $jsonSchema que se aplica como validador en MongoDB a partir del
 * schema de collections/schemas/.
 *
 * Los schemas documentan el contrato completo y lo usan otros scripts
 * (generate_process_json.js valida la planilla con su `required` y
 * generate_model.js marca los campos obligatorios en la UI). En la base, en
 * cambio, no todos los workflows escriben todos los campos en cada escritura.
 * Por eso el validador (D17, ampliado en D20) solo exige:
 *   - `_id`, si el schema lo pide;
 *   - los campos de los indices unicos de indexes.manifest.json (la clave
 *     funcional de la coleccion), con su tipo.
 * El resto de campos no se valida en la base (D20): MongoDB es de esquema
 * flexible. Las reglas condicionales (anyOf / oneOf / allOf, p. ej. la regla
 * batch de Datafastprocess) se conservan tal cual.
 *
 * Lo usan generate_validators.js y generate_setup.js.
 */

const COMBINATORS = new Set(["anyOf", "oneOf", "allOf", "not"]);

function uniqueKeyFields(indexes) {
  const fields = [];
  for (const ix of indexes || []) {
    if (!ix || !ix.key || !(ix.options && ix.options.unique)) continue;
    for (const field of Object.keys(ix.key)) {
      if (!fields.includes(field)) fields.push(field);
    }
  }
  return fields;
}

// Quita `required` de los subschemas de properties / items, sin entrar en los
// combinadores (anyOf, ...), cuyas reglas se conservan.
function stripNestedRequired(node) {
  if (Array.isArray(node)) {
    node.forEach(stripNestedRequired);
    return;
  }
  if (!node || typeof node !== "object") return;
  for (const [key, value] of Object.entries(node)) {
    if (COMBINATORS.has(key)) continue;
    if (key === "properties" && value && typeof value === "object") {
      for (const sub of Object.values(value)) {
        if (sub && typeof sub === "object") {
          delete sub.required;
          stripNestedRequired(sub);
        }
      }
    } else if (key === "items" && value && typeof value === "object") {
      for (const sub of Array.isArray(value) ? value : [value]) {
        if (sub && typeof sub === "object") {
          delete sub.required;
          stripNestedRequired(sub);
        }
      }
    }
  }
}

function buildValidatorSchema(jsonSchema, indexes) {
  // D20: validador minimo. MongoDB es de esquema flexible: en la base solo se exige _id y la clave
  // unica (presencia y tipo de esos campos). El resto de campos no se valida en la base; sus tipos
  // quedan documentados en collections/schemas/ (generador de procesos, UI y diccionario).
  // Se conservan las reglas condicionales (anyOf / oneOf / allOf), p. ej. la regla batch de Datafastprocess.
  const original = Array.isArray(jsonSchema.required) ? jsonSchema.required : [];
  const required = [];
  if (original.includes("_id")) required.push("_id");
  for (const field of uniqueKeyFields(indexes)) {
    if (!required.includes(field)) required.push(field);
  }
  const schema = { bsonType: jsonSchema.bsonType || "object" };
  if (required.length > 0) schema.required = required;
  const props = {};
  for (const field of required) {
    if (field === "_id") continue;
    const spec = (jsonSchema.properties || {})[field];
    if (spec && spec.bsonType) props[field] = { bsonType: spec.bsonType };
  }
  if (Object.keys(props).length) schema.properties = props;
  for (const key of COMBINATORS) {
    if (jsonSchema[key] !== undefined) schema[key] = JSON.parse(JSON.stringify(jsonSchema[key]));
  }
  stripNestedRequired(schema);
  const allProps = Object.keys(jsonSchema.properties || {});
  return { schema, required, droppedRequired: original.filter((f) => !required.includes(f)), unvalidated: allProps.filter((f) => !props[f]) };
}

module.exports = { buildValidatorSchema, uniqueKeyFields };
