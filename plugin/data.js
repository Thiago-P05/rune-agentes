"use strict";
// Datos del mapa, sin nada de la app: estados, árboles, filtros y posiciones.

const DAY = 86400e3;
const COLS = 4, CARD = { w: 328, h: 86 }, SUB = { w: 154, h: 48 }, SPINE = CARD.w - 2 * SUB.w;
const GAP = 8, HANG = 14, COL = 24, ROW = 32, PAD = 20, HEAD = 48, BLOCK = 28;
const RANK = { waiting: 0, running: 1, unread: 2, failed: 2, stopped: 3, done: 3, idle: 3 };
const live = (s) => s === "running" || s === "waiting";

function stateOf(info, active, host) {
    if (host === "waiting-permission" || host === "waiting-question") return "waiting";
    if (active || host === "busy") return "running";
    if (info.outcome === "failed") return "failed";
    if (info.outcome === "interrupted") return "stopped";
    if (info.outcome === "succeeded") return "done";
    return host === "error" ? "failed" : "idle";
}

// Terminó después de la última vez que lo abriste: la cuenta de la app para su "Sin leer". Solo los
// chats principales; a los subagentes nadie los marca como leídos.
const unseen = (info) => { const t = info.time || {}; return !info.parentID && Boolean(t.idle) && t.idle > (t.viewed || 0); };

// Un árbol por sesión principal. Una sesión con el padre ausente queda como principal.
function trees(sessions, active, hostOf) {
    const nodes = new Map();
    for (const info of sessions.values()) {
        const time = info.time || {}, model = info.model || {}, on = active.has(info.id);
        const result = stateOf(info, on, hostOf(info.id)), unread = !live(result) && unseen(info);
        const state = unread && (result === "done" || result === "idle") ? "unread" : result;
        nodes.set(info.id, {
            id: info.id, parent: info.parentID, title: info.title || "Sin título", agent: info.agent || "",
            provider: model.providerID || "", model: model.id || "", variant: model.variant || "",
            folder: String((info.location && info.location.directory) || "").split(/[\\/]/).filter(Boolean).pop() || "",
            state, unread, created: time.created || 0,
            at: live(state) ? time.busy || time.updated || 0 : time.idle || time.updated || time.created || 0,
            updated: Math.max(time.idle || 0, time.busy || 0) || time.updated || time.created || 0, kids: [], // `updated` cambia sin que trabaje
        });
    }
    const roots = [];
    for (const n of nodes.values()) {
        const parent = n.parent && nodes.get(n.parent);
        if (parent && parent !== n) parent.kids.push(n);
        else roots.push(n);
    }
    const order = (a, b) => RANK[a.state] - RANK[b.state] || b.created - a.created;
    // Dos sesiones que se señalan entre sí no cuelgan de nadie: la primera pasa a ser principal.
    const reached = new Set();
    const reach = (n) => { if (!reached.has(n)) { reached.add(n); n.kids.forEach(reach); } };
    roots.forEach(reach);
    for (const n of nodes.values()) if (!reached.has(n)) { roots.push(n); reach(n); }
    return roots.map((root) => {
        const rows = [], seen = new Set([root.id]);
        (function walk(node, depth) {
            for (const kid of node.kids.sort(order)) {
                if (seen.has(kid.id)) continue;
                seen.add(kid.id);
                rows.push({ node: kid, depth });
                walk(kid, depth + 1);
            }
        })(root, 1);
        const working = rows.filter((r) => live(r.node.state)).length;
        return { root, rows, working, busy: live(root.state) || working > 0 };
    }).sort((a, b) => (b.busy - a.busy) || (b.root.unread - a.root.unread) || b.root.created - a.root.created);
}

// Medianoche local. `offset(ms)` da los segundos de diferencia con la hora universal en ese momento;
// se vuelve a pedir para la medianoche porque ese día puede haber cambiado la hora.
function dayStart(now, offset) {
    const day = Math.floor((now + offset(now) * 1000) / DAY) * DAY;
    return day - offset(day - offset(now) * 1000) * 1000;
}

// Lo que sigue en curso entra siempre; "hoy" suma lo que trabajó desde `since`, sin importar cuándo se creó,
// y lo que quedó sin leer, sea de cuando sea.
function pick(tree, filter, since) {
    const fits = (n) => live(n.state) || (filter === "today" && (n.unread || n.updated >= since));
    const rows = tree.rows.filter((r) => fits(r.node));
    return rows.length || fits(tree.root) ? { ...tree, rows } : null;
}

// Cada servidor es un bloque; adentro, hasta cuatro agentes por fila y el resto debajo.
// De cada agente baja una línea por el medio y los subagentes salen de a dos, uno por lado.
function layout(servers, cols = COLS) {
    const blocks = [], boxes = [];
    const w = 2 * PAD + cols * CARD.w + (cols - 1) * COL;
    let y = 0;
    for (const server of servers) {
        const heights = new Array(cols).fill(0);
        for (const tree of server.trees) {
            const col = heights.indexOf(Math.min(...heights));
            const x = PAD + col * (CARD.w + COL), top = y + HEAD + heights[col];
            const items = [{ kind: "card", node: tree.root, x, y: top, w: CARD.w, h: CARD.h }];
            tree.rows.forEach(({ node, depth }, i) => items.push({
                kind: "sub", node, depth, side: i % 2, x: x + (i % 2) * (SUB.w + SPINE),
                y: top + CARD.h + HANG + (i >> 1) * (SUB.h + GAP), w: SUB.w, h: SUB.h,
            }));
            const last = items[items.length - 1], h = last.y + last.h - top;
            boxes.push({ key: server.key + "\n" + tree.root.id, server, tree, x, y: top, w: CARD.w, h, items });
            heights[col] += h + ROW;
        }
        const h = HEAD + (server.trees.length ? Math.max(...heights) - ROW + PAD : 12);
        blocks.push({ server, x: 0, y, w, h });
        y += h + BLOCK;
    }
    return { blocks, boxes, w, h: Math.max(0, y - BLOCK) };
}

// Columnas que entran en un panel de ese ancho sin achicar las tarjetas a menos de tres cuartos.
const fitting = (w) => Math.max(1, Math.min(COLS, Math.floor(w / ((CARD.w + COL) * 0.75))));

function hit(plan, x, y) {
    for (const box of plan.boxes) {
        if (x < box.x || x > box.x + box.w || y < box.y || y > box.y + box.h) continue;
        const item = box.items.find((i) => x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h);
        return item ? { box, item } : null;
    }
    return null;
}

function ago(at, now) {
    const minutes = Math.max(0, Math.floor((now - at) / 60e3));
    if (!at) return "";
    if (minutes < 1) return "ahora";
    if (minutes < 60) return minutes + " min";
    if (minutes < 60 * 24) return Math.floor(minutes / 60) + " h";
    return Math.floor(minutes / 1440) + " d";
}

module.exports = { stateOf, trees, dayStart, pick, layout, fitting, hit, ago, live };