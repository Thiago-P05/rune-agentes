"use strict";
// El mapa: fondo de puntos, un bloque por servidor, una tarjeta por agente y sus subagentes colgando.

const ui = require("@opencode/ui");
const data = require("./data");

const STATE = {
    running: { icon: "agente-en-curso", color: "#f2c94c", light: "#c98a00", text: "En progreso" },
    waiting: { icon: "agente-espera", color: "#f2994a", light: "#d9730d", text: "Te espera" },
    unread: { icon: "agente-sin-leer", color: "#b77bff", light: "#8b3fd9", text: "Sin leer" },
    done: { icon: "agente-listo", color: "#6e7bf2", light: "#5e6ad2", text: "Completado" },
    failed: { icon: "agente-fallo", color: "#eb5757", light: "#d93025", text: "Falló" },
    stopped: { icon: "agente-detenido", color: "#8b8f98", light: "#8b8f98", text: "Detenido" },
    idle: { icon: "agente-inactivo", color: "#8b8f98", light: "#8b8f98", text: "Sin actividad" },
};
const FILTERS = [["live", "En curso"], ["today", "Hoy"]];
const MIN = 0.2, MAX = 2, HEAD = 52;
const tone = (state, dark) => ui.hex(dark ? STATE[state].color : STATE[state].light);
const text = (value, size, color, more) => ui.text(value, { size, lineHeight: Math.round(size * 1.35), color, noWrap: true, truncate: true, ...more });
const mark = (state, size, dark) => ui.icon(STATE[state].icon, { size, color: tone(state, dark) });

// Separación fija: el zoom agranda las tarjetas, no el fondo, así que siempre hay la misma cantidad.
function dots(w, h, grid, dark) {
    const step = 26;
    const color = ui.hex(dark ? "#303030" : "#d6d6d6"), shapes = [];
    const first = (v) => (((v % step) + step) % step) - step;
    for (let y = first(grid.y); y < h; y += step) if (y > 0) shapes.push({ kind: "line", from: [first(grid.x), y], to: [w, y], width: 1.6, color, dash: [1.6, step - 1.6], cap: "butt" });
    return ui.canvas({ key: "dots", pin: { left: 0, top: 0 }, w, h, shapes });
}

function lines(box, dark) {
    const subs = box.items.slice(1);
    if (!subs.length) return null;
    const mid = box.w / 2, r = 6, end = subs[subs.length - 1].y + subs[subs.length - 1].h / 2 - box.y;
    const paths = [`M${mid} ${box.items[0].h}V${end - r}`];
    for (const s of subs) {
        const y = s.y + s.h / 2 - box.y, dir = s.side ? 1 : -1;
        paths.push(`M${mid} ${y - r}Q${mid} ${y} ${mid + dir * r} ${y}H${s.side ? s.x - box.x : s.x + s.w - box.x}`);
    }
    return ui.canvas({
        key: "lines", w: box.w, h: box.h, pin: { left: 0, top: 0 },
        shapes: [{ kind: "path", d: paths.join(""), fill: "#00000000", stroke: ui.hex(dark ? "#4a4a4a" : "#c4c4c4"), strokeWidth: 1.4, cap: "round" }],
    });
}

function treeNode(box, dark, now, deps) {
    const fill = { grow: 1, shrink: true, minW: 0 };
    const nodes = [lines(box, dark)];
    for (const item of box.items) {
        const n = item.node, on = data.live(n.state);
        const frame = {
            key: "i:" + n.id, pin: { left: item.x - box.x, top: item.y - box.y }, w: item.w, h: item.h,
            fill: "surface-1", border: on ? tone(n.state, dark) : n.unread ? tone("unread", dark) : "border-base", justify: "center",
        };
        if (item.kind === "card") {
            const below = box.tree.working && !on;
            const words = below ? `${box.tree.working} en progreso` : [STATE[n.state].text, n.state === "idle" ? "" : data.ago(n.at, now)].filter(Boolean).join(" · ");
            nodes.push(ui.col({ ...frame, radius: 10, px: 12, gap: 4, shadow: "raised", border: below ? tone("running", dark) : frame.border }, [
                ui.row({ gap: 8, align: "center", w: "full" }, [mark(below ? "running" : n.state, 16, dark), text(n.title, 13.5, "text-strong", { weight: "medium", ...fill })]),
                ui.row({ gap: 8, align: "center", w: "full" }, [text(deps.modelName(n), 12, "text-base", fill), text(words, 11.5, "text-weak")]),
                ui.row({ gap: 5, align: "center", w: "full" }, [
                    ui.icon(box.server.local ? "agente-equipo" : "agente-servidor", { size: 12, color: "icon-weak" }),
                    text([box.server.name, n.folder].filter(Boolean).join(" · "), 11.5, "text-weak", fill)]),
            ]));
        } else {
            nodes.push(ui.col({ ...frame, radius: 8, px: 10, gap: 2 }, [
                ui.row({ gap: 6, align: "center", w: "full" }, [mark(n.state, 14, dark), text((item.depth > 1 ? "↳ " : "") + n.title, 12, "text-strong", fill)]),
                ui.row({ gap: 6, align: "center", w: "full" }, [text(deps.modelName(n, true), 11, "text-weak", fill), text(data.ago(n.at, now), 11, "text-weaker")]),
            ]));
        }
    }
    return ui.box({ w: box.w, h: box.h }, nodes.filter(Boolean));
}

function blockNode(block, dark) {
    const s = block.server;
    const busy = s.trees.reduce((sum, t) => sum + (data.live(t.root.state) ? 1 : 0) + t.working, 0);
    const unread = s.trees.filter((t) => t.root.unread).length;
    const note = s.status === "loading" ? "Cargando…" : s.status === "failed" ? "Sin conexión"
        : s.trees.length ? [`${s.trees.length} ${s.trees.length === 1 ? "agente" : "agentes"}`, busy ? `${busy} en progreso` : "", unread ? `${unread} sin leer` : ""].filter(Boolean).join(" · ") : "Nada en este filtro";
    return ui.box({ key: "b:" + s.key, pin: { left: block.x, top: block.y }, w: block.w, h: block.h, radius: 14, border: "border-weak", fill: ui.hex(dark ? "#ffffff06" : "#00000005") }, [
        ui.row({ h: 48, px: 20, gap: 8, align: "center" }, [
            ui.icon(s.local ? "agente-equipo" : "agente-servidor", { size: 15, color: s.status === "failed" ? "status-danger" : "icon-base" }),
            text(s.name, 13.5, "text-strong", { weight: "medium" }),
            text(note, 12, "text-weak"),
        ]),
    ]);
}

// `deps.side`: el mismo mapa dentro del panel lateral, con las columnas que entren y sin título.
module.exports = function board(deps) {
    const cam = { x: 0, y: 0, z: 1 }, grid = { x: 0, y: 0 };
    let filter = "today", placed = false, moved = false, drag = null, over = null, plan = null, key = "", size = { w: 0, h: 0 };
    let all = [], counts = {};

    const reset = () => { placed = moved = false; drag = over = null; key = ""; };
    const wide = () => (size.w - 32) / plan.w;
    // Al abrir entran las cuatro columnas a lo ancho; el resto queda debajo.
    function place(z) {
        cam.z = Math.max(MIN, Math.min(1, z));
        cam.x = Math.round((size.w - plan.w * cam.z) / 2);
        cam.y = 16;
    }
    function fit() {
        if (!plan || !plan.h) return;
        place(Math.min(wide(), (size.h - 32) / plan.h));
        placed = moved = true;
        deps.changed();
    }
    function zoom(by, x = size.w / 2, y = size.h / 2) {
        const z = Math.max(MIN, Math.min(MAX, cam.z * by));
        cam.x = x - ((x - cam.x) * z) / cam.z;
        cam.y = y - ((y - cam.y) * z) / cam.z;
        cam.z = z;
        placed = moved = true;
        hold();
        deps.changed();
    }
    // Siempre queda un pedazo del mapa a la vista.
    function hold() {
        const edge = 80;
        cam.x = Math.max(edge - plan.w * cam.z, Math.min(size.w - edge, cam.x));
        cam.y = Math.max(edge - plan.h * cam.z, Math.min(size.h - edge, cam.y));
    }
    function move(dx, dy) {
        const { x, y } = cam;
        cam.x += dx;
        cam.y += dy;
        placed = moved = true;
        hold();
        grid.x += cam.x - x;
        grid.y += cam.y - y;
        deps.changed();
    }
    const at = (e) => (plan ? data.hit(plan, (e.x - cam.x) / cam.z, (e.y - cam.y) / cam.z) : null);

    function arrange(now) {
        const cols = deps.side ? data.fitting(size.w) : undefined;
        const next = [deps.version(), filter, Math.floor(now / 60e3), cols].join("|");
        if (next !== key) {
            key = next;
            all = deps.servers();
            counts = {};
            const since = deps.today(now), pick = (s, id) => s.trees.map((t) => data.pick(t, id, since)).filter(Boolean);
            for (const [id] of FILTERS) counts[id] = all.reduce((sum, s) => sum + pick(s, id).length, 0);
            plan = data.layout(all.map((s) => ({ ...s, trees: pick(s, filter) })), cols);
            over = null;
        }
        if (!placed) {
            place(Math.max(0.6, wide()));
            placed = all.some((s) => s.trees.length);
        }
    }

    // La cámara mueve y agranda la escena ya dibujada: acercar no vuelve a armar ninguna tarjeta.
    function scene(view, now) {
        const nodes = [view.Memo("blocks", [key, view.dark].join("|"), () => ui.box({ key: "blocks", pin: { left: 0, top: 0 }, w: plan.w, h: plan.h }, plan.blocks.map((b) => blockNode(b, view.dark))))];
        for (const box of plan.boxes) {
            const body = view.Memo("t:" + box.key, [key, view.dark].join("|"), () => treeNode(box, view.dark, now, deps));
            nodes.push(ui.box({ key: "t:" + box.key, pin: { left: box.x, top: box.y } }, [body]));
        }
        const i = over && over.item;
        if (i) nodes.push(ui.box({ key: "over:" + i.node.id, pin: { left: i.x, top: i.y }, w: i.w, h: i.h, radius: i.kind === "card" ? 10 : 8, border: "border-focus", borderWidth: 1.5 }));
        return ui.box({ key: "scene", pin: { left: 0, top: 0 }, w: plan.w, h: plan.h, origin: { x: 0, y: 0 }, offset: { x: cam.x, y: cam.y }, scale: cam.z, enter: "none", exit: "none" }, nodes);
    }

    function render(view, w, h) {
        const now = Date.now();
        const resized = size.w !== w || size.h !== h - HEAD;
        if (resized && !moved) placed = false;
        size = { w: Math.max(1, w), h: Math.max(1, h - HEAD) };
        arrange(now);
        if (resized && moved) hold();
        const surface = ui.surface({
            key: deps.id, pin: { left: 0, top: 0 }, w: "full", h: "full", placeholder: ui.hex("#00000000"), focusable: true, captureKeys: true,
            cursor: drag && drag.moved ? "grabbing" : over ? "pointer" : "grab",
            label: "Mapa de agentes. Flechas: moverse. Más o menos: zoom. F: ver todo.",
            onPointerDown: (e) => {
                if (e.button === "left" || e.button === "middle") drag = { x: e.x, y: e.y, moved: false, found: e.button === "left" ? at(e) : null };
            },
            onPointerMove: (e) => {
                if (drag && !e.buttons) {
                    // La app avisa un movimiento sin botón justo antes de cada "soltó": en el mismo lugar es un clic.
                    // Lejos de donde quedó, se soltó afuera del mapa.
                    if (Math.hypot(e.x - drag.x, e.y - drag.y) < 4) return;
                    drag = null;
                }
                if (drag) {
                    if (!drag.moved && Math.hypot(e.x - drag.x, e.y - drag.y) < 4) return;
                    const dx = e.x - drag.x, dy = e.y - drag.y;
                    drag = { ...drag, x: e.x, y: e.y, moved: true };
                    over = null;
                    return move(dx, dy);
                }
                const found = at(e);
                if ((found && found.item) !== (over && over.item)) { over = found; deps.changed(); }
            },
            onPointerUp: (e) => {
                const done = drag, now = at(e);
                drag = null;
                if (done && !done.moved && done.found && now && now.item.node.id === done.found.item.node.id) deps.open(done.found.box.server.key, done.found.item.node.id, Boolean(e.mod || e.ctrl));
                else deps.changed();
            },
            onScroll: (e) => {
                if (e.alt || e.mod || e.ctrl) return zoom(Math.exp(-e.dy * 0.004), e.x, e.y);
                over = null;
                move(-e.dx, -e.dy);
            },
            onKeyDown: (e) => {
                const k = String(e.key).toLowerCase().replace("arrow", "");
                const step = { left: [80, 0], right: [-80, 0], up: [0, 80], down: [0, -80] }[k];
                if (step) move(...step);
                else if (k === "+" || k === "=") zoom(1.2);
                else if (k === "-") zoom(1 / 1.2);
                else if (k === "f") fit();
                else if (k === "escape" && deps.close) deps.close();
            },
        });
        const none = !plan.boxes.length && !all.some((s) => s.status === "loading");
        // En un panel angosto el zoom queda en la rueda y el teclado.
        const roomy = !deps.side || w >= 300;
        const button = (id, icon, label, onPress) => ui.iconButton({ key: id, icon, label, help: label, variant: "ghost", size: "small", onPress });
        return ui.col({ w: "full", h: "full" }, [
            ui.row({ key: "head", w: "full", h: HEAD, minH: HEAD, px: deps.side ? 10 : 16, gap: deps.side ? 4 : 12, align: "center" }, [
                deps.side ? null : ui.text("Agentes", { size: 14, weight: "medium", color: "text-strong", noWrap: true }),
                ui.segmented({
                    key: "filter", showLabels: true, value: filter, items: FILTERS.map(([id, label]) => ({ id, label: `${label} ${counts[id]}` })),
                    onChange: (e) => { filter = e.value; placed = moved = false; deps.changed(); },
                }),
                ui.spacer({ grow: 1 }),
                roomy ? button("less", "agente-menos", "Alejar", () => zoom(1 / 1.2)) : null,
                deps.side ? null : ui.text(Math.round(cam.z * 100) + "%", { size: 12, color: "text-weak", w: 38, textAlign: "center", noWrap: true, tabular: true }),
                roomy ? button("more", "agente-mas", "Acercar", () => zoom(1.2)) : null,
                button("fit", "agente-ajustar", "Ver todo", fit),
                deps.other() ? button("other", deps.side ? "agente-ampliar" : "agente-lateral", deps.side ? "Ver el mapa grande" : "Ver al costado del chat", deps.other()) : null,
                deps.close ? button("close", "agente-cerrar", "Volver al chat", deps.close) : null,
            ].filter(Boolean)),
            ui.divider({ key: "line" }),
            ui.box({ key: "map", w: "full", grow: 1, shrink: true, minH: 0, clip: true }, [
                dots(size.w, size.h, grid, view.dark),
                scene(view, now),
                none ? ui.col({ key: "empty", pin: { left: 0, bottom: 28 }, w: "full", align: "center" }, [
                    ui.text(all.length && all.every((s) => s.status === "failed") ? "No se pudo leer ningún servidor." : filter === "live" ? "Ningún agente está trabajando ahora." : "Todavía no trabajó ningún agente hoy.", { size: 13, color: "text-weak" })]) : null,
                surface,
            ].filter(Boolean)),
        ]);
    }
    return { render, reset };
};