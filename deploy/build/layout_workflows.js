#!/usr/bin/env node
/**
 * layout_workflows.js — ordena el lienzo de workflows de n8n. Solo cambia `position` (y el tamaño de las notas
 * adhesivas): la lógica, los nombres y las conexiones no se tocan.
 *
 * Modelo: las conexiones se dibujan como en el lienzo de n8n (curva con tangentes horizontales desde el puerto de
 * salida hasta el de entrada; un retorno de bucle, por debajo de los dos nodos). El orden se elige minimizando,
 * en este orden de importancia:
 *   1. conexiones que pasan por encima de un nodo o de su etiqueta (objetivo: ninguna);
 *   2. cruces entre conexiones;
 *   3. lienzo compacto: poca altura, conexiones cortas, salidas en su orden (true encima de false).
 *
 * Pasos: columnas por distancia más larga desde el disparador (los retornos de bucle no cuentan); filas iniciales por
 * baricentro; después búsqueda local (mover un nodo de fila, o un nodo terminal de columna) mientras baje el coste.
 * Cada flujo independiente (controller y worker, error trigger y reconciliador…) va en su propia franja.
 *
 * Notas: una nota que envolvía nodos (un grupo) se ajusta a ellos dejando sitio a su texto encima; las demás
 * (documentación) van en una fila sobre el flujo, con el alto (y, si hace falta, el ancho) de su contenido.
 *
 * Uso:
 *   node deploy/build/layout_workflows.js <workflow.json> [...]           escribe y muestra el antes→después
 *   node deploy/build/layout_workflows.js --report <workflow.json> [...]  solo mide, no escribe
 *   node deploy/build/layout_workflows.js --check <workflow.json> [...]   falla (exit 1) si alguna conexión pasa por
 *                                                                         encima de un nodo o hay nodos montados
 */
const fs = require("fs");

const DX = 300;          // separación entre columnas (nodo 100 + etiquetas de 2 líneas + aire)
const DY = 220;          // separación entre filas
const NODE = 100;
const BAND_GAP = 260;
const STICKY_GAP = 40;
const LOOP_DROP = 180;   // un retorno de bucle pasa por debajo de sus nodos, a esta distancia de su borde superior
const LOOP_SIDE = 45;    // y sale y entra a esta distancia lateral (medido en el lienzo de n8n 1.89)
const W = { hit: 100000, label: 3000, cross: 400, height: 6, span: 60, order: 40, shift: 30, straight: 300, spine: 20000 };

const isSticky = (n) => n.type === "n8n-nodes-base.stickyNote";

function graph(wf) {
  const nodes = wf.nodes.filter((n) => !isSticky(n));
  const names = new Set(nodes.map((n) => n.name));
  const edges = [];
  const nOut = {};
  for (const [s, byType] of Object.entries(wf.connections || {})) {
    for (const outs of Object.values(byType)) {
      nOut[s] = Math.max(nOut[s] || 1, (outs || []).length);
      (outs || []).forEach((br, k) => (br || []).forEach((c) => {
        if (names.has(s) && names.has(c.node)) edges.push({ s, t: c.node, k });
      }));
    }
  }
  return { nodes, edges, nOut };
}

// ---------------------------------------------------------------- geometría (como el lienzo de n8n)

function edgePath(e, P, nOut) {
  const [sx, sy] = P[e.s], [tx, ty] = P[e.t];
  const n = nOut[e.s] || 1;
  const x1 = sx + NODE, y1 = sy + (NODE * (e.k + 1)) / (n + 1);
  const x2 = tx, y2 = ty + NODE / 2;
  if (x2 > x1 + 10) {
    const dx = x2 - x1, pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, u = 1 - t;
      // cúbica con puntos de control (x1+dx/2, y1) y (x2-dx/2, y2)
      const x = u * u * u * x1 + 3 * u * u * t * (x1 + dx / 2) + 3 * u * t * t * (x2 - dx / 2) + t * t * t * x2;
      const y = u * u * u * y1 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y2;
      pts.push([x, y]);
    }
    return pts;
  }
  const yb = Math.max(sy, ty) + LOOP_DROP;   // retorno: sale a la derecha, baja, vuelve por debajo y sube
  return [[x1, y1], [x1 + LOOP_SIDE, y1], [x1 + LOOP_SIDE, yb], [x2 - LOOP_SIDE, yb], [x2 - LOOP_SIDE, y2], [x2, y2]];
}

const nodeBox = (x, y) => [x - 6, y - 6, x + NODE + 6, y + NODE + 6];
const labelBox = (x, y, name) => {
  const len = String(name || "").length, w = Math.min(len, 22) * 6.6, lines = Math.ceil(len / 22) || 1;
  return [x + NODE / 2 - w / 2, y + NODE + 4, x + NODE / 2 + w / 2, y + NODE + 8 + lines * 15];
};

function segHitsRect(a, b, r) {
  // ¿el segmento ab toca el rectángulo r? (Liang-Barsky)
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const clip = (p, q) => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  return clip(-dx, a[0] - r[0]) && clip(dx, r[2] - a[0]) && clip(-dy, a[1] - r[1]) && clip(dy, r[3] - a[1]);
}

function segCross(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

const bbox = (pts) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
};

/** Métricas del lienzo: conexiones sobre nodos, cruces y nodos montados. */
function evaluate(nodesNames, edges, P, nOut) {
  const paths = edges.map((e) => edgePath(e, P, nOut));
  const bbs = paths.map(bbox);
  let hits = 0, labels = 0, crossings = 0, overlaps = 0;
  const hitList = [], crossList = [];
  edges.forEach((e, i) => {
    for (const n of nodesNames) {
      if (n === e.s || n === e.t) continue;
      const [x, y] = P[n];
      const bb = bbs[i];
      if (bb[2] < x - 50 || bb[0] > x + NODE + 50 || bb[3] < y - 10 || bb[1] > y + NODE + 50) continue;
      const pts = paths[i];
      const touches = (r) => pts.some((p, j) => j > 0 && segHitsRect(pts[j - 1], p, r));
      if (touches(nodeBox(x, y))) { hits++; hitList.push(`${e.s}→${e.t} sobre ${n}`); }
      else if (touches(labelBox(x, y, n))) { labels++; hitList.push(`${e.s}→${e.t} sobre la etiqueta de ${n}`); }
    }
  });
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const A = edges[i], B = edges[j];
      if (A.s === B.s || A.t === B.t || A.s === B.t || A.t === B.s) continue;
      const a = bbs[i], b = bbs[j];
      if (a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]) continue;
      const p = paths[i], q = paths[j];
      let found = false;
      for (let u = 1; u < p.length && !found; u++) for (let v = 1; v < q.length && !found; v++) if (segCross(p[u - 1], p[u], q[v - 1], q[v])) found = true;
      if (found) { crossings++; crossList.push(`${A.s}→${A.t} × ${B.s}→${B.t}`); }
    }
  }
  for (let i = 0; i < nodesNames.length; i++) {
    for (let j = i + 1; j < nodesNames.length; j++) {
      const [x1, y1] = P[nodesNames[i]], [x2, y2] = P[nodesNames[j]];
      if (Math.abs(x1 - x2) < 190 && Math.abs(y1 - y2) < 150) overlaps++;
    }
  }
  return { hits, labels, crossings, overlaps, hitList, crossList };
}

function measure(wf) {
  const { nodes, edges, nOut } = graph(wf);
  const P = Object.fromEntries(nodes.map((n) => [n.name, n.position]));
  return evaluate(nodes.map((n) => n.name), edges, P, nOut);
}

// ---------------------------------------------------------------- disposición

function layoutComponent(comp, out, inc, back, pre, nOut, byName) {
  const fwdOut = (n) => out[n].filter((e) => !back.has(e));
  const fwdIn = (n) => inc[n].filter((e) => !back.has(e));
  // Columnas: camino más largo desde un disparador
  const col = {}, deg = {};
  for (const n of comp) { col[n] = 0; deg[n] = fwdIn(n).length; }
  const queue = comp.filter((n) => deg[n] === 0).sort((a, b) => pre[a] - pre[b]);
  while (queue.length) {
    const n = queue.shift();
    for (const e of fwdOut(n)) { col[e.t] = Math.max(col[e.t], col[n] + 1); if (--deg[e.t] === 0) queue.push(e.t); }
  }
  // Filas iniciales por carriles: el camino principal (la cadena más larga por la salida 0) en la fila 0; cada
  // rama, una cadena por su salida 0, en el primer carril libre por debajo de su origen en su tramo de columnas.
  const longest = {};
  const depth = (n) => {
    if (longest[n] !== undefined) return longest[n];
    longest[n] = 0;
    longest[n] = Math.max(0, ...fwdOut(n).map((e) => 1 + depth(e.t)));
    return longest[n];
  };
  comp.forEach(depth);
  const reachMemo = {};
  const reaches = (from, to) => {     // ¿se llega de `from` a `to` por aristas hacia delante?
    const key = from + "\u0000" + to;
    if (reachMemo[key] !== undefined) return reachMemo[key];
    const seen = new Set([from]), stack = [from];
    let found = false;
    while (stack.length && !found) {
      for (const e of fwdOut(stack.pop())) {
        if (e.t === to) { found = true; break; }
        if (!seen.has(e.t)) { seen.add(e.t); stack.push(e.t); }
      }
    }
    return (reachMemo[key] = found);
  };
  const row = {};
  const busy = {};   // fila -> columnas ocupadas
  const take = (r, c0, c1) => { for (let c = c0; c <= c1; c++) (busy[r] = busy[r] || new Set()).add(c); };
  const free = (r, c0, c1) => { for (let c = c0; c <= c1; c++) if (busy[r] && busy[r].has(c)) return false; return true; };
  const chainFrom = (n) => {
    const chain = [n];
    let cur = n;
    for (;;) {
      const nexts = fwdOut(cur).filter((e) => row[e.t] === undefined && !chain.includes(e.t) && col[e.t] > col[cur])
        .sort((a, b) => a.k - b.k || depth(b.t) - depth(a.t));
      if (!nexts.length) break;
      // Atajo: si una salida lleva directo a un nodo al que la otra rama vuelve más adelante, el camino sigue
      // recto por el atajo y el desvío baja de carril
      const bypass = nexts.find((e) => nexts.some((o) => o !== e && reaches(o.t, e.t)));
      const pick = bypass || nexts[0];
      if (!bypass && pick.k !== 0) break;
      cur = pick.t; chain.push(cur);
    }
    return chain;
  };
  const placeChain = (chain, minRow) => {
    const c0 = col[chain[0]] - 1, c1 = col[chain[chain.length - 1]];
    let r = minRow;
    while (!free(r, Math.max(0, c0), c1)) r++;
    chain.forEach((n) => { row[n] = r; });
    take(r, Math.max(0, c0 + 1), c1);
  };
  const rootsC = comp.filter((n) => fwdIn(n).length === 0).sort((a, b) => depth(b) - depth(a) || pre[a] - pre[b]);
  placeChain(chainFrom(rootsC[0]), 0);
  for (;;) {
    const cand = comp.filter((n) => row[n] === undefined && (fwdIn(n).some((e) => row[e.s] !== undefined) || fwdIn(n).length === 0))
      .sort((a, b) => col[a] - col[b] || pre[a] - pre[b]);
    if (!cand.length) break;
    const n = cand[0];
    const srcRows = fwdIn(n).filter((e) => row[e.s] !== undefined).map((e) => row[e.s] + (e.k > 0 ? 1 : 0));
    placeChain(chainFrom(n), srcRows.length ? Math.min(...srcRows) : 0);
  }
  const spine = new Set(comp.filter((n) => row[n] === 0));

  // Búsqueda local con el coste del lienzo real
  const edges = comp.flatMap((n) => out[n]);
  const pos = () => Object.fromEntries(comp.map((n) => [n, [col[n] * DX, row[n] * DY]]));
  const terminal = new Set(comp.filter((n) => out[n].length === 0));
  const baseCol = Object.fromEntries(comp.map((n) => [n, col[n]]));
  const cost = () => {
    const P = pos();
    const m = evaluate(comp, edges, P, nOut);
    let c = W.hit * m.hits + W.label * m.labels + W.cross * m.crossings + W.hit * m.overlaps;
    const maxRow = Math.max(...comp.map((n) => row[n]));
    c += W.height * 10 * maxRow + comp.reduce((a, n) => a + row[n], 0) * W.height;
    for (const e of edges) if (!back.has(e)) c += W.span * Math.abs(row[e.s] - row[e.t]);
    for (const n of comp) {          // salidas en su orden: la salida k no queda por encima de la k-1
      const ts = out[n].filter((e) => !back.has(e)).sort((a, b) => a.k - b.k);
      for (let i = 1; i < ts.length; i++) if (ts[i].k > ts[i - 1].k && row[ts[i].t] < row[ts[i - 1].t]) c += W.order;
    }
    for (const n of terminal) c += W.shift * (col[n] - baseCol[n]);
    for (const e of edges) if (!back.has(e) && e.k === 0 && row[e.s] !== row[e.t]) c += W.straight;
    for (const n of spine) if (row[n] !== 0) c += W.spine;
    return c;
  };
  const occupied = (c, r, except) => comp.some((m) => m !== except && col[m] === c && row[m] === r);
  let best = cost();
  for (let pass = 0; pass < 25; pass++) {
    let improved = false;
    for (const n of [...comp].sort((a, b) => col[a] - col[b] || row[a] - row[b])) {
      const maxRow = Math.max(...comp.map((m) => row[m])) + 2;   // hasta dos carriles nuevos por debajo
      const colOptions = terminal.has(n) ? [baseCol[n], baseCol[n] + 1, baseCol[n] + 2] : [col[n]];
      // la mejor posición para este nodo (no la primera que mejora): evita quedarse en mínimos locales
      const [oc, or] = [col[n], row[n]];
      let bestMove = null;
      for (const c of colOptions) {
        for (let r = 0; r <= maxRow; r++) {
          if (c === oc && r === or) continue;
          const other = comp.find((m) => m !== n && col[m] === c && row[m] === r);
          if (other && (terminal.has(other) ? false : col[other] !== oc)) continue;   // solo intercambio en la misma columna
          col[n] = c; row[n] = r;
          if (other) { col[other] = oc; row[other] = or; }
          const v = cost();
          if (v < best - 1e-9 && (!bestMove || v < bestMove.v)) bestMove = { c, r, other, v };
          col[n] = oc; row[n] = or;
          if (other) { col[other] = c; row[other] = r; }
        }
      }
      if (bestMove) {
        col[n] = bestMove.c; row[n] = bestMove.r;
        if (bestMove.other) { col[bestMove.other] = oc; row[bestMove.other] = or; }
        best = bestMove.v; improved = true;
      }
    }
    // compactar filas vacías, solo si no empeora (una fila vacía puede ser el hueco que evita un choque)
    const used = [...new Set(comp.map((n) => row[n]))].sort((a, b) => a - b);
    const remap = Object.fromEntries(used.map((r, i) => [r, i]));
    const saved = Object.fromEntries(comp.map((n) => [n, row[n]]));
    for (const n of comp) row[n] = remap[row[n]];
    const compacted = cost();
    if (compacted <= best) best = compacted; else for (const n of comp) row[n] = saved[n];
    if (!improved) break;
  }
  return Object.fromEntries(comp.map((n) => [n, [col[n] * DX, row[n] * DY]]));
}

/** Alto (y ancho mínimo) aproximados del texto de una nota, como la dibuja n8n (~14 px). */
function stickyText(content, width) {
  const chars = Math.max(20, Math.floor((width - 30) / 7.4));
  let h = 24, needW = 0, inCode = false;
  for (const raw of String(content || "").split("\n")) {
    const line = raw.replace(/\*\*|`/g, "");
    if (/^```/.test(raw.trim())) { inCode = !inCode; h += 8; continue; }
    if (inCode || /^\s*\|/.test(raw) || /^ {4}/.test(raw)) { h += 17; needW = Math.max(needW, line.length * 7.6 + 40); continue; }
    if (!line.trim()) { h += 10; continue; }
    const hm = raw.match(/^(#{1,6})\s/);
    if (hm) { h += [0, 40, 32, 28, 24, 22, 20][hm[1].length]; continue; }
    h += 19 * Math.max(1, Math.ceil(line.length / chars));
  }
  return { height: Math.ceil(h + 16), width: Math.ceil(needW) };
}

function layout(wf) {
  const { nodes, edges, nOut } = graph(wf);
  const byName = Object.fromEntries(nodes.map((n) => [n.name, n]));
  const out = {}, inc = {};
  for (const n of nodes) { out[n.name] = []; inc[n.name] = []; }
  for (const e of edges) { out[e.s].push(e); inc[e.t].push(e); }
  for (const k of Object.keys(out)) out[k].sort((a, b) => a.k - b.k);
  const orig = (n) => byName[n].position;
  const byOrig = (a, b) => orig(a)[1] - orig(b)[1] || orig(a)[0] - orig(b)[0];

  const parent = Object.fromEntries(nodes.map((n) => [n.name, n.name]));
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  for (const e of edges) parent[find(e.s)] = find(e.t);
  const comps = {};
  for (const n of nodes) (comps[find(n.name)] = comps[find(n.name)] || []).push(n.name);
  const roots = (c) => c.filter((n) => inc[n].length === 0);
  const head = (c) => (roots(c).sort(byOrig)[0] || [...c].sort(byOrig)[0]);
  const compList = Object.values(comps).sort((a, b) => byOrig(head(a), head(b)));

  const state = {}, back = new Set(), pre = {};
  let counter = 0;
  const visit = (n) => {
    state[n] = 1; pre[n] = counter++;
    for (const e of out[n]) { if (state[e.t] === 1) back.add(e); else if (!state[e.t]) visit(e.t); }
    state[n] = 2;
  };
  for (const c of compList) {
    for (const r of roots(c).sort(byOrig)) if (!state[r]) visit(r);
    for (const n of [...c].sort(byOrig)) if (!state[n]) visit(n);
  }

  // Notas que agrupan nodos: se recuerdan sus miembros antes de mover nada
  const stickies = wf.nodes.filter(isSticky);
  const rect = (s) => ({ x: s.position[0], y: s.position[1], w: s.parameters.width || 240, h: s.parameters.height || 160 });
  const inside = (r, p) => p[0] + NODE / 2 >= r.x && p[0] + NODE / 2 <= r.x + r.w && p[1] + NODE / 2 >= r.y && p[1] + NODE / 2 <= r.y + r.h;
  // (una nota con un solo nodo no agrupa nada: va con la documentación)
  const members = new Map(stickies.map((s) => {
    const ms = nodes.filter((n) => inside(rect(s), n.position)).map((n) => n.name);
    return [s, ms.length >= 2 ? ms : []];
  }));

  // Franjas: cada componente con su margen superior para el texto de sus notas de grupo
  const placed = {};
  let bandTop = 0;
  for (const comp of compList) {
    const local = layoutComponent(comp, out, inc, back, pre, nOut, byName);
    let textRoom = 0;
    for (const [s, ms] of members) if (ms.length && ms.every((m) => comp.includes(m))) textRoom = Math.max(textRoom, stickyText(s.parameters.content, s.parameters.width || 240).height);
    const top = bandTop + (textRoom ? textRoom + 40 : 0);
    for (const n of comp) placed[n] = [local[n][0], local[n][1] + top];
    bandTop = Math.max(...comp.map((n) => placed[n][1])) + NODE + BAND_GAP;
  }

  const docs = [];
  for (const s of stickies) {
    const ms = members.get(s);
    if (ms.length) {
      const xs = ms.map((m) => placed[m][0]), ys = ms.map((m) => placed[m][1]);
      const txt = stickyText(s.parameters.content, Math.max(...xs) - Math.min(...xs) + NODE + 120);
      const g = { x: Math.min(...xs) - 70, y: Math.min(...ys) - txt.height - 30, w: Math.max(Math.max(...xs) - Math.min(...xs) + NODE + 140, txt.width), h: Math.max(...ys) - Math.min(...ys) + NODE + txt.height + 110 };
      const intruders = nodes.filter((n) => !ms.includes(n.name) && inside(g, placed[n.name]));
      if (!intruders.length) {
        s.position = [g.x, g.y]; s.parameters.width = g.w; s.parameters.height = g.h;
        continue;
      }
    }
    docs.push(s);
  }
  // Documentación: fila sobre el flujo, del tamaño de su contenido
  docs.sort((a, b) => a.position[0] - b.position[0] || a.position[1] - b.position[1]);
  for (const s of docs) {
    const w0 = s.parameters.width || 240;
    const txt = stickyText(s.parameters.content, w0);
    s.parameters.width = Math.min(Math.max(w0, txt.width), 1100);
    s.parameters.height = Math.max(stickyText(s.parameters.content, s.parameters.width).height, 80);
  }
  const groupTop = Math.min(0, ...stickies.filter((s) => !docs.includes(s)).map((s) => s.position[1]));
  const rowH = Math.max(0, ...docs.map((s) => s.parameters.height));
  let x = 0;
  for (const s of docs) { s.position = [x, groupTop - rowH - STICKY_GAP * 2]; x += s.parameters.width + STICKY_GAP; }
  for (const n of nodes) n.position = placed[n.name].map(Math.round);
  const bad = wf.nodes.filter((n) => !n.position.every(Number.isFinite)).map((n) => n.name);
  if (bad.length) throw new Error("posición no numérica: " + bad.join(", "));
  return wf;
}

function main() {
  const args = process.argv.slice(2);
  const mode = ["--report", "--check"].includes(args[0]) ? args.shift() : "write";
  if (!args.length) { console.error("Uso: node deploy/build/layout_workflows.js [--report|--check] <workflow.json> ..."); process.exit(1); }
  let failed = false;
  for (const f of args) {
    const wf = JSON.parse(fs.readFileSync(f, "utf8"));
    const b = measure(wf);
    if (mode !== "write") {
      const bad = b.hits > 0 || b.labels > 0 || b.overlaps > 0;
      failed = failed || (mode === "--check" && bad);
      console.log(`${mode === "--check" ? (bad ? "✘" : "✔") : "·"} ${f}: conexiones sobre nodos=${b.hits} sobre etiquetas=${b.labels} cruces=${b.crossings} montados=${b.overlaps}`);
      if (bad && mode === "--check") b.hitList.slice(0, 5).forEach((h) => console.log("    " + h));
      continue;
    }
    layout(wf);
    const a = measure(wf);
    fs.writeFileSync(f, JSON.stringify(wf, null, 2) + "\n");
    console.log(`${f}: sobre nodos ${b.hits} → ${a.hits} · sobre etiquetas ${b.labels} → ${a.labels} · cruces ${b.crossings} → ${a.crossings} · montados ${b.overlaps} → ${a.overlaps}`);
    a.hitList.forEach((h) => console.log("    sigue: " + h));
  }
  process.exit(failed ? 1 : 0);
}

if (require.main === module) main();
module.exports = { layout, measure };
