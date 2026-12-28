"use strict";
const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");
const data = require("./data");
const source = require("./source");
const board = require("./board");
const sidebar = require("./sidebar");

// Márgenes del área del chat dentro de la ventana, y los de la fila dentro de la barra.
const AREA = { top: 36, edge: 8, row: 14 };

module.exports = plugin.defineWindow((ctx) => {
    const App = ctx.GetService("App"), Tabs = ctx.GetService("Tabs"), Layout = ctx.GetService("Layout");
    const System = ctx.GetService("System"), Models = ctx.GetService("Models"), Sessions = ctx.GetService("Sessions"), Toast = ctx.GetService("Toast");
    const signal = ctx.CreateSignal();
    const changed = () => signal.Fire();
    const feed = source(ctx, changed);
    const Store = ctx.GetService("Store"), savedWidth = Store.Value("barra", 240), savedOpen = Store.Value("abierta", true);
    let shown = false, opened = 0, bar = null;

    function close() {
        if (!shown) return;
        shown = false;
        opened++;
        feed.close();
        changed();
    }
    const map = board({
        changed, close,
        // El reloj del motor está en hora universal; el día tiene que ser el tuyo.
        today: (now) => data.dayStart(now, System.UtcOffset),
        version: () => feed.list().map((s) => [s.key, s.name, s.state, feed.of(s.key).version].join(":")).join(),
        servers: () => feed.list().map((s) => {
            const held = feed.of(s.key);
            return { key: s.key, name: held.name || s.name, local: s.isLocal, status: held.status, trees: data.trees(held.sessions, held.active, feed.status(s.key)) };
        }).sort((a, b) => b.local - a.local),
        modelName(node, short) {
            if (!node.model) return "Sin modelo";
            const info = Models.Get(node.provider, node.model);
            return [(info && info.modelName) || node.model, short ? "" : node.variant].filter(Boolean).join(" · ");
        },
        open(server, sessionId) {
            close();
            if (!Tabs.Open({ server, sessionId })) Toast.Show({ title: "No se pudo abrir la sesión", variant: "error" });
        },
    });
    function toggle() {
        if (shown) return close();
        shown = true;
        const mine = ++opened;
        map.reset();
        feed.open();
        changed();
        task.delay(0.1, () => { if (mine === opened) Layout.Focus("agentes-mapa"); });
        // Los "hace 3 min" avanzan solo mientras el mapa está a la vista.
        task.spawn(async () => {
            while (mine === opened) {
                await task.wait(30);
                if (mine === opened) changed();
            }
        });
    }
    // Elegir un chat, Inicio o Configuración vuelve a mostrar el área del chat.
    App.RouteChanged.Connect(close);

    const edge = () => (bar = bar || sidebar({ width: savedWidth.Get(), open: savedOpen.Get() }));
    function keep(change) {
        if (!change) return;
        const { width, open } = bar.state;
        savedWidth.Set(width);
        savedOpen.Set(open);
        if (shown) changed();
    }
    function measure(e) {
        if (e.width) keep(edge().measured(Math.round(e.width + AREA.row)));
    }
    // Vacío a propósito: sin algo en este borde la app no actualiza Layout.SideWidth().
    ctx.AddSlot({ id: "medida", at: "window.right", render: () => null });
    ctx.AddSlot({
        id: "mapa", at: "window.overlay",
        render: (view, props) => {
            signal.Version();
            const change = edge().read(Layout.SideWidth(), props.width, [props.server, props.sessionId].join("|"), Date.now(), shown);
            if (change) task.defer(() => keep(true));
            if (!shown) return null;
            const left = bar.left + AREA.edge, w = props.width - left - AREA.edge, h = props.height - AREA.top - AREA.edge;
            return ui.box({
                key: "agentes", pin: { left, top: AREA.top }, w, h, fill: "bg-base", border: "border-weak", radius: 10, clip: 10, enter: "none", exit: "none",
            }, [map.render(view, w, h)]);
        },
    });
    // Cuántos trabajan o te esperan, a la vista también con el mapa cerrado. Es lo que la app ya sabe: no consulta nada.
    const working = () => (Sessions.List({ server: "*" }) || []).filter((s) => s.busy || /^waiting/.test(s.status || "")).length;
    let live = working();
    function recount() {
        const next = working();
        if (next === live) return;
        live = next;
        changed();
    }
    Sessions.Changed.Connect(recount);
    ctx.GetService("Servers").Changed.Connect(recount);
    ctx.AddSlot({
        id: "agentes", at: "sidebar.section", order: 11,
        render: (view) => {
            signal.Version();
            const color = shown ? "text-chrome" : "text-faint";
            return view.Memo("fila", shown + "|" + live, () => ui.box({ w: "full", h: 28 }, [
                ui.row({ key: "agentes-fila", w: "full", h: 28, px: 8, gap: 8, align: "center", radius: 6, fill: shown ? "surface-press" : undefined }, [
                    ui.icon("rune-agentes", { size: 16, color }),
                    ui.text("Agentes", { size: 13, lineHeight: 16, color, noWrap: true, grow: 1 }),
                    live ? ui.icon("agente-en-curso", { size: 14, color: "status-warning" }) : null,
                    live ? ui.text(String(live), { size: 12, lineHeight: 16, color: "text-weak", noWrap: true, tabular: true }) : null,
                ].filter(Boolean)),
                ui.surface({
                    key: "agentes-abrir", pin: { left: 0, top: 0 }, w: "full", h: 28, radius: 6, placeholder: ui.hex("#00000000"), cursor: "default", label: live ? `Agentes, ${live} en curso` : "Agentes",
                    onPointerMove: measure,
                    onPointerDown: (e) => { measure(e); if (e.button === "left") toggle(); },
                }),
            ]));
        },
    });
    ctx.AddCommand({
        id: "abrir", title: "Agentes: abrir o cerrar el mapa", description: "Todos los agentes y subagentes, por servidor", group: "Agentes",
        keywords: "agents subagentes organigrama servidores sesiones", bind: "mod+alt+m", editable: true, run: toggle,
    });
});