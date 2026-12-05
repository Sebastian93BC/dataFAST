/**
 * compose_operation.js — una operación compuesta (operations/mongo/NN_nombre/ con piezas a_<nombre>.mongodb,
 * b_<nombre>.mongodb…) en n8n: un nodo por pieza, en cadena (plan AJUSTES-PILOTO, P3; I6 y D4 del backlog).
 *
 * Especificación: el script compose_00_switch_reconciliation.js del piloto, generalizado.
 *   1. Las piezas van en orden de letra y cada una se adapta sola con adaptOperation (D desde Set_RunDate, Infinity,
 *      TOOL, RUN_ID, MODE y el blame de n8n). La última es MongoDB_<operación>, el nombre de siempre de la operación
 *      (el ErrorHandler y las pruebas no cambian); las demás, MongoDB_<operación>_<pieza>.
 *   2. Un parámetro `X <- pieza <letra>_<nombre>` de la cabecera: el valor de ejemplo de `const X = …;` tiene que
 *      aparecer exactamente una vez en el pipeline, como { $literal: X }, y se cambia por lo que devuelve el nodo de
 *      esa pieza: $('<nodo>').first().json (si el ejemplo es un objeto) o .all().map((i) => i.json) (si es un array).
 *      Detrás de la pieza leída va Code_<operación>_<pieza>_Comprueba: si no devuelve documentos (o, leída como objeto,
 *      devuelve más de uno), falla con un mensaje que la nombra; la pieza siguiente no corre y el ErrorHandler sella el
 *      log FAILED (decisión 3 del usuario: nunca pasar {}). Es un nodo Code porque n8n 1.89 se traga el error lanzado
 *      dentro de una expresión (solo propaga los suyos): el nodo fallaba con «"undefined" is not valid JSON», sin decir
 *      la pieza. Devuelve un solo elemento, así que la pieza siguiente corre una vez. Sus mensajes no llevan ": ".
 *   3. Una pieza que otra lee no escribe ($merge/$out): su nodo no devolvería documentos.
 *   4. La cabecera es de la operación: todas las piezas declaran la misma Cadencia; la D de ejemplo, si la declaran,
 *      es la misma; el Borrado previo de cada pieza va como nodo delante de ella.
 *   5. Un nodo que recibe varios elementos correría una vez por cada uno: la primera de una pieza (su borrado previo o
 *      ella) lleva executeOnce si la pieza anterior puede devolver más de uno (no se lee ni escribe; detrás de una
 *      pieza leída, su comprobación ya deja uno).
 *
 * composeOperation() devuelve { node, chain, runDate, warnings, errors } (chain: los nodos que van entre el Switch y
 * node, en orden) o { node: null, reason, warnings, errors }. errors son fallos del contrato: build_project.js no
 * genera nada con ellos. Guía: docs/guides/n8n-adaptation.md §2.4.
 */

const fs = require("fs");
const path = require("path");
const { adaptOperation, readHeader } = require("./adapt_operation");

const PIECE = /^([a-z])_[^.]+\.mongodb$/i;
const PIECE_ANY = /^([a-z])_[^.]+\.(mongodb|js|json)$/i;
// Lo que se dice siempre que una compuesta no se puede generar: cómo se escribe (guía §2.4)
const HOW = "Una compuesta es una carpeta operations/mongo/<NN>_<nombre>/ con piezas a_<nombre>.mongodb, b_<nombre>.mongodb…, cada una con su cabecera y un solo aggregate; la que usa lo que devuelve otra lo declara en Parámetros (X <- pieza a_<nombre>) y lo usa como { $literal: X } (docs/guides/n8n-adaptation.md §2.4)";

/** Piezas de la carpeta, en orden de letra: [{ name, file, letter }]. Los demás archivos no cuentan. */
function listPieces(dir) {
  return fs.readdirSync(dir).filter((f) => PIECE_ANY.test(f)).sort()
    .map((f) => ({ name: f.replace(/\.(mongodb|js|json)$/i, ""), file: f, letter: f[0].toLowerCase() }));
}

/**
 * Cabecera de una compuesta: la de cada pieza, con una cadencia común. Devuelve { cadence, pieces: { pieza: cabecera },
 * params, declaresD, prior: null, warnings, errors, composite: true }. Los parámetros `<- pieza` no dan aviso: los
 * resuelve composeOperation.
 */
function compositeHeader(dir, label) {
  const out = { cadence: "diaria", pieces: {}, params: [], declaresD: false, prior: null, warnings: [], errors: [], composite: true };
  const pieces = listPieces(dir).filter((p) => PIECE.test(p.file));
  if (!pieces.length) return out;
  const cadences = {};
  for (const p of pieces) {
    const h = readHeader(fs.readFileSync(path.join(dir, p.file), "utf8"), `${label}/${p.file}`, { inComposite: true });
    out.pieces[p.name] = h;
    out.warnings.push(...h.warnings);
    out.errors.push(...h.errors);
    cadences[p.name] = h.cadence;
  }
  const distinct = [...new Set(Object.values(cadences))];
  if (distinct.length > 1) {
    out.errors.push(`${label}: las piezas declaran cadencias distintas (${Object.entries(cadences).map(([p, c]) => `${p}: ${c}`).join(", ")}). La cadencia es de la operación: todas sus piezas llevan la misma.`);
  }
  out.cadence = distinct[0];
  return out;
}

/** Lo que devuelve una pieza, como expresión de n8n (su comprobación ya garantizó que hay lo que se espera). */
function pieceExpr(node, isArray) {
  return isArray ? `$(${JSON.stringify(node)}).all().map((i) => i.json)` : `$(${JSON.stringify(node)}).first().json`;
}

/** Nombre del nodo que comprueba lo que devuelve una pieza leída. */
const guardName = (op, piece) => `Code_${op}_${piece}_Comprueba`;

/**
 * Nodo Code detrás de una pieza que otra lee: falla si no devolvió documentos (o más de uno, si alguna la lee como
 * objeto), con un mensaje que la nombra; si no, deja un solo elemento. readers: [{ reader, param, isArray }].
 */
function guardNode(op, piece, readers) {
  const one = readers.some((r) => !r.isArray);
  const who = readers.map((r) => `${r.reader} (${r.param})`).join(", ");
  const empty = readers.length === 1
    ? `la pieza ${piece} de ${op} no devolvió documentos, así que ${readers[0].reader} no corre (su parámetro ${readers[0].param} sale de ella)`
    : `la pieza ${piece} de ${op} no devolvió documentos, así que no corren las piezas que la usan (${who})`;
  // Sin ": " en los mensajes: el nodo Code de n8n 1.89 parte el error en el primero (lo de antes va a description, que el
  // ErrorHandler no lee) y el log se quedaría sin el nombre de la pieza.
  const lines = [
    `// ${op}: lo que devuelve la pieza ${piece} lo usa ${who}. Si no devuelve ${one ? "exactamente un documento" : "documentos"}, la operación falla aquí y la pieza siguiente no corre (nunca recibe {}). Generado por build_project.js: no editar.`,
    "const docs = $input.all().map((i) => i.json).filter((j) => j && Object.keys(j).length > 0);",
    `if (docs.length === 0) throw new Error(${JSON.stringify(empty)});`,
  ];
  if (one) {
    const r = readers.find((x) => !x.isArray);
    lines.push(`if (docs.length > 1) throw new Error(${JSON.stringify(`la pieza ${piece} de ${op} devolvió `)} + docs.length + ${JSON.stringify(` documentos y ${r.param}, en ${r.reader}, espera uno`)});`);
  }
  lines.push(`return [{ json: { piece: ${JSON.stringify(piece)}, documents: docs.length } }];`);
  return { parameters: { jsCode: lines.join("\n") }, type: "n8n-nodes-base.code", typeVersion: 2, name: guardName(op, piece) };
}

/**
 * Compone una operación compuesta. opts: { operationName, credentials, sourceLabel (la carpeta, para los mensajes),
 * header (la de compositeHeader, ya leída por build_project.js) }.
 */
function composeOperation(dir, opts) {
  const op = opts.operationName;
  const label = opts.sourceLabel || op;
  const warnings = [];
  const errors = [];
  const fail = (msg) => ({ node: null, reason: msg, warnings, errors: [...errors, `${label}: ${msg}`] });
  const all = listPieces(dir);
  if (!all.length) return { node: null, reason: `operación compuesta sin piezas. ${HOW}`, warnings, errors };
  const other = all.filter((p) => !PIECE.test(p.file));
  if (other.length) return { node: null, reason: `operación compuesta con piezas que no son .mongodb (${other.map((p) => p.file).join(", ")}): solo se adaptan las .mongodb. ${HOW}`, warnings, errors };
  const byLetter = {};
  for (const p of all) (byLetter[p.letter] = byLetter[p.letter] || []).push(p.file);
  const dup = Object.values(byLetter).filter((x) => x.length > 1);
  if (dup.length) return fail(`dos piezas con la misma letra (${dup.map((x) => x.join(" y ")).join("; ")}): la letra da el orden. ${HOW}.`);

  let header = opts.header;
  if (!header) {
    header = compositeHeader(dir, label);
    warnings.push(...header.warnings);
    errors.push(...header.errors);
  }
  if (header.errors.length) return { node: null, reason: `la cabecera de una pieza no cumple el estándar: ${header.errors.join(" ")}`, warnings, errors };

  const names = all.map((p) => p.name);
  const nodeName = (i) => (i === all.length - 1 ? `MongoDB_${op}` : `MongoDB_${op}_${all[i].name}`);
  // Parámetros `<- pieza`: quién lee a quién, y con qué constante
  const inputs = all.map(() => ({}));
  const readAs = {}; // pieza leída -> [{ reader, param, isArray }] (isArray se sabe al adaptar la que la lee)
  for (const [i, p] of all.entries()) {
    for (const prm of (header.pieces[p.name] && header.pieces[p.name].params) || []) {
      if (prm.kind !== "piece") continue;
      const ref = prm.origin.replace(/^pieza\s+/i, "").trim();
      const j = names.indexOf(ref);
      if (j === -1) return fail(`${p.file}: el parámetro ${prm.name} sale de la pieza ${ref}, que no está en la carpeta (piezas: ${names.join(", ")}). ${HOW}.`);
      if (j >= i) return fail(`${p.file}: el parámetro ${prm.name} sale de la pieza ${ref}, que va ${j === i ? "en la misma pieza" : "después"}; una pieza solo usa lo que devuelve una anterior (la letra da el orden). ${HOW}.`);
      const declares = new RegExp(`^\\s*const\\s+${prm.name}\\s*=`, "m").test(fs.readFileSync(path.join(dir, p.file), "utf8"));
      if (!declares) return fail(`${p.file}: la cabecera dice ${prm.name} <- pieza ${ref} y el cuerpo no declara const ${prm.name} = <ejemplo>; (lo que devuelve ${ref}, en la forma JSON en que llega: fechas como texto). ${HOW}.`);
      inputs[i][prm.name] = { node: nodeName(j), piece: ref, reader: p.name, op, guard: guardName(op, ref) };
      readAs[ref] = readAs[ref] || [];
    }
  }

  const chain = [];
  const results = [];
  let runDate = null;
  for (const [i, p] of all.entries()) {
    const last = i === all.length - 1;
    const r = adaptOperation(path.join(dir, p.file), {
      operationName: last ? op : `${op}_${p.name}`, credentials: opts.credentials, sourceLabel: `${label}/${p.file}`,
      header: header.pieces[p.name], piece: { name: p.name, of: op, file: p.file }, pieceInputs: inputs[i], expectWrite: last,
    });
    warnings.push(...r.warnings);
    if ((r.errors || []).length) return { node: null, reason: r.errors.join(" "), warnings, errors: [...errors, ...r.errors] };
    if (!r.node) return { node: null, reason: `pieza ${p.file}: ${r.reason}. ${HOW}`, warnings, errors };
    for (const [prm, inp] of Object.entries(inputs[i])) readAs[inp.piece].push({ reader: p.name, param: prm, isArray: r.pieceInputs[prm].isArray });
    if (r.runDate) {
      if (runDate && runDate !== r.runDate) return fail(`las piezas tienen distinta D de ejemplo (${runDate} y ${r.runDate} en ${p.file}): es la misma fecha de la corrida para toda la operación.`);
      runDate = r.runDate;
    }
    results.push({ piece: p, r });
  }
  for (const { piece, r } of results) {
    if (readAs[piece.name] && r.writes) {
      return fail(`${piece.file} escribe ($merge u $out) y otra pieza usa lo que devuelve: un nodo que escribe no devuelve documentos. La pieza que se lee solo calcula; escribe la última. ${HOW}.`);
    }
  }
  // Cadena: [borrado previo de a] a [comprobación de a] [borrado previo de b] b … y la última (node). La primera de
  // cada pieza lleva executeOnce si la anterior puede devolver más de un elemento
  let node = null;
  for (const [i, { piece, r }] of results.entries()) {
    const prev = i > 0 ? results[i - 1] : null;
    const single = !prev || prev.r.writes || !!readAs[prev.piece.name];
    const own = [r.prior, r.node].filter(Boolean).map((n) => JSON.parse(JSON.stringify(n)));
    if (!single) own[0].executeOnce = true;
    if (i === results.length - 1) { chain.push(...own.slice(0, -1)); node = own[own.length - 1]; continue; }
    chain.push(...own);
    if (readAs[piece.name]) chain.push(guardNode(op, piece.name, readAs[piece.name]));
  }
  return { node, chain, runDate, warnings, errors: [] };
}

module.exports = { composeOperation, compositeHeader, listPieces, pieceExpr, guardNode, HOW };
