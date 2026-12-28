"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../plugin/data");
const source = require("../plugin/source");
const sidebar = require("../plugin/sidebar");

const NOW = Date.now(), H = 3600e3;
const S = (id, parentID, more = {}) => ({ id, parentID, title: id, agent: "build", model: { id: "m", providerID: "p" }, location: { directory: "C:\\x\\repo" }, ...more, time: { created: NOW - H, updated: NOW - H, ...more.time } });
const map = (...list) => new Map(list.map((s) => [s.id, s]));
const none = () => undefined;

test("estado: lo que corre o espera le gana al último resultado", () => {
    assert.equal(data.stateOf({ outcome: "failed" }, true), "running");
    assert.equal(data.stateOf({ outcome: "succeeded" }, true, "waiting-question"), "waiting");
    assert.equal(data.stateOf({ outcome: "failed" }, false, "idle"), "failed");
    assert.equal(data.stateOf({ outcome: "interrupted" }, false), "stopped");
    assert.equal(data.stateOf({ outcome: "succeeded" }, false), "done");
    assert.equal(data.stateOf({}, false), "idle");
});

test("árbol: subagentes anidados debajo de su padre, huérfanos y ciclos sin colgarse", () => {
    const [a, b, c, ...rest] = data.trees(map(S("a"), S("b", "falta"), S("a1", "a"), S("a11", "a1"), S("c1", "c2"), S("c2", "c1")), new Set(["a11"]), none);
    assert.deepEqual([a.root.id, a.rows.map((r) => [r.node.id, r.depth]), a.busy, a.working], ["a", [["a1", 1], ["a11", 2]], true, 1]);
    assert.equal(b.root.id, "b");
    assert.deepEqual([c.rows.length, rest.length], [1, 0]);
});

test("hoy: cuenta la actividad desde la medianoche local, no cuándo se creó", () => {
    const at = (text) => Date.parse(text + "-03:00"), offset = () => -3 * 3600, now = at("2026-12-28T02:05:00");
    const since = data.dayStart(now, offset);
    assert.equal(since, at("2026-12-28T00:00:00"));
    assert.equal(data.dayStart(at("2026-12-27T23:55:00"), offset), at("2026-12-27T00:00:00"));
    const worked = (text, updated = text) => ({ time: { created: at("2026-12-27T10:00:00"), updated: at(updated), busy: at(text), idle: at(text), viewed: at(text) } });
    const list = data.trees(map(
        S("retomado", undefined, worked("2026-12-28T02:05:00")), S("ayer", undefined, worked("2026-12-27T23:55:00")),
        S("tocado", undefined, worked("2026-12-27T23:55:00", "2026-12-28T01:00:00")), S("sigue", undefined, worked("2026-12-27T23:00:00")),
        S("viejo", "retomado", worked("2026-12-27T23:50:00")), S("nuevo", "retomado", worked("2026-12-28T02:04:00")),
    ), new Set(["sigue"]), none);
    const ids = (f) => list.map((t) => data.pick(t, f, since)).filter(Boolean).map((t) => [t.root.id, ...t.rows.map((r) => r.node.id)].join(">")).sort();
    assert.deepEqual([ids("live"), ids("today")], [["sigue"], ["retomado>nuevo", "sigue"]]);
});

test("sin leer: terminó después de la última vez que se abrió; se ve en Hoy aunque sea viejo", () => {
    const old = NOW - 90 * H, seen = (idle, viewed) => ({ outcome: "succeeded", time: { created: old, updated: idle, idle, viewed } });
    const list = data.trees(map(
        S("carlos", undefined, seen(old + H, old)), S("nunca", undefined, seen(old + H)), S("leido", undefined, seen(old + H, old + H)),
        S("fallo", undefined, { ...seen(old + H, old), outcome: "failed" }), S("sigue", undefined, seen(old + H, old)), S("sub", "leido", seen(old + H)),
    ), new Set(["sigue"]), none);
    assert.deepEqual(Object.fromEntries(list.map((t) => [t.root.id, [t.root.state, t.root.unread]])), { carlos: ["unread", true], nunca: ["unread", true], leido: ["done", false], fallo: ["failed", true], sigue: ["running", false] });
    assert.equal(list.find((t) => t.root.id === "leido").rows[0].node.state, "done");
    const ids = (f) => list.map((t) => data.pick(t, f, NOW)).filter(Boolean).map((t) => t.root.id).sort();
    assert.deepEqual([ids("live"), ids("today")], [["sigue"], ["carlos", "fallo", "nunca", "sigue"]]);
    assert.equal(list[0].root.id, "sigue");
});

test("mapa: hasta cuatro agentes por fila, subagentes de a dos, nada se pisa y el clic encuentra la tarjeta", () => {
    const kids = Array.from({ length: 57 }, (_, i) => S("k" + i, "r0"));
    const trees = data.trees(map(...Array.from({ length: 9 }, (_, i) => S("r" + i)), ...kids), new Set(), none);
    const plan = data.layout([{ key: "local", trees }, { key: "vps", trees: [] }]);
    const items = plan.boxes.flatMap((b) => b.items.map((i) => ({ b, i })));
    items.forEach(({ i: p }, n) => items.slice(n + 1).forEach(({ i: q }) => assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y)));
    for (const { b, i } of items) {
        assert.equal(data.hit(plan, i.x + i.w / 2, i.y + i.h / 2).item, i, b.key);
        assert.ok(i.x >= 0 && i.x + i.w <= plan.w && i.y + i.h <= plan.h);
    }
    assert.equal(new Set(plan.boxes.map((b) => b.x)).size, 4);
    // En el panel lateral, las columnas que entren.
    assert.deepEqual([320, 440, 560, 5000].map(data.fitting), [1, 1, 2, 4]);
    const strip = data.layout([{ key: "local", trees }], 1);
    assert.deepEqual([new Set(strip.boxes.map((b) => b.x)).size, strip.w < 380], [1, true]);
    const subs = plan.boxes.find((b) => b.tree.root.id === "r0").items.slice(1);
    assert.equal(subs.length, 57);
    assert.deepEqual([subs[0].y === subs[1].y, subs[2].y > subs[1].y, new Set(subs.map((s) => s.x)).size], [true, true, 2]);
});

test("clic: abre la sesión con el orden de avisos de la app, y soltar afuera corta el arrastre", () => {
    const Module = require("node:module"), load = Module._load;
    let surface = null;
    const ui = new Proxy({}, { get: (_, name) => (name === "surface" ? (props) => (surface = props) : () => ({})) });
    Module._load = (id, ...rest) => (id === "@opencode/ui" ? ui : load(id, ...rest));
    let board;
    try { board = require("../plugin/board"); } finally { Module._load = load; }
    const opened = [], sessions = new Map([["s1", { id: "s1", title: "Uno", time: { created: 1, busy: 1 } }]]);
    const servers = [{ key: "local", name: "PC", local: true, status: "ready", trees: data.trees(sessions, new Set(["s1"]), () => null) }];
    const map = board({ id: "mapa", other: () => null, changed() {}, close() {}, today: () => 0, version: () => "1", servers: () => servers, modelName: () => "m", open: (...a) => opened.push(a) });
    const draw = () => map.render({ dark: true, Memo: (_k, _d, make) => make() }, 1000, 700);
    draw();
    let spot = null;
    for (let y = 0; y < 300 && !spot; y += 10) { surface.onPointerMove({ x: 100, y, buttons: 0 }); draw(); if (surface.cursor === "pointer") spot = { x: 100, y: y + 5 }; }
    assert.ok(spot);
    surface.onPointerDown({ ...spot, button: "left", buttons: 1 });
    surface.onPointerMove({ ...spot, button: "none", buttons: 0 });
    surface.onPointerUp({ ...spot, button: "left", buttons: 0 });
    assert.deepEqual(opened, [["local", "s1", false]]);
    // Arrastrar no abre; soltar afuera y volver no sigue arrastrando.
    surface.onPointerDown({ ...spot, button: "left", buttons: 1 });
    surface.onPointerMove({ x: spot.x + 50, y: spot.y, buttons: 1 });
    draw();
    assert.equal(surface.cursor, "grabbing");
    surface.onPointerMove({ x: 600, y: 500, buttons: 0 });
    draw();
    assert.notEqual(surface.cursor, "grabbing");
    surface.onPointerUp({ x: 600, y: 500, button: "left", buttons: 0 });
    assert.equal(opened.length, 1);
});

test("barra: sigue al esconder, mostrar y estirar con cualquier ancho de ventana y de chat", () => {
    // Misma cuenta que features/panels/src/width.rs de la app; `chat` nulo es el ancho de fábrica.
    const app = (total, bar, chat, pane) => {
        const room = total - bar - 24, floor = chat ? 400 : 450, least = floor + 320;
        const max = room < least ? (room * floor) / least : Math.max(floor, room - (chat ? 320 : pane));
        return room - Math.min(Math.max(chat || 600, Math.min(400, max)), max);
    };
    const misses = [];
    for (const total of [1280, 1366, 1536, 1920, 2560]) for (const bar of [200, 248, 320]) for (const chat of [null, 420, 500, 700, 900, 1100]) for (const pane of [480, 800]) for (const from of [true, false]) for (const live of [true, false]) {
        // Con el panel lateral clavado en su mínimo de 320 la app casi no cambia el número: no hay de dónde deducirlo.
        if (app(total, 0, chat, pane) <= 360 || (!live && app(total, bar, chat, pane) <= 321)) continue;
        const s = sidebar({ width: bar, open: from });
        let now = 0, open = from;
        const step = (w = bar) => s.read(app(total, open ? w : 0, chat, pane), total, "chat", (now += 1000), live);
        step();
        for (let i = 0; i < 4; i++) { open = !open; step(); if (s.state.open !== open || s.state.width !== bar) { misses.push([total, bar, chat, pane, from, live, i, JSON.stringify(s.state)].join()); break; } }
    }
    assert.deepEqual(misses, []);
    const drag = sidebar({ width: 240, open: true });
    [566, 566, 512, 480, 486].forEach((side, i) => drag.read(side, 1280, "chat", i * 1000, true));
    assert.deepEqual(drag.state, { width: 320, open: true });
    drag.read(800, 1280, "chat", 6000);
    assert.deepEqual(drag.state, { width: 320, open: false });
    drag.read(486, 1280, "chat", 7000);
    assert.equal(drag.left, 320);
    // Con el mapa cerrado puede ser el divisor del chat: no toca el ancho de la barra.
    const divider = sidebar({ width: 240, open: true });
    [566, 512, 480, 506].forEach((side, i) => divider.read(side, 1280, "chat", i * 1000, false));
    assert.deepEqual(divider.state, { width: 240, open: true });
    divider.read(746, 1280, "chat", 9000, true);
    assert.equal(divider.left, 0);
    // Agrandar la ventana o cambiar de chat no se confunde con esconder la barra.
    const calm = sidebar({ width: 248, open: true });
    calm.read(app(1536, 248, 700, 480), 1536, "a", 1000);
    calm.read(app(1920, 248, 700, 480), 1920, "a", 2000);
    calm.read(app(1920, 248, 452, 480), 1920, "b", 3000);
    assert.equal(calm.left, 248);
});

function host(routes, listed = [{ key: "local" }, { key: "vps" }]) {
    const signal = () => { const fns = new Set(); return { fire: (...a) => [...fns].forEach((f) => f(...a)), Connect: (f) => (fns.add(f), { Disconnect: () => fns.delete(f) }), size: () => fns.size }; };
    const events = new Map(), changed = signal(), connected = signal(), asked = [];
    global.task = { delay: (s, f) => setTimeout(f, Math.min(5, s * 1000)) };
    const services = {
        Server: {
            EncodeUri: encodeURIComponent, Connected: connected,
            OnEvent: (prefix, o) => { assert.equal(o.server, "*"); if (!events.has(prefix)) events.set(prefix, signal()); return events.get(prefix); },
            RequestAsync: async (_m, path, _b, o) => { asked.push(o.server + " " + path); const json = routes(o.server, path); return json ? { ok: true, json } : { ok: false }; },
        },
        Servers: { List: () => listed, Changed: changed }, Sessions: { Get: () => null },
    };
    const emit = (type, sessionID, serverId = "local") => { for (const [p, s] of events) if (type.startsWith(p)) s.fire({ type, serverId, data: { sessionID } }); };
    return { changed, ctx: { GetService: (n) => services[n], Disposing: signal() }, emit, asked, open: () => [...events.values()].reduce((n, s) => n + s.size(), 0) + changed.size() + connected.size() };
}
const wait = (ms = 40) => new Promise((r) => setTimeout(r, ms));

test("servidores: carga cada uno, busca el padre que falta y marca el caído", async () => {
    const h = host((server, path) => server === "vps" ? null
        : path === "/api/session/active" ? { data: { hijo: { type: "running" } } }
        : path === "/api/info" ? { hostname: "MI-PC" }
        : path === "/api/session/padre" ? { data: S("padre") }
        : path.startsWith("/api/session?") ? { data: [S("hijo", "padre")] } : null);
    const feed = source(h.ctx, () => {});
    feed.open();
    await wait();
    const local = feed.of("local");
    assert.deepEqual([local.status, [...local.sessions.keys()], [...local.active]], ["ready", ["hijo", "padre"], ["hijo"]]);
    assert.equal(local.name, "MI-PC");
    assert.equal(feed.of("vps").status, "failed");
    assert.equal(h.asked.filter((a) => a.startsWith("local /api/session?")).length, 1);
});

test("eventos: arranca, termina, aparece uno nuevo, se borra; al cerrar no escucha más", async () => {
    let extra = null;
    const h = host((_s, path) => path === "/api/session/active" ? { data: {} } : path.startsWith("/api/session?") ? { data: [S("a")] } : extra && path === "/api/session/" + extra.id ? { data: extra } : null);
    const feed = source(h.ctx, () => {});
    feed.open();
    await wait();
    const local = feed.of("local");
    h.emit("session.execution.started", "a");
    assert.ok(local.active.has("a"));
    h.emit("session.execution.failed", "a");
    assert.deepEqual([local.active.has("a"), local.sessions.get("a").outcome], [false, "failed"]);
    extra = S("b", "a");
    h.emit("session.created", "b");
    await wait();
    assert.equal(local.sessions.get("b").parentID, "a");
    h.emit("session.deleted", "a");
    assert.ok(!local.sessions.has("a"));
    feed.close();
    assert.equal(h.open(), 0);
});

test("una respuesta atrasada no revive una sesión borrada, y cerrado no consulta", async () => {
    const h = host((_s, path) => path === "/api/session/active" ? { data: {} } : path.startsWith("/api/session?") ? { data: [S("a")] } : { data: S("a") });
    const feed = source(h.ctx, () => {});
    feed.open();
    await wait();
    h.emit("session.renamed", "a");
    h.emit("session.deleted", "a");
    await wait();
    assert.ok(!feed.of("local").sessions.has("a"));
    h.emit("session.renamed", "b");
    const before = h.asked.length;
    feed.close();
    await wait();
    assert.equal(h.asked.length, before);
});

test("servidor que se cae, vuelve, falla a medias o se quita", async () => {
    const listed = [{ key: "vps", state: "ready" }];
    let up = true, active = { data: { a: {} } };
    const h = host((_s, path) => !up ? null : path === "/api/session/active" ? active : { data: [S("a")] }, listed);
    const feed = source(h.ctx, () => {});
    const now = () => [feed.of("vps").status, feed.of("vps").active.size];
    const turn = async (state) => { listed[0] = { key: "vps", state }; h.changed.fire(); await wait(); };
    feed.of("vps"); // el dibujo puede preguntar antes de la primera carga
    feed.open();
    await wait();
    assert.deepEqual(now(), ["ready", 1]);
    up = false;
    await turn("failed");
    assert.deepEqual(now(), ["failed", 0]);
    up = true;
    await turn("ready");
    assert.deepEqual(now(), ["ready", 1]);
    active = null;
    await turn("starting");
    assert.deepEqual(now(), ["ready", 0]);
    listed.length = 0;
    h.changed.fire();
    assert.equal(feed.of("vps").status, "loading");
});
